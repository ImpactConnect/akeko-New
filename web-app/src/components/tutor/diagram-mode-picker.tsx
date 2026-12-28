"use client";

import { Image as ImageIcon } from "lucide-react";
import type { TutorDiagramMode } from "@/services/tutor-web-service";

interface DiagramModeSelectorProps {
  value: TutorDiagramMode;
  onChange: (mode: TutorDiagramMode) => void;
  creditCost: number;
  proDailyLimit?: number;
  userCredits?: number;
  isUnlimitedUser?: boolean;
  rememberDefault?: boolean;
  onRememberDefaultChange?: (remember: boolean) => void;
  compact?: boolean;
}

export function DiagramModeSelector({
  value,
  onChange,
  creditCost,
  proDailyLimit = 8,
  isUnlimitedUser = false,
}: DiagramModeSelectorProps) {
  const enabled = value !== "off";

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-brand/25 bg-brand/5 px-3.5 py-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/12 text-brand">
          <ImageIcon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold text-foreground">
            Include Diagrams in This Session
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">
            {isUnlimitedUser
              ? `Included in Pro Plan (${proDailyLimit} free/day)`
              : `${creditCost} AI Credits per new diagram`}
          </p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Include diagrams in this session"
        onClick={() => onChange(enabled ? "off" : "auto_expand")}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
          enabled ? "bg-brand" : "bg-muted-foreground/30"
        }`}
      >
        <span
          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform ${
            enabled ? "translate-x-5.5" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

interface DiagramModeHeaderPillProps {
  mode: TutorDiagramMode;
  creditCost: number;
  onChangeMode: (mode: TutorDiagramMode) => void;
}

export function DiagramModeHeaderPill({
  mode,
  creditCost,
  onChangeMode,
}: DiagramModeHeaderPillProps) {
  const enabled = mode !== "off";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() => onChangeMode(enabled ? "off" : "auto_expand")}
      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors ${
        enabled
          ? "border-brand/35 bg-brand/10 text-brand hover:bg-brand/15"
          : "border-border bg-background text-muted-foreground hover:border-brand"
      }`}
      title={
        enabled
          ? `Diagrams ON (${creditCost} AI Credits per new diagram) — click to turn off`
          : `Diagrams OFF — click to include diagrams (${creditCost} AI Credits per new diagram)`
      }
    >
      <ImageIcon className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">
        {enabled ? `Diagrams: On (${creditCost} cr)` : "Diagrams: Off"}
      </span>
      <span className="sm:hidden">{enabled ? "Diagrams: On" : "Diagrams: Off"}</span>
    </button>
  );
}
