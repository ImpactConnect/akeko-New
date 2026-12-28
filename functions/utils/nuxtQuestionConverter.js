/**
 * nuxtQuestionConverter.js
 *
 * Converts structured question records embedded in server-rendered SPA payloads
 * (e.g. Nuxt `__NUXT_DATA__` paginators used by sites such as myschool.ng) into
 * Akeko+ Exam Pack JSON v2.0 question/stimulus objects.
 *
 * Guarantees:
 *  - ANSWER-KEY-FREE: `is_correct`, explanations and discussion data are NEVER copied.
 *  - Shared passages (`ref`) become one reusable stimulus with ordered children.
 *  - Question images are resolved to absolute, verified-by-markup URLs.
 */

const { loadDomainAiConfig } = require("./unifiedAiRouter");
const { callLLMGeneric } = require("./aiHandler");
const { tryParseJsonFromText } = require("./examHelpers");

/** Converts `\( ... \)` and `\[ ... \]` LaTeX delimiters to `$...$` / `$$...$$`. */
function latexDelimitersToDollar(text) {
  return String(text || "")
    .replace(/\\\[([\s\S]+?)\\\]/g, (_m, inner) => "$$" + String(inner).trim() + "$$")
    .replace(/\\\(([\s\S]+?)\\\)/g, (_m, inner) => "$" + String(inner).trim() + "$");
}

/**
 * Builds the pagination URL for the next page by setting `?page=N+1` while
 * preserving every other filter query parameter (exam type, year, etc.).
 */
function buildNextPaginatedUrl(currentUrl, currentPage, lastPage, isSafePublicHttpUrl) {
  if (!currentPage || !lastPage || currentPage >= lastPage) return null;
  try {
    const u = new URL(currentUrl);
    u.searchParams.set("page", String(currentPage + 1));
    return isSafePublicHttpUrl(u.href) ? u.href : null;
  } catch (_) {
    return null;
  }
}

function createNuxtQuestionConverter({
  htmlToStructuredAcademicText,
  extractBestImageUrlFromTag,
  isSafePublicHttpUrl,
}) {
  /** Converts an HTML fragment to clean Markdown/KaTeX text and collects embedded image URLs. */
  function fragmentHtmlToMarkdown(html, baseUrl) {
    const raw = String(html || "").trim();
    if (!raw) return { text: "", imageUrls: [] };
    const r = htmlToStructuredAcademicText(raw, baseUrl);
    const text = latexDelimitersToDollar(
      String(r.markdown || "").replace(/\[IMAGE:[^\]]*\]/g, "\n")
    )
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return { text, imageUrls: Array.isArray(r.imageUrls) ? r.imageUrls : [] };
  }

  /**
   * Resolves bare image filenames (e.g. `AkgGpf5M....png`) to the exact absolute URLs the site
   * itself renders in its own <img> markup; falls back to the site's `/storage/` conventions.
   */
  function buildImageUrlResolver(rawHtml, baseUrl) {
    const byFile = new Map();
    const imgTags = String(rawHtml || "").match(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi) || [];
    for (const tag of imgTags) {
      const u = extractBestImageUrlFromTag(tag, baseUrl);
      if (!u) continue;
      const file = u.split("?")[0].split("/").pop();
      if (file && !byFile.has(file)) byFile.set(file, u);
    }

    return (rawValue) => {
      const s = String(rawValue || "").trim();
      if (!s) return null;
      if (/^https?:\/\//i.test(s)) return isSafePublicHttpUrl(s) ? s : null;
      const file = s.split("?")[0].split("/").pop();
      if (file && byFile.has(file)) return byFile.get(file);
      try {
        const origin = new URL(baseUrl).origin;
        const host = new URL(baseUrl).hostname;
        let abs;
        if (s.startsWith("/")) {
          abs = new URL(s, origin).toString();
        } else if (host.endsWith("myschool.ng")) {
          abs = `${origin}/storage/classroom/${s}`;
        } else {
          abs = `${origin}/storage/${s}`;
        }
        return isSafePublicHttpUrl(abs) ? abs : null;
      } catch (_) {
        return null;
      }
    };
  }

  /**
   * Converts a page of structured question records into JSON v2.0 questions + shared stimuli.
   * `refCounters` persists across pages so `group_order` keeps increasing for passages
   * that span several pages.
   */
  function convertNuxtItemsToV2(items, ctx) {
    const { baseUrl, resolveImage, defaultYear, defaultType, refCounters } = ctx;
    const questions = [];
    const stimuliMap = new Map();
    let imageCount = 0;

    for (const it of items) {
      const stem = fragmentHtmlToMarkdown(it.question, baseUrl);
      if (!stem.text) continue;

      const rawOptions = (Array.isArray(it.options) ? it.options : [])
        .slice()
        .sort((a, b) => String(a.tag || "").localeCompare(String(b.tag || "")));
      const options = rawOptions.map((o) => {
        const frag = fragmentHtmlToMarkdown(o.description, baseUrl);
        return frag.text || (frag.imageUrls[0] ? "[See image option]" : "\u2014");
      });

      let mediaUrl = null;
      if (it.image) mediaUrl = resolveImage(it.image);
      if (!mediaUrl && stem.imageUrls[0]) mediaUrl = stem.imageUrls[0];
      if (mediaUrl) imageCount += 1;

      const year =
        it.collection && it.collection.exam_year
          ? String(it.collection.exam_year)
          : defaultYear || null;

      const q = {
        question_number: questions.length + 1,
        year,
        type: options.length > 0 ? "MCQ" : defaultType || "Theory",
        topic: "",
        difficulty: "medium",
        question_text: stem.text,
        options,
        sub_questions: [],
        instruction: null,
        media_url: mediaUrl,
        media_alt: mediaUrl ? "Question diagram" : null,
        stimulus_ref: null,
        group_order: null,
        depends_on_questions: [],
        // ANSWER-KEY-FREE: never copy is_correct / explanations from third-party sites
        correct_answer: null,
        explanation: null,
        source_question_id: it.id !== undefined && it.id !== null ? String(it.id) : null,
      };

      const novelTitle =
        it.novel && typeof it.novel === "object"
          ? String(it.novel.title || it.novel.name || "").trim()
          : "";
      if (novelTitle) q.instruction = `Set text: ${novelTitle}`;

      const ref = it.ref && typeof it.ref === "object" ? it.ref : null;
      if (ref && String(ref.description || "").trim()) {
        const stimId = `ref_${ref.id !== undefined ? ref.id : it.ref_id}`;
        if (!stimuliMap.has(stimId)) {
          const passage = fragmentHtmlToMarkdown(ref.description, baseUrl);
          const paragraphs = passage.text.split(/\n{2,}/);
          let instruction = null;
          let content = passage.text;
          if (
            paragraphs.length > 1 &&
            paragraphs[0].length < 220 &&
            /^\s*(read|study|use|choose|complete|fill|answer|from the|in the)/i.test(paragraphs[0])
          ) {
            instruction = paragraphs[0].replace(/\*+/g, "").trim();
            content = paragraphs.slice(1).join("\n\n").trim();
          }
          const refMedia = passage.imageUrls[0] || null;
          const words = content.replace(/\s+/g, " ").split(" ").slice(0, 6).join(" ");
          stimuliMap.set(stimId, {
            id: stimId,
            stimulus_type: refMedia && content.length < 40 ? "diagram" : "passage",
            chain_mode: "shared_exhibit",
            title: words ? `${words}...` : "Shared Passage",
            instruction,
            content_markdown: content,
            media_url: refMedia,
            media_alt: refMedia ? "Shared exhibit" : null,
            assigned_questions: [],
          });
          if (refMedia) imageCount += 1;
        }
        q.stimulus_ref = stimId;
        const n = (refCounters.get(stimId) || 0) + 1;
        refCounters.set(stimId, n);
        q.group_order = n;
      }

      questions.push(q);
    }

    return { questions, stimuli: Array.from(stimuliMap.values()), imageCount };
  }

  return {
    fragmentHtmlToMarkdown,
    buildImageUrlResolver,
    convertNuxtItemsToV2,
  };
}

