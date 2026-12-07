"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square, X, Volume2, Sparkles, Loader2 } from "lucide-react";
import { invokeHttpFunction } from "@/lib/firebase/http-functions";

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type VoiceOrbState = "ready" | "listening" | "thinking" | "speaking";

export function VoiceTutorModal({
  open,
  onClose,
  uid,
  sessionId,
  subject,
  language,
  onTranscriptExchange,
}: {
  open: boolean;
  onClose: () => void;
  uid?: string;
  sessionId?: string | null;
  subject: string;
  language: string;
  onTranscriptExchange?: (userText: string, assistantText: string) => void;
}) {
  const [orbState, setOrbState] = useState<VoiceOrbState>("ready");
  const [caption, setCaption] = useState(
    "Tap the microphone and speak your question naturally. Akeko+ Voice Tutor responds with spoken audio + live captions."
  );
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop();
      audioRef.current?.pause();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
      setOrbState("ready");
    }
  }, [open]);

  if (!open) return null;

  const speakResponse = async (replyText: string) => {
    setOrbState("speaking");
    setCaption(replyText);

    if (uid && sessionId) {
      try {
        const tts = await invokeHttpFunction<{ voice_url?: string }>("generateTTS", {
          uid,
          sessionId,
          text: replyText.slice(0, 800),
          language,
        });
        if (tts.voice_url) {
          if (!audioRef.current) audioRef.current = new Audio();
          audioRef.current.src = tts.voice_url;
          audioRef.current.onended = () => setOrbState("ready");
          await audioRef.current.play();
          return;
        }
      } catch {
        // Fall through to browser TTS
      }
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(replyText.replace(/[$#*`_]/g, ""));
      utter.onend = () => setOrbState("ready");
      window.speechSynthesis.speak(utter);
    } else {
      setOrbState("ready");
    }
  };

  const handleVoicePrompt = async (spokenText: string) => {
    setOrbState("thinking");
    setCaption(`You asked: "${spokenText}"`);
    try {
      let reply = `Great question on ${subject}! Sign in with your Akeko+ account to connect live to YarnGPT & ElevenLabs multilingual voice tutoring.`;
      if (uid && sessionId) {
        const res = await invokeHttpFunction<{ text?: string; response?: string }>(
          "generateTutorResponse",
          {
            uid,
            sessionId,
            text: spokenText,
            subject,
            level: "Voice Session",
            topic: subject,
            stage: "qa",
            tts_language: language,
          }
        );
        reply = res.text || res.response || reply;
      }
      onTranscriptExchange?.(spokenText, reply);
      await speakResponse(reply);
    } catch {
      setError("Could not reach Voice Tutor backend. Falling back to text studio.");
      setOrbState("ready");
    }
  };

  const toggleListen = () => {
    setError(null);
    if (orbState === "listening") {
      recognitionRef.current?.stop();
      setOrbState("ready");
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setError("Your browser does not support Web Speech Recognition. Try Chrome or Edge for live voice mode.");
      return;
    }

    const rec = new SpeechRec();
    rec.lang = language === "en" ? "en-NG" : "en-US";
    rec.interimResults = false;
    rec.continuous = false;
    recognitionRef.current = rec;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        handleVoicePrompt(transcript);
      } else {
        setOrbState("ready");
      }
    };
    rec.onerror = () => {
      setError("Microphone permission denied or no speech detected.");
      setOrbState("ready");
    };
    rec.onend = () => {
      setOrbState((prev) => (prev === "listening" ? "ready" : prev));
    };

    setOrbState("listening");
    setCaption("Listening... speak your question clearly.");
    rec.start();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
      <div className="relative w-full max-w-lg rounded-3xl border bg-card p-7 text-center shadow-2xl space-y-6">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
          aria-label="Close voice tutor"
        >
          <X className="h-5 w-5" />
        </button>

        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-bold text-cyan-600 dark:text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" /> Live Browser Voice Tutor · {language.toUpperCase()}
          </span>
          <h2 className="mt-2 font-heading text-xl font-extrabold">{subject} Voice Session</h2>
        </div>

        {/* Animated Voice Orb */}
        <div className="flex justify-center py-4">
          <button
            type="button"
            onClick={toggleListen}
            className={`relative flex h-32 w-32 items-center justify-center rounded-full text-white shadow-2xl transition-transform hover:scale-105 ${
              orbState === "listening"
                ? "animate-pulse bg-gradient-to-br from-rose-500 to-orange-500"
                : orbState === "speaking"
                  ? "animate-pulse bg-gradient-to-br from-emerald-500 to-cyan-500"
                  : "ai-gradient-bg"
            }`}
          >
            {orbState === "listening" ? (
              <Square className="h-10 w-10" />
            ) : orbState === "thinking" ? (
              <Loader2 className="h-10 w-10 animate-spin" />
            ) : orbState === "speaking" ? (
              <Volume2 className="h-10 w-10" />
            ) : (
              <Mic className="h-10 w-10" />
            )}
          </button>
        </div>

        <p className="min-h-[60px] rounded-2xl border bg-background p-4 text-xs leading-relaxed text-foreground">
          {caption}
        </p>

        {error && (
          <p className="text-xs font-medium text-amber-600 dark:text-amber-400">{error}</p>
        )}

        <p className="text-[11px] text-muted-foreground">
          State: <strong className="uppercase">{orbState}</strong> · Tap orb to speak or stop
        </p>
      </div>
    </div>
  );
}
