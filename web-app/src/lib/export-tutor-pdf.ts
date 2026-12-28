"use client";

type KatexModule = typeof import("katex");

export interface TutorPdfDiagram {
  imageUrl?: string | null;
  visualTitle?: string | null;
  visualAttribution?: string | null;
  visualPlacement?: { afterBlockIndex?: number } | null;
  suggestedVisualTitle?: string | null;
}

export interface TutorPdfMessage {
  sender: "user" | "assistant";
  content: string;
  label?: string;
  imageUrl?: string | null;
  visualTitle?: string | null;
  visualAttribution?: string | null;
  visualPlacement?: { afterBlockIndex?: number } | null;
  suggestedVisualTitle?: string | null;
  diagrams?: TutorPdfDiagram[];
}

export interface TutorPdfExportOptions {
  title: string;
  subject: string;
  level?: string;
  moduleTitle?: string;
  subtitle?: string;
  subtopics?: string[];
  objectives?: string[];
  learningSteps?: string[];
  examFocusNotes?: string | null;
  messages: TutorPdfMessage[];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeSvgToDataUrl(raw: string): string | null {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];
  let prev = "";
  let iter = 0;
  while (svg !== prev && iter < 5) {
    prev = svg;
    iter += 1;
    svg = svg
      .replace(
        /<(script|foreignObject|iframe|object|embed|link|meta|style|animate|animateTransform|set)[\s\S]*?<\/\1>/gi,
        ""
      )
      .replace(
        /<(script|foreignObject|iframe|object|embed|link|meta|style|animate|animateTransform|set|use)[^>]*\/?>/gi,
        ""
      )
      .replace(/(?:^|[\s/])on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, " ")
      .replace(/javascript\s*:|vbscript\s*:|data\s*:\s*(?:text\/html|image\/svg)/gi, "")
      .replace(/(?:^|[\s/])(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, " ");
  }
  if (!svg.toLowerCase().startsWith("<svg") || !svg.toLowerCase().endsWith("</svg>")) {
    return null;
  }
  if (!/\bxmlns\s*=/i.test(svg)) {
    svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function renderLatexExpr(katexMod: KatexModule | null, expr: string, displayMode: boolean): string {
  if (!katexMod) return `<code>${escapeHtml(expr)}</code>`;
  try {
    return katexMod.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return `<code>${escapeHtml(expr)}</code>`;
  }
}

function formatInlineMarkdown(katexMod: KatexModule | null, text: string): string {
  // Extract inline math ($...$) before escaping HTML so KaTeX renders cleanly
  const mathTokens: string[] = [];
  const withPlaceholders = text.replace(/\$([^$\n]+?)\$/g, (_, expr: string) => {
    const idx = mathTokens.length;
    mathTokens.push(renderLatexExpr(katexMod, expr, false));
    return `@@MATH_INLINE_${idx}@@`;
  });

  let html = escapeHtml(withPlaceholders)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");

  html = html.replace(/@@MATH_INLINE_(\d+)@@/g, (_, idxStr: string) => {
    return mathTokens[Number(idxStr)] || "";
  });
  return html;
}

function markdownToPrintableHtml(katexMod: KatexModule | null, rawMd: string): string {
  const cleaned = String(rawMd || "")
    .replace(/<!--AKEKO_CHECK:[\s\S]*?-->/g, "")
    .replace(/\r\n/g, "\n")
    .trim();

  // Extract fenced blocks (code / diagram / chart) and display math ($$...$$)
  const blocks: string[] = [];
  let working = cleaned.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang: string, body: string) => {
    const idx = blocks.length;
    const lc = (lang || "").toLowerCase();
    if ((lc === "diagram" || lc === "svg") && body.trim().startsWith("<svg")) {
      const safeUrl = sanitizeSvgToDataUrl(body.trim());
      blocks.push(
        safeUrl
          ? `<div class="diagram-box"><img src="${safeUrl}" alt="Visual diagram" style="max-width:100%;height:auto;" /></div>`
          : `<pre class="code-block"><code>${escapeHtml(body.trim())}</code></pre>`
      );
    } else {
      blocks.push(`<pre class="code-block"><code>${escapeHtml(body.trim())}</code></pre>`);
    }
    return `\n@@BLOCK_${idx}@@\n`;
  });

  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr: string) => {
    const idx = blocks.length;
    blocks.push(`<div class="math-block">${renderLatexExpr(katexMod, expr, true)}</div>`);
    return `\n@@BLOCK_${idx}@@\n`;
  });

  const lines = working.split("\n");
  const out: string[] = [];
  let inUl = false;
  let inOl = false;
  let tableRows: string[][] = [];

  const closeLists = () => {
    if (inUl) {
      out.push("</ul>");
      inUl = false;
    }
    if (inOl) {
      out.push("</ol>");
      inOl = false;
    }
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const header = tableRows[0];
    const bodyRows = tableRows.slice(1);
    out.push('<table class="md-table"><thead><tr>');
    for (const cell of header) {
      out.push(`<th>${formatInlineMarkdown(katexMod, cell)}</th>`);
    }
    out.push("</tr></thead><tbody>");
    for (const row of bodyRows) {
      out.push("<tr>");
      for (const cell of row) {
        out.push(`<td>${formatInlineMarkdown(katexMod, cell)}</td>`);
      }
      out.push("</tr>");
    }
    out.push("</tbody></table>");
    tableRows = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (/^@@BLOCK_(\d+)@@$/.test(line)) {
      closeLists();
      flushTable();
      const idx = Number(line.match(/^@@BLOCK_(\d+)@@$/)?.[1] || 0);
      out.push(blocks[idx] || "");
      continue;
    }

    // Markdown table rows
    if (line.startsWith("|") && line.endsWith("|")) {
      closeLists();
      const cells = line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      // Skip separator row like |---|---|
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) {
        continue;
      }
      tableRows.push(cells);
      continue;
    } else if (tableRows.length > 0) {
      flushTable();
    }

    if (!line) {
      closeLists();
      continue;
    }

    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      const level = Math.min(4, Math.max(2, hMatch[1].length + 1));
      out.push(`<h${level}>${formatInlineMarkdown(katexMod, hMatch[2])}</h${level}>`);
      continue;
    }

    const ulMatch = line.match(/^[-•*]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) {
        out.push("</ol>");
        inOl = false;
      }
      if (!inUl) {
        out.push("<ul>");
        inUl = true;
      }
      out.push(`<li>${formatInlineMarkdown(katexMod, ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        out.push("</ul>");
        inUl = false;
      }
      if (!inOl) {
        out.push("<ol>");
        inOl = true;
      }
      out.push(`<li>${formatInlineMarkdown(katexMod, olMatch[1])}</li>`);
      continue;
    }

    if (line.startsWith(">")) {
      closeLists();
      out.push(`<blockquote>${formatInlineMarkdown(katexMod, line.replace(/^>\s*/, ""))}</blockquote>`);
      continue;
    }

    closeLists();
    out.push(`<p>${formatInlineMarkdown(katexMod, line)}</p>`);
  }

  closeLists();
  flushTable();
  return out.join("\n");
}

function collectKatexStylesheets(): string {
  if (typeof document === "undefined") return "";
  const links: string[] = [];
  document.querySelectorAll('link[rel="stylesheet"], style').forEach((el) => {
    const href = el.getAttribute("href") || "";
    const text = el.textContent || "";
    if (href.includes("katex") || text.includes(".katex")) {
      links.push(el.outerHTML);
    }
  });
  return links.join("\n");
}

/**
 * Renders a complete, print-grade A4 PDF study sheet of an AI Tutor session
 * (with KaTeX math, Markdown tables, sub-concepts, objectives, and Q&A turns)
 * and opens the browser's Save-as-PDF / Print dialog.
 */
export async function exportTutorSessionToPdf(options: TutorPdfExportOptions): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  let katexMod: KatexModule | null = null;
  try {
    const imported = await import("katex");
    katexMod = (imported.default || imported) as KatexModule;
  } catch {
    katexMod = null;
  }

  const dateLabel = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const subtopicsHtml =
    options.subtopics && options.subtopics.length > 0
      ? `<div class="meta-block">
          <div class="meta-label">Key Concepts Covered</div>
          <div class="pill-row">${options.subtopics
            .map((s) => `<span class="pill">${escapeHtml(s)}</span>`)
            .join("")}</div>
        </div>`
      : "";

  const objectivesHtml =
    options.objectives && options.objectives.length > 0
      ? `<div class="meta-block">
          <div class="meta-label">Exam &amp; Learning Objectives</div>
          <ul class="compact-list">${options.objectives
            .map((o) => `<li>${escapeHtml(o)}</li>`)
            .join("")}</ul>
        </div>`
      : "";

  const examFocusHtml = options.examFocusNotes
    ? `<div class="exam-focus"><strong>Exam Focus:</strong> ${escapeHtml(options.examFocusNotes)}</div>`
    : "";

function parsePrintableBlocks(rawMd: string): string[] {
  const lines = String(rawMd || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let buf: string[] = [];
  let inFence = false;
  const flush = () => {
    const joined = buf.join("\n").trim();
    if (joined) blocks.push(joined);
    buf = [];
  };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      buf.push(line);
      continue;
    }
    if (!inFence && line.trim() === "") {
      flush();
    } else {
      buf.push(line);
    }
  }
  flush();
  return blocks;
}

function renderSingleDiagramHtml(d: TutorPdfDiagram): string {
  if (d.imageUrl) {
    const caption = d.visualTitle || d.suggestedVisualTitle || "Textbook Diagram";
    return `<figure class="diagram-box">
      <img src="${escapeHtml(d.imageUrl)}" alt="${escapeHtml(caption)}" />
      <figcaption>Figure: ${escapeHtml(caption)}${
        d.visualAttribution ? ` — ${escapeHtml(d.visualAttribution)}` : ""
      }</figcaption>
    </figure>`;
  }
  if (d.suggestedVisualTitle) {
    return `<div class="diagram-note">Diagram available in Akeko+ AI Tutor: <strong>${escapeHtml(
      d.suggestedVisualTitle
    )}</strong></div>`;
  }
  return "";
}

function renderAssistantMessageHtml(katexMod: KatexModule | null, m: TutorPdfMessage): string {
  const diagramList: TutorPdfDiagram[] =
    Array.isArray(m.diagrams) && m.diagrams.length > 0
      ? m.diagrams
      : m.imageUrl || m.suggestedVisualTitle
        ? [
            {
              imageUrl: m.imageUrl,
              visualTitle: m.visualTitle,
              visualAttribution: m.visualAttribution,
              visualPlacement: m.visualPlacement,
              suggestedVisualTitle: m.suggestedVisualTitle,
            },
          ]
        : [];

  if (diagramList.length === 0) {
    return markdownToPrintableHtml(katexMod, m.content);
  }

  const blocks = parsePrintableBlocks(m.content);
  if (blocks.length === 0) {
    return diagramList.map(renderSingleDiagramHtml).join("\n");
  }

  const trapIdx = blocks.findIndex((b) =>
    /(?:^|\n)\s*(?:#{1,4}\s*)?(?:\*\*)?(?:common\s+exam\s+traps|exam\s+traps|closing\s+note)\b/i.test(
      b
    )
  );
  const defaultAnchor = trapIdx > 0 ? trapIdx - 1 : blocks.length - 1;

  const byBlock = new Map<number, TutorPdfDiagram[]>();
  for (const d of diagramList) {
    const rawIdx = d.visualPlacement?.afterBlockIndex;
    const anchor =
      typeof rawIdx === "number" && rawIdx >= 0
        ? Math.min(rawIdx, blocks.length - 1)
        : defaultAnchor;
    const arr = byBlock.get(anchor) || [];
    arr.push(d);
    byBlock.set(anchor, arr);
  }

  const parts: string[] = [];
  let buf: string[] = [];
  const flushBuf = () => {
    if (buf.length > 0) {
      parts.push(markdownToPrintableHtml(katexMod, buf.join("\n\n")));
      buf = [];
    }
  };

  blocks.forEach((blk, idx) => {
    buf.push(blk);
    const attached = byBlock.get(idx);
    if (attached && attached.length > 0) {
      flushBuf();
      attached.forEach((d) => {
        const html = renderSingleDiagramHtml(d);
        if (html) parts.push(html);
      });
    }
  });
  flushBuf();
  return parts.join("\n");
}

  const messagesHtml = options.messages
    .map((m) => {
      if (m.sender === "user") {
        return `<div class="turn turn-user">
          <div class="turn-role">Student Prompt</div>
          <div class="turn-body">${formatInlineMarkdown(katexMod, m.content)}</div>
        </div>`;
      }
      return `<div class="turn turn-assistant">
        <div class="turn-role">${escapeHtml(m.label || "Akeko+ AI Tutor")}</div>
        <div class="turn-body">${renderAssistantMessageHtml(katexMod, m)}</div>
      </div>`;
    })
    .join("\n");

  const katexStyles = collectKatexStylesheets();

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.subject)} — ${escapeHtml(options.title)} | Akeko+ Study Notes</title>
  ${katexStyles}
  <style>
    @page { size: A4; margin: 16mm 15mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      line-height: 1.58;
      font-size: 11pt;
      margin: 0;
      padding: 0;
    }
    .doc-header {
      border-bottom: 2px solid #0a6bb5;
      padding-bottom: 12px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .brand {
      font-size: 10pt;
      font-weight: 800;
      color: #0a6bb5;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    h1 {
      font-size: 18pt;
      margin: 0;
      color: #0b1524;
      line-height: 1.25;
    }
    .subtitle {
      font-size: 9.5pt;
      color: #475569;
      margin-top: 4px;
    }
    .meta-date {
      font-size: 9pt;
      color: #64748b;
      white-space: nowrap;
    }
    .summary-card {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 12px 14px;
      margin-bottom: 18px;
      break-inside: avoid;
    }
    .meta-block { margin-bottom: 8px; }
    .meta-block:last-child { margin-bottom: 0; }
    .meta-label {
      font-size: 8.5pt;
      font-weight: 700;
      text-transform: uppercase;
      color: #0a6bb5;
      margin-bottom: 4px;
    }
    .pill-row { display: flex; flex-wrap: wrap; gap: 5px; }
    .pill {
      display: inline-block;
      background: #e0f2fe;
      color: #075985;
      border: 1px solid #bae6fd;
      border-radius: 4px;
      padding: 2px 7px;
      font-size: 8.5pt;
      font-weight: 600;
    }
    .compact-list { margin: 2px 0 0 18px; padding: 0; font-size: 9.5pt; color: #334155; }
    .compact-list li { margin-bottom: 2px; }
    .exam-focus {
      margin-top: 8px;
      padding: 7px 10px;
      background: #fffbeb;
      border-left: 3px solid #d97706;
      font-size: 9.5pt;
      color: #78350f;
    }
    .turn {
      margin-bottom: 16px;
      page-break-inside: auto;
    }
    .turn-user {
      background: #eff6ff;
      border-left: 3px solid #0a6bb5;
      border-radius: 6px;
      padding: 8px 12px;
      break-inside: avoid;
    }
    .turn-assistant {
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 14px;
    }
    .turn-role {
      font-size: 8.5pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      color: #0a6bb5;
      margin-bottom: 5px;
    }
    .turn-body h2, .turn-body h3, .turn-body h4 {
      color: #0b1524;
      margin: 12px 0 5px;
      break-after: avoid;
    }
    .turn-body h2 { font-size: 13pt; }
    .turn-body h3 { font-size: 11.5pt; }
    .turn-body h4 { font-size: 10.5pt; }
    .turn-body p { margin: 0 0 7px; }
    .turn-body ul, .turn-body ol { margin: 4px 0 8px 20px; padding: 0; }
    .turn-body li { margin-bottom: 3px; }
    .turn-body blockquote {
      margin: 8px 0;
      padding: 6px 10px;
      background: #f8fafc;
      border-left: 3px solid #64748b;
      color: #334155;
    }
    .code-block {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9pt;
      white-space: pre-wrap;
      overflow-wrap: break-word;
      break-inside: avoid;
    }
    .math-block {
      margin: 8px 0;
      text-align: center;
      overflow-x: auto;
      break-inside: avoid;
    }
    .diagram-box {
      margin: 12px 0;
      padding: 8px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #ffffff;
      text-align: center;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .diagram-box img {
      max-width: 100%;
      max-height: 115mm;
      width: auto;
      height: auto;
      object-fit: contain;
      display: block;
      margin: 0 auto;
    }
    .diagram-box figcaption {
      margin-top: 6px;
      font-size: 8.5pt;
      color: #475569;
      font-style: italic;
    }
    .diagram-box svg { max-width: 100%; height: auto; }
    .diagram-note {
      margin: 8px 0;
      padding: 6px 10px;
      border: 1px dashed #94a3b8;
      border-radius: 6px;
      background: #f8fafc;
      font-size: 9pt;
      color: #475569;
      font-style: italic;
    }
    .md-table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
      font-size: 9.5pt;
      break-inside: avoid;
    }
    .md-table th, .md-table td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
    }
    .md-table th {
      background: #f1f5f9;
      font-weight: 700;
      color: #0f172a;
    }
    .doc-footer {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      font-size: 8.5pt;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="doc-header">
    <div>
      <div class="brand">Akeko+ AI Tutor Study Notes</div>
      <h1>${escapeHtml(options.title)}</h1>
      <div class="subtitle">
        ${escapeHtml(options.subject)}${options.moduleTitle ? ` · ${escapeHtml(options.moduleTitle)}` : ""}${options.level ? ` · ${escapeHtml(options.level)}` : ""}${options.subtitle ? ` · ${escapeHtml(options.subtitle)}` : ""}
      </div>
    </div>
    <div class="meta-date">Exported ${escapeHtml(dateLabel)}</div>
  </div>
  ${subtopicsHtml || objectivesHtml || examFocusHtml ? `<div class="summary-card">${subtopicsHtml}${objectivesHtml}${examFocusHtml}</div>` : ""}
  <div class="transcript">
    ${messagesHtml || "<p>No tutor session messages recorded yet.</p>"}
  </div>
  <div class="doc-footer">
    <span>Generated with Akeko+ Adaptive AI Tutor</span>
    <span>${escapeHtml(options.subject)} — ${escapeHtml(options.title)}</span>
  </div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  };

  // Wait for every embedded textbook diagram <img> to finish loading before printing
  const imgs = Array.from(doc.images || []);
  if (imgs.length === 0) {
    setTimeout(triggerPrint, 250);
  } else {
    const imgPromises = imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          img.addEventListener("load", () => resolve(), { once: true });
          img.addEventListener("error", () => resolve(), { once: true });
        })
    );
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 6000));
    void Promise.race([Promise.all(imgPromises), timeout]).then(() => {
      setTimeout(triggerPrint, 180);
    });
  }
}