/**
 * Best-effort single LLM call that tags every topic-less question with a concise syllabus topic.
 * Failures are swallowed so extraction never breaks because of tagging.
 */
async function tagQuestionTopicsWithAI({ questions, examType, subject }) {
  const missing = questions.filter((q) => !String(q.topic || "").trim());
  if (missing.length === 0) return 0;
  try {
    const examCfg = await loadDomainAiConfig("exam_prep");
    const providerCfg = {
      providerId: examCfg.providerId,
      apiKey: examCfg.apiKey,
      apiBase: examCfg.apiBase,
      model: examCfg.model || "gemini-2.5-flash",
      temperature: 0.1,
      maxTokens: 2048,
      extraHeaders: examCfg.extraHeaders,
    };
    const batch = missing.slice(0, 100);
    const list = batch
      .map((q, i) => `${i + 1}. ${String(q.question_text || "").replace(/\s+/g, " ").slice(0, 200)}`)
      .join("\n");
    const reply = await callLLMGeneric(providerCfg, [
      { role: "system", content: "Return strictly valid JSON only." },
      {
        role: "user",
        content: `Tag each ${examType} ${subject} exam question below with ONE concise syllabus topic (2-4 words, e.g. "Surds", "Differentiation", "Projectile Motion").\nReturn exactly: {"topics": ["topic for 1", "topic for 2", ...]} with ${batch.length} entries in the same order.\n\n${list}`,
      },
    ]);
    const parsed = tryParseJsonFromText(reply);
    const topics = Array.isArray(parsed && parsed.topics) ? parsed.topics : [];
    let tagged = 0;
    batch.forEach((q, i) => {
      const t = topics[i];
      if (typeof t === "string" && t.trim()) {
        q.topic = t.trim().slice(0, 80);
        tagged += 1;
      }
    });
    return tagged;
  } catch (err) {
    console.warn("[harvest] topic tagging skipped:", err.message);
    return 0;
  }
}

module.exports = {
  latexDelimitersToDollar,
  buildNextPaginatedUrl,
  createNuxtQuestionConverter,
  tagQuestionTopicsWithAI,
};
