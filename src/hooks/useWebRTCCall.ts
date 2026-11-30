import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActiveCallSession, CallMode, Creator } from '../types';
import { callTone } from '../lib/ringtone';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface UseWebRTCCallOptions {
  wsRef: React.MutableRefObject<WebSocket | null>;
  currentUserId: string | null;
  creators: Record<string, Creator>;
  onToast: (message: string) => void;
}

export function useWebRTCCall({
  wsRef,
  currentUserId,
  creators,
  onToast,
}: UseWebRTCCallOptions) {
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [isFrontCamera, setIsFrontCamera] = useState(true);
  const [remoteAudioMuted, setRemoteAudioMuted] = useState(false);
  const [remoteVideoOff, setRemoteVideoOff] = useState(false);

  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const ringTimeoutRef = useRef<number | null>(null);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const isMicMutedRef = useRef(false);
  const isCameraOffRef = useRef(false);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const sendWs = useCallback(
    (payload: Record<string, unknown>): boolean => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return false;
      }
      ws.send(JSON.stringify(payload));
      return true;
    },
    [wsRef],
  );

  const cleanupMediaAndPeer = useCallback(() => {
    callTone.stop();
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }

    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // Ignore teardown errors
      }
      pcRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      localStreamRef.current = null;
    }

    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      remoteStreamRef.current = null;
    }

    pendingIceRef.current = [];
    facingModeRef.current = 'user';
    isMicMutedRef.current = false;
    isCameraOffRef.current = false;

    setLocalStream(null);
    setRemoteStream(null);
    setIsMicMuted(false);
    setIsCameraOff(false);
    setIsSpeakerMuted(false);
    setIsFrontCamera(true);
    setRemoteAudioMuted(false);
    setRemoteVideoOff(false);
  }, []);

  const resetCallState = useCallback(() => {
    cleanupMediaAndPeer();
    activeCallRef.current = null;
    setActiveCall(null);
  }, [cleanupMediaAndPeer]);

  // Clean up camera/mic/peer on unmount
  useEffect(() => {
    return () => {
      cleanupMediaAndPeer();
    };
  }, [cleanupMediaAndPeer]);

  const acquireLocalMedia = useCallback(async (mode: CallMode): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onToast('Audio/video calling is not supported in this browser.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video:
          mode === 'video'
            ? {
                facingMode: 'user',
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : false,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      facingModeRef.current = 'user';
      setIsFrontCamera(true);
      isMicMutedRef.current = false;
      isCameraOffRef.current = mode === 'audio';
      setIsMicMuted(false);
      setIsCameraOff(mode === 'audio');
      return stream;
    } catch {
      onToast(
        mode === 'video'
          ? 'Camera and microphone permission is required for video calls.'
          : 'Microphone permission is required for audio calls.',
      );
      return null;
    }
  }, [onToast]);

  const createPeerConnection = useCallback(
    (callId: string, stream: MediaStream): RTCPeerConnection => {
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // Ignore
        }
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      const remote = new MediaStream();
      remoteStreamRef.current = remote;
      setRemoteStream(remote);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        const incomingStreams = event.streams;
        if (incomingStreams && incomingStreams[0]) {
          incomingStreams[0].getTracks().forEach((track) => {
            if (!remote.getTracks().some((t) => t.id === track.id)) {
              remote.addTrack(track);
            }
          });
        } else if (event.track) {
          if (!remote.getTracks().some((t) => t.id === event.track.id)) {
            remote.addTrack(event.track);
          }
        }
        // Trigger React re-render with fresh MediaStream reference containing updated tracks
        setRemoteStream(new MediaStream(remote.getTracks()));
        setActiveCall((prev) =>
          prev && prev.callId === callId
            ? { ...prev, status: 'connected', connectedAt: prev.connectedAt ?? Date.now() }
            : prev,
        );
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'call:signal',
            callId,
            signalType: 'ice-candidate',
            data: event.candidate.toJSON(),
          });
        }
      };

      const markConnectedIfReady = () => {
        if (
          pc.connectionState === 'connected' ||
          pc.iceConnectionState === 'connected' ||
          pc.iceConnectionState === 'completed'
        ) {
          callTone.stop();
          setActiveCall((prev) =>
            prev && prev.callId === callId
              ? { ...prev, status: 'connected', connectedAt: prev.connectedAt ?? Date.now() }
              : prev,
          );
        } else if (pc.connectionState === 'failed') {
          sendWs({ type: 'call:end', callId, reason: 'ended' });
          resetCallState();
          onToast('Call connection lost.');
        }
      };

      pc.onconnectionstatechange = markConnectedIfReady;
      pc.oniceconnectionstatechange = markConnectedIfReady;

      return pc;
    },
    [sendWs, resetCallState, onToast],
  );

  const flushPendingIceCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const endCall = useCallback(
    (reason = 'ended') => {
      const current = activeCallRef.current;
      if (current) {
        sendWs({
          type: current.status === 'outgoing' ? 'call:reject' : 'call:end',
          callId: current.callId,
          reason: current.status === 'outgoing' ? (reason === 'timeout' ? 'timeout' : 'cancelled') : reason,
        });
      }
      resetCallState();
    },
    [sendWs, resetCallState],
  );

  const startCall = useCallback(
    async (peerId: string, mode: CallMode) => {
      if (!currentUserId || peerId === currentUserId) return;
      if (activeCallRef.current) {
        onToast('You are already in a call.');
        return;
      }
      const peer = creators[peerId];
      if (!peer) {
        onToast('User not found.');
        return;
      }
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        onToast('Reconnecting to server. Please try again in a moment.');
        return;
      }

      const stream = await acquireLocalMedia(mode);
      if (!stream) return;

      const sent = sendWs({
        type: 'call:initiate',
        targetUserId: peerId,
        mode,
      });
      if (!sent) {
        cleanupMediaAndPeer();
        onToast('Could not place call right now.');
      }
    },
    [currentUserId, creators, wsRef, acquireLocalMedia, sendWs, cleanupMediaAndPeer, onToast],
  );

  const acceptCall = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current || current.status !== 'incoming') return;

    callTone.stop();
    const stream = await acquireLocalMedia(current.mode);
    if (!stream) {
      sendWs({ type: 'call:reject', callId: current.callId, reason: 'declined' });
      resetCallState();
      return;
    }

    createPeerConnection(current.callId, stream);
    setActiveCall((prev) => (prev ? { ...prev, status: 'connecting' } : prev));
    sendWs({ type: 'call:accept', callId: current.callId });
  }, [acquireLocalMedia, createPeerConnection, sendWs, resetCallState]);

  const rejectCall = useCallback(() => {
    const current = activeCallRef.current;
    if (current) {
      sendWs({ type: 'call:reject', callId: current.callId, reason: 'declined' });
    }
    resetCallState();
  }, [sendWs, resetCallState]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    const current = activeCallRef.current;
    if (!stream) return;
    const nextMuted = !isMicMutedRef.current;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    isMicMutedRef.current = nextMuted;
    setIsMicMuted(nextMuted);
    if (current) {
      sendWs({
        type: 'call:media_state',
        callId: current.callId,
        audioMuted: nextMuted,
        videoOff: isCameraOffRef.current,
      });
    }
  }, [sendWs]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    const current = activeCallRef.current;
    if (!stream || !current || current.mode !== 'video') return;
    const nextOff = !isCameraOffRef.current;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextOff;
    });
    isCameraOffRef.current = nextOff;
    setIsCameraOff(nextOff);
    sendWs({
      type: 'call:media_state',
      callId: current.callId,
      audioMuted: isMicMutedRef.current,
      videoOff: nextOff,
    });
  }, [sendWs]);

  const switchCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const current = activeCallRef.current;
    if (!stream || !current || current.mode !== 'video') return;
    if (!navigator.mediaDevices?.getUserMedia) return;

    const nextFacing = facingModeRef.current === 'user' ? 'environment' : 'user';
    try {
      const nextVideoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      });
      const newVideoTrack = nextVideoStream.getVideoTracks()[0];
      if (!newVideoTrack) return;
      newVideoTrack.enabled = !isCameraOffRef.current;

      const oldVideoTracks = stream.getVideoTracks();
      oldVideoTracks.forEach((t) => {
        stream.removeTrack(t);
        t.stop();
      });
      stream.addTrack(newVideoTrack);

      const pc = pcRef.current;
      if (pc) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack);
        }
      }

      facingModeRef.current = nextFacing;
      setIsFrontCamera(nextFacing === 'user');
      setLocalStream(new MediaStream(stream.getTracks()));
    } catch {
      onToast('Could not switch camera on this device.');
    }
  }, [onToast]);

  const toggleSpeaker = useCallback(() => {
    setIsSpeakerMuted((prev) => !prev);
  }, []);

  const handleCallSocketEvent = useCallback(
    async (event: string, payload: Record<string, unknown>) => {
      if (event === 'call:ringing') {
        const callId = String(payload.callId || '');
        const targetUserId = String(payload.targetUserId || '');
        const peer = payload.peer as Creator | undefined;
        const mode: CallMode = payload.mode === 'video' ? 'video' : 'audio';
        if (!callId || !peer) return;

        const session: ActiveCallSession = {
          callId,
          peerId: targetUserId,
          peer,
          mode,
          status: 'outgoing',
          direction: 'outgoing',
        };
        activeCallRef.current = session;
        setActiveCall(session);
        callTone.startOutgoingDial();

        if (ringTimeoutRef.current !== null) {
          window.clearTimeout(ringTimeoutRef.current);
        }
        ringTimeoutRef.current = window.setTimeout(() => {
          if (activeCallRef.current?.callId === callId && activeCallRef.current.status === 'outgoing') {
            endCall('timeout');
            onToast(`No answer from @${peer.handle}`);
          }
        }, 45000);
        return;
      }

      if (event === 'call:incoming') {
        const callId = String(payload.callId || '');
        const callerId = String(payload.callerId || '');
        const caller = payload.caller as Creator | undefined;
        const mode: CallMode = payload.mode === 'video' ? 'video' : 'audio';
        if (!callId || !caller) return;

        const session: ActiveCallSession = {
          callId,
          peerId: callerId,
          peer: caller,
          mode,
          status: 'incoming',
          direction: 'incoming',
        };
        activeCallRef.current = session;
        setActiveCall(session);
        callTone.startIncomingRing();
        return;
      }

      if (event === 'call:accepted') {
        const callId = String(payload.callId || '');
        const current = activeCallRef.current;
        if (!current || current.callId !== callId) return;

        callTone.stop();
        if (ringTimeoutRef.current !== null) {
          window.clearTimeout(ringTimeoutRef.current);
          ringTimeoutRef.current = null;
        }

        const stream = localStreamRef.current ?? (await acquireLocalMedia(current.mode));
        if (!stream) {
          endCall('ended');
          return;
        }

        setActiveCall((prev) => (prev ? { ...prev, status: 'connecting' } : prev));
        const pc = createPeerConnection(callId, stream);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWs({
            type: 'call:signal',
            callId,
            signalType: 'offer',
            data: pc.localDescription,
          });
        } catch {
          endCall('ended');
          onToast('Could not establish call connection.');
        }
        return;
      }

      if (event === 'call:signal') {
        const callId = String(payload.callId || '');
        const signalType = String(payload.signalType || '');
        const data = payload.data as RTCSessionDescriptionInit | RTCIceCandidateInit | undefined;
        const current = activeCallRef.current;
        if (!current || current.callId !== callId || !data) return;

        let pc = pcRef.current;
        if (!pc && signalType === 'offer') {
          const stream = localStreamRef.current ?? (await acquireLocalMedia(current.mode));
          if (!stream) {
            endCall('ended');
            return;
          }
          pc = createPeerConnection(callId, stream);
        }
        if (!pc) return;

        try {
          if (signalType === 'offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(data as RTCSessionDescriptionInit));
            await flushPendingIceCandidates(pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({
              type: 'call:signal',
              callId,
              signalType: 'answer',
              data: pc.localDescription,
            });
          } else if (signalType === 'answer') {
            await pc.setRemoteDescription(new RTCSessionDescription(data as RTCSessionDescriptionInit));
            await flushPendingIceCandidates(pc);
          } else if (signalType === 'ice-candidate') {
            if (pc.remoteDescription && pc.remoteDescription.type) {
              await pc.addIceCandidate(new RTCIceCandidate(data as RTCIceCandidateInit));
            } else {
              pendingIceRef.current.push(data as RTCIceCandidateInit);
            }
          }
        } catch {
          // Ignore invalid/out-of-order signaling frames during teardown
        }
        return;
      }

      if (event === 'call:media_state') {
        const callId = String(payload.callId || '');
        if (activeCallRef.current?.callId !== callId) return;
        setRemoteAudioMuted(Boolean(payload.audioMuted));
        setRemoteVideoOff(Boolean(payload.videoOff));
        return;
      }

      if (event === 'call:ended') {
        const callId = String(payload.callId || '');
        const reason = String(payload.reason || 'ended');
        const current = activeCallRef.current;
        if (current && current.callId === callId) {
          const peerHandle = current.peer.handle;
          resetCallState();
          if (reason === 'declined') {
            onToast(`@${peerHandle} declined the call`);
          } else if (reason === 'disconnected') {
            onToast(`@${peerHandle} disconnected`);
          } else if (reason === 'cancelled') {
            onToast('Call cancelled');
          } else if (reason === 'timeout') {
            onToast(`Missed call`);
          } else {
            onToast('Call ended');
          }
        }
        return;
      }

      if (event === 'call:error' || event === 'call:busy') {
        const errorMsg =
          typeof payload.error === 'string' && payload.error
            ? payload.error
            : 'Call could not be connected.';
        resetCallState();
        onToast(errorMsg);
      }
    },
    [
      acquireLocalMedia,
      createPeerConnection,
      flushPendingIceCandidates,
      sendWs,
      endCall,
      resetCallState,
      onToast,
    ],
  );

  return {
    activeCall,
    localStream,
    remoteStream,
    isMicMuted,
    isCameraOff,
    isSpeakerMuted,
    isFrontCamera,
    remoteAudioMuted,
    remoteVideoOff,
    startCall,
    acceptCall,
    rejectCall,
    endCall,
    toggleMic,
    toggleCamera,
    switchCamera,
    toggleSpeaker,
    handleCallSocketEvent,
    resetCallState,
  };
}
