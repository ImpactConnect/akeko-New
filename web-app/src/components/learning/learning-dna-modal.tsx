"use client";

import { useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  Flame,
  HelpCircle,
  Loader2,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import type {
  LearningStyleId,
  StudentLearningProfile,
  StudyPaceId,
} from "@/types/models";
import {
  LEARNING_STYLE_OPTIONS,
  STUDY_PACE_OPTIONS,
  saveStudentLearningProfile,
} from "@/services/adaptive-learning-service";

interface LearningDnaModalProps {
  uid: string;
  initialProfile?: StudentLearningProfile | null;
  initialLanguage?: string;
  onClose: () => void;
  onSaved: (profile: StudentLearningProfile) => void;
}

const STYLE_ICONS: Record<LearningStyleId, React.ComponentType<{ className?: string }>> = {
  visual_diagrams: Eye,
  worked_examples: Zap,
  everyday_analogies: BookOpen,
  socratic_guided: HelpCircle,
  exam_rapid_review: Flame,
};

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "yo", label: "Yoruba" },
  { code: "ig", label: "Igbo" },
  { code: "ha", label: "Hausa" },
  { code: "pidgin", label: "Nigerian Pidgin" },
];

export function LearningDnaModal({
  uid,
  initialProfile,
  initialLanguage,
  onClose,
  onSaved,
}: LearningDnaModalProps) {
  const [style, setStyle] = useState<LearningStyleId>(
    initialProfile?.learningStyle || "visual_diagrams"
  );
  const [pace, setPace] = useState<StudyPaceId>(initialProfile?.studyPace || "balanced");
  const [language, setLanguage] = useState<string>(
    initialProfile?.preferredLanguage || initialLanguage || "en"
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const paceOpt = STUDY_PACE_OPTIONS.find((p) => p.id === pace);
      const saved = await saveStudentLearningProfile(uid, {
        learningStyle: style,
        studyPace: pace,
        dailyStudyMinutes: paceOpt?.minutes || 30,
        preferredLanguage: language,
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save learning preferences.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-heading text-base font-extrabold">
                Calibrate Your Adaptive Learning DNA
              </h2>
              <p className="text-xs text-muted-foreground">
                Every AI Tutor lesson and daily mission adapts automatically to how you learn best.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* 1. Primary Learning Style */}
          <div>
            <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
              1. How do you grasp tough topics fastest?
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {LEARNING_STYLE_OPTIONS.map((opt) => {
                const Icon = STYLE_ICONS[opt.id];
                const active = style === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStyle(opt.id)}
                    className={`flex items-start gap-3 rounded-xl border p-3 text-left transition ${
                      active
                        ? "border-brand bg-brand/10 ring-1 ring-brand/40"
                        : "bg-background hover:border-brand/50"
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        active ? "bg-brand text-white" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold">{opt.label}</span>
                        {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand" />}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Study Pace */}
          <div>
            <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
              2. Preferred Session Pace
            </p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {STUDY_PACE_OPTIONS.map((p) => {
                const active = pace === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPace(p.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? "border-brand bg-brand/10 ring-1 ring-brand/40"
                        : "bg-background hover:border-brand/50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold">{p.label}</span>
                      <Clock className={`h-3.5 w-3.5 ${active ? "text-brand" : "text-muted-foreground"}`} />
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">{p.hint}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Preferred Teaching Language */}
          <div>
            <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-muted-foreground">
              3. Preferred AI Explanation Language
            </p>
            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map((lang) => {
                const active = language === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setLanguage(lang.code)}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      active
                        ? "border-brand bg-brand text-white"
                        : "bg-background text-muted-foreground hover:border-brand hover:text-foreground"
                    }`}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border px-4 py-2 text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Save Learning DNA
          </button>
        </div>
      </div>
    </div>
  );
}
