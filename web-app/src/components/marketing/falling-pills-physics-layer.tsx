"use client";

import { useEffect, useRef, useState } from "react";
import { FALLING_PILL_LABELS } from "@/components/marketing/landing-content";
import { cn } from "@/lib/utils";

type PillTone = "blue" | "violet" | "teal" | "white";

const PILL_TONES: PillTone[] = ["blue", "white", "violet", "teal", "white"];

const TONE_CLASSES: Record<PillTone, string> = {
  blue: "border-[#0966A6]/25 bg-[#EAF3FB] text-[#0966A6] dark:border-sky-400/25 dark:bg-sky-500/20 dark:text-[#7CC4FF]",
  violet:
    "border-[#635BFF]/25 bg-[#F0EFFF] text-[#635BFF] dark:border-indigo-400/25 dark:bg-indigo-500/20 dark:text-indigo-200",
  teal: "border-[#19A99A]/30 bg-[#E6F7F5] text-[#0F766E] dark:border-emerald-400/25 dark:bg-emerald-500/20 dark:text-emerald-200",
  white:
    "border-[#DCE2EA] bg-white text-[#0F172A] dark:border-slate-700 dark:bg-[#111b29] dark:text-slate-100",
};

interface PillBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  angle: number;
  targetAngle: number;
  dropDelayMs: number;
  active: boolean;
}

/**
 * Gravity-stacking falling pills physics layer (56 platform feature tags):
 * - Drops briskly from the top on viewport entry
 * - Bounces gently off the container floor and stacks on top of earlier pills
 * - Stops RAF cleanly once settled (zero idle CPU overhead)
 */
