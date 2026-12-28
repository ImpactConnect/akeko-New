/**
 * harvestExamSource.js
 * Compliant Exam Question Acquisition & Staging Engine for Akeko+ Admin.
 *
 * Channels:
 *  - `analyze_and_stage_url`      : Fetches a permitted public URL (enforcing SSRF safety,
 *                                   robots.txt check, and clean halt on WAF/CAPTCHA/403 blocks —
 *                                   NEVER bypasses anti-bot protections), converts HTML structure
 *                                   to Markdown/LaTeX, runs Answer-Key-Free AI extraction into
 *                                   Akeko+ JSON v2.0, and writes to `harvest_staging_batches`.
 *  - `parse_and_stage_html_text`  : Parses admin-pasted HTML / plain exam text into JSON v2.0
 *                                   and stages it for review.
 *  - `import_open_api_pack`       : Connects to open / licensed past-question JSON APIs
 *                                   (e.g., ALOC-compatible or partner JSON feeds), strips third-party
 *                                   explanations, converts to JSON v2.0, and stages for review.
 *  - `publish_staging_batch`      : Re-hosts diagrams into Firebase Storage, commits the reviewed
 *                                   JSON v2.0 staging batch into `past_questions/{board}/{subject}`,
 *                                   records undoable `exam_import_batches`, and syncs `exam_config`.
 *  - `discard_staging_batch`      : Marks/deletes a staging batch.
 */

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const fetch = require("node-fetch");
const { callLLMGeneric } = require("./utils/aiHandler");
const { loadDomainAiConfig } = require("./utils/unifiedAiRouter");
const { tryParseJsonFromText } = require("./utils/examHelpers");
const {
  isSafePublicHttpUrl,
  normalizeAndLinkQuestions,
  previewDuplicateStats,
  serializeExamPackV2,
  rehostExternalImages,
  commitNormalizedQuestionsToFirestore,
} = require("./utils/questionIngestNormalizer");
const { syncSubjectMetadata } = require("./utils/examConfigMetadata");
const {
  buildNextPaginatedUrl,
  createNuxtQuestionConverter,
  tagQuestionTopicsWithAI,
} = require("./utils/nuxtQuestionConverter");

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

const BOT_USER_AGENT = "AkekoExamImporter/1.0 (+https://akekoapp.web.app; compliant-edu-importer)";

async function verifyAdminCaller(request) {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError("unauthenticated", "Administrator authentication required.");
  }
  const uid = request.auth.uid;
  if (request.auth.token && request.auth.token.admin === true) return uid;
  const [adminDoc, userDoc] = await Promise.all([
    db.collection("admins").doc(uid).get(),
    db.collection("users").doc(uid).get(),
  ]);
  if (adminDoc.exists) return uid;
  if (userDoc.exists) {
    const d = userDoc.data() || {};
    const role = String(d.role || "").toLowerCase();
    if (["admin", "super_admin", "superadmin", "owner"].includes(role) || d.isAdmin === true) {
      return uid;
    }
  }
  throw new HttpsError("permission-denied", "Administrator privileges required.");
}

/**
 * Checks robots.txt for the target origin and returns `{ allowed: boolean, reason?: string }`.
 */
async function checkRobotsAllowed(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    const robotsUrl = `${parsed.origin}/robots.txt`;
    if (!isSafePublicHttpUrl(robotsUrl)) {
      return { allowed: false, reason: "Unsafe origin." };
    }
    const resp = await fetch(robotsUrl, {
      timeout: 6000,
      headers: { "User-Agent": BOT_USER_AGENT },
    });
    if (!resp.ok) {
      // Missing robots.txt (404) means no explicit disallow rules
      return { allowed: true };
    }
    const text = (await resp.text()).slice(0, 60000);
    const lines = text.split(/\r?\n/);
    let applies = false;
    const disallows = [];
    for (const rawLine of lines) {
      const line = rawLine.split("#")[0].trim();
      if (!line) continue;
      const lower = line.toLowerCase();
      if (lower.startsWith("user-agent:")) {
        const agent = line.slice("user-agent:".length).trim().toLowerCase();
        applies = agent === "*" || agent.includes("akeko");
      } else if (applies && lower.startsWith("disallow:")) {
        const rule = line.slice("disallow:".length).trim();
        if (rule) disallows.push(rule);
      }
    }
    const reqPath = parsed.pathname || "/";
    for (const rule of disallows) {
      if (rule === "/" || reqPath.startsWith(rule)) {
        return {
          allowed: false,
          reason: `Blocked by site robots.txt policy (Disallow: ${rule}). Use Official PDF, an Open/Licensed API, or permissioned HTML import instead.`,
        };
      }
    }
    return { allowed: true };
  } catch (_) {
    return { allowed: true };
  }
}

/**
 * Detects WAF / Cloudflare / CAPTCHA / anti-bot challenge responses so the harvester
 * stops cleanly and NEVER attempts to defeat anti-bot controls.
 */
function detectAntiBotChallenge(status, html) {
  const lower = String(html || "").toLowerCase();
  if (status === 403 || status === 429 || status === 503) {
    return `Remote server returned HTTP ${status} (rate limit or access restriction).`;
  }
  const markers = [
    "cf-browser-verification",
    "challenges.cloudflare.com",
    "just a moment...",
    "attention required! | cloudflare",
    "verify you are human",
    "g-recaptcha",
    "h-captcha",
    "cf-turnstile",
    "enable javascript and cookies to continue",
  ];
  for (const m of markers) {
    if (lower.includes(m)) {
      return `Target URL is protected by an anti-bot/CAPTCHA gate ("${m}"). Automated fetching stopped cleanly; use Official PDF, a licensed API, or permitted manual import.`;
    }
  }
  return null;
}

/**
 * Extracts the best public image URL from an <img> tag, prioritizing lazy-load
 * attributes (`data-src`, `data-lazy-src`, `data-original`, `srcset`) over
 * placeholder `data:` URIs in `src`.
 */
const AD_IMAGE_ALT_RX =
  /(?:cbt\s+(?:software|mobile\s+app|simulator)|free\s+download|get\s+ready|banner|advert|sponsored|candidates,\s*schools)/i;

