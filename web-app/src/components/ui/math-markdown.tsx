"use client";

import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/utils";

/**
 * Normalizes LaTeX delimiters commonly returned by OpenAI/Gemini (`\[...\]` and `\(...\)`)
 * into `$$...$$` and `$...$` understood by remark-math + rehype-katex.
 */
function normalizeMathDelimiters(text: string): string {
  return text
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, inner) => `$$${inner}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, inner) => `$${inner}$`);
}

/**
 * Strictly sanitizes AI-generated inline SVG diagrams before rendering.
 */
function sanitizeInlineSvg(raw: string): string | null {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];

  // Strip dangerous elements & event handlers
  svg = svg
    .replace(/<(script|foreignObject|iframe|object|embed|link|meta)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|foreignObject|iframe|object|embed|link|meta)[^>]*\/?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"https?:[^"]*"|'https?:[^']*')/gi, "");

  if (!svg.toLowerCase().startsWith("<svg") || !svg.toLowerCase().endsWith("</svg>")) {
    return null;
  }
  return svg;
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
        <span className="rounded-md bg-brand/10 px-2 py-0.5 text-[10px] font-bold uppercase text-brand">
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
        "[&_h1]:font-heading [&_h1]:text-lg [&_h1]:font-extrabold [&_h1]:mt-4 [&_h1]:mb-2",
        "[&_h2]:font-heading [&_h2]:text-base [&_h2]:font-bold [&_h2]:mt-3 [&_h2]:mb-1.5",
        "[&_h3]:font-heading [&_h3]:text-sm [&_h3]:font-bold [&_h3]:mt-2.5 [&_h3]:mb-1",
        "[&_blockquote]:border-l-2 [&_blockquote]:border-brand [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-muted-foreground",
        "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-xs [&_code]:font-mono",
        "[&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:bg-muted/60 [&_pre]:p-3",
        "[&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:bg-muted/60 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_td]:border [&_td]:px-2.5 [&_td]:py-1.5",
        className
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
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
              const safeSvg = sanitizeInlineSvg(rawText);
              if (safeSvg) {
                return (
                  <div className="my-3 overflow-hidden rounded-xl border border-brand/25 bg-card/80 p-3 not-prose">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-brand">
                        Visual Illustration
                      </span>
                    </div>
                    <div
                      className="flex justify-center text-foreground [&_svg]:h-auto [&_svg]:max-h-[280px] [&_svg]:w-full [&_svg]:max-w-[480px]"
                      dangerouslySetInnerHTML={{ __html: safeSvg }}
                    />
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
