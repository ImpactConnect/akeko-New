"use client";

import { useState } from "react";
import { X, Delete } from "lucide-react";

const BUTTONS = [
  ["sin", "cos", "tan", "√"],
  ["(", ")", "^", "÷"],
  ["7", "8", "9", "×"],
  ["4", "5", "6", "-"],
  ["1", "2", "3", "+"],
  ["0", ".", "π", "="],
];

function safeEvaluate(expr: string): string {
  try {
    const cleaned = expr
      .replace(/×/g, "*")
      .replace(/÷/g, "/")
      .replace(/π/g, String(Math.PI))
      .replace(/\^/g, "**")
      .replace(/√\(/g, "Math.sqrt(")
      .replace(/sin\(/g, "Math.sin((Math.PI/180)*")
      .replace(/cos\(/g, "Math.cos((Math.PI/180)*")
      .replace(/tan\(/g, "Math.tan((Math.PI/180)*");

    // Allow only math characters and Math.* tokens
    if (!/^[0-9+\-*/().,\sMathsqrtincoPI]+$/.test(cleaned)) {
      return "Error";
    }
    const fn = new Function(`"use strict"; return (${cleaned});`);
    const result = fn();
    if (typeof result !== "number" || !Number.isFinite(result)) return "Error";
    return Number(result.toPrecision(10)).toString();
  } catch {
    return "Error";
  }
}

export function CbtCalculatorModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [display, setDisplay] = useState("0");

  if (!open) return null;

  const press = (val: string) => {
    if (val === "=") {
      setDisplay(safeEvaluate(display));
      return;
    }
    if (val === "sin" || val === "cos" || val === "tan" || val === "√") {
      setDisplay((prev) => (prev === "0" || prev === "Error" ? `${val}(` : `${prev}${val}(`));
      return;
    }
    setDisplay((prev) => (prev === "0" || prev === "Error" ? val : `${prev}${val}`));
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 w-72 overflow-hidden rounded-2xl border bg-card shadow-2xl">
      <div className="flex items-center justify-between border-b bg-muted/60 px-4 py-2.5">
        <span className="font-heading text-xs font-bold">JAMB CBT Calculator (DEG)</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Close calculator"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        <div className="rounded-xl border bg-background px-3 py-2.5 text-right font-mono text-lg font-bold tracking-tight overflow-x-auto">
          {display}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setDisplay("0")}
            className="rounded-lg bg-red-500/10 py-1.5 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-500/20"
          >
            AC
          </button>
          <button
            type="button"
            onClick={() => setDisplay((d) => (d.length > 1 ? d.slice(0, -1) : "0"))}
            className="inline-flex items-center justify-center gap-1 rounded-lg border bg-background py-1.5 text-xs font-semibold hover:bg-muted"
          >
            <Delete className="h-3.5 w-3.5" /> Back
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {BUTTONS.flat().map((btn) => (
            <button
              key={btn}
              type="button"
              onClick={() => press(btn)}
              className={`h-10 rounded-lg text-xs font-bold transition ${
                btn === "="
                  ? "bg-brand text-white hover:bg-brand-dark"
                  : ["+", "-", "×", "÷", "^"].includes(btn)
                    ? "bg-brand-light text-brand hover:opacity-90"
                    : "border bg-background hover:bg-muted"
              }`}
            >
              {btn}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
