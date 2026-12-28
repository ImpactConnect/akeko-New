"use client";

import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/utils";

/**
 * Escapes literal currency dollar signs (e.g. "$200 on groceries, $150 on utilities")
 * so remark-math does not misparse prose between two currency amounts as inline LaTeX
 * (which otherwise strips spaces and italicizes text into `200ongroceries,`), while
 * preserving genuine KaTeX inline (`$2x + 5 = 11$`, `$\frac{1}{2}$`) and display (`$$...$$`) math.
 */
export function escapeCurrencyDollars(text: string): string {
  if (!text || !text.includes("$")) return text;

  const placeholders: string[] = [];
  const stash = (match: string) => {
    const token = `__AKEKO_MATH_STASH_${placeholders.length}__`;
    placeholders.push(match);
    return token;
  };

  // Preserve fenced code blocks, inline code spans, and $$...$$ display math untouched
  let out = text
    .replace(/```[\s\S]*?```/g, stash)
    .replace(/`[^`\n]+`/g, stash)
    .replace(/\$\$[\s\S]*?\$\$/g, stash);

  // Escape unescaped $ immediately followed by a digit unless it opens a genuine inline math expression
  out = out.replace(/(?<!\\)\$(?=\d)/g, (_match, offset: number, fullStr: string) => {
    const restOfLine = fullStr.slice(offset + 1).split("\n")[0];
    const closeIdx = restOfLine.search(/(?<!\\)\$/);
    if (closeIdx > 0) {
      const candidate = restOfLine.slice(0, closeIdx);
      const hasTrailingSpace = /\s$/.test(candidate);
      const hasProseWords = /\b[a-zA-Z]{3,}\s+[a-zA-Z]{2,}\b/.test(candidate);
      const hasCurrencyFollow =
        /^\d[\d,]*(?:\.\d+)?\s*(?:on|for|in|to|of|per|from|and|or|,|\+|\-|\*|\/|=)\s*$/i.test(
          candidate
        );
      const hasMathSyntax = /(\\[a-zA-Z]+|[\^_{}]|\d\s*[a-zA-Z]\b)/.test(candidate);
      if (!hasTrailingSpace && !hasProseWords && !hasCurrencyFollow && hasMathSyntax) {
        return "$";
      }
    }
    return "\\$";
  });

  return out.replace(/__AKEKO_MATH_STASH_(\d+)__/g, (_, i) => placeholders[Number(i)] ?? "");
}

/**
 * Normalizes LaTeX delimiters commonly returned by OpenAI/Gemini (`\[...\]` and `\(...\)`)
 * into `$$...$$` and `$...$` understood by remark-math + rehype-katex, and protects
 * literal currency `$` values from being misparsed as inline LaTeX.
 */
function normalizeMathDelimiters(text: string): string {
  const normalized = text
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, inner) => `$$${inner}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, inner) => `$${inner}$`);
  return escapeCurrencyDollars(normalized);
}

/**
 * Strictly sanitizes AI-generated inline SVG diagrams before encoding as a non-executable data URI.
 */
function sanitizeInlineSvg(raw: string): string | null {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];

  // Iteratively strip dangerous elements and attributes until stable
  let prev = "";
  let iterations = 0;
  while (svg !== prev && iterations < 5) {
    prev = svg;
    iterations += 1;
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
  return svg;
}