function extractBestImageUrlFromTag(tag, baseUrl = null) {
  const altForNoise = (tag.match(/\balt\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
  if (AD_IMAGE_ALT_RX.test(altForNoise)) return null;
  const candidates = [];
  const attrPatterns = [
    /\bdata-original\s*=\s*["']([^"']+)["']/i,
    /\bdata-lazy-src\s*=\s*["']([^"']+)["']/i,
    /\bdata-src\s*=\s*["']([^"']+)["']/i,
    /\bdata-url\s*=\s*["']([^"']+)["']/i,
    /\bdata-srcset\s*=\s*["']([^"']+)["']/i,
    /\bsrcset\s*=\s*["']([^"']+)["']/i,
    /\bsrc\s*=\s*["']([^"']+)["']/i,
    /\bsrc\s*=\s*([^\s"'<>`]+)/i,
  ];

  for (const rx of attrPatterns) {
    const m = tag.match(rx);
    if (!m || !m[1]) continue;
    let raw = m[1].trim();
    // If srcset, pick the last (highest-res) or first valid URL token
    if (rx.source.includes("srcset")) {
      const parts = raw
        .split(",")
        .map((p) => p.trim().split(/\s+/)[0])
        .filter(Boolean);
      if (parts.length > 0) raw = parts[parts.length - 1];
    }
    raw = raw.replace(/&amp;/gi, "&").trim();
    if (!raw || raw.startsWith("data:") || raw.startsWith("javascript:") || raw.startsWith("blob:")) {
      continue;
    }
    candidates.push(raw);
  }

  const noiseRx = /(?:^|\/|_|-)(?:favicon|logo|avatar|user-icon|profile-pic|spinner|loader|loading|placeholder|blank|pixel|spacer|badge-icon)(?:[._-]|$)/i;

  for (let imgUrl of candidates) {
    if (baseUrl) {
      try {
        imgUrl = new URL(imgUrl, baseUrl).toString();
      } catch (_) {
        continue;
      }
    }
    // Unwrap Next.js /_next/image?url=... proxy when it points to an absolute public image
    try {
      const u = new URL(imgUrl);
      if (u.pathname.includes("/_next/image") && u.searchParams.get("url")) {
        const inner = new URL(u.searchParams.get("url"), u.origin).toString();
        if (isSafePublicHttpUrl(inner)) imgUrl = inner;
      }
      if (noiseRx.test(u.pathname)) continue;
    } catch (_) {
      continue;
    }
    if (isSafePublicHttpUrl(imgUrl)) {
      return imgUrl;
    }
  }
  return null;
}

/**
 * Discovers the next pagination page URL from raw HTML BEFORE <nav> is stripped.
 * Supports:
 *  1. <link rel="next" href="..."> and <a rel="next" ...> (any attribute order)
 *  2. <a ...> links labeled Next / Next Page / » / › or aria-label containing "next"
 *  3. Numeric pagination (e.g. [1] [2] [3] ... [32] using ?page=2, ?p=2, /page/2)
 */
function discoverNextPageUrl(rawHtml, baseUrl) {
  if (!baseUrl || !rawHtml) return null;
  let currentUrlObj;
  try {
    currentUrlObj = new URL(baseUrl);
  } catch (_) {
    return null;
  }

  const resolveCandidate = (href) => {
    if (!href) return null;
    const clean = String(href).replace(/&amp;/gi, "&").trim();
    if (!clean || clean.startsWith("#") || clean.startsWith("javascript:")) return null;
    try {
      const u = new URL(clean, baseUrl);
      if (u.origin !== currentUrlObj.origin) return null;
      if (u.href === currentUrlObj.href) return null;
      if (!isSafePublicHttpUrl(u.href)) return null;
      return u.href;
    } catch (_) {
      return null;
    }
  };

  // 1. <link rel="next" href="...">
  const linkTags = rawHtml.match(/<link\b[^>]*>/gi) || [];
  for (const lt of linkTags) {
    if (/\brel\s*=\s*["']?next["']?/i.test(lt)) {
      const hm = lt.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      const resolved = resolveCandidate(hm && hm[1]);
      if (resolved) return resolved;
    }
  }

  // Determine current page number from URL (?page=N, ?p=N, ?paged=N, or /page/N)
  const pageParamNames = ["page", "p", "paged", "pg"];
  let detectedParam = null;
  let currentPage = 1;
  for (const pn of pageParamNames) {
    const val = currentUrlObj.searchParams.get(pn);
    if (val && /^\d+$/.test(val)) {
      detectedParam = pn;
      currentPage = parseInt(val, 10);
      break;
    }
  }
  const pathPageMatch = currentUrlObj.pathname.match(/\/page\/(\d+)\/?$/i);
  if (!detectedParam && pathPageMatch) {
    currentPage = parseInt(pathPageMatch[1], 10);
  }
  const targetNextPage = currentPage + 1;

  // Parse all <a ...>inner</a> anchors once
  const anchorRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  let relNextCandidate = null;
  let textNextCandidate = null;
  let numericNextParamCandidate = null;
  let numericNextTextCandidate = null;
  const observedPageParams = new Set();
  let observedMaxNumericPage = 0;

  while ((match = anchorRegex.exec(rawHtml)) !== null) {
    const attrs = match[1] || "";
    const innerText = (match[2] || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&raquo;/gi, "»")
      .replace(/&rsaquo;/gi, "›")
      .replace(/\s+/g, " ")
      .trim();
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch || !hrefMatch[1]) continue;
    const resolved = resolveCandidate(hrefMatch[1]);
    if (!resolved) continue;

    // 2a. rel="next" or aria-label="Next..."
    if (
      /\brel\s*=\s*["']?[^"']*\bnext\b/i.test(attrs) ||
      /\baria-label\s*=\s*["'][^"']*\bnext\b/i.test(attrs)
    ) {
      if (!relNextCandidate) relNextCandidate = resolved;
    }

    // 2b. Visible text Next / » / ›
    if (/^(?:next(?:\s+page)?|»|›|→|>>)$/i.test(innerText)) {
      if (!textNextCandidate) textNextCandidate = resolved;
    }

    // 3. Inspect query/path numeric pagination on same base path
    try {
      const u = new URL(resolved);
      const samePath =
        u.pathname.replace(/\/page\/\d+\/?$/i, "").replace(/\/$/, "") ===
        currentUrlObj.pathname.replace(/\/page\/\d+\/?$/i, "").replace(/\/$/, "");
      if (samePath) {
        for (const pn of pageParamNames) {
          const pv = u.searchParams.get(pn);
          if (pv && /^\d+$/.test(pv)) {
            const pNum = parseInt(pv, 10);
            observedPageParams.add(pn);
            if (pNum > observedMaxNumericPage) observedMaxNumericPage = pNum;
            if (pNum === targetNextPage && !numericNextParamCandidate) {
              numericNextParamCandidate = resolved;
            }
          }
        }
        const pm = u.pathname.match(/\/page\/(\d+)\/?$/i);
        if (pm) {
          const pNum = parseInt(pm[1], 10);
          if (pNum > observedMaxNumericPage) observedMaxNumericPage = pNum;
          if (pNum === targetNextPage && !numericNextParamCandidate) {
            numericNextParamCandidate = resolved;
          }
        }
        if (innerText === String(targetNextPage) && !numericNextTextCandidate) {
          numericNextTextCandidate = resolved;
        }
      }
    } catch (_) {}
  }

  if (relNextCandidate) return relNextCandidate;
  if (numericNextParamCandidate) return numericNextParamCandidate;
  if (textNextCandidate) return textNextCandidate;
  if (numericNextTextCandidate) return numericNextTextCandidate;

  // 3b. Client-rendered pagination made of <button> elements inside <nav aria-label="Pagination">
  // (e.g. Nuxt/Vue sites): read the highest visible page number and build `?page=N+1`.
  const paginationNavs = rawHtml.match(/<nav\b[^>]*pagination[^>]*>[\s\S]*?<\/nav>/gi) || [];
  for (const navBlock of paginationNavs) {
    const btnNums = (navBlock.match(/<button\b[^>]*>\s*\d+\s*<\/button>/gi) || [])
      .map((b) => parseInt(b.replace(/<[^>]+>/g, "").trim(), 10))
      .filter((n) => Number.isFinite(n));
    if (btnNums.length > 0) {
      observedMaxNumericPage = Math.max(observedMaxNumericPage, ...btnNums);
    }
  }

  // 4. Fallback: if numeric pagination was clearly present on the page (e.g. pages 1..32)
  // and targetNextPage <= observedMaxNumericPage, construct the next query page cleanly.
  if (observedMaxNumericPage >= targetNextPage) {
    const paramToUse = detectedParam || Array.from(observedPageParams)[0] || "page";
    try {
      const nextU = new URL(currentUrlObj.href);
      nextU.searchParams.set(paramToUse, String(targetNextPage));
      if (isSafePublicHttpUrl(nextU.href)) return nextU.href;
    } catch (_) {}
  }

  return null;
}

/**
 * Builds a hydrator for Nuxt 3 / devalue flat `__NUXT_DATA__` arrays so embedded
 * server-side JSON (e.g., paginated question lists) can be read as plain objects.
 */
function makeDevalueHydrator(arr) {
  const cache = new Map();
  const passThroughTags = new Set([
    "ShallowReactive",
    "Reactive",
    "Ref",
    "ShallowRef",
    "readonly",
    "EmptyRef",
    "EmptyShallowRef",
  ]);

  function hydrate(index, depth = 0) {
    if (index === -1 || index === -2) return undefined;
    if (index === -3) return NaN;
    if (index === -4) return Infinity;
    if (index === -5) return -Infinity;
    if (index === -6) return -0;
    if (typeof index !== "number" || index < 0 || index >= arr.length) return index;
    if (cache.has(index)) return cache.get(index);
    if (depth > 60) return null;

    const v = arr[index];
    if (v === null || typeof v !== "object") {
      cache.set(index, v);
      return v;
    }

    if (Array.isArray(v)) {
      if (typeof v[0] === "string") {
        const tag = v[0];
        if (passThroughTags.has(tag)) {
          const inner = tag.startsWith("Empty") ? undefined : hydrate(v[1], depth + 1);
          cache.set(index, inner);
          return inner;
        }
        if (tag === "Date") {
          const d = new Date(v[1]);
          cache.set(index, d);
          return d;
        }
        if (tag === "Set") {
          const s = new Set();
          cache.set(index, s);
          for (let i = 1; i < v.length; i++) s.add(hydrate(v[i], depth + 1));
          return s;
        }
        if (tag === "BigInt" || tag === "RegExp") {
          cache.set(index, String(v[1]));
          return String(v[1]);
        }
        // Unknown tag: expose raw tuple safely
        const raw = v.slice(1).map((x) => hydrate(x, depth + 1));
        cache.set(index, raw);
        return raw;
      }
      const out = [];
      cache.set(index, out);
      for (const item of v) out.push(hydrate(item, depth + 1));
      return out;
    }

    const obj = {};
    cache.set(index, obj);
    for (const [k, val] of Object.entries(v)) obj[k] = hydrate(val, depth + 1);
    return obj;
  }

  return hydrate;
}

/**
 * Detects a server-embedded Laravel-style paginator ({current_page, last_page, total, data[]})
 * of questions inside `<script id="__NUXT_DATA__">` (used by Nuxt-based sites such as myschool.ng).
 * Returns null when the page has no embedded structured question list.
 */
function extractNuxtPaginatedPage(rawHtml) {
  const m = String(rawHtml || "").match(
    /<script[^>]*id=["']__NUXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!m) return null;
  let arr;
  try {
    arr = JSON.parse(m[1]);
  } catch (_) {
    return null;
  }
  if (!Array.isArray(arr)) return null;

  const hydrate = makeDevalueHydrator(arr);
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (
      v &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      "current_page" in v &&
      "last_page" in v &&
      "data" in v
    ) {
      const pag = hydrate(i);
      const items = Array.isArray(pag && pag.data) ? pag.data : [];
      if (
        items.length > 0 &&
        items.every((it) => it && typeof it === "object") &&
        items.some((it) => "question" in it && Array.isArray(it.options))
      ) {
        return {
          currentPage: Number(pag.current_page) || 1,
          lastPage: Number(pag.last_page) || 1,
          total: Number(pag.total) || items.length,
          perPage: Number(pag.per_page) || items.length,
          items,
        };
      }
    }
  }
  return null;
}

/**
 * Converts HTML into clean academic Markdown preserving tables, superscripts/subscripts,
 * absolute image URLs, and question/option boundaries while stripping scripts/nav/ads.
 */
function htmlToStructuredAcademicText(rawHtml, baseUrl = null) {
  let s = String(rawHtml || "");
  if (!s.trim()) return { markdown: "", nextPageUrl: null, imageCount: 0, imageUrls: [] };

  const nextPageUrl = discoverNextPageUrl(s, baseUrl);

  // Strip non-content sections
  s = s
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(?:nav|header|footer|aside|iframe|form)[\s\S]*?<\/(?:nav|header|footer|aside|iframe|form)>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  // Convert HTML tables to Markdown pipe tables
  s = s.replace(/<table[\s\S]*?<\/table>/gi, (tableHtml) => {
    const rows = [];
    const trMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    for (const tr of trMatches) {
      const cells = [];
      const cellMatches = tr.match(/<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi) || [];
      for (const cell of cellMatches) {
        const inner = cell
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        cells.push(inner.replace(/\|/g, "\\|"));
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length === 0) return "\n";
    const colCount = Math.max(...rows.map((r) => r.length));
    const pad = (r) => {
      const out = [...r];
      while (out.length < colCount) out.push("");
      return `| ${out.join(" | ")} |`;
    };
    const header = pad(rows[0]);
    const sep = `| ${Array(colCount).fill("---").join(" | ")} |`;
    const body = rows.slice(1).map(pad).join("\n");
    return `\n\n${header}\n${sep}\n${body}\n\n`;
  });

  // Preserve images with absolute resolved URLs (supporting lazy-loaded data-src, srcset, inline SVG placeholders, etc.)
  const imageUrls = [];
  s = s.replace(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, (tag) => {
    const imgUrl = extractBestImageUrlFromTag(tag, baseUrl);
    if (!imgUrl) return "";
    const altM = tag.match(/\balt=["']([^"']*)["']/i);
    const alt = altM && altM[1].trim() ? altM[1].trim() : "Question Diagram";
    imageUrls.push(imgUrl);
    return `\n[IMAGE: ${imgUrl} | ALT: ${alt}]\n`;
  });

  // Also preserve direct links wrapping diagram images if no <img> tag was inside
  s = s.replace(/<a\b[^>]*href=["']([^"']+\.(?:png|jpe?g|webp|gif)(?:\?[^"']*)?)["'][^>]*>([\s\S]*?)<\/a>/gi, (full, href, inner) => {
    if (inner.includes("[IMAGE:")) return inner;
    let imgUrl = href.replace(/&amp;/gi, "&").trim();
    if (baseUrl) {
      try {
        imgUrl = new URL(imgUrl, baseUrl).toString();
      } catch (_) {
        return inner;
      }
    }
    if (!isSafePublicHttpUrl(imgUrl)) return inner;
    imageUrls.push(imgUrl);
    const cleanInner = inner.replace(/<[^>]+>/g, " ").trim() || "Attached Diagram";
    return `\n[IMAGE: ${imgUrl} | ALT: ${cleanInner}]\n`;
  });

  // Preserve math superscripts/subscripts before stripping tags
  s = s
    .replace(/<sup[^>]*>([\s\S]*?)<\/sup>/gi, "^($1)")
    .replace(/<sub[^>]*>([\s\S]*?)<\/sub>/gi, "_($1)")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote|section|article)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<[^>]+>/g, " ");

  // Decode basic HTML entities
  s = s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&times;/gi, "×")
    .replace(/&divide;/gi, "÷")
    .replace(/&deg;/gi, "°")
    .replace(/&pi;/gi, "π")
    .replace(/&plusmn;/gi, "±")
    .replace(/&minus;/gi, "\u2212")
    .replace(/&ndash;/gi, "\u2013")
    .replace(/&mdash;/gi, "\u2014")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&le;/gi, "\u2264")
    .replace(/&ge;/gi, "\u2265")
    .replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d)))
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { markdown: s, nextPageUrl, imageCount: imageUrls.length, imageUrls };
}