export function FallingPillsPhysicsLayer({ seedOffset = 0 }: { seedOffset?: number }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pillRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return;
    const container = containerRef.current;
    if (!container) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isMobile = window.innerWidth < 640;
    const activeCount = isMobile
      ? Math.min(22, FALLING_PILL_LABELS.length)
      : FALLING_PILL_LABELS.length;

    const cw = container.clientWidth || 1200;
    const ch = container.clientHeight || 480;
    const floorPad = 10;
    const wallPad = 10;

    const bodies: PillBody[] = FALLING_PILL_LABELS.map((_, idx) => {
      const node = pillRefs.current[idx];
      const w = node ? Math.max(72, node.offsetWidth) : 110;
      const h = node ? Math.max(28, node.offsetHeight) : 32;

      // Spread evenly across full floor width so 50+ pills form a lush multi-row pile
      const cols = Math.max(5, Math.floor(cw / 128));
      const col = (idx * 3 + seedOffset * 2) % cols;
      const colStep = (cw - w - wallPad * 2) / Math.max(1, cols - 1);
      const jitter = (((idx * 41 + seedOffset * 17) % 100) / 100 - 0.5) * 64;
      const startX = Math.min(
        Math.max(wallPad, wallPad + col * colStep + jitter),
        Math.max(wallPad, cw - w - wallPad)
      );

      const angleSign = idx % 2 === 0 ? -1 : 1;
      const targetAngle = angleSign * (1.5 + ((idx * 7 + seedOffset) % 6));

      return {
        x: startX,
        y: -h - 18 - (idx % 4) * 14,
        vx: (((idx * 13 + seedOffset) % 9) - 4) * 20,
        vy: 180 + (idx % 5) * 45,
        w,
        h,
        angle: targetAngle * 1.4,
        targetAngle,
        dropDelayMs: idx * 36, // Brisk cascade across all 50+ tags
        active: idx < activeCount,
      };
    });

    const applyDom = () => {
      bodies.forEach((b, idx) => {
        const node = pillRefs.current[idx];
        if (!node) return;
        if (!b.active) {
          node.style.opacity = "0";
          return;
        }
        node.style.opacity = "1";
        node.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px, 0) rotate(${b.angle.toFixed(1)}deg)`;
      });
    };

    if (reduceMotion) {
      let curX = wallPad;
      let curRow = 0;
      bodies.forEach((b) => {
        if (!b.active) return;
        if (curX + b.w > cw - wallPad) {
          curX = wallPad + (curRow % 2 === 0 ? 14 : 4);
          curRow += 1;
        }
        b.x = curX;
        b.y = Math.max(10, ch - floorPad - b.h - curRow * (b.h + 5));
        b.angle = b.targetAngle * 0.5;
        curX += b.w + 8;
      });
      applyDom();
      return;
    }

    const startTime = performance.now();
    let prevTime = startTime;
    let rafId = 0;
    let calmFrames = 0;
    const gravity = 2400; // Snappy fast drop
    const padGap = 4;

    const step = (now: number) => {
      const dt = Math.min(0.03, Math.max(0.004, (now - prevTime) / 1000));
      prevTime = now;
      const elapsed = now - startTime;

      let totalMotion = 0;
      let allReleased = true;

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (!b.active) continue;
        if (elapsed < b.dropDelayMs) {
          allReleased = false;
          continue;
        }

        b.vy += gravity * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        if (b.x < wallPad) {
          b.x = wallPad;
          b.vx = Math.abs(b.vx) * 0.3;
        } else if (b.x + b.w > cw - wallPad) {
          b.x = Math.max(wallPad, cw - wallPad - b.w);
          b.vx = -Math.abs(b.vx) * 0.3;
        }

        const floorY = ch - floorPad - b.h;
        if (b.y >= floorY) {
          b.y = floorY;
          if (Math.abs(b.vy) > 70) {
            b.vy = -b.vy * 0.22;
          } else {
            b.vy = 0;
          }
          b.vx *= 0.74;
          b.angle += (b.targetAngle - b.angle) * 0.16;
        }
      }

      // Pill-on-pill stacking solver (3 passes for crisp layered pile)
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < bodies.length; i++) {
          const a = bodies[i];
          if (!a.active || elapsed < a.dropDelayMs) continue;

          for (let j = i + 1; j < bodies.length; j++) {
            const b = bodies[j];
            if (!b.active || elapsed < b.dropDelayMs) continue;

            const overlapX =
              Math.min(a.x + a.w + padGap, b.x + b.w + padGap) - Math.max(a.x, b.x);
            const overlapY =
              Math.min(a.y + a.h + padGap, b.y + b.h + padGap) - Math.max(a.y, b.y);

            if (overlapX > 0 && overlapY > 0) {
              const aCenterY = a.y + a.h * 0.5;
              const bCenterY = b.y + b.h * 0.5;
              const aCenterX = a.x + a.w * 0.5;
              const bCenterX = b.x + b.w * 0.5;

              if (overlapY <= overlapX * 1.1) {
                if (aCenterY < bCenterY) {
                  a.y -= overlapY;
                  if (a.vy > 0) a.vy = a.vy > 100 ? -a.vy * 0.16 : 0;
                  const ratio = (aCenterX - bCenterX) / Math.max(36, b.w);
                  a.vx = (a.vx + ratio * 16) * 0.78;
                  a.angle += (Math.max(-8, Math.min(8, ratio * 11)) - a.angle) * 0.15;
                } else {
                  b.y -= overlapY;
                  if (b.vy > 0) b.vy = b.vy > 100 ? -b.vy * 0.16 : 0;
                  const ratio = (bCenterX - aCenterX) / Math.max(36, a.w);
                  b.vx = (b.vx + ratio * 16) * 0.78;
                  b.angle += (Math.max(-8, Math.min(8, ratio * 11)) - b.angle) * 0.15;
                }
              } else {
                const push = overlapX * 0.5;
                if (aCenterX < bCenterX) {
                  a.x = Math.max(wallPad, a.x - push);
                  b.x = Math.min(cw - wallPad - b.w, b.x + push);
                } else {
                  a.x = Math.min(cw - wallPad - a.w, a.x + push);
                  b.x = Math.max(wallPad, b.x - push);
                }
                a.vx *= 0.68;
                b.vx *= 0.68;
              }
            }
          }
        }
      }

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (!b.active || elapsed < b.dropDelayMs) continue;
        const floorY = ch - floorPad - b.h;
        if (b.y > floorY) b.y = floorY;
        totalMotion += Math.abs(b.vx) + Math.abs(b.vy);
      }

      applyDom();

      if (allReleased && totalMotion < 28) {
        calmFrames += 1;
      } else {
        calmFrames = 0;
      }

      if (calmFrames < 32 && elapsed < 10000) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [inView, seedOffset]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {FALLING_PILL_LABELS.map((label, idx) => {
        const tone = PILL_TONES[(idx + seedOffset) % PILL_TONES.length];
        return (
          <span
            key={label}
            ref={(el) => {
              pillRefs.current[idx] = el;
            }}
            style={{
              opacity: 0,
              transform: "translate3d(-999px, -999px, 0)",
            }}
            className={cn(
              "absolute left-0 top-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-[11px] font-semibold shadow-[0_6px_14px_-8px_rgba(15,23,42,0.18)] will-change-transform sm:px-3.5 sm:text-xs",
              TONE_CLASSES[tone]
            )}
          >
            {label}
          </span>
        );
      })}
    </div>
  );
}
