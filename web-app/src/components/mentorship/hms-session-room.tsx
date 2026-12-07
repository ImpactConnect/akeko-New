"use client";

import { useEffect, useRef, useState } from "react";
import {
  HMSReactiveStore,
  selectIsConnectedToRoom,
  selectIsLocalAudioEnabled,
  selectIsLocalScreenShared,
  selectPeers,
  type HMSPeer,
} from "@100mslive/hms-video-store";
import {
  Mic,
  MicOff,
  MonitorUp,
  MonitorOff,
  PhoneOff,
  PhoneCall,
  Users,
  ShieldCheck,
  Loader2,
} from "lucide-react";
import { callCloudFunction } from "@/lib/firebase/client";
import { useAuth } from "@/components/providers/app-providers";

interface HmsSessionRoomProps {
  sessionId: string;
  sessionGoal: string;
  onClose: () => void;
}

export function HmsSessionRoom({
  sessionId,
  sessionGoal,
  onClose,
}: HmsSessionRoomProps) {
  const { profile, firebaseUser } = useAuth();
  const hmsRef = useRef<HMSReactiveStore | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);

  const [joining, setJoining] = useState(false);
  const [connected, setConnected] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [screenShared, setScreenShared] = useState(false);
  const [peers, setPeers] = useState<HMSPeer[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hms = new HMSReactiveStore();
    hms.triggerOnSubscribe();
    hmsRef.current = hms;

    const store = hms.getStore();
    const unsubConn = store.subscribe((isConn) => setConnected(Boolean(isConn)), selectIsConnectedToRoom);
    const unsubAudio = store.subscribe((enabled) => setMicEnabled(Boolean(enabled)), selectIsLocalAudioEnabled);
    const unsubScreen = store.subscribe((shared) => setScreenShared(Boolean(shared)), selectIsLocalScreenShared);
    const unsubPeers = store.subscribe((peerList) => {
      setPeers(peerList || []);
      // Attach first active screen-share video track if present
      const actions = hms.getActions();
      const screenTrackId = (peerList || [])
        .map((p) => p.auxiliaryTracks?.[0])
        .find((id): id is string => Boolean(id));
      if (screenTrackId && screenVideoRef.current) {
        actions.attachVideo(screenTrackId, screenVideoRef.current).catch(() => {});
      }
    }, selectPeers);

    return () => {
      unsubConn();
      unsubAudio();
      unsubScreen();
      unsubPeers();
      hms.getActions().leave().catch(() => {});
    };
  }, []);

  const handleJoin = async () => {
    if (!hmsRef.current) return;
    if (!firebaseUser) {
      setError("Sign in with your Akeko+ account to authenticate via generate100msToken.");
      return;
    }

    setJoining(true);
    setError(null);
    try {
      const getToken = callCloudFunction<
        { sessionId: string; role: string },
        { token: string; roomId: string }
      >("generate100msToken");
      const res = await getToken({ sessionId, role: "speaker" });
      if (!res.data?.token) {
        throw new Error("Server did not return a 100ms auth token.");
      }

      await hmsRef.current.getActions().join({
        userName: profile?.fullName || firebaseUser.displayName || "Akeko Member",
        authToken: res.data.token,
        settings: {
          isAudioMuted: false,
          isVideoMuted: true,
        },
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not join 100ms room. Ensure generate100msToken & HMS env secrets are deployed."
      );
    } finally {
      setJoining(false);
    }
  };

  const toggleMic = async () => {
    await hmsRef.current?.getActions().setLocalAudioEnabled(!micEnabled);
  };

  const toggleScreenShare = async () => {
    try {
      await hmsRef.current?.getActions().setScreenShareEnabled(!screenShared);
    } catch {
      setError("Screen sharing permission was declined or unavailable in this browser.");
    }
  };

  const handleLeave = async () => {
    await hmsRef.current?.getActions().leave().catch(() => {});
    onClose();
  };

  const hasRemoteScreen = peers.some((p) => (p.auxiliaryTracks?.length || 0) > 0);

  return (
    <div className="rounded-3xl border border-brand/30 bg-card p-6 shadow-xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" /> 100ms WebRTC · Server-Signed Token
          </span>
          <h2 className="mt-2 font-heading text-lg font-extrabold">{sessionGoal}</h2>
          <p className="text-xs text-muted-foreground">Room ID: session_{sessionId}</p>
        </div>

        <button
          type="button"
          onClick={handleLeave}
          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
        >
          <PhoneOff className="h-3.5 w-3.5" /> {connected ? "Leave Call" : "Close Room"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          {error}
        </div>
      )}

      {!connected ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed bg-background p-10 text-center space-y-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-light text-brand">
            <PhoneCall className="h-7 w-7" />
          </div>
          <h3 className="font-heading text-base font-bold">Ready to join your live mentorship room?</h3>
          <p className="max-w-md text-xs text-muted-foreground">
            Includes crystal-clear browser audio plus 1-click desktop screen sharing for live CV,
            essay, and code reviews.
          </p>
          <button
            type="button"
            disabled={joining}
            onClick={handleJoin}
            className="ai-gradient-bg inline-flex items-center gap-2 rounded-full px-6 py-3 text-xs font-bold text-white shadow-md disabled:opacity-50"
          >
            {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneCall className="h-4 w-4" />}
            {joining ? "Connecting to 100ms..." : "Join Audio & Screen-Share Room"}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {hasRemoteScreen && (
            <div className="overflow-hidden rounded-2xl border bg-black">
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                className="max-h-[420px] w-full object-contain"
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {peers.map((peer) => (
              <div
                key={peer.id}
                className="flex items-center gap-3 rounded-2xl border bg-background p-4"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-white">
                  {(peer.name || "M").charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">
                    {peer.name} {peer.isLocal ? "(You)" : ""}
                  </p>
                  <p className="text-[11px] text-muted-foreground capitalize">
                    {peer.roleName || "speaker"}
                  </p>
                </div>
                <Users className="h-4 w-4 text-emerald-500" />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 border-t pt-4">
            <button
              type="button"
              onClick={toggleMic}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold transition ${
                micEnabled
                  ? "border bg-background text-foreground hover:border-brand"
                  : "bg-red-500/15 text-red-600 dark:text-red-400"
              }`}
            >
              {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              {micEnabled ? "Mute Mic" : "Unmute Mic"}
            </button>

            <button
              type="button"
              onClick={toggleScreenShare}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold transition ${
                screenShared
                  ? "bg-cyan-600 text-white"
                  : "border bg-background text-foreground hover:border-cyan-500"
              }`}
            >
              {screenShared ? <MonitorOff className="h-4 w-4" /> : <MonitorUp className="h-4 w-4" />}
              {screenShared ? "Stop Sharing Screen" : "Share Desktop Screen"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