/**
 * Uses configured Exam Prep LLM to parse structured academic text/HTML into Akeko+ JSON v2.0.
 */
async function extractJsonV2WithAI({ content, examType, subject, year, questionType }) {
  const examCfg = await loadDomainAiConfig("exam_prep");
  const providerCfg = {
    providerId: examCfg.providerId,
    apiKey: examCfg.apiKey,
    apiBase: examCfg.apiBase,
    model: examCfg.model || "gemini-2.5-flash",
    temperature: 0.1,
    maxTokens: 8192,
    extraHeaders: examCfg.extraHeaders,
  };

  const clipped = String(content || "").slice(0, 48000);
  const prompt = `You are Akeko+ Academic Exam Structuring Engine.
Convert the raw exam page content below into STRICT Akeko+ Exam Pack JSON v2.0.

TARGET METADATA:
- Exam Board: ${examType}
- Subject: ${subject}
- Default Year: ${year || "Infer from question text if stated, otherwise null"}
- Default Type: ${questionType || "MCQ"}

STRICT RULES:
1. ANSWER-KEY-FREE: Set "correct_answer": null and "explanation": null on EVERY question! Do NOT copy any website's answers, solutions, or user comments.
2. SHARED EXHIBITS & CHAINS:
   - Whenever 2+ questions share a comprehension passage, cloze passage, diagram ([IMAGE: ...]), Markdown data table, chemical reaction setup, or instruction like "Use the diagram/table above to answer questions 11 to 14", create ONE entry in "stimuli" with a unique "id" (e.g. "stim_1"), set "stimulus_type" ("passage"|"cloze"|"diagram"|"table"|"experiment"|"case_study"), set "chain_mode" ("shared_exhibit"|"sequential_dependent"|"cloze_blanks"), and reference it via "stimulus_ref": "stim_1" and "group_order": 1, 2, 3... on each child question!
   - If a question explicitly depends on an earlier question's result (e.g. "Using your answer in Question 11..."), set "depends_on_questions": [11].
3. CLEAN FORMATTING:
   - Convert math/chemistry notation (x^(2), H_(2)O, fractions, Greek symbols) into clean KaTeX LaTeX ($x^2$, $\\text{H}_2\\text{O}$).
   - Keep Markdown tables intact.
   - Strip leading "A.", "B)", "C." prefixes from MCQ "options".
   - IMAGE URL PRESERVATION (CRITICAL): Whenever [IMAGE: https://... | ALT: ...] appears inside or adjacent to a question or shared exhibit, copy that EXACT verbatim URL into "media_url" (and set "media_alt") on the matching question OR shared stimulus! Never drop, shorten, or invent image URLs. If a question references "the diagram above/below" and an [IMAGE: ...] is nearby, link it directly.
4. PRESERVE EXACT QUESTION ORDER & NUMBERING.

Return EXCLUSIVELY valid JSON matching this schema (no markdown fences):
{
  "schema_version": "2.0",
  "stimuli": [
    {
      "id": "stim_1",
      "stimulus_type": "diagram",
      "chain_mode": "shared_exhibit",
      "title": "Short descriptive title",
      "instruction": "Optional instruction or markdown table",
      "content_markdown": "Optional passage/cloze text",
      "media_url": "Optional https:// image URL or null",
      "media_alt": "Short diagram description or null",
      "assigned_questions": [11, 12]
    }
  ],
  "questions": [
    {
      "question_number": 1,
      "year": "2024",
      "type": "MCQ",
      "topic": "Specific Curriculum Topic",
      "difficulty": "medium",
      "question_text": "Clean question stem",
      "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
      "sub_questions": [],
      "instruction": null,
      "media_url": null,
      "media_alt": null,
      "stimulus_ref": null,
      "group_order": null,
      "depends_on_questions": [],
      "correct_answer": null,
      "explanation": null
    }
  ]
}

RAW CONTENT TO STRUCTURE:
"""
${clipped}
"""`;

  const reply = await callLLMGeneric(providerCfg, [
    { role: "system", content: "Return strictly valid JSON matching Akeko+ Exam Pack Schema v2.0. Never copy answers or explanations." },
    { role: "user", content: prompt },
  ]);

  const parsed = tryParseJsonFromText(reply);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("AI parser did not return valid JSON v2.0.");
  }
  const questions = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.questions)
      ? parsed.questions
      : [];
  const stimuli = !Array.isArray(parsed) && Array.isArray(parsed.stimuli) ? parsed.stimuli : [];
  return { questions, stimuli };
}

