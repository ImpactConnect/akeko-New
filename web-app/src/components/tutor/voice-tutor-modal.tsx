"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  X,
  Volume2,
  Loader2,
  RotateCcw,
  MessageSquare,
  SlidersHorizontal,
  AlertTriangle,
  Radio,
} from "lucide-react";
import { invokeHttpFunction, streamHttpFunction } from "@/lib/firebase/http-functions";

type VoiceOrbState = "connecting" | "ready" | "listening" | "thinking" | "speaking" | "error";

interface VoiceTurnLog {
  role: "user" | "assistant";
  text: string;
}

interface VoiceSseEvent {
  type: "transcript" | "audio_chunk" | "text_chunk" | "language_switched" | "stt_empty" | "done" | "error";
  userTranscript?: string;
  sentenceText?: string;
  audioBase64?: string;
  mimeType?: string;
  assistantText?: string;
  newLanguage?: string;
  sttEngine?: string;
  ttsEngine?: string;
  ttsError?: boolean;
  message?: string;
  error?: string;
  code?: string;
}

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "yo", label: "Yorùbá" },
  { code: "ig", label: "Ìgbò" },
  { code: "ha", label: "Hausa" },
  { code: "pidgin", label: "Pidgin" },
] as const;

const SPEEDS = [0.9, 1.0, 1.15] as const;

