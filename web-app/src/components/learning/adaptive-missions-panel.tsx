"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Compass,
  Layers,
  Loader2,
  Sparkles,
} from "lucide-react";
import { LearningDnaModal } from "@/components/learning/learning-dna-modal";
import { FlashcardReviewModal } from "@/components/tutor/flashcard-review-modal";
import {
  buildAdaptiveDailyRoadmap,
  getLearningStyleMeta,
} from "@/services/adaptive-learning-service";
import {
  fetchStudentStrengthsAndWeaknesses,
  type StudentWeaknessItem,
} from "@/services/exam-web-service";
import {
  fetchStudentFlashcards,
  fetchStudentSyllabuses,
  type FlashcardDeck,
  type StudentSyllabusInstance,
} from "@/services/syllabus-tutor-web-service";
import type { StudentLearningProfile } from "@/types/models";

interface AdaptiveMissionsPanelProps {
  uid: string;
  learningProfile?: StudentLearningProfile | null;
  preferredLanguage?: string;
  syllabuses?: StudentSyllabusInstance[];
  weaknesses?: StudentWeaknessItem[];
  strengths?: StudentWeaknessItem[];
  title?: string;
}

export function AdaptiveMissionsPanel({
  uid,
  learningProfile: propProfile,
  preferredLanguage = "en",
  syllabuses: propSyllabuses,
  weaknesses: propWeaknesses,
  strengths: propStrengths,
  title = "Adaptive Learning Backbone · Today's Top Missions",
}: AdaptiveMissionsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [weaknesses, setWeaknesses] = useState<StudentWeaknessItem[]>(propWeaknesses || []);
  const [strengths, setStrengths] = useState<StudentWeaknessItem[]>(propStrengths || []);
  const [syllabuses, setSyllabuses] = useState<StudentSyllabusInstance[]>(propSyllabuses || []);
  const [flashcards, setFlashcards] = useState<FlashcardDeck[]>([]);

  const [localProfile, setLocalProfile] = useState<StudentLearningProfile | null>(null);
  const [dnaOpen, setDnaOpen] = useState(false);
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);

  const activeProfile = localProfile || propProfile || null;
  const styleMeta = getLearningStyleMeta(activeProfile?.learningStyle);

  const loadTelemetry = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const [sw, syls, decks] = await Promise.all([
        propWeaknesses && propStrengths
          ? Promise.resolve({ weaknesses: propWeaknesses, strengths: propStrengths })
          : fetchStudentStrengthsAndWeaknesses(uid).catch(() => ({
              weaknesses: [] as StudentWeaknessItem[],
              strengths: [] as StudentWeaknessItem[],
            })),
        propSyllabuses
          ? Promise.resolve(propSyllabuses)
          : fetchStudentSyllabuses(uid).catch(() => [] as StudentSyllabusInstance[]),
        fetchStudentFlashcards(uid).catch(() => [] as FlashcardDeck[]),
      ]);
      setWeaknesses(sw.weaknesses);
      setStrengths(sw.strengths);
      setSyllabuses(syls);
      setFlashcards(decks);
    } finally {
      setLoading(false);
    }
  }, [uid, propWeaknesses, propStrengths, propSyllabuses]);

  useEffect(() => {
    void loadTelemetry();
  }, [loadTelemetry]);

  const missions = useMemo(
    () =>
      buildAdaptiveDailyRoadmap({
        learningProfile: activeProfile,
        weaknesses,
        strengths,
        syllabuses,
      }),
    [activeProfile, weaknesses, strengths, syllabuses]
  );

  const dueCardCount = useMemo(
    () => flashcards.reduce((acc, d) => acc + (d.dueCardCount || (d.isDue ? d.cards.length : 0)), 0),
    [flashcards]
  );

  if (!uid) return null;

  return (
    <section className="rounded-2xl border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/15 text-brand">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-heading text-sm font-bold text-foreground">{title}</h2>
            <p className="text-xs text-muted-foreground">
              Dynamically sequenced from your Learning DNA, Prerequisite Graph, Weaknesses &amp; Retention Curve
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {flashcards.length > 0 && (
            <button
              type="button"
              onClick={() => setFlashcardsOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                dueCardCount > 0
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : "bg-background text-muted-foreground hover:border-brand"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              {dueCardCount > 0
                ? `${dueCardCount} Due Flashcard${dueCardCount === 1 ? "" : "s"}`
                : `Flashcards (${flashcards.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setDnaOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
          >
            <Compass className="h-3.5 w-3.5 text-brand" />
            {styleMeta ? styleMeta.shortLabel : "Calibrate Learning DNA"}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-brand" /> Computing your adaptive missions...
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {missions.map((m) => {
            const badgeCls =
              m.tone === "rose"
                ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                : m.tone === "amber"
                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : m.tone === "emerald"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "bg-brand/10 text-brand";

            return (
              <div
                key={m.id}
                className="flex flex-col justify-between gap-3 rounded-xl border bg-background p-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeCls}`}>
                      {m.priorityLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock className="h-3 w-3" /> {m.estimatedMinutes}m
                    </span>
                  </div>
                  <p className="text-sm font-bold leading-snug text-foreground">{m.title}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">{m.reason}</p>
                </div>

                <Link
                  href={m.href}
                  className="inline-flex items-center justify-between rounded-xl border bg-card px-3 py-2 text-xs font-bold text-foreground transition hover:border-brand hover:text-brand"
                >
                  <span>{m.ctaLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {dnaOpen && (
        <LearningDnaModal
          uid={uid}
          initialProfile={activeProfile}
          initialLanguage={preferredLanguage}
          onClose={() => setDnaOpen(false)}
          onSaved={(saved) => {
            setLocalProfile(saved);
            setDnaOpen(false);
          }}
        />
      )}

      <FlashcardReviewModal
        open={flashcardsOpen}
        uid={uid}
        decks={flashcards}
        onClose={() => setFlashcardsOpen(false)}
        onDecksChanged={async () => {
          const updated = await fetchStudentFlashcards(uid).catch(() => flashcards);
          setFlashcards(updated);
        }}
      />
    </section>
  );
}
