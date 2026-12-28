"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  Compass,
  Globe,
  Loader2,
  Monitor,
  Moon,
  Save,
  Sun,
} from "lucide-react";
import {
  LEARNING_STYLE_OPTIONS,
  STUDY_PACE_OPTIONS,
} from "@/services/adaptive-learning-service";
import { saveUserProfileSection } from "@/services/profile-web-service";
import type { AkekoUser, LearningStyleId, StudyPaceId } from "@/types/models";

interface PreferencesTabProps {
  uid: string;
  profile: AkekoUser | null;
}

const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "yo", label: "Yoruba" },
  { id: "ig", label: "Igbo" },
  { id: "ha", label: "Hausa" },
  { id: "pidgin", label: "Nigerian Pidgin" },
];

const STUDY_GOALS = [30, 60, 90, 120, 180];

export function PreferencesTab({ uid, profile }: PreferencesTabProps) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  const roleKey = String(profile?.role || "student").toLowerCase();
  const isStudent = roleKey === "student";
  const isParent = roleKey === "parent";

  const [preferredLanguage, setPreferredLanguage] = useState("en");
  const [dailyStudyGoalMins, setDailyStudyGoalMins] = useState<number>(60);
  const [learningStyle, setLearningStyle] = useState<LearningStyleId>("visual_diagrams");
  const [studyPace, setStudyPace] = useState<StudyPaceId>("balanced");
  const [notifs, setNotifs] = useState<Record<string, boolean>>({
    studyReminders: true,
    examAlerts: true,
    weeklyDigest: true,
    opportunityAlerts: true,
  });

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!profile) return;
    setPreferredLanguage(profile.preferredLanguage || "en");
    if (typeof profile.dailyStudyGoalMins === "number") {
      setDailyStudyGoalMins(profile.dailyStudyGoalMins);
    }
    if (profile.learningProfile?.learningStyle) {
      setLearningStyle(profile.learningProfile.learningStyle);
    }
    if (profile.learningProfile?.studyPace) {
      setStudyPace(profile.learningProfile.studyPace);
    }
    if (profile.notificationPreferences) {
      setNotifs((prev) => ({ ...prev, ...profile.notificationPreferences }));
    }
  }, [profile]);

  const toggleNotif = (key: string) => {
    setNotifs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        preferredLanguage,
        notificationPreferences: notifs,
      };
      if (isStudent) {
        payload.dailyStudyGoalMins = dailyStudyGoalMins;
        payload.learningProfile = {
          learningStyle,
          studyPace,
          dailyStudyMinutes: dailyStudyGoalMins,
          preferredLanguage,
          calibratedAt: new Date().toISOString(),
        };
      }
      await saveUserProfileSection(uid, payload);
      setFeedback({ type: "ok", text: "Preferences saved." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not save preferences.",
      });
    } finally {
      setSaving(false);
    }
  };

  const notifOptions = isStudent
    ? [
        { key: "studyReminders", label: "Daily Study Reminders" },
        { key: "examAlerts", label: "Exam Countdown & Mock Alerts" },
        { key: "opportunityAlerts", label: "Matched Scholarship & Opportunity Alerts" },
      ]
    : isParent
      ? [
          { key: "weeklyDigest", label: "Weekly Family Progress Digest" },
          { key: "examAlerts", label: "Ward Assessment Completion Alerts" },
        ]
      : [
          { key: "weeklyDigest", label: "Weekly Cohort Readiness Summary" },
          { key: "examAlerts", label: "Student At-Risk & Assessment Alerts" },
        ];

  const themeOptions: Array<{
    id: "light" | "dark" | "system";
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "light", label: "Light", icon: Sun },
    { id: "dark", label: "Dark", icon: Moon },
    { id: "system", label: "System", icon: Monitor },
  ];

  return (
    <form
      onSubmit={handleSave}
      className="space-y-6 rounded-xl border border-border bg-card p-5 sm:p-6"
    >
      <h2 className="font-heading text-lg font-semibold text-foreground">
        Preferences
      </h2>

      {/* Appearance */}
      <div className="space-y-3">
        <label className="block text-xs font-semibold text-foreground">
          Appearance
        </label>
        <div className="grid grid-cols-3 gap-3">
          {themeOptions.map((opt) => {
            const Icon = opt.icon;
            const active = mounted && theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition-colors sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${
                  active
                    ? "border-brand bg-brand-light text-brand dark:text-[#58b4ff]"
                    : "border-border bg-background text-muted-foreground hover:border-brand/50 hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Adaptive Learning DNA (Students Only) */}
      {isStudent && (
        <div className="space-y-3 border-t border-border pt-5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Compass className="h-3.5 w-3.5 text-brand dark:text-[#58b4ff]" />
            Adaptive AI Tutor Style &amp; Study Pace
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pref-learning-style"
                className="mb-1.5 block text-xs font-semibold text-muted-foreground"
              >
                Preferred Teaching Style
              </label>
              <select
                id="pref-learning-style"
                value={learningStyle}
                onChange={(e) => setLearningStyle(e.target.value as LearningStyleId)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
              >
                {LEARNING_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="pref-study-pace"
                className="mb-1.5 block text-xs font-semibold text-muted-foreground"
              >
                Preferred Session Pace
              </label>
              <select
                id="pref-study-pace"
                value={studyPace}
                onChange={(e) => setStudyPace(e.target.value as StudyPaceId)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
              >
                {STUDY_PACE_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.minutes} min)
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Language & Study Goal */}
      <div className="grid grid-cols-1 gap-4 border-t border-border pt-5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="pref-language"
            className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground"
          >
            <Globe className="h-3.5 w-3.5 text-brand dark:text-[#58b4ff]" />
            Preferred AI &amp; Tutor Language
          </label>
          <select
            id="pref-language"
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
            className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        {isStudent && (
          <div>
            <label
              htmlFor="pref-study-goal"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground"
            >
              <Clock className="h-3.5 w-3.5 text-brand dark:text-[#58b4ff]" />
              Daily Study Goal
            </label>
            <select
              id="pref-study-goal"
              value={dailyStudyGoalMins}
              onChange={(e) => setDailyStudyGoalMins(Number(e.target.value))}
              className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-brand"
            >
              {STUDY_GOALS.map((mins) => (
                <option key={mins} value={mins}>
                  {mins} minutes / day
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Notifications */}
      <div className="space-y-3 border-t border-border pt-5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Bell className="h-3.5 w-3.5 text-brand dark:text-[#58b4ff]" />
          <span>Notifications</span>
        </div>

        <div className="space-y-2">
          {notifOptions.map((item) => {
            const checked = Boolean(notifs[item.key]);
            return (
              <label
                key={item.key}
                className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-border bg-background px-4 py-3"
              >
                <span className="text-sm font-medium text-foreground">
                  {item.label}
                </span>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleNotif(item.key)}
                  className="h-4 w-4 accent-brand"
                />
              </label>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {saving ? "Saving..." : "Save Preferences"}
        </button>
      </div>
    </form>
  );
}
