"use client";

import { useEffect, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";

export function NetworkStatusBanner() {
  const [isOnline, setIsOnline] = useState(true);
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleOffline = () => {
      if (timer) clearTimeout(timer);
      setShowReconnected(false);
      setIsOnline(false);
    };
    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      timer = setTimeout(() => setShowReconnected(false), 4000);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (isOnline && !showReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="print:hidden fixed inset-x-0 bottom-3 z-[70] flex justify-center px-4 pointer-events-none"
    >
      {!isOnline ? (
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-amber-500/40 bg-amber-950/95 px-4 py-2 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-md">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span>You are offline. Changes and AI tools will resume once your connection returns.</span>
        </div>
      ) : (
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-950/95 px-4 py-2 text-xs font-semibold text-emerald-100 shadow-lg backdrop-blur-md">
          <Wifi className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>Back online. Connection restored.</span>
        </div>
      )}
    </div>
  );
}
