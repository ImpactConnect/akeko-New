"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, BadgeCheck, Star, Briefcase, MapPin } from "lucide-react";
import type { MentorProfile } from "@/types/models";
import { useAuth } from "@/components/providers/app-providers";
import { scoreMentorForUser } from "@/config/experience-tracks";

export function MentorsDirectoryClient({
  initialMentors,
}: {
  initialMentors: MentorProfile[];
}) {
  const { profile } = useAuth();
  const [query, setQuery] = useState("");
  const [recommendedOnly, setRecommendedOnly] = useState(false);

  const hasProfile = Boolean(profile?.educationLevel);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = initialMentors
      .filter((m) => {
        if (!q) return true;
        const tags = [
          ...(m.fieldsOfExpertise || []),
          ...(m.expertise || []),
          ...(m.mentorshipFocus || []),
        ];
        return (
          m.fullName.toLowerCase().includes(q) ||
          (m.title || "").toLowerCase().includes(q) ||
          (m.professionalField || "").toLowerCase().includes(q) ||
          (m.company || "").toLowerCase().includes(q) ||
          m.bio.toLowerCase().includes(q) ||
          tags.some((e) => e.toLowerCase().includes(q))
        );
      })
      .map((mentor) => ({
        mentor,
        score: hasProfile ? scoreMentorForUser(mentor, profile) : 0,
      }))
      .filter(({ score }) => (!recommendedOnly ? true : score >= 3));

    if (hasProfile) {
      list.sort((a, b) => b.score - a.score);
    }
    return list;
  }, [initialMentors, query, hasProfile, profile, recommendedOnly]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xl">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search mentors by name, field, expertise, or company..."
            className="min-h-[44px] w-full rounded-lg border bg-card py-2.5 pl-10 pr-4 text-sm focus:border-brand focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {hasProfile && (
            <button
              type="button"
              onClick={() => setRecommendedOnly((v) => !v)}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                recommendedOnly
                  ? "border-brand bg-brand-light text-brand"
                  : "bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {recommendedOnly ? "Track Matches Only" : "Match My Track"}
            </button>
          )}
          <p className="text-xs font-medium text-muted-foreground tabular-nums">
            {filtered.length} approved mentors
          </p>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center space-y-2">
          <p className="font-heading text-base font-bold">No approved mentors found</p>
          <p className="text-xs text-muted-foreground">
            {initialMentors.length === 0
              ? "No verified mentors are listed right now. Please check back shortly."
              : "Try another search keyword or show all mentors."}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(({ mentor, score }) => {
            const avatar = mentor.photoUrl || mentor.profileImage;
            const expertiseTags =
              (mentor.fieldsOfExpertise && mentor.fieldsOfExpertise.length > 0
                ? mentor.fieldsOfExpertise
                : mentor.expertise) || [];
            const expDisplay = mentor.yearsOfExperience ?? mentor.yearsExperience;

            return (
              <div
                key={mentor.id}
                className="flex flex-col rounded-xl border bg-card p-6 transition-colors hover:border-brand/50"
              >
                <div className="flex items-start gap-3.5">
                  {avatar ? (
                    <img
                      src={avatar}
                      alt={mentor.fullName}
                      width={48}
                      height={48}
                      className="h-12 w-12 shrink-0 rounded-lg border object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-brand-light font-heading text-lg font-bold text-brand">
                      {mentor.fullName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h2 className="truncate font-heading text-base font-bold">
                        {mentor.fullName}
                      </h2>
                      {mentor.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-brand" />}
                      {hasProfile && score >= 3 && (
                        <span className="ml-auto shrink-0 rounded-md bg-highlight/15 px-2 py-0.5 text-xs font-semibold text-highlight">
                          Track Match
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {mentor.title} {mentor.company ? `— ${mentor.company}` : ""}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
                      {mentor.rating !== undefined && (
                        <span className="inline-flex items-center gap-1">
                          <Star className="h-3.5 w-3.5 fill-brand text-brand" />
                          {mentor.rating.toFixed(1)}
                          {mentor.totalReviews ? ` (${mentor.totalReviews})` : ""}
                        </span>
                      )}
                      {expDisplay !== undefined && (
                        <span className="inline-flex items-center gap-1">
                          <Briefcase className="h-3.5 w-3.5" />{" "}
                          {typeof expDisplay === "number" ? `${expDisplay}+ yrs` : expDisplay}
                        </span>
                      )}
                      {mentor.country && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" /> {mentor.country}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {mentor.bio && (
                  <p className="mt-4 line-clamp-3 flex-1 text-sm text-muted-foreground">
                    {mentor.bio}
                  </p>
                )}

                {expertiseTags.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {expertiseTags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md bg-muted px-2.5 py-1 text-xs font-medium text-foreground"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <Link
                  href={`/mentorship?mentorId=${encodeURIComponent(mentor.id)}&mentorName=${encodeURIComponent(mentor.fullName)}`}
                  className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-dark"
                >
                  Request Mentorship Session
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