function pickSupportedRecorderMime(): string {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") return "audio/webm";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to encode audio recording."));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlobUrl(base64: string, mimeType = "audio/mpeg"): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function VoiceTutorModal({
  open,
  onClose,
  uid,
  sessionId,
  subject,
  topic,
  level = "SS2",
  language,
  chatSummary = "",
}: {
  open: boolean;
  onClose: () => void;
  uid?: string;
  sessionId?: string | null;
  subject: string;
  topic?: string;
  level?: string;
  language: string;
  chatSummary?: string;
}) {
  const [orbState, setOrbState] = useState<VoiceOrbState>("connecting");
  const [activeLang, setActiveLang] = useState<string>(language || "en");
  const [voicePersona, setVoicePersona] = useState<"female_01" | "male_01">("female_01");
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [handsFree, setHandsFree] = useState<boolean>(true);
  const [showTranscript, setShowTranscript] = useState<boolean>(false);
  const [caption, setCaption] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [turns, setTurns] = useState<VoiceTurnLog[]>([]);
  const [canReplay, setCanReplay] = useState<boolean>(false);
  const [ttsFailedLastTurn, setTtsFailedLastTurn] = useState<boolean>(false);

  // Refs for streaming, audio queue, MediaRecorder, and VAD
  const abortRef = useRef<AbortController | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const chunkQueueRef = useRef<Array<{ url: string }>>([]);
  const lastTurnUrlsRef = useRef<string[]>([]);
  const currentTurnUrlsRef = useRef<string[]>([]);
  const lastAssistantTextRef = useRef<string>("");
  const isPlayingQueueRef = useRef<boolean>(false);
  const streamDoneRef = useRef<boolean>(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recStartTsRef = useRef<number>(0);
  const peakRmsRef = useRef<number>(0);
  const speechDetectedRef = useRef<boolean>(false);
  const silenceStartTsRef = useRef<number>(0);
  const recChunksRef = useRef<Blob[]>([]);

  const turnsRef = useRef<VoiceTurnLog[]>([]);
  turnsRef.current = turns;

  const playbackSpeedRef = useRef<number>(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;

  const handsFreeRef = useRef<boolean>(handsFree);
  handsFreeRef.current = handsFree;

  const stopAudioQueue = useCallback(() => {
    chunkQueueRef.current = [];
    isPlayingQueueRef.current = false;
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.src = "";
    }
  }, []);

  const stopMicHardware = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const cleanupAll = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    stopMicHardware();
    stopAudioQueue();
    lastTurnUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    lastTurnUrlsRef.current = [];
    currentTurnUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    currentTurnUrlsRef.current = [];
  }, [stopAudioQueue, stopMicHardware]);

  const playNextChunk = useCallback(() => {
    if (isPlayingQueueRef.current) return;
    const next = chunkQueueRef.current.shift();
    if (!next) {
      if (streamDoneRef.current) {
        setOrbState((prev) => (prev === "speaking" || prev === "thinking" ? "ready" : prev));
      }
      return;
    }

    isPlayingQueueRef.current = true;
    setOrbState("speaking");

    if (!audioElRef.current) {
      audioElRef.current = new Audio();
    }
    const audio = audioElRef.current;
    audio.src = next.url;
    audio.playbackRate = playbackSpeedRef.current;

    const advance = () => {
      isPlayingQueueRef.current = false;
      playNextChunk();
    };
    audio.onended = advance;
    audio.onerror = advance;
    audio.play().catch(advance);
  }, []);

  const sendVoiceTurn = useCallback(
    async ({
      audioBase64,
      mimeType,
      welcomeText,
      langOverride,
      voiceOverride,
    }: {
      audioBase64?: string;
      mimeType?: string;
      welcomeText?: string;
      langOverride?: string;
      voiceOverride?: "female_01" | "male_01";
    }) => {
      if (!uid || !sessionId) {
        setError("Sign in to use live Voice Tutor.");
        setOrbState("error");
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      stopAudioQueue();
      currentTurnUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      currentTurnUrlsRef.current = [];
      streamDoneRef.current = false;
      setTtsFailedLastTurn(false);
      setError(null);
      setOrbState("thinking");
      if (audioBase64) setCaption("");

      const targetLang = langOverride || activeLang;
      const targetVoice = voiceOverride || voicePersona;
      let builtReply = "";

      try {
        await streamHttpFunction<VoiceSseEvent>(
          "voiceTutorQuery",
          {
            uid,
            sessionId,
            audioBase64: audioBase64 || null,
            mimeType: mimeType || "audio/webm",
            subject,
            topic: topic || subject,
            level,
            language: targetLang,
            voice: targetVoice,
            speed: playbackSpeedRef.current,
            chatSummary,
            welcomeText: welcomeText || "",
            chatHistory: turnsRef.current.slice(-6),
            stream: true,
          },
          {
            signal: controller.signal,
            onEvent: (ev) => {
              if (controller.signal.aborted) return;

              if (ev.type === "error") {
                setError(ev.error || "Voice Tutor encountered an error.");
                setOrbState("ready");
                return;
              }

              if (ev.type === "stt_empty") {
                setCaption(ev.message || "Didn't catch that — tap the mic and speak clearly.");
                setOrbState("ready");
                return;
              }

              if (ev.type === "language_switched" && ev.newLanguage) {
                setActiveLang(ev.newLanguage);
                return;
              }

              if (ev.type === "transcript" && ev.userTranscript) {
                const ut = ev.userTranscript;
                setTurns((prev) => [...prev, { role: "user", text: ut }]);
                return;
              }

              if (ev.type === "audio_chunk") {
                const sentence = ev.sentenceText || "";
                if (sentence) {
                  builtReply = builtReply ? `${builtReply} ${sentence}` : sentence;
                  setCaption(builtReply);
                }
                if (ev.audioBase64) {
                  const url = base64ToBlobUrl(ev.audioBase64, ev.mimeType || "audio/mpeg");
                  currentTurnUrlsRef.current.push(url);
                  chunkQueueRef.current.push({ url });
                  playNextChunk();
                }
                return;
              }

              if (ev.type === "text_chunk" && ev.sentenceText) {
                builtReply = builtReply ? `${builtReply} ${ev.sentenceText}` : ev.sentenceText;
                setCaption(builtReply);
                return;
              }

              if (ev.type === "done") {
                streamDoneRef.current = true;
                const finalText = (ev.assistantText || builtReply || "").trim();
                if (finalText) {
                  lastAssistantTextRef.current = finalText;
                  setCaption(finalText);
                  if (audioBase64) {
                    setTurns((prev) => [...prev, { role: "assistant", text: finalText }]);
                  }
                }
                if (currentTurnUrlsRef.current.length > 0) {
                  lastTurnUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
                  lastTurnUrlsRef.current = [...currentTurnUrlsRef.current];
                  currentTurnUrlsRef.current = [];
                  setCanReplay(true);
                }
                if (ev.ttsError) {
                  setTtsFailedLastTurn(true);
                }
                if (!isPlayingQueueRef.current && chunkQueueRef.current.length === 0) {
                  setOrbState("ready");
                }
              }
            },
          }
        );
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
        const msg = err instanceof Error ? err.message : "Unable to connect to Voice Tutor.";
        setError(msg);
        setOrbState("ready");
      }
    },
    [activeLang, chatSummary, level, playNextChunk, sessionId, stopAudioQueue, subject, topic, uid, voicePersona]
  );

  // Initialize Voice Session on modal open
  useEffect(() => {
    if (!open) {
      cleanupAll();
      setOrbState("connecting");
      setError(null);
      setCaption("");
      setTurns([]);
      setCanReplay(false);
      return;
    }

    let cancelled = false;
    setActiveLang(language || "en");

    const bootstrap = async () => {
      if (!uid || !sessionId) {
        setError("Sign in to launch a live Voice Tutor session.");
        setOrbState("error");
        return;
      }
      setOrbState("connecting");
      setError(null);

      try {
        const init = await invokeHttpFunction<{
          first_message?: string;
          language?: string;
          voice?: string;
        }>("createVoiceSession", {
          uid,
          sessionId,
          language: language || "en",
          voice: voicePersona,
          subject,
          topic: topic || subject,
          level,
          chatSummary,
        });

        if (cancelled) return;
        const resolvedLang = init.language || language || "en";
        setActiveLang(resolvedLang);
        setCaption(init.first_message || "");

        // Synthesize / play cached welcome greeting
        await sendVoiceTurn({
          welcomeText: init.first_message || "",
          langOverride: resolvedLang,
        });
      } catch (err: unknown) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "Failed to start voice session.";
        setError(msg);
        setOrbState("error");
      }
    };

    void bootstrap();

    return () => {
      cancelled = true;
      cleanupAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, uid, sessionId]);

  const stopRecordingAndSend = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === "inactive") return;
    try {
      rec.stop();
    } catch {
      stopMicHardware();
      setOrbState("ready");
    }
  }, [stopMicHardware]);

  const startRecording = useCallback(async () => {
    setError(null);
    // Instant Barge-In: cancel any active SSE stream & stop tutor speech immediately
    abortRef.current?.abort();
    abortRef.current = null;
    stopAudioQueue();

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Microphone access is not available in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const mimeType = pickSupportedRecorderMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 16000 })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      recChunksRef.current = [];
      recStartTsRef.current = performance.now();
      peakRmsRef.current = 0;
      speechDetectedRef.current = false;
      silenceStartTsRef.current = 0;

      // Web Audio AnalyserNode for live audio-reactive orb + RMS silence gate + hands-free auto-stop
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);

      const monitorAudio = () => {
        if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== "recording") return;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i++) {
          const norm = (samples[i] - 128) / 128;
          sum += norm * norm;
        }
        const rms = Math.sqrt(sum / samples.length);
        if (rms > peakRmsRef.current) peakRmsRef.current = rms;
        setMicLevel(Math.min(1, rms * 5.5));

        const now = performance.now();
        if (rms > 0.022) {
          speechDetectedRef.current = true;
          silenceStartTsRef.current = 0;
        } else if (handsFreeRef.current && speechDetectedRef.current) {
          if (silenceStartTsRef.current === 0) {
            silenceStartTsRef.current = now;
          } else if (now - silenceStartTsRef.current > 1650 && now - recStartTsRef.current > 900) {
            stopRecordingAndSend();
            return;
          }
        }
        rafRef.current = requestAnimationFrame(monitorAudio);
      };

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const durationMs = performance.now() - recStartTsRef.current;
        const peak = peakRmsRef.current;
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(recChunksRef.current, { type: finalMime });
        stopMicHardware();

        // Client-side zero-cost silence / accidental-tap gate
        if (durationMs < 550 || blob.size < 900 || peak < 0.012) {
          setCaption("No speech detected — tap the mic and speak clearly.");
          setOrbState("ready");
          return;
        }

        try {
          const b64 = await blobToBase64(blob);
          await sendVoiceTurn({ audioBase64: b64, mimeType: finalMime });
        } catch (encErr: unknown) {
          setError(encErr instanceof Error ? encErr.message : "Could not process microphone audio.");
          setOrbState("ready");
        }
      };

      recorder.start(250);
      setOrbState("listening");
      rafRef.current = requestAnimationFrame(monitorAudio);
    } catch {
      stopMicHardware();
      setError("Microphone permission denied. Allow mic access in your browser to speak.");
      setOrbState("ready");
    }
  }, [sendVoiceTurn, stopAudioQueue, stopMicHardware, stopRecordingAndSend]);

  const handleOrbPress = () => {
    if (orbState === "connecting") return;
    if (orbState === "listening") {
      stopRecordingAndSend();
      return;
    }
    void startRecording();
  };

  const handleReplay = () => {
    if (lastTurnUrlsRef.current.length === 0) return;
    stopAudioQueue();
    streamDoneRef.current = true;
    chunkQueueRef.current = lastTurnUrlsRef.current.map((url) => ({ url }));
    playNextChunk();
  };

  const handleRetryTts = async () => {
    const text = lastAssistantTextRef.current;
    if (!text || !uid || !sessionId) return;
    setError(null);
    setOrbState("thinking");
    try {
      const res = await invokeHttpFunction<{ audioBase64?: string; mimeType?: string }>(
        "voiceTutorQuery",
        {
          uid,
          sessionId,
          textToSynthesize: text,
          language: activeLang,
          voice: voicePersona,
          speed: playbackSpeed,
          stream: false,
        }
      );
      if (res.audioBase64) {
        const url = base64ToBlobUrl(res.audioBase64, res.mimeType || "audio/mpeg");
        lastTurnUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
        lastTurnUrlsRef.current = [url];
        setCanReplay(true);
        setTtsFailedLastTurn(false);
        streamDoneRef.current = true;
        chunkQueueRef.current = [{ url }];
        playNextChunk();
      } else {
        setOrbState("ready");
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Audio synthesis retry failed.");
      setOrbState("ready");
    }
  };

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(playbackSpeed as (typeof SPEEDS)[number]);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    setPlaybackSpeed(next);
    if (audioElRef.current) audioElRef.current.playbackRate = next;
  };

  if (!open) return null;

  const orbScale = orbState === "listening" ? 1 + micLevel * 0.16 : orbState === "speaking" ? 1.04 : 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4">
      <div className="relative flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-white/10 bg-card shadow-2xl">
        {/* Top Bar */}
        <div className="flex shrink-0 items-center justify-between border-b px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h2 className="truncate font-heading text-base font-extrabold text-foreground">
              {subject}
            </h2>
            {topic && topic !== subject && (
              <p className="truncate text-xs text-muted-foreground">{topic}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                showTranscript ? "border-brand bg-brand/10 text-brand" : "text-muted-foreground hover:bg-muted"
              }`}
              aria-label="Toggle transcript"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Transcript</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-muted-foreground hover:bg-muted"
              aria-label="Close voice tutor"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Stage + Language Bar + Transcript */}
        <div className="flex-1 overflow-y-auto">
        {/* Language & Persona Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-1">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setActiveLang(l.code)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  activeLang === l.code
                    ? "bg-brand text-white shadow-sm"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setVoicePersona((v) => (v === "female_01" ? "male_01" : "female_01"))}
              className="inline-flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
            >
              <SlidersHorizontal className="h-3 w-3 text-muted-foreground" />
              {voicePersona === "female_01" ? "Female" : "Male"}
            </button>
            <button
              type="button"
              onClick={cycleSpeed}
              className="rounded-lg border bg-background px-2 py-1 text-xs font-bold text-foreground hover:bg-muted"
            >
              {playbackSpeed}x
            </button>
            <button
              type="button"
              onClick={() => setHandsFree((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition ${
                handsFree
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "bg-background text-muted-foreground"
              }`}
              title="Auto-stop recording on silence"
            >
              <Radio className="h-3 w-3" />
              Auto
            </button>
          </div>
        </div>

        {/* Main Center Stage */}
        <div className="flex flex-col items-center gap-5 px-6 py-7">
          {/* Audio-Reactive AI Tutor Avatar Orb */}
          <div className="relative flex items-center justify-center py-2">
            <div
              className={`pointer-events-none absolute h-40 w-40 rounded-full blur-xl transition-colors duration-150 ${
                orbState === "listening"
                  ? "bg-rose-500/35"
                  : orbState === "speaking"
                    ? "bg-emerald-500/35"
                    : orbState === "thinking"
                      ? "bg-indigo-500/30"
                      : "bg-cyan-500/20"
              }`}
              style={{ transform: `scale(${orbScale})` }}
            />
            <button
              type="button"
              onClick={handleOrbPress}
              disabled={orbState === "connecting"}
              style={{ transform: `scale(${orbScale})` }}
              className={`relative flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-4 shadow-2xl transition-colors ${
                orbState === "listening"
                  ? "border-rose-400 ring-4 ring-rose-500/30"
                  : orbState === "speaking"
                    ? "border-emerald-400 ring-4 ring-emerald-500/30"
                    : orbState === "thinking"
                      ? "border-indigo-400 ring-4 ring-indigo-500/25"
                      : "border-cyan-400/70 hover:border-cyan-400"
              }`}
              aria-label={orbState === "listening" ? "Stop recording" : "Speak to tutor"}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/landing/tool-01-ai-tutor.webp"
                alt="Akeko AI Tutor"
                className="h-full w-full bg-[#0f2038] object-contain p-2"
              />
              <div
                className={`absolute inset-0 flex items-center justify-center transition ${
                  orbState === "ready" ? "bg-black/25 hover:bg-black/35" : "bg-black/45"
                }`}
              >
                {orbState === "connecting" || orbState === "thinking" ? (
                  <Loader2 className="h-9 w-9 animate-spin text-white" />
                ) : orbState === "listening" ? (
                  <Square className="h-8 w-8 fill-rose-500 text-rose-500" />
                ) : orbState === "speaking" ? (
                  <Volume2 className="h-9 w-9 animate-pulse text-emerald-300" />
                ) : (
                  <Mic className="h-9 w-9 text-white" />
                )}
              </div>
            </button>
          </div>

          {/* Live Caption Box */}
          <div className="min-h-[68px] w-full rounded-2xl border bg-background/80 px-4 py-3 text-center text-sm leading-relaxed text-foreground">
            {orbState === "connecting" ? (
              <span className="text-muted-foreground">Connecting...</span>
            ) : orbState === "listening" ? (
              <span className="font-semibold text-rose-500">Listening...</span>
            ) : orbState === "thinking" && !caption ? (
              <span className="text-muted-foreground">Thinking...</span>
            ) : (
              caption || <span className="text-muted-foreground">Tap the mic to speak</span>
            )}
          </div>

          {/* Error Banner */}
          {error && (
            <div className="flex w-full items-center gap-2 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2.5 text-xs font-medium text-brand">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="flex-1 text-left">{error}</span>
            </div>
          )}

          {/* Action Controls */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleOrbPress}
              disabled={orbState === "connecting"}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-sm transition disabled:opacity-50 ${
                orbState === "listening"
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-brand hover:bg-brand-dark transition-colors hover:opacity-95"
              }`}
            >
              {orbState === "listening" ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" /> Stop &amp; Send
                </>
              ) : orbState === "speaking" ? (
                <>
                  <Mic className="h-3.5 w-3.5" /> Interrupt &amp; Speak
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" /> Tap to Speak
                </>
              )}
            </button>

            {canReplay && (
              <button
                type="button"
                onClick={handleReplay}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3.5 py-2.5 text-xs font-semibold text-foreground hover:bg-muted"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Replay
              </button>
            )}

            {ttsFailedLastTurn && (
              <button
                type="button"
                onClick={handleRetryTts}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2.5 text-xs font-semibold text-cyan-600 dark:text-cyan-300"
              >
                <Volume2 className="h-3.5 w-3.5" /> Retry Audio
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Transcript Drawer */}
        {showTranscript && (
          <div className="max-h-48 overflow-y-auto border-t bg-muted/20 px-5 py-3 space-y-2">
            {turns.length === 0 ? (
              <p className="py-2 text-center text-xs text-muted-foreground">No turns yet.</p>
            ) : (
              turns.map((t, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    t.role === "user"
                      ? "ml-8 bg-brand/15 text-foreground"
                      : "mr-8 border bg-background text-foreground"
                  }`}
                >
                  <span className="mr-1.5 font-bold uppercase text-xs text-muted-foreground">
                    {t.role === "user" ? "You" : "Tutor"}:
                  </span>
                  {t.text}
                </div>
              ))
            )}
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
