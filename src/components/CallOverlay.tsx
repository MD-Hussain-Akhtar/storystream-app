import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ActiveCallSession } from '../types';
import { Avatar } from './Avatar';

interface CallOverlayProps {
  call: ActiveCallSession | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMicMuted: boolean;
  isCameraOff: boolean;
  isSpeakerMuted: boolean;
  isFrontCamera: boolean;
  remoteAudioMuted: boolean;
  remoteVideoOff: boolean;
  onAccept: () => void;
  onReject: () => void;
  onEnd: () => void;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onToggleSpeaker: () => void;
}

function formatTimer(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CallOverlay({
  call,
  localStream,
  remoteStream,
  isMicMuted,
  isCameraOff,
  isSpeakerMuted,
  isFrontCamera,
  remoteAudioMuted,
  remoteVideoOff,
  onAccept,
  onReject,
  onEnd,
  onToggleMic,
  onToggleCamera,
  onSwitchCamera,
  onToggleSpeaker,
}: CallOverlayProps) {
  const [isMinimized, setIsMinimized] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  // Reset minimized state when a new call starts or ends
  useEffect(() => {
    if (!call) {
      setIsMinimized(false);
      setElapsedSec(0);
    } else if (call.status === 'incoming') {
      setIsMinimized(false);
    }
  }, [call?.callId, call?.status]);

  // Live call duration timer
  useEffect(() => {
    if (!call || call.status !== 'connected' || !call.connectedAt) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - (call.connectedAt ?? Date.now())) / 1000)));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [call?.callId, call?.status, call?.connectedAt]);

  // Always keep remote audio bound to dedicated <audio> so minimizing never drops sound
  useEffect(() => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    audioEl.srcObject = remoteStream;
    audioEl.muted = isSpeakerMuted;
    if (remoteStream) {
      audioEl.play().catch(() => {});
    }
  }, [remoteStream, isSpeakerMuted, call?.callId]);

  // Bind remote video stream
  useEffect(() => {
    const videoEl = remoteVideoRef.current;
    if (!videoEl) return;
    videoEl.srcObject = remoteStream;
    if (remoteStream) {
      videoEl.play().catch(() => {});
    }
  }, [remoteStream, isMinimized, call?.callId, call?.mode, call?.status]);

  // Bind local camera preview stream
  useEffect(() => {
    const videoEl = localVideoRef.current;
    if (!videoEl) return;
    videoEl.srcObject = localStream;
    if (localStream) {
      videoEl.play().catch(() => {});
    }
  }, [localStream, isMinimized, isCameraOff, call?.callId, call?.mode]);

  const hasRemoteVideoTrack = Boolean(
    remoteStream &&
      remoteStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
      !remoteVideoOff,
  );

  const hasLocalVideoTrack = Boolean(
    localStream &&
      localStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
      !isCameraOff,
  );

  const statusLine = !call
    ? ''
    : call.status === 'outgoing'
      ? 'Calling...'
      : call.status === 'connecting'
        ? 'Connecting...'
        : call.status === 'incoming'
          ? call.mode === 'video'
            ? 'Incoming Video Call'
            : 'Incoming Audio Call'
          : formatTimer(elapsedSec);

  return (
    <>
      {/* Persistent audio element for uninterrupted remote voice playback */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <AnimatePresence>
        {call && call.status === 'incoming' && (
          <motion.div
            key="incoming-call"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label={`Incoming ${call.mode} call from ${call.peer.displayName}`}
              className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-7 text-center shadow-2xl"
            >
              <div className="mb-3 inline-flex items-center gap-2 text-xs font-semibold text-[#00f2ea]">
                {call.mode === 'video' ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <Phone className="h-4 w-4" />
                )}
                <span>{call.mode === 'video' ? 'Incoming Video Call' : 'Incoming Audio Call'}</span>
              </div>

              <div className="mx-auto my-4 flex h-24 w-24 items-center justify-center rounded-full ring-2 ring-[#00f2ea]/60 ring-offset-4 ring-offset-zinc-950">
                <Avatar src={call.peer.avatar} alt={call.peer.displayName} size="xl" />
              </div>

              <h2 className="font-display text-xl font-bold text-white">{call.peer.displayName}</h2>
              <p className="mt-1 text-sm text-zinc-400">@{call.peer.handle}</p>

              <div className="mt-8 flex items-center justify-center gap-8">
                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={onReject}
                    aria-label="Decline call"
                    className="flex h-15 w-15 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition-transform hover:bg-rose-500 active:scale-95"
                  >
                    <PhoneOff className="h-6 w-6" />
                  </button>
                  <span className="text-xs font-medium text-zinc-400">Decline</span>
                </div>

                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={onAccept}
                    aria-label="Accept call"
                    className="flex h-15 w-15 items-center justify-center rounded-full bg-emerald-500 text-zinc-950 shadow-lg transition-transform hover:bg-emerald-400 active:scale-95"
                  >
                    {call.mode === 'video' ? (
                      <Video className="h-6 w-6" />
                    ) : (
                      <Phone className="h-6 w-6" />
                    )}
                  </button>
                  <span className="text-xs font-medium text-zinc-200">Accept</span>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {call && call.status !== 'incoming' && isMinimized && (
          <motion.div
            key="minimized-call"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.18 }}
            className="fixed left-1/2 top-4 z-[70] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md"
          >
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <Avatar src={call.peer.avatar} alt={call.peer.displayName} size="sm" />
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold text-white">
                  {call.peer.displayName}
                </p>
                <p className="flex items-center gap-1.5 text-xs tabular-nums text-[#00f2ea]">
                  {call.mode === 'video' ? (
                    <Video className="h-3 w-3 shrink-0" />
                  ) : (
                    <Phone className="h-3 w-3 shrink-0" />
                  )}
                  <span>{statusLine}</span>
                </p>
              </div>
            </button>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleMic}
                aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                  isMicMuted
                    ? 'bg-zinc-800 text-rose-400'
                    : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                }`}
              >
                {isMicMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setIsMinimized(false)}
                aria-label="Expand call"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onEnd}
                aria-label="End call"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white hover:bg-rose-500"
              >
                <PhoneOff className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}

        {call && call.status !== 'incoming' && !isMinimized && (
          <motion.div
            key="fullscreen-call"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[70] flex flex-col bg-zinc-950 text-white"
          >
            {/* Main Video or Audio Stage */}
            <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-950">
              {call.mode === 'video' ? (
                <>
                  {/* Remote Video Feed */}
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`h-full w-full object-cover transition-opacity duration-200 ${
                      hasRemoteVideoTrack && call.status === 'connected' ? 'opacity-100' : 'opacity-0'
                    }`}
                  />

                  {/* Remote Fallback Avatar when connecting or remote camera is off */}
                  {(!hasRemoteVideoTrack || call.status !== 'connected') && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950 px-6 text-center">
                      <div className="rounded-full p-1 ring-2 ring-[#00f2ea]/50">
                        <Avatar src={call.peer.avatar} alt={call.peer.displayName} size="xl" />
                      </div>
                      <h2 className="mt-5 font-display text-2xl font-bold text-white">
                        {call.peer.displayName}
                      </h2>
                      <p className="mt-1 text-sm text-zinc-400">
                        {call.status === 'connected' && remoteVideoOff
                          ? 'Camera is turned off'
                          : statusLine}
                      </p>
                    </div>
                  )}

                  {/* Local Picture-in-Picture Camera Preview */}
                  <div className="absolute right-4 top-20 z-20 h-40 w-28 overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-900 shadow-2xl sm:right-6 sm:top-24 sm:h-48 sm:w-36">
                    {hasLocalVideoTrack ? (
                      <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`h-full w-full object-cover ${
                          isFrontCamera ? '-scale-x-100' : ''
                        }`}
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-zinc-900 text-zinc-400">
                        <VideoOff className="h-5 w-5" />
                        <span className="text-[11px] font-medium">Camera off</span>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* Audio Call Centered Stage */
                <div className="relative flex h-full w-full flex-col items-center justify-center px-6 text-center">
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-zinc-900/70 via-zinc-950 to-zinc-950" />
                  <div className="relative z-10 flex flex-col items-center">
                    <div
                      className={`rounded-full p-1.5 transition-shadow duration-300 ${
                        call.status === 'connected'
                          ? 'ring-2 ring-[#00f2ea]/70 ring-offset-4 ring-offset-zinc-950'
                          : 'ring-2 ring-zinc-700 ring-offset-4 ring-offset-zinc-950'
                      }`}
                    >
                      <Avatar src={call.peer.avatar} alt={call.peer.displayName} size="xl" />
                    </div>

                    <h2 className="mt-6 font-display text-2xl font-bold tracking-tight text-white">
                      {call.peer.displayName}
                    </h2>
                    <p className="mt-1 text-sm text-zinc-400">@{call.peer.handle}</p>

                    <div className="mt-4 flex items-center gap-2 text-sm font-medium tabular-nums text-[#00f2ea]">
                      <Phone className="h-4 w-4" />
                      <span>{statusLine}</span>
                    </div>

                    {remoteAudioMuted && call.status === 'connected' && (
                      <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                        <MicOff className="h-3.5 w-3.5" />
                        <span>@{call.peer.handle} is muted</span>
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Top Overlay Scrim Header */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/40 to-transparent px-4 pb-8 pt-5 pt-safe sm:px-6">
                <div className="pointer-events-auto flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsMinimized(true)}
                    aria-label="Minimize call"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md transition-colors hover:bg-black/75"
                  >
                    <Minimize2 className="h-5 w-5" />
                  </button>
                  <div>
                    <p className="font-display text-sm font-bold text-white">
                      {call.peer.displayName}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs tabular-nums text-zinc-300">
                      <span>{call.mode === 'video' ? 'Video Call' : 'Audio Call'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{statusLine}</span>
                      {remoteAudioMuted && call.status === 'connected' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300">Muted</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* Bottom Thumb-Zone Call Controls */}
              <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pb-8 pt-10 pb-safe">
                <div className="mx-auto flex max-w-md items-center justify-center gap-4 sm:gap-5">
                  <button
                    type="button"
                    onClick={onToggleMic}
                    aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
                    className={`flex h-14 w-14 flex-col items-center justify-center rounded-full transition-colors ${
                      isMicMuted
                        ? 'bg-white text-zinc-950'
                        : 'bg-zinc-900/90 text-white ring-1 ring-zinc-700/80 hover:bg-zinc-800'
                    }`}
                  >
                    {isMicMuted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
                  </button>

                  {call.mode === 'video' && (
                    <button
                      type="button"
                      onClick={onToggleCamera}
                      aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                      className={`flex h-14 w-14 items-center justify-center rounded-full transition-colors ${
                        isCameraOff
                          ? 'bg-white text-zinc-950'
                          : 'bg-zinc-900/90 text-white ring-1 ring-zinc-700/80 hover:bg-zinc-800'
                      }`}
                    >
                      {isCameraOff ? <VideoOff className="h-6 w-6" /> : <Video className="h-6 w-6" />}
                    </button>
                  )}

                  {call.mode === 'video' && (
                    <button
                      type="button"
                      onClick={onSwitchCamera}
                      aria-label="Switch camera"
                      className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-900/90 text-white ring-1 ring-zinc-700/80 transition-colors hover:bg-zinc-800"
                    >
                      <RefreshCw className="h-5 w-5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onToggleSpeaker}
                    aria-label={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                    className={`flex h-14 w-14 items-center justify-center rounded-full transition-colors ${
                      isSpeakerMuted
                        ? 'bg-white text-zinc-950'
                        : 'bg-zinc-900/90 text-white ring-1 ring-zinc-700/80 hover:bg-zinc-800'
                    }`}
                  >
                    {isSpeakerMuted ? (
                      <VolumeX className="h-6 w-6" />
                    ) : (
                      <Volume2 className="h-6 w-6" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onEnd}
                    aria-label="End call"
                    className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition-transform hover:bg-rose-500 active:scale-95"
                  >
                    <PhoneOff className="h-6 w-6" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
