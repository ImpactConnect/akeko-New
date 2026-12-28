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

type Token =
  | { type: "number"; value: number }
  | { type: "op"; value: "+" | "-" | "*" | "/" | "^" }
  | { type: "fn"; value: "sin" | "cos" | "tan" | "sqrt" }
  | { type: "lparen" }
  | { type: "rparen" };

function tokenizeMath(expr: string): Token[] | null {
  const normalized = expr.replace(/×/g, "*").replace(/÷/g, "/").replace(/\s+/g, "");
  const tokens: Token[] = [];
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];
    if ((ch >= "0" && ch <= "9") || ch === ".") {
      let start = i;
      let dotCount = 0;
      while (i < normalized.length && ((normalized[i] >= "0" && normalized[i] <= "9") || normalized[i] === ".")) {
        if (normalized[i] === ".") dotCount += 1;
        if (dotCount > 1) return null;
        i += 1;
      }
      const num = Number(normalized.slice(start, i));
      if (!Number.isFinite(num)) return null;
      tokens.push({ type: "number", value: num });
      continue;
    }

    if (ch === "π") {
      tokens.push({ type: "number", value: Math.PI });
      i += 1;
      continue;
    }

    if (ch === "√") {
      tokens.push({ type: "fn", value: "sqrt" });
      i += 1;
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i += 1;
      continue;
    }

    if (normalized.startsWith("sin", i)) {
      tokens.push({ type: "fn", value: "sin" });
      i += 3;
      continue;
    }
    if (normalized.startsWith("cos", i)) {
      tokens.push({ type: "fn", value: "cos" });
      i += 3;
      continue;
    }
    if (normalized.startsWith("tan", i)) {
      tokens.push({ type: "fn", value: "tan" });
      i += 3;
      continue;
    }
    if (normalized.startsWith("sqrt", i)) {
      tokens.push({ type: "fn", value: "sqrt" });
      i += 4;
      continue;
    }

    return null;
  }

  return tokens;
}

function safeEvaluate(expr: string): string {
  try {
    const tokens = tokenizeMath(expr);
    if (!tokens || tokens.length === 0) return "Error";
    let pos = 0;

    const peek = (): Token | undefined => tokens[pos];
    const consume = (): Token | undefined => tokens[pos++];

    const parseAddSub = (): number => {
      let left = parseMulDiv();
      while (peek()?.type === "op" && (peek() as { value: string }).value.match(/^[+-]$/)) {
        const op = (consume() as { type: "op"; value: "+" | "-" }).value;
        const right = parseMulDiv();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    };

    const parseMulDiv = (): number => {
      let left = parsePower();
      while (peek()?.type === "op" && (peek() as { value: string }).value.match(/^[*/]$/)) {
        const op = (consume() as { type: "op"; value: "*" | "/" }).value;
        const right = parsePower();
        left = op === "*" ? left * right : left / right;
      }
      return left;
    };

    const parsePower = (): number => {
      const base = parseUnary();
      if (peek()?.type === "op" && (peek() as { value: string }).value === "^") {
        consume();
        const exp = parsePower();
        return Math.pow(base, exp);
      }
      return base;
    };

    const parseUnary = (): number => {
      if (peek()?.type === "op" && ((peek() as { value: string }).value === "+" || (peek() as { value: string }).value === "-")) {
        const op = (consume() as { type: "op"; value: "+" | "-" }).value;
        const val = parseUnary();
        return op === "-" ? -val : val;
      }
      return parsePrimary();
    };

    const parsePrimary = (): number => {
      const tok = peek();
      if (!tok) return Number.NaN;

      if (tok.type === "number") {
        consume();
        return tok.value;
      }

      if (tok.type === "fn") {
        consume();
        let arg: number;
        if (peek()?.type === "lparen") {
          consume();
          arg = parseAddSub();
          if (peek()?.type !== "rparen") return Number.NaN;
          consume();
        } else {
          arg = parseUnary();
        }
        if (tok.value === "sqrt") return Math.sqrt(arg);
        const rad = (Math.PI / 180) * arg;
        if (tok.value === "sin") return Math.sin(rad);
        if (tok.value === "cos") return Math.cos(rad);
        return Math.tan(rad);
      }

      if (tok.type === "lparen") {
        consume();
        const val = parseAddSub();
        if (peek()?.type !== "rparen") return Number.NaN;
        consume();
        return val;
      }

      return Number.NaN;
    };

    const result = parseAddSub();
    if (pos !== tokens.length || typeof result !== "number" || !Number.isFinite(result)) {
      return "Error";
    }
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
    <div className="fixed bottom-20 right-3 z-50 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border bg-card shadow-2xl sm:bottom-6 sm:right-6">
      <div className="flex items-center justify-between border-b bg-muted/60 px-4 py-2.5">
        <span className="font-heading text-xs font-bold">JAMB CBT Calculator (DEG)</span>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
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
            className="min-h-[40px] rounded-lg bg-red-500/10 py-1.5 text-xs font-bold text-red-600 hover:bg-red-500/20 dark:text-red-400"
          >
            AC
          </button>
          <button
            type="button"
            onClick={() => setDisplay((d) => (d.length > 1 ? d.slice(0, -1) : "0"))}
            className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg border bg-background py-1.5 text-xs font-semibold hover:bg-muted"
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
              className={`h-11 rounded-lg text-xs font-bold transition ${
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