/**
 * Normalizes Open/Licensed Past-Question API payloads (e.g. ALOC v2 format or standard JSON arrays).
 */
function adaptOpenApiPayload(payload, { defaultYear, defaultType }) {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.questions)
        ? payload.questions
        : [];
  const stimuli = Array.isArray(payload?.stimuli) ? payload.stimuli : [];

  const questions = list.map((item, idx) => {
    // ALOC format: { question, option: { a, b, c, d, e }, section, image, examyear }
    if (item && item.option && typeof item.option === "object" && !Array.isArray(item.option)) {
      const opts = ["a", "b", "c", "d", "e"]
        .map((k) => item.option[k])
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== "")
        .map((v) => String(v).trim());
      return {
        question_number: idx + 1,
        year: String(item.examyear || item.year || defaultYear || "Unknown").trim(),
        type: "MCQ",
        question_text: String(item.question || "").trim(),
        options: opts,
        instruction: item.section ? String(item.section).trim() : null,
        media_url: item.image && String(item.image).trim() ? String(item.image).trim() : null,
        correct_answer: null, // Strictly answer-key-free
        explanation: null,
      };
    }
    // Generic JSON object — strip third-party answer/explanation to preserve Answer-Key-Free policy
    return {
      ...item,
      year: item.year || item.examyear || defaultYear || "Unknown",
      type: item.type || defaultType || "MCQ",
      correct_answer: null,
      correctAnswer: null,
      explanation: null,
    };
  });

  return { questions, stimuli };
}

