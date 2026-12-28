"use client";

import { useCallback, useEffect, useState } from "react";
import { Award, Flame, Loader2, Printer, RefreshCw, TrendingUp, Trophy } from "lucide-react";
import {
  callGetSchoolHonorRoll,
  type SchoolHonorRollEntry,
  type SchoolHonorRollResponse,
} from "@/services/gamification-web-service";

interface SchoolHonorRollPanelProps {
  institutionId: string;
  institutionName: string;
}

export function SchoolHonorRollPanel({
  institutionId,
  institutionName,
}: SchoolHonorRollPanelProps) {
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"improved" | "xp">("improved");
  const [data, setData] = useState<SchoolHonorRollResponse | null>(null);

  const loadHonorRoll = useCallback(async () => {
    if (!institutionId) return;
    setLoading(true);
    try {
      const res = await callGetSchoolHonorRoll({ institutionId });
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [institutionId]);

  useEffect(() => {
    void loadHonorRoll();
  }, [loadHonorRoll]);

  const escapeHtml = (value: unknown): string =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const printHonorCertificate = (student: SchoolHonorRollEntry, awardLabel: string) => {
    const win = window.open("", "_blank", "width=840,height=620");
    if (!win) return;
    win.opener = null;
    const today = new Date().toLocaleDateString("en-NG", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    win.document.write(`
      <html>
        <head>
          <title>Weekly Honor Roll Certificate — ${escapeHtml(student.fullName)}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 48px; background: #f8fafc; color: #0f172a; }
            .cert { max-width: 720px; margin: 0 auto; background: white; border: 4px double #1d4ed8; border-radius: 18px; padding: 48px; text-align: center; }
            .school { font-size: 13px; letter-spacing: 0.12em; text-transform: uppercase; color: #1d4ed8; font-weight: 800; }
            h1 { font-size: 30px; margin: 16px 0 8px; }
            .award { display: inline-block; margin-top: 8px; padding: 6px 16px; border-radius: 999px; background: #fef3c7; color: #b45309; font-weight: 700; font-size: 13px; }
            .student { font-size: 34px; font-weight: 800; margin: 22px 0 8px; color: #0f172a; }
            .stats { display: flex; justify-content: center; gap: 24px; margin-top: 24px; font-size: 14px; color: #334155; }
            .footer { margin-top: 40px; border-top: 1px solid #e2e8f0; padding-top: 16px; font-size: 12px; color: #64748b; }
          </style>
        </head>
        <body>
          <div class="cert">
            <div class="school">${escapeHtml(institutionName)}</div>
            <h1>Weekly Academic Honor Roll</h1>
            <div class="award">${escapeHtml(awardLabel)}</div>
            <div class="student">${escapeHtml(student.fullName)}</div>
            <p>${escapeHtml(student.className)}</p>
            <div class="stats">
              <div><strong>${escapeHtml(student.weeklyXp)}</strong> Weekly XP</div>
              <div><strong>${escapeHtml(student.streak)}d</strong> Study Streak</div>
              <div><strong>+${escapeHtml(student.weaknessGainPoints)}%</strong> Weakness Gain</div>
              <div><strong>${escapeHtml(student.masteredTopics)}</strong> Mastered Topics</div>
            </div>
            <div class="footer">Issued ${escapeHtml(today)} · Week ${escapeHtml(data?.weekKey || "")} · Powered by Akeko+</div>
          </div>
        </body>
      </html>
    `);
    win.document.close();
    window.setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        // ignore print dialog interruption
      }
    }, 150);
  };

  const rows = tab === "improved" ? data?.mostImproved || [] : data?.topXp || [];

  return (
    <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-500" />
          <div>
            <h2 className="text-sm font-bold text-foreground">
              Weekly Honor Roll &amp; Most-Improved Learners
            </h2>
            <p className="text-xs text-muted-foreground">
              Celebrates weakness turnaround and weekly consistency ({data?.weekKey || "Current Week"})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-background p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab("improved")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 transition ${
                tab === "improved" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" /> Most Improved
            </button>
            <button
              type="button"
              onClick={() => setTab("xp")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 transition ${
                tab === "xp" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              <Award className="h-3.5 w-3.5" /> Top Weekly XP
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadHonorRoll()}
            className="rounded-xl border border-border p-2 text-muted-foreground hover:bg-muted"
            title="Refresh Honor Roll"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background p-6 text-center text-xs text-muted-foreground">
          Honor roll rankings will populate automatically as enrolled students earn Mastery XP and
          improve weak topics.
        </div>
      ) : (
        <div className="space-y-2">
          {rows.slice(0, 6).map((st, idx) => (
            <div
              key={st.uid}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    idx < 3
                      ? "bg-amber-500/20 text-amber-600 dark:text-amber-300"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  #{idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">{st.fullName}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {st.className} · +{st.weaknessGainPoints}% weakness gain · {st.masteredTopics}{" "}
                    mastered
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Flame className="h-3.5 w-3.5 text-orange-500" /> {st.streak}d
                </span>
                <span className="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                  {st.weeklyXp} XP
                </span>
                <button
                  type="button"
                  onClick={() =>
                    printHonorCertificate(
                      st,
                      tab === "improved" ? "Most Improved Scholar" : "Top Weekly XP Scholar"
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <Printer className="h-3.5 w-3.5" /> Certificate
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