function sanitizeSvgToDataUrl(raw: string): string | null {
  let svg = sanitizeInlineSvg(raw);
  if (!svg) return null;
  if (!/\bxmlns\s*=/i.test(svg)) {
    svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface ParsedChartData {
  type: "bar" | "line";
  title: string;
  xLabel?: string;
  yLabel?: string;
  data: Array<{ label: string; value: number }>;
}

function parseChartBlock(raw: string): ParsedChartData | null {
  try {
    const obj = JSON.parse(raw.trim()) as Record<string, unknown>;
    if (!Array.isArray(obj.data) || obj.data.length === 0) return null;
    const points = obj.data
      .map((item) => {
        const r = (item || {}) as Record<string, unknown>;
        const label = String(r.label ?? r.name ?? r.x ?? "").trim();
        const value = Number(r.value ?? r.y);
        return label && Number.isFinite(value) ? { label, value } : null;
      })
      .filter((p): p is { label: string; value: number } => Boolean(p))
      .slice(0, 12);

    if (points.length === 0) return null;
    return {
      type: String(obj.type || "bar").toLowerCase() === "line" ? "line" : "bar",
      title: String(obj.title || "Visual Data Chart").trim(),
      xLabel: obj.xLabel ? String(obj.xLabel).trim() : undefined,
      yLabel: obj.yLabel ? String(obj.yLabel).trim() : undefined,
      data: points,
    };
  } catch {
    return null;
  }
}

const CHART_COLORS = ["#38bdf8", "#a855f7", "#34d399", "#fbbf24", "#f472b6", "#60a5fa"];

function InlineChartCard({ chart }: { chart: ParsedChartData }) {
  const width = 460;
  const height = 240;
  const pad = { top: 24, right: 20, bottom: 44, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const values = chart.data.map((d) => d.value);
  const rawMax = Math.max(...values, 0);
  const rawMin = Math.min(...values, 0);
  const span = rawMax - rawMin || 1;
  const yMax = rawMax + span * 0.12;
  const yMin = rawMin < 0 ? rawMin - span * 0.1 : 0;
  const ySpan = yMax - yMin || 1;

  const toY = (v: number) => pad.top + plotH - ((v - yMin) / ySpan) * plotH;
  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + t * ySpan);

  const stepX = plotW / chart.data.length;
  const linePoints = chart.data
    .map((d, i) => `${pad.left + stepX * i + stepX / 2},${toY(d.value)}`)
    .join(" ");

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-brand/25 bg-card/80 p-3 not-prose">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-foreground">{chart.title}</span>
        <span className="rounded-md bg-brand-light px-2 py-0.5 text-xs font-semibold text-brand">
          {chart.type === "line" ? "Line Chart" : "Bar Chart"}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full max-w-[520px] text-foreground"
        role="img"
        aria-label={chart.title}
      >
        {/* Horizontal gridlines + Y ticks */}
        {gridTicks.map((tick, idx) => {
          const y = toY(tick);
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                y1={y}
                x2={width - pad.right}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.12}
                strokeDasharray="3 3"
              />
              <text
                x={pad.left - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize={10}
                fill="currentColor"
                fillOpacity={0.65}
              >
                {Number.isInteger(tick) ? tick : tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Axes */}
        <line
          x1={pad.left}
          y1={pad.top}
          x2={pad.left}
          y2={pad.top + plotH}
          stroke="currentColor"
          strokeOpacity={0.3}
        />
        <line
          x1={pad.left}
          y1={pad.top + plotH}
          x2={width - pad.right}
          y2={pad.top + plotH}
          stroke="currentColor"
          strokeOpacity={0.3}
        />

        {/* Bars or Line */}
        {chart.type === "bar" ? (
          chart.data.map((d, i) => {
            const barW = Math.min(40, stepX * 0.58);
            const x = pad.left + stepX * i + (stepX - barW) / 2;
            const yVal = toY(d.value);
            const yZero = toY(Math.max(0, yMin));
            const rectY = Math.min(yVal, yZero);
            const rectH = Math.max(2, Math.abs(yZero - yVal));
            const color = CHART_COLORS[i % CHART_COLORS.length];
            return (
              <g key={i}>
                <rect x={x} y={rectY} width={barW} height={rectH} rx={4} fill={color} fillOpacity={0.85} />
                <text
                  x={x + barW / 2}
                  y={rectY - 5}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill={color}
                >
                  {d.value}
                </text>
                <text
                  x={x + barW / 2}
                  y={pad.top + plotH + 16}
                  textAnchor="middle"
                  fontSize={10}
                  fill="currentColor"
                  fillOpacity={0.78}
                >
                  {d.label.length > 10 ? `${d.label.slice(0, 9)}…` : d.label}
                </text>
              </g>
            );
          })
        ) : (
          <>
            <polyline
              fill="none"
              stroke="#38bdf8"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={linePoints}
            />
            {chart.data.map((d, i) => {
              const cx = pad.left + stepX * i + stepX / 2;
              const cy = toY(d.value);
              return (
                <g key={i}>
                  <circle cx={cx} cy={cy} r={4} fill="#38bdf8" stroke="#0f172a" strokeWidth={1.5} />
                  <text
                    x={cx}
                    y={cy - 8}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fill="#38bdf8"
                  >
                    {d.value}
                  </text>
                  <text
                    x={cx}
                    y={pad.top + plotH + 16}
                    textAnchor="middle"
                    fontSize={10}
                    fill="currentColor"
                    fillOpacity={0.78}
                  >
                    {d.label.length > 10 ? `${d.label.slice(0, 9)}…` : d.label}
                  </text>
                </g>
              );
            })}
          </>
        )}

        {chart.xLabel && (
          <text
            x={pad.left + plotW / 2}
            y={height - 6}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            fill="currentColor"
            fillOpacity={0.6}
          >
            {chart.xLabel}
          </text>
        )}
      </svg>
    </div>
  );
}

export function MathMarkdown({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  const normalized = normalizeMathDelimiters(content || "");

  return (
    <div
      className={cn(
        "prose prose-sm max-w-none dark:prose-invert",
        "[&_p]:my-2 [&_p]:leading-relaxed",
        "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5",
        "[&_li]:my-1",
        "[&_h1]:font-heading [&_h1]:text-lg [&_h1]:font-extrabold [&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:text-foreground",
        "[&_h2]:font-heading [&_h2]:text-base [&_h2]:font-bold [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-foreground",
        "[&_h3]:font-heading [&_h3]:text-sm [&_h3]:font-bold [&_h3]:mt-3.5 [&_h3]:mb-1.5 [&_h3]:text-foreground",
        "[&_h4]:font-heading [&_h4]:text-xs [&_h4]:font-bold [&_h4]:uppercase [&_h4]:tracking-wide [&_h4]:mt-3 [&_h4]:mb-1 [&_h4]:text-muted-foreground",
        "[&_blockquote]:my-3 [&_blockquote]:rounded-lg [&_blockquote]:border-l-2 [&_blockquote]:border-brand [&_blockquote]:bg-muted [&_blockquote]:px-4 [&_blockquote]:py-2.5 [&_blockquote]:text-foreground",
        "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-xs [&_code]:font-mono",
        "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-border [&_pre]:bg-muted/70 [&_pre]:p-3.5",
        "[&_table]:w-full [&_table]:border-collapse [&_table]:text-xs [&_th]:border-b [&_th]:border-border [&_th]:bg-muted/70 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold [&_th]:text-foreground [&_td]:border-b [&_td]:border-border/70 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top",
        className
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          table({ children }) {
            return (
              <div className="my-3 overflow-x-auto rounded-xl border border-border bg-card/60 not-prose">
                <table className="w-full border-collapse text-left text-xs">{children}</table>
              </div>
            );
          },
          pre({ children }) {
            const childObj = children as { props?: { className?: string } } | null;
            const lang = childObj?.props?.className || "";
            if (
              lang.includes("language-diagram") ||
              lang.includes("language-svg") ||
              lang.includes("language-chart")
            ) {
              return <>{children}</>;
            }
            return <pre>{children}</pre>;
          },
          code({ className: codeClassName, children, ...rest }) {
            const lang = String(codeClassName || "").toLowerCase();
            const rawText = String(children ?? "").replace(/\n$/, "");

            if (lang.includes("language-diagram") || lang.includes("language-svg")) {
              const safeSvgUrl = sanitizeSvgToDataUrl(rawText);
              if (safeSvgUrl) {
                return (
                  <div className="my-3 overflow-hidden rounded-xl border border-brand/25 bg-card/80 p-3 not-prose">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-brand">
                        Visual Illustration
                      </span>
                    </div>
                    <div className="flex justify-center rounded-lg bg-white/95 p-2 dark:bg-slate-900/60">
                      <img
                        src={safeSvgUrl}
                        alt="Visual illustration"
                        className="h-auto max-h-[280px] w-full max-w-[480px] object-contain"
                      />
                    </div>
                  </div>
                );
              }
            }

            if (lang.includes("language-chart")) {
              const parsed = parseChartBlock(rawText);
              if (parsed) {
                return <InlineChartCard chart={parsed} />;
              }
            }

            return (
              <code className={codeClassName} {...rest}>
                {children as ReactNode}
              </code>
            );
          },
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