const nuxtConverter = createNuxtQuestionConverter({
  htmlToStructuredAcademicText,
  extractBestImageUrlFromTag,
  isSafePublicHttpUrl,
});

exports.harvestExamSource = onCall(
  {
    region: "us-central1",
    timeoutSeconds: 540,
    memory: "1GiB",
    secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
  },
  async (request) => {
    const callerUid = await verifyAdminCaller(request);
    const data = request.data || {};
    const action = String(data.action || "").trim();

    if (action === "analyze_and_stage_url") {
      const url = String(data.url || "").trim();
      const examType = String(data.exam_type || "").trim();
      const subject = String(data.subject || "").trim();
      const year = data.year ? String(data.year).trim() : null;
      const questionType = data.question_type ? String(data.question_type).trim() : "MCQ";
      const licenseNote = String(data.license_note || "admin_permitted_url").trim();
      const targetCount = Math.max(
        1,
        Math.min(100, Number.parseInt(String(data.target_count || 20), 10) || 20)
      );
      const maxPages = Math.max(
        1,
        Math.min(
          25,
          Number.parseInt(
            String(data.max_pages || Math.min(25, Math.max(2, Math.ceil(targetCount / 4) + 2))),
            10
          ) || 10
        )
      );

      if (!url || !examType || !subject) {
        throw new HttpsError("invalid-argument", "url, exam_type, and subject are required.");
      }
      if (!isSafePublicHttpUrl(url)) {
        throw new HttpsError("invalid-argument", "URL must be a safe public http(s) address.");
      }

      // 1. Respect robots.txt for initial URL
      const robots = await checkRobotsAllowed(url);
      if (!robots.allowed) {
        return { ok: false, blocked: true, blockType: "robots", reason: robots.reason };
      }

      // 2. Polite multi-page fetch & per-page AI structuring until targetCount or maxPages reached
      const visitedUrls = new Set();
      const allExtractedQuestions = [];
      const allExtractedStimuli = [];
      const seenQuestionFingerprints = new Set();
      const stimulusDedupMap = new Map(); // content fingerprint -> canonical stim id
      const structuredRefCounters = new Map(); // shared passage id -> running child count
      const paginationWarnings = [];
      let usedStructuredSource = false;
      let totalAvailable = null;
      let pagesAvailable = null;

      let currentUrl = url;
      let pagesFetched = 0;
      let totalDetectedImages = 0;
      let lastNextPageUrl = null;
      let stoppedReason = "";

      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

      while (
        currentUrl &&
        pagesFetched < maxPages &&
        allExtractedQuestions.length < targetCount
      ) {
        if (visitedUrls.has(currentUrl)) {
          stoppedReason = "Pagination looped back to an already-visited page.";
          break;
        }
        visitedUrls.add(currentUrl);

        if (pagesFetched > 0) {
          // Respectful per-page robots check & crawl delay
          const pageRobots = await checkRobotsAllowed(currentUrl);
          if (!pageRobots.allowed) {
            paginationWarnings.push(`Stopped pagination on page ${pagesFetched + 1}: ${pageRobots.reason}`);
            stoppedReason = pageRobots.reason;
            break;
          }
          await sleep(500);
        }

        let resp;
        try {
          resp = await fetch(currentUrl, {
            timeout: 15000,
            headers: {
              "User-Agent": BOT_USER_AGENT,
              Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
            },
          });
        } catch (fetchErr) {
          if (pagesFetched === 0) {
            return {
              ok: false,
              blocked: true,
              blockType: "network",
              reason: `Could not reach URL (${fetchErr.message}).`,
            };
          }
          paginationWarnings.push(`Stopped after page ${pagesFetched}: network error (${fetchErr.message}).`);
          stoppedReason = `Network error on page ${pagesFetched + 1}.`;
          break;
        }

        const rawBody = await resp.text();
        const blockReason = detectAntiBotChallenge(resp.status, rawBody);
        if (blockReason) {
          if (pagesFetched === 0) {
            return {
              ok: false,
              blocked: true,
              blockType: "waf_or_ratelimit",
              reason: blockReason,
            };
          }
          paginationWarnings.push(`Stopped cleanly on page ${pagesFetched + 1}: ${blockReason}`);
          stoppedReason = blockReason;
          break;
        }

        // Prefer the site's own structured question payload (exact stems, options, passages, images)
        // over AI-guessing from rendered text whenever the page embeds it.
        const structuredPage = extractNuxtPaginatedPage(rawBody);
        let markdown = "";
        let nextPageUrl = null;
        let imageCount = 0;
        let structuredConv = null;

        if (structuredPage) {
          usedStructuredSource = true;
          totalAvailable = structuredPage.total;
          pagesAvailable = structuredPage.lastPage;
          structuredConv = nuxtConverter.convertNuxtItemsToV2(structuredPage.items, {
            baseUrl: currentUrl,
            resolveImage: nuxtConverter.buildImageUrlResolver(rawBody, currentUrl),
            defaultYear: year,
            defaultType: questionType,
            refCounters: structuredRefCounters,
          });
          imageCount = structuredConv.imageCount;
          nextPageUrl = buildNextPaginatedUrl(
            currentUrl,
            structuredPage.currentPage,
            structuredPage.lastPage,
            isSafePublicHttpUrl
          );
        } else {
          const htmlOut = htmlToStructuredAcademicText(rawBody, currentUrl);
          markdown = htmlOut.markdown;
          nextPageUrl = htmlOut.nextPageUrl;
          imageCount = htmlOut.imageCount;
        }
        pagesFetched += 1;
        totalDetectedImages += imageCount;
        lastNextPageUrl = nextPageUrl;

        if (!structuredPage && markdown.length < 80) {
          if (pagesFetched === 1) {
            return {
              ok: false,
              blocked: true,
              blockType: "empty_or_js_rendered",
              reason:
                "Page returned very little readable HTML text (it may require client-side JavaScript or login). Use the HTML/Text Paste importer or Official PDF upload instead.",
            };
          }
          paginationWarnings.push(`Page ${pagesFetched} had no readable question content.`);
          stoppedReason = `Page ${pagesFetched} returned empty content.`;
          break;
        }

        let extracted = structuredConv
          ? { questions: structuredConv.questions, stimuli: structuredConv.stimuli }
          : null;
        try {
          if (!extracted) extracted = await extractJsonV2WithAI({
            content: markdown,
            examType,
            subject,
            year,
            questionType,
          });
        } catch (aiErr) {
          if (pagesFetched === 1) throw aiErr;
          paginationWarnings.push(`Stopped on page ${pagesFetched}: AI parser error (${aiErr.message}).`);
          stoppedReason = `AI parser error on page ${pagesFetched}.`;
          break;
        }

        const pageStimIdMap = new Map();
        for (let sIdx = 0; sIdx < extracted.stimuli.length; sIdx++) {
          const st = extracted.stimuli[sIdx];
          const oldId = String(st.id || `stim_${sIdx + 1}`);
          const fp = `${String(st.stimulus_type || "").toLowerCase()}::${String(
            st.content_markdown || st.instruction || st.media_url || st.title || ""
          )
            .trim()
            .slice(0, 180)
            .toLowerCase()}`;
          if (fp.length > 16 && stimulusDedupMap.has(fp)) {
            pageStimIdMap.set(oldId, stimulusDedupMap.get(fp));
          } else {
            const newId = `p${pagesFetched}_${oldId}`;
            pageStimIdMap.set(oldId, newId);
            if (fp.length > 16) stimulusDedupMap.set(fp, newId);
            allExtractedStimuli.push({
              ...st,
              id: newId,
              assigned_questions: [],
            });
          }
        }

        let addedThisPage = 0;
        for (const q of extracted.questions) {
          if (allExtractedQuestions.length >= targetCount) break;
          const qTextNorm = String(q.question_text || q.question || "")
            .toLowerCase()
            .replace(/\s+/g, " ")
            .trim();
          const optsNorm = Array.isArray(q.options)
            ? q.options.map((o) => String(o).toLowerCase().trim()).join("|")
            : "";
          const fp = `${qTextNorm}::${optsNorm}`;
          if (!qTextNorm || seenQuestionFingerprints.has(fp)) continue;
          seenQuestionFingerprints.add(fp);

          const nextNumber = allExtractedQuestions.length + 1;
          const remappedStimRef =
            q.stimulus_ref && pageStimIdMap.has(String(q.stimulus_ref))
              ? pageStimIdMap.get(String(q.stimulus_ref))
              : null;

          if (remappedStimRef) {
            const targetStim = allExtractedStimuli.find((s) => s.id === remappedStimRef);
            if (targetStim && Array.isArray(targetStim.assigned_questions)) {
              targetStim.assigned_questions.push(nextNumber);
            }
          }

          allExtractedQuestions.push({
            ...q,
            question_number: nextNumber,
            stimulus_ref: remappedStimRef,
            media_url: q.media_url || q.image_url || null,
          });
          addedThisPage += 1;
        }

        if (addedThisPage === 0) {
          stoppedReason = `No new questions found on page ${pagesFetched}.`;
          break;
        }

        if (!nextPageUrl) {
          stoppedReason = `Reached last available page (${pagesFetched} page${pagesFetched === 1 ? "" : "s"}).`;
          break;
        }

        currentUrl = nextPageUrl;
      }

      if (!stoppedReason) {
        stoppedReason =
          allExtractedQuestions.length >= targetCount
            ? `Reached target of ${targetCount} question(s) across ${pagesFetched} page(s).`
            : `Stopped at max page limit (${pagesFetched} page(s)).`;
      }

      if (usedStructuredSource && allExtractedQuestions.length > 0) {
        await tagQuestionTopicsWithAI({ questions: allExtractedQuestions, examType, subject });
      }

      const norm = normalizeAndLinkQuestions(allExtractedQuestions, {
        examType,
        subject,
        year,
        questionType,
        stimuli: allExtractedStimuli,
      });

      const pack = serializeExamPackV2({
        examType,
        subject,
        year,
        questions: norm.questions,
        stimuli: norm.stimuli,
        source: { label: new URL(url).hostname, url, license: licenseNote },
      });

      const dup = norm.questions.length > 0
        ? await previewDuplicateStats(db, { examType, subject, questions: norm.questions }).catch(
            () => ({ existingCount: 0, newCount: norm.questions.length })
          )
        : { existingCount: 0, newCount: 0 };

      const combinedWarnings = [...paginationWarnings, ...norm.warnings, ...norm.errors];
      const stageRef = db.collection("harvest_staging_batches").doc();
      await stageRef.set({
        status: "staged",
        sourceType: "web_url",
        sourceUrl: url,
        sourceLabel: new URL(url).hostname,
        licenseNote,
        examType,
        subject,
        year: year || null,
        nextPageUrl: lastNextPageUrl || null,
        pagesFetched,
        targetCount,
        stoppedReason,
        structuredSource: usedStructuredSource,
        pagesAvailable,
        totalAvailable,
        questionCount: pack.questions.length,
        stimuliCount: pack.stimuli.length,
        chainedCount: norm.questions.filter((q) => Boolean(q.stimulus_id)).length,
        detectedImageCount: totalDetectedImages,
        newCount: dup.newCount,
        existingCount: dup.existingCount,
        warnings: combinedWarnings,
        pack,
        createdBy: callerUid,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        ok: true,
        batchId: stageRef.id,
        questionCount: pack.questions.length,
        stimuliCount: pack.stimuli.length,
        chainedCount: norm.questions.filter((q) => Boolean(q.stimulus_id)).length,
        pagesFetched,
        targetCount,
        structuredSource: usedStructuredSource,
        pagesAvailable,
        totalAvailable,
        detectedImageCount: totalDetectedImages,
        stoppedReason,
        nextPageUrl: lastNextPageUrl,
        warnings: combinedWarnings,
        pack,
      };
    }

    if (action === "parse_and_stage_html_text") {
      const rawContent = String(data.content || "").trim();
      const examType = String(data.exam_type || "").trim();
      const subject = String(data.subject || "").trim();
      const year = data.year ? String(data.year).trim() : null;
      const questionType = data.question_type ? String(data.question_type).trim() : "MCQ";
      const sourceLabel = String(data.source_label || "Admin HTML / Text Import").trim();
      const baseUrl = data.base_url && isSafePublicHttpUrl(data.base_url) ? String(data.base_url) : null;

      if (rawContent.length < 20 || !examType || !subject) {
        throw new HttpsError("invalid-argument", "content, exam_type, and subject are required.");
      }

      const looksHtml = /<[a-z][\s\S]*>/i.test(rawContent);
      const structured = looksHtml
        ? htmlToStructuredAcademicText(rawContent, baseUrl)
        : { markdown: rawContent, nextPageUrl: null, imageCount: 0 };

      const extracted = await extractJsonV2WithAI({
        content: structured.markdown,
        examType,
        subject,
        year,
        questionType,
      });

      const norm = normalizeAndLinkQuestions(extracted.questions, {
        examType,
        subject,
        year,
        questionType,
        stimuli: extracted.stimuli,
      });

      const pack = serializeExamPackV2({
        examType,
        subject,
        year,
        questions: norm.questions,
        stimuli: norm.stimuli,
        source: { label: sourceLabel, url: baseUrl, license: "admin_curated" },
      });

      const dup = norm.questions.length > 0
        ? await previewDuplicateStats(db, { examType, subject, questions: norm.questions }).catch(
            () => ({ existingCount: 0, newCount: norm.questions.length })
          )
        : { existingCount: 0, newCount: 0 };

      const stageRef = db.collection("harvest_staging_batches").doc();
      await stageRef.set({
        status: "staged",
        sourceType: looksHtml ? "html_paste" : "text_paste",
        sourceUrl: baseUrl,
        sourceLabel,
        licenseNote: "admin_curated",
        examType,
        subject,
        year: year || null,
        questionCount: pack.questions.length,
        stimuliCount: pack.stimuli.length,
        chainedCount: norm.questions.filter((q) => Boolean(q.stimulus_id)).length,
        newCount: dup.newCount,
        existingCount: dup.existingCount,
        warnings: [...norm.warnings, ...norm.errors],
        pack,
        createdBy: callerUid,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        ok: true,
        batchId: stageRef.id,
        questionCount: pack.questions.length,
        stimuliCount: pack.stimuli.length,
        chainedCount: norm.questions.filter((q) => Boolean(q.stimulus_id)).length,
        warnings: [...norm.warnings, ...norm.errors],
        pack,
      };
    }

    if (action === "import_open_api_pack") {
      const apiUrl = String(data.api_url || "").trim();
      const apiToken = String(data.api_token || "").trim();
      const tokenHeader = String(data.token_header || "AccessToken").trim();
      const examType = String(data.exam_type || "").trim();
      const subject = String(data.subject || "").trim();
      const year = data.year ? String(data.year).trim() : null;
      const questionType = data.question_type ? String(data.question_type).trim() : "MCQ";
      const targetCount = data.target_count
        ? Math.max(1, Math.min(200, Number.parseInt(String(data.target_count), 10) || 40))
        : null;

      if (!apiUrl || !examType || !subject) {
        throw new HttpsError("invalid-argument", "api_url, exam_type, and subject are required.");
      }
      if (!isSafePublicHttpUrl(apiUrl)) {
        throw new HttpsError("invalid-argument", "api_url must be a safe public http(s) URL.");
      }

      const headers = {
        "User-Agent": BOT_USER_AGENT,
        Accept: "application/json",
      };
      if (apiToken) {
        headers[tokenHeader] = apiToken;
      }

      const resp = await fetch(apiUrl, { timeout: 20000, headers });
      if (!resp.ok) {
        throw new HttpsError("failed-precondition", `API returned HTTP ${resp.status} ${resp.statusText}`);
      }
      const json = await resp.json();
      const adapted = adaptOpenApiPayload(json, { defaultYear: year, defaultType: questionType });
      if (targetCount && adapted.questions.length > targetCount) {
        adapted.questions = adapted.questions.slice(0, targetCount);
      }
      if (adapted.questions.length === 0) {
        throw new HttpsError("invalid-argument", "No questions found in API response.");
      }

      const norm = normalizeAndLinkQuestions(adapted.questions, {
        examType,
        subject,
        year,
        questionType,
        stimuli: adapted.stimuli,
      });

      const pack = serializeExamPackV2({
        examType,
        subject,
        year,
        questions: norm.questions,
        stimuli: norm.stimuli,
        source: { label: new URL(apiUrl).hostname, url: apiUrl, license: "open_or_licensed_api" },
      });

      const dup = await previewDuplicateStats(db, {
        examType,
        subject,
        questions: norm.questions,
      }).catch(() => ({ existingCount: 0, newCount: norm.questions.length }));

      const stageRef = db.collection("harvest_staging_batches").doc();
      await stageRef.set({
        status: "staged",
        sourceType: "open_api",
        sourceUrl: apiUrl,
        sourceLabel: new URL(apiUrl).hostname,
        licenseNote: "open_or_licensed_api",
        examType,
        subject,
        year: year || null,
        questionCount: pack.questions.length,
        stimuliCount: pack.stimuli.length,
        chainedCount: norm.questions.filter((q) => Boolean(q.stimulus_id)).length,
        newCount: dup.newCount,
        existingCount: dup.existingCount,
        warnings: [...norm.warnings, ...norm.errors],
        pack,
        createdBy: callerUid,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        ok: true,
        batchId: stageRef.id,
        questionCount: pack.questions.length,
        stimuliCount: pack.stimuli.length,
        warnings: [...norm.warnings, ...norm.errors],
        pack,
      };
    }

    if (action === "publish_staging_batch") {
      const batchId = String(data.batch_id || "").trim();
      if (!batchId) throw new HttpsError("invalid-argument", "batch_id is required.");
      const stageRef = db.collection("harvest_staging_batches").doc(batchId);
      const stageSnap = await stageRef.get();
      if (!stageSnap.exists) throw new HttpsError("not-found", "Staging batch not found.");

      const sd = stageSnap.data() || {};
      const pack = data.override_pack && typeof data.override_pack === "object" ? data.override_pack : sd.pack;
      const examType = String(data.exam_type || sd.examType || pack?.pack_meta?.exam_type || "").trim();
      const subject = String(data.subject || sd.subject || pack?.pack_meta?.subject || "").trim();
      const year = data.year
        ? String(data.year).trim()
        : sd.year
          ? String(sd.year).trim()
          : pack?.pack_meta?.year
            ? String(pack.pack_meta.year).trim()
            : null;

      if (!examType || !subject || !pack || !Array.isArray(pack.questions) || pack.questions.length === 0) {
        throw new HttpsError("invalid-argument", "Staging batch is missing examType, subject, or questions.");
      }

      const norm = normalizeAndLinkQuestions(pack.questions, {
        examType,
        subject,
        year,
        stimuli: Array.isArray(pack.stimuli) ? pack.stimuli : [],
      });
      if (!norm.valid) {
        throw new HttpsError(
          "invalid-argument",
          `Validation failed:\n${norm.errors.slice(0, 10).join("\n")}`
        );
      }

      const warnings = [...norm.warnings];
      await rehostExternalImages(norm.questions, norm.stimuli, { examType, subject }, warnings);

      const importBatchRef = db.collection("exam_import_batches").doc();
      const commitStats = await commitNormalizedQuestionsToFirestore(db, {
        examType,
        subject,
        questions: norm.questions,
        stimuli: norm.stimuli,
        importBatchId: importBatchRef.id,
      });

      const batchYears = Array.from(new Set(norm.questions.map((q) => String(q.year || "Unknown"))));
      await importBatchRef.set({
        examType,
        subject,
        years: batchYears,
        sourceLabel: `Acquisition Studio (${sd.sourceLabel || sd.sourceType || "staged"})`,
        createdBy: callerUid,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        totalWritten: commitStats.totalWritten,
        createdCount: commitStats.createdCount,
        updatedCount: commitStats.updatedCount,
        createdDocIds: commitStats.createdDocIds.slice(0, 5000),
        stimulusIds: norm.stimuli.map((s) => s.id).slice(0, 500),
        status: "active",
      });

      await stageRef.set(
        {
          status: "published",
          publishedBy: callerUid,
          publishedAt: admin.firestore.FieldValue.serverTimestamp(),
          importBatchId: importBatchRef.id,
          publishedCount: commitStats.totalWritten,
          warnings,
        },
        { merge: true }
      );

      const subjectMeta = await syncSubjectMetadata(db, examType, subject, {
        ensureSubjectListed: true,
      });

      return {
        ok: true,
        importBatchId: importBatchRef.id,
        count: commitStats.totalWritten,
        createdCount: commitStats.createdCount,
        updatedCount: commitStats.updatedCount,
        stimuliCount: commitStats.stimuliCount,
        warnings,
        subjectMeta,
      };
    }

    if (action === "discard_staging_batch") {
      const batchId = String(data.batch_id || "").trim();
      if (!batchId) throw new HttpsError("invalid-argument", "batch_id is required.");
      await db.collection("harvest_staging_batches").doc(batchId).delete();
      return { ok: true };
    }

    throw new HttpsError("invalid-argument", `Unsupported harvest action: ${action}`);
  }
);

exports._internals = {
  extractBestImageUrlFromTag,
  discoverNextPageUrl,
  htmlToStructuredAcademicText,
  makeDevalueHydrator,
  extractNuxtPaginatedPage,
};
