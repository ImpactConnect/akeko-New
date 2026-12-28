"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, MapPin, Calendar, ExternalLink, Bookmark, Check, Banknote } from "lucide-react";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import type { OpportunityItem } from "@/types/models";
import { formatDeadline } from "@/lib/utils";
import { useAuth } from "@/components/providers/app-providers";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  normalizeEducationLevel,
  scoreOpportunityForUser,
} from "@/config/experience-tracks";

export function OpportunitiesDirectoryClient({
  initialItems,
}: {
  initialItems: OpportunityItem[];
}) {
  const { firebaseUser, profile } = useAuth();
  const [query, setQuery] = useState("");
  const [fundingFilter, setFundingFilter] = useState("All");
  const [forYouOnly, setForYouOnly] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});

  const fundingTypes = useMemo(() => {
    const set = new Set<string>(["All"]);
    initialItems.forEach((item) => {
      const f = item.fundType || item.fundingType;
      if (f) set.add(f);
    });
    return Array.from(set);
  }, [initialItems]);

  const hasStudentTrack = Boolean(profile?.role === "student" && profile?.educationLevel);

  const filtered = useMemo(() => {
    const scored = initialItems
      .filter((item) => {
        const q = query.trim().toLowerCase();
        const fieldsText = (item.field || item.fieldOfStudy || []).join(" ").toLowerCase();
        const matchesQuery =
          !q ||
          item.title.toLowerCase().includes(q) ||
          (item.organization || "").toLowerCase().includes(q) ||
          (item.country || "").toLowerCase().includes(q) ||
          fieldsText.includes(q) ||
          item.description.toLowerCase().includes(q);
        const itemFund = item.fundType || item.fundingType || "";
        const matchesFunding = fundingFilter === "All" || itemFund === fundingFilter;
        return matchesQuery && matchesFunding;
      })
      .map((item) => ({
        item,
        score: hasStudentTrack ? scoreOpportunityForUser(item, profile) : 0,
      }))
      .filter(({ score }) => (!forYouOnly ? true : score >= 3));

    if (hasStudentTrack) {
      scored.sort((a, b) => b.score - a.score);
    }
    return scored;
  }, [initialItems, query, fundingFilter, forYouOnly, hasStudentTrack, profile]);

  const handleSave = async (item: OpportunityItem) => {
    if (!firebaseUser) {
      window.location.href = "/sign-in";
      return;
    }
    const db = getFirebaseDb();
    await setDoc(
      doc(db, "users", firebaseUser.uid, "saved_opportunities", item.id),
      {
        opportunityId: item.id,
        savedAt: serverTimestamp(),
        title: item.title,
        organization: item.organization || item.institution || "",
        deadline: item.deadline || null,
        applicationLink: item.applicationLink || "",
        thumbnailUrl: item.thumbnailUrl || null,
      },
      { merge: true }
    );
    setSavedIds((prev) => ({ ...prev, [item.id]: true }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by scholarship name, country, organization, or field..."
            className="w-full rounded-xl border bg-background py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:border-brand"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {fundingTypes.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setFundingFilter(type)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                fundingFilter === type
                  ? "bg-brand text-white"
                  : "border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {type}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          Showing {filtered.length} verified opportunities
          {hasStudentTrack && profile?.educationLevel
            ? ` — Ranked for your ${normalizeEducationLevel(profile.educationLevel)} track`
            : ""}
        </p>
        {hasStudentTrack && (
          <button
            type="button"
            onClick={() => setForYouOnly((v) => !v)}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
              forYouOnly
                ? "border-brand bg-brand-light text-brand"
                : "bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {forYouOnly ? "Showing Best Matches" : "Filter Best Matches For Me"}
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center space-y-2">
          <p className="font-heading text-base font-bold">No opportunities found</p>
          <p className="text-xs text-muted-foreground">
            {initialItems.length === 0
              ? "No active opportunities are listed right now. Please check back shortly."
              : "Try clearing your search or disabling the track filter."}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(({ item, score }) => {
            const fundLabel = item.fundType || item.fundingType || item.category || "Opportunity";
            const levelLabel = item.level || item.degreeLevel;
            const fields = item.field || item.fieldOfStudy || [];
            return (
              <article
                key={item.id}
                className="flex flex-col rounded-xl border bg-card p-5 transition-colors hover:border-brand/50"
              >
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-brand-light px-2.5 py-1 text-xs font-semibold text-brand">
                      {fundLabel}
                    </span>
                    {hasStudentTrack && score >= 4 && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-highlight/15 px-2.5 py-1 text-xs font-semibold text-highlight">
                        Track Match
                      </span>
                    )}
                  </div>
                  {levelLabel && (
                    <span className="rounded-md bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                      {levelLabel}
                    </span>
                  )}
                </div>

                <div className="flex items-start gap-3">
                  {item.thumbnailUrl && (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      width={48}
                      height={48}
                      className="h-12 w-12 shrink-0 rounded-lg border object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="font-heading text-base font-bold leading-snug text-foreground">
                      {item.title}
                    </h2>
                    {(item.organization || item.institution) && (
                      <p className="mt-1 text-xs font-medium text-muted-foreground">
                        {item.organization || item.institution}
                      </p>
                    )}
                  </div>
                </div>

                <p className="mt-3 line-clamp-3 flex-1 text-sm text-muted-foreground">
                  {item.description}
                </p>

                {fields.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {fields.slice(0, 3).map((f) => (
                      <span
                        key={f}
                        className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-foreground"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-3 border-t pt-3 text-xs text-muted-foreground">
                  {(item.country || item.location) && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-brand" />
                      {item.country || item.location}
                    </span>
                  )}
                  {item.amount && (
                    <span className="inline-flex items-center gap-1">
                      <Banknote className="h-3.5 w-3.5 text-highlight" />
                      {item.amount}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-brand" />
                    {formatDeadline(item.deadline)}
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSave(item)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-xs font-semibold transition-colors hover:border-brand hover:text-brand"
                  >
                    {savedIds[item.id] ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" /> Saved
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-3.5 w-3.5" /> Save
                      </>
                    )}
                  </button>
                  <Link
                    href={`/resume?targetRole=${encodeURIComponent(item.title)}&company=${encodeURIComponent(
                      item.organization || item.institution || ""
                    )}&description=${encodeURIComponent(
                      (item.description || "").slice(0, 1200)
                    )}${
                      item.applicationLink
                        ? `&sourceUrl=${encodeURIComponent(item.applicationLink)}`
                        : ""
                    }`}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-brand/35 bg-brand/10 px-3 py-2 text-xs font-bold text-brand transition hover:bg-brand hover:text-white"
                  >
                    Tailor CV
                  </Link>
                  {item.applicationLink && /^https?:\/\//i.test(item.applicationLink.trim()) ? (
                    <a
                      href={item.applicationLink.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-dark"
                    >
                      Apply <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <Link
                      href="/sign-up"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-dark"
                    >
                      Track in App
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
