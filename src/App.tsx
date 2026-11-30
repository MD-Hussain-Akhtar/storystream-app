import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BadgeCheck, Film, Heart, MessageCircle, SendHorizontal, Trash2 } from 'lucide-react';
import {
  ActivityItem,
  AppStatePayload,
  AuditLogEntry,
  ChatMessage,
  Creator,
  FeedFilter,
  TabKey,
  VideoItem,
} from './types';
import {
  addVideoComment,
  AuthResponse,
  clearAuthenticatedVideoCache,
  createVideoPost,
  deleteVideoComment,
  deleteVideoPost,
  fetchAppState,
  logoutAccount,
  markActivitiesRead,
  markConversationRead,
  recordVideoShare,
  restorePersistentSession,
  sendDirectMessage,
  toggleCommentLikeApi,
  toggleCreatorFollow,
  toggleVideoLike,
  updateUserProfile,
  uploadVideoMedia,
} from './lib/api';
import { clearSessionMeta, loadSessionMeta, saveSessionMeta } from './lib/sessionStorage';
import { formatCompactNumber, formatRelativeTime } from './lib/format';
import { AuthScreen } from './components/AuthScreen';
import { MobileTopHeader, Navigation } from './components/Navigation';
import { FeedView } from './components/FeedView';
import { MobileHomeFeed } from './components/MobileHomeFeed';
import { DiscoverView } from './components/DiscoverView';
import { UploadView, PublishVideoPayload } from './components/UploadView';
import { InboxView } from './components/InboxView';
import { ProfileView } from './components/ProfileView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { CallOverlay } from './components/CallOverlay';
import { WebDownloadBanner } from './components/WebDownloadBanner';
import { CommentsDrawer } from './components/CommentsDrawer';
import { ShareSheet } from './components/ShareSheet';
import { Avatar } from './components/Avatar';
import { useWebRTCCall } from './hooks/useWebRTCCall';

interface ModalFeedState {
  videos: VideoItem[];
  initialVideoId: string;
  title: string;
}

export default function App() {
  // Persistent session restoration state (checks saved session before showing AuthScreen)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [savedSessionHint] = useState(() => loadSessionMeta());

  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('forYou');
  const [isMuted, setIsMuted] = useState(true);

  const [homeTargetVideoId, setHomeTargetVideoId] = useState<string | null>(null);
  const [activeFeedVideoId, setActiveFeedVideoId] = useState<string | null>(null);

  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverTag, setDiscoverTag] = useState('all');

  const [viewingCreatorId, setViewingCreatorId] = useState<string | null>(null);
  const [activeChatPartnerId, setActiveChatPartnerId] = useState<string | null>(null);
  const [typingPartnerIds, setTypingPartnerIds] = useState<string[]>([]);
  const [modalFeed, setModalFeed] = useState<ModalFeedState | null>(null);

  const [commentsVideoId, setCommentsVideoId] = useState<string | null>(null);
  const [shareVideoId, setShareVideoId] = useState<string | null>(null);
  const [desktopCommentDraft, setDesktopCommentDraft] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [liveAuditEntries, setLiveAuditEntries] = useState<AuditLogEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);

  // Automatic session restoration on app launch & reload
  useEffect(() => {
    let cancelled = false;

    try {
      window.localStorage.removeItem('velo_app_state_v1');
    } catch {
      // Ignore storage access restrictions
    }

    const restore = async () => {
      const result = await restorePersistentSession();
      if (cancelled) return;

      if (result.status === 'authenticated') {
        const { auth } = result;
        const user = auth.state.creators[auth.state.currentUserId];
        if (auth.session) {
          saveSessionMeta(auth.session);
        } else if (user) {
          saveSessionMeta({
            userId: user.id,
            email: savedSessionHint?.email ?? '',
            role: auth.state.isAdmin ? 'admin' : 'user',
            handle: user.handle,
            displayName: user.displayName,
          });
        }
        setAuthToken(auth.token);
        setState(auth.state);
        setSessionNotice(null);
        // Open Admin Dashboard automatically for Super Admin, Home feed for regular users
        setActiveTab(auth.state.isAdmin ? 'admin' : 'home');
      } else if (result.status === 'revoked') {
        clearSessionMeta();
        clearAuthenticatedVideoCache();
        setAuthToken(null);
        setState(null);
        setSessionNotice(result.reason);
      } else {
        clearSessionMeta();
      }

      setIsCheckingSession(false);
    };

    restore();
    return () => {
      cancelled = true;
    };
  }, [savedSessionHint]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === message ? null : curr));
    }, 2400);
  }, []);

  const callState = useWebRTCCall({
    wsRef,
    currentUserId: state?.currentUserId ?? null,
    creators: state?.creators ?? {},
    onToast: showToast,
  });

  const handleCallSocketEventRef = useRef(callState.handleCallSocketEvent);
  const resetCallStateRef = useRef(callState.resetCallState);

  useEffect(() => {
    handleCallSocketEventRef.current = callState.handleCallSocketEvent;
  }, [callState.handleCallSocketEvent]);

  useEffect(() => {
    resetCallStateRef.current = callState.resetCallState;
  }, [callState.resetCallState]);

  // --- Real-Time WebSocket Connection (Presence, Direct Chat, Typing, Live Feed, Calls & Notifications) ---
  useEffect(() => {
    if (!authToken) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      resetCallStateRef.current();
      setTypingPartnerIds([]);
      return;
    }

    let closedByEffect = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closedByEffect) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token: authToken }));
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as { event?: string; payload?: Record<string, unknown> };
          const event = parsed.event;
          const payload = parsed.payload ?? {};

          if (event === 'auth:ok' || event === 'presence:update') {
            const onlineUserIds = Array.isArray(payload.onlineUserIds)
              ? (payload.onlineUserIds as string[])
              : [];
            setState((prev) => (prev ? { ...prev, onlineUserIds } : prev));
            return;
          }

          if (event && event.startsWith('call:')) {
            handleCallSocketEventRef.current(event, payload);
            return;
          }

          if (event === 'chat:message' && payload.message) {
            const incoming = payload.message as ChatMessage;
            setState((prev) => {
              if (!prev) return prev;
              // Idempotent guard against duplicate broadcasts on reconnect
              if (prev.messages.some((m) => m.id === incoming.id)) return prev;
              return {
                ...prev,
                messages: [...prev.messages, incoming],
              };
            });
            return;
          }

          if (event === 'chat:read') {
            const conversationId = String(payload.conversationId || '');
            const readerId = String(payload.readerId || '');
            const readAt = typeof payload.readAt === 'number' ? payload.readAt : Date.now();
            setState((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                messages: prev.messages.map((m) =>
                  m.conversationId === conversationId && m.recipientId === readerId && !m.readAt
                    ? { ...m, readAt }
                    : m,
                ),
              };
            });
            return;
          }

          if (event === 'chat:typing') {
            const senderId = String(payload.senderId || '');
            const isTyping = Boolean(payload.isTyping);
            if (!senderId) return;
            setTypingPartnerIds((prev) => {
              if (isTyping) {
                return prev.includes(senderId) ? prev : [...prev, senderId];
              }
              return prev.filter((id) => id !== senderId);
            });
            return;
          }

          if (event === 'activity:new' && payload.activity) {
            const incomingAct = payload.activity as ActivityItem;
            setState((prev) => {
              if (!prev) return prev;
              if (prev.activities.some((a) => a.id === incomingAct.id)) return prev;
              return {
                ...prev,
                activities: [incomingAct, ...prev.activities],
              };
            });
            return;
          }

          if (event === 'creator:joined' && payload.creator) {
            const creator = payload.creator as Creator;
            setState((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                creators: {
                  ...prev.creators,
                  [creator.id]: creator,
                },
              };
            });
            return;
          }

          if (event === 'auth:revoked') {
            const reason =
              typeof payload.reason === 'string' && payload.reason
                ? payload.reason
                : 'Your session has been revoked by an administrator.';
            closedByEffect = true;
            ws.close();
            resetCallStateRef.current();
            clearSessionMeta();
            clearAuthenticatedVideoCache();
            setAuthToken(null);
            setState(null);
            setSessionNotice(reason);
            setLiveAuditEntries([]);
            setViewingCreatorId(null);
            setActiveChatPartnerId(null);
            setModalFeed(null);
            setCommentsVideoId(null);
            setShareVideoId(null);
            setActiveTab('home');
            showToast(reason);
            return;
          }

          if (event === 'video:created' && payload.video) {
            const video = payload.video as VideoItem;
            setState((prev) => {
              if (!prev) return prev;
              if (prev.videos.some((v) => v.id === video.id)) return prev;
              return {
                ...prev,
                videos: [video, ...prev.videos],
              };
            });
            return;
          }

          if (event === 'video:deleted' && typeof payload.videoId === 'string') {
            const removedId = payload.videoId;
            setState((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                videos: prev.videos.filter((v) => v.id !== removedId),
                likedVideoIds: prev.likedVideoIds.filter((id) => id !== removedId),
              };
            });
            setCommentsVideoId((curr) => (curr === removedId ? null : curr));
            setShareVideoId((curr) => (curr === removedId ? null : curr));
            return;
          }

          if (event === 'creator:deleted' && typeof payload.creatorId === 'string') {
            const removedCreatorId = payload.creatorId;
            setState((prev) => {
              if (!prev) return prev;
              const nextCreators = { ...prev.creators };
              delete nextCreators[removedCreatorId];
              return {
                ...prev,
                creators: nextCreators,
                followedCreatorIds: prev.followedCreatorIds.filter((id) => id !== removedCreatorId),
                followerCreatorIds: prev.followerCreatorIds.filter((id) => id !== removedCreatorId),
                onlineUserIds: prev.onlineUserIds.filter((id) => id !== removedCreatorId),
              };
            });
            setViewingCreatorId((curr) => (curr === removedCreatorId ? null : curr));
            setActiveChatPartnerId((curr) => (curr === removedCreatorId ? null : curr));
            return;
          }

          if (event === 'chat:messages_purged' && Array.isArray(payload.messageIds)) {
            const purged = new Set(payload.messageIds as string[]);
            setState((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                messages: prev.messages.filter((m) => !purged.has(m.id)),
              };
            });
            return;
          }

          if (event === 'admin:audit' && payload.entry) {
            const entry = payload.entry as AuditLogEntry;
            setLiveAuditEntries((prev) => {
              if (prev.some((e) => e.id === entry.id)) return prev;
              return [entry, ...prev].slice(0, 120);
            });
          }
        } catch {
          // Ignore malformed payloads
        }
      };

      ws.onclose = () => {
        if (closedByEffect) return;
        reconnectTimer = window.setTimeout(() => {
          fetchAppState(authToken)
            .then((fresh) => {
              if (!closedByEffect) {
                setState(fresh);
                connect();
              }
            })
            .catch(async () => {
              if (closedByEffect) return;
              const restored = await restorePersistentSession();
              if (closedByEffect) return;
              if (restored.status === 'authenticated') {
                setAuthToken(restored.auth.token);
                setState(restored.auth.state);
                if (restored.auth.session) {
                  saveSessionMeta(restored.auth.session);
                }
              } else if (restored.status === 'revoked') {
                clearSessionMeta();
                clearAuthenticatedVideoCache();
                setAuthToken(null);
                setState(null);
                setSessionNotice(restored.reason);
                showToast(restored.reason);
              } else {
                connect();
              }
            });
        }, 2500);
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [authToken, showToast]);

  const handleAuthenticated = useCallback((auth: AuthResponse) => {
    if (auth.session) {
      saveSessionMeta(auth.session);
    } else {
      const user = auth.state.creators[auth.state.currentUserId];
      if (user) {
        saveSessionMeta({
          userId: user.id,
          email: '',
          role: auth.state.isAdmin ? 'admin' : 'user',
          handle: user.handle,
          displayName: user.displayName,
        });
      }
    }
    setAuthToken(auth.token);
    setState(auth.state);
    setSessionNotice(null);
    setLiveAuditEntries([]);
    // Automatically open Admin Dashboard when logging in with the Super Admin Gmail account
    setActiveTab(auth.state.isAdmin ? 'admin' : 'home');
    setFeedFilter('forYou');
    setViewingCreatorId(null);
    setActiveChatPartnerId(null);
    setModalFeed(null);
    setHomeTargetVideoId(null);
  }, []);

  const handleLogout = useCallback(async () => {
    resetCallStateRef.current();
    await logoutAccount(authToken);
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    clearSessionMeta();
    clearAuthenticatedVideoCache();
    setAuthToken(null);
    setState(null);
    setSessionNotice(null);
    setLiveAuditEntries([]);
    setViewingCreatorId(null);
    setActiveChatPartnerId(null);
    setModalFeed(null);
    setCommentsVideoId(null);
    setShareVideoId(null);
    setActiveTab('home');
  }, [authToken]);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      const msg = err instanceof Error ? err.message : fallbackMessage;
      const lower = msg.toLowerCase();
      if (
        lower.includes('blocked by an administrator') ||
        lower.includes('account no longer exists')
      ) {
        clearSessionMeta();
        clearAuthenticatedVideoCache();
        setAuthToken(null);
        setState(null);
        setSessionNotice(msg);
        setLiveAuditEntries([]);
        showToast(msg);
        return;
      }
      if (lower.includes('session expired') || lower.includes('authentication required')) {
        // Attempt silent re-authentication via persistent session cookie before signing out
        restorePersistentSession()
          .then((result) => {
            if (result.status === 'authenticated') {
              setAuthToken(result.auth.token);
              setState(result.auth.state);
              if (result.auth.session) {
                saveSessionMeta(result.auth.session);
              }
              showToast('Connection refreshed. Please retry your action.');
              return;
            }
            clearSessionMeta();
            clearAuthenticatedVideoCache();
            setAuthToken(null);
            setState(null);
            if (result.status === 'revoked') {
              setSessionNotice(result.reason);
              showToast(result.reason);
            } else {
              setSessionNotice(msg);
              showToast(msg);
            }
            setLiveAuditEntries([]);
          })
          .catch(() => {
            clearSessionMeta();
            clearAuthenticatedVideoCache();
            setAuthToken(null);
            setState(null);
            setSessionNotice(msg);
            setLiveAuditEntries([]);
            showToast(msg);
          });
        return;
      }
      showToast(msg);
    },
    [showToast],
  );

  const currentUser = state ? state.creators[state.currentUserId] ?? null : null;

  const feedVideos = useMemo(() => {
    if (!state) return [];
    if (feedFilter === 'following') {
      return state.videos.filter(
        (v) =>
          state.followedCreatorIds.includes(v.creatorId) ||
          v.creatorId === state.currentUserId,
      );
    }
    return state.videos;
  }, [state, feedFilter]);

  const followedCreators = useMemo(() => {
    if (!state) return [];
    return state.followedCreatorIds
      .map((id) => state.creators[id])
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [state]);

  const otherRegisteredCreators = useMemo(() => {
    if (!state) return [];
    return Object.values(state.creators).filter((c) => c.id !== state.currentUserId);
  }, [state]);

  const unreadInboxCount = useMemo(() => {
    if (!state) return 0;
    const unreadActs = state.activities.filter((a) => !a.read).length;
    const unreadMsgs = state.messages.filter(
      (m) => m.recipientId === state.currentUserId && !m.readAt,
    ).length;
    return unreadActs + unreadMsgs;
  }, [state]);

  const activeDesktopVideo = useMemo(() => {
    if (activeFeedVideoId) {
      return feedVideos.find((v) => v.id === activeFeedVideoId) ?? feedVideos[0] ?? null;
    }
    return feedVideos[0] ?? null;
  }, [feedVideos, activeFeedVideoId]);

  const activeDesktopCreator =
    state && activeDesktopVideo ? state.creators[activeDesktopVideo.creatorId] ?? null : null;

  const commentsVideo = useMemo(
    () =>
      state && commentsVideoId
        ? state.videos.find((v) => v.id === commentsVideoId) ?? null
        : null,
    [state, commentsVideoId],
  );

  const shareVideo = useMemo(
    () => (state && shareVideoId ? state.videos.find((v) => v.id === shareVideoId) ?? null : null),
    [state, shareVideoId],
  );

  const shareCreator = state && shareVideo ? state.creators[shareVideo.creatorId] ?? null : null;

  const syncedModalVideos = useMemo(() => {
    if (!modalFeed || !state) return [];
    const byId = new Map(state.videos.map((v) => [v.id, v]));
    return modalFeed.videos
      .map((mv) => byId.get(mv.id) ?? mv)
      .filter((v): v is VideoItem => Boolean(v));
  }, [modalFeed, state]);

  // --- Authenticated API Handlers ---

  const handleToggleLike = useCallback(
    async (videoId: string) => {
      if (!authToken) return;
      try {
        const res = await toggleVideoLike(authToken, videoId, false);
        setState(res.state);
      } catch (err) {
        handleApiError(err, 'Could not update like.');
      }
    },
    [authToken, handleApiError],
  );

  const handleForceLike = useCallback(
    async (videoId: string) => {
      if (!authToken) return;
      try {
        const res = await toggleVideoLike(authToken, videoId, true);
        setState(res.state);
      } catch (err) {
        handleApiError(err, 'Could not like video.');
      }
    },
    [authToken, handleApiError],
  );

  const handleToggleFollow = useCallback(
    async (creatorId: string) => {
      if (!authToken || !state || creatorId === state.currentUserId) return;
      try {
        const target = state.creators[creatorId];
        const res = await toggleCreatorFollow(authToken, creatorId);
        setState(res.state);
        if (target) {
          showToast(res.isFollowing ? `Following @${target.handle}` : `Unfollowed @${target.handle}`);
        }
      } catch (err) {
        handleApiError(err, 'Could not update follow status.');
      }
    },
    [authToken, state, showToast, handleApiError],
  );

  const handleAddComment = useCallback(
    async (videoId: string, text: string) => {
      if (!authToken || !text.trim()) return;
      try {
        const res = await addVideoComment(authToken, videoId, text.trim());
        setState(res.state);
      } catch (err) {
        handleApiError(err, 'Could not post comment.');
      }
    },
    [authToken, handleApiError],
  );

  const handleToggleCommentLike = useCallback(
    async (videoId: string, commentId: string) => {
      if (!authToken) return;
      try {
        const res = await toggleCommentLikeApi(authToken, videoId, commentId);
        setState(res.state);
      } catch (err) {
        handleApiError(err, 'Could not like comment.');
      }
    },
    [authToken, handleApiError],
  );

  const handleDeleteComment = useCallback(
    async (videoId: string, commentId: string) => {
      if (!authToken) return;
      try {
        const res = await deleteVideoComment(authToken, videoId, commentId);
        setState(res.state);
        showToast('Comment deleted');
      } catch (err) {
        handleApiError(err, 'Could not delete comment.');
      }
    },
    [authToken, showToast, handleApiError],
  );

  const handleShareRecorded = useCallback(
    async (videoId: string, label: string) => {
      if (!authToken) return;
      try {
        const res = await recordVideoShare(authToken, videoId);
        setState(res.state);
        showToast(label);
      } catch (err) {
        handleApiError(err, 'Could not share video.');
      }
    },
    [authToken, showToast, handleApiError],
  );

  const handleSendMessage = useCallback(
    async (recipientId: string, text: string, sharedVideoId?: string) => {
      if (!authToken) return;
      try {
        const { message } = await sendDirectMessage(authToken, {
          recipientId,
          text,
          sharedVideoId,
        });
        setState((prev) => {
          if (!prev) return prev;
          if (prev.messages.some((m) => m.id === message.id)) return prev;
          return { ...prev, messages: [...prev.messages, message] };
        });
      } catch (err) {
        handleApiError(err, 'Could not send message.');
      }
    },
    [authToken, handleApiError],
  );

  const handleSendVideoToChat = useCallback(
    async (recipientId: string, videoId: string) => {
      await handleSendMessage(recipientId, 'Shared a video', videoId);
    },
    [handleSendMessage],
  );

  const handleTypingChange = useCallback((recipientId: string, isTyping: boolean) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'chat:typing', recipientId, isTyping }));
    }
  }, []);

  const handleMarkConversationRead = useCallback(
    async (partnerId: string) => {
      if (!authToken) return;
      setState((prev) => {
        if (!prev) return prev;
        const now = Date.now();
        return {
          ...prev,
          messages: prev.messages.map((m) =>
            m.senderId === partnerId && m.recipientId === prev.currentUserId && !m.readAt
              ? { ...m, readAt: now }
              : m,
          ),
        };
      });
      await markConversationRead(authToken, partnerId);
    },
    [authToken],
  );

  const handlePublishVideo = useCallback(
    async (payload: PublishVideoPayload) => {
      if (!authToken) return;
      const { mediaId } = await uploadVideoMedia(authToken, payload.blob);
      const res = await createVideoPost(authToken, {
        mediaId,
        caption: payload.caption,
        hashtags: payload.hashtags,
        soundName: payload.soundName,
        durationSec: payload.durationSec,
        posterUrl: payload.posterUrl,
      });

      setState(res.state);
      setFeedFilter('forYou');
      setViewingCreatorId(null);
      setModalFeed(null);
      setHomeTargetVideoId(res.video.id);
      setActiveTab('home');
      showToast('Video published to the feed');
    },
    [authToken, showToast],
  );

  const handleDeleteVideo = useCallback(
    async (videoId: string) => {
      if (!authToken) return;
      try {
        const res = await deleteVideoPost(authToken, videoId);
        setState(res.state);
        showToast('Video deleted');
      } catch (err) {
        handleApiError(err, 'Could not delete video.');
      }
    },
    [authToken, showToast, handleApiError],
  );

  const handleUpdateProfile = useCallback(
    async (updates: { displayName: string; handle: string; bio: string; avatar?: string }) => {
      if (!authToken) return;
      const res = await updateUserProfile(authToken, updates);
      setState(res.state);
      showToast('Profile updated');
    },
    [authToken, showToast],
  );

  const handleMarkAllRead = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await markActivitiesRead(authToken);
      setState(res.state);
    } catch (err) {
      handleApiError(err, 'Could not update notifications.');
    }
  }, [authToken, handleApiError]);

  // Smooth Dark-Mode Splash Screen while verifying persistent saved session
  if (isCheckingSession) {
    return (
      <div className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[#18191a] px-6 text-[#e4e6eb] lg:bg-zinc-950">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#242526] ring-1 ring-[#3e4042] shadow-[0_0_40px_rgba(46,137,255,0.22)]">
            <Film className="h-8 w-8 animate-pulse text-[#2e89ff]" />
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">Velo</h1>
          <p className="mt-2 text-xs font-medium text-[#b0b3b8]">
            {savedSessionHint
              ? `Signing back in as @${savedSessionHint.handle || savedSessionHint.displayName}...`
              : 'Loading your workspace...'}
          </p>
          <div className="mt-5 h-1 w-32 overflow-hidden rounded-full bg-[#3a3b3c]">
            <div className="h-full w-1/2 animate-[pulse_1.2s_ease-in-out_infinite] rounded-full bg-[#2e89ff]" />
          </div>
        </div>
      </div>
    );
  }

  // Strict Authentication Gate: show ONLY the Sign Up / Login screen when not logged in
  if (!authToken || !state || !currentUser) {
    return (
      <div className="flex min-h-[100dvh] w-full flex-col bg-[#18191a] text-zinc-50 lg:bg-zinc-950">
        <WebDownloadBanner onToast={showToast} />
        <div className="flex-1">
          <AuthScreen
            onAuthenticated={handleAuthenticated}
            sessionNotice={sessionNotice}
            onDismissNotice={() => setSessionNotice(null)}
          />
        </div>
      </div>
    );
  }

  const handleSelectTab = (tab: TabKey) => {
    if (tab === 'admin' && !state.isAdmin) return;
    setViewingCreatorId(null);
    setModalFeed(null);
    if (tab === 'home') {
      setHomeTargetVideoId(null);
    }
    setActiveTab(tab);
  };

  const handleOpenCreator = (creatorId: string) => {
    setModalFeed(null);
    if (creatorId === state.currentUserId) {
      setViewingCreatorId(null);
      setActiveTab('profile');
    } else {
      setViewingCreatorId(creatorId);
    }
  };

  const handleStartChat = (creatorId: string) => {
    if (creatorId === state.currentUserId) return;
    setModalFeed(null);
    setViewingCreatorId(null);
    setActiveChatPartnerId(creatorId);
    setActiveTab('inbox');
  };

  const handleOpenHandleProfile = (handle: string) => {
    const found = Object.values(state.creators).find(
      (c) => c.handle.toLowerCase() === handle.toLowerCase(),
    );
    if (found) {
      handleOpenCreator(found.id);
    }
  };

  const handleHashtagClick = (tag: string) => {
    setModalFeed(null);
    setViewingCreatorId(null);
    setDiscoverTag(tag);
    setDiscoverQuery('');
    setActiveTab('discover');
  };

  const handleOpenModalVideo = (videoId: string, list: VideoItem[], title: string) => {
    setModalFeed({
      videos: list,
      initialVideoId: videoId,
      title,
    });
  };

  const handleDesktopCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDesktopVideo || !desktopCommentDraft.trim()) return;
    handleAddComment(activeDesktopVideo.id, desktopCommentDraft);
    setDesktopCommentDraft('');
  };

  const viewedCreator = viewingCreatorId ? state.creators[viewingCreatorId] ?? null : null;

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#18191a] text-[#e4e6eb] lg:bg-zinc-950 lg:text-zinc-50">
      {/* Top Download App Option (visible only when opened in web browser) */}
      <WebDownloadBanner onToast={showToast} />

      {/* Facebook-Style Mobile Top Brand Bar & Icon Tab Strip */}
      <MobileTopHeader
        activeTab={viewingCreatorId ? 'discover' : activeTab}
        unreadInboxCount={unreadInboxCount}
        currentUser={currentUser}
        isAdmin={state.isAdmin}
        onSelectTab={handleSelectTab}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Left Rail Navigation */}
        <Navigation
          activeTab={viewingCreatorId ? 'discover' : activeTab}
          unreadInboxCount={unreadInboxCount}
          followedCreators={followedCreators}
          currentUser={currentUser}
          isAdmin={state.isAdmin}
          onSelectTab={handleSelectTab}
          onSelectCreator={handleOpenCreator}
          onLogout={handleLogout}
        />

        {/* Primary Workspace */}
        <main className="relative flex min-w-0 flex-1 overflow-hidden">
        {viewedCreator ? (
          <ProfileView
            creator={viewedCreator}
            creators={state.creators}
            currentUserId={state.currentUserId}
            isOwnProfile={false}
            isFollowed={state.followedCreatorIds.includes(viewedCreator.id)}
            followsYou={state.followerCreatorIds.includes(viewedCreator.id)}
            isOnline={state.onlineUserIds.includes(viewedCreator.id)}
            allVideos={state.videos}
            likedVideoIds={state.likedVideoIds}
            followedCreatorIds={state.followedCreatorIds}
            followerCreatorIds={state.followerCreatorIds}
            onBack={() => setViewingCreatorId(null)}
            onToggleFollow={handleToggleFollow}
            onStartChat={handleStartChat}
            onStartCall={callState.startCall}
            onOpenCreator={handleOpenCreator}
            onSelectVideo={handleOpenModalVideo}
          />
        ) : activeTab === 'home' ? (
          <div className="flex h-full w-full">
            {/* Mobile Facebook-Style Social Video Feed */}
            <div className="h-full w-full lg:hidden">
              <MobileHomeFeed
                authToken={authToken}
                currentUser={currentUser}
                videos={feedVideos}
                creators={state.creators}
                likedVideoIds={state.likedVideoIds}
                followedCreatorIds={state.followedCreatorIds}
                onlineUserIds={state.onlineUserIds}
                isMuted={isMuted || Boolean(callState.activeCall)}
                feedFilter={feedFilter}
                onFeedFilterChange={setFeedFilter}
                onToggleMute={() => setIsMuted((m) => !m)}
                onToggleLike={handleToggleLike}
                onToggleFollow={handleToggleFollow}
                onOpenComments={(id) => setCommentsVideoId(id)}
                onOpenShare={(id) => setShareVideoId(id)}
                onOpenCreator={handleOpenCreator}
                onHashtagClick={handleHashtagClick}
                onGoToUpload={() => handleSelectTab('upload')}
                onOpenReelsModal={(videoId) =>
                  handleOpenModalVideo(
                    videoId,
                    feedVideos,
                    feedFilter === 'following' ? 'Following Reels' : 'Reels',
                  )
                }
                onSwitchToReels={() => {
                  if (feedVideos[0]) {
                    handleOpenModalVideo(
                      feedVideos[0].id,
                      feedVideos,
                      feedFilter === 'following' ? 'Following Reels' : 'Reels',
                    );
                  }
                }}
              />
            </div>

            {/* Desktop Full-Screen Vertical Reels Feed */}
            <div className="hidden flex-1 overflow-hidden lg:block">
              <FeedView
                authToken={authToken}
                videos={feedVideos}
                creators={state.creators}
                currentUserId={state.currentUserId}
                likedVideoIds={state.likedVideoIds}
                followedCreatorIds={state.followedCreatorIds}
                isMuted={isMuted || Boolean(callState.activeCall)}
                feedFilter={feedFilter}
                initialVideoId={homeTargetVideoId}
                onFeedFilterChange={setFeedFilter}
                onToggleMute={() => setIsMuted((m) => !m)}
                onToggleLike={handleToggleLike}
                onForceLike={handleForceLike}
                onToggleFollow={handleToggleFollow}
                onOpenComments={(id) => setCommentsVideoId(id)}
                onOpenShare={(id) => setShareVideoId(id)}
                onOpenCreator={handleOpenCreator}
                onHashtagClick={handleHashtagClick}
                onGoToUpload={() => handleSelectTab('upload')}
                onActiveVideoChange={setActiveFeedVideoId}
              />
            </div>

            {/* Wide Desktop Contextual Side Panel when a video is playing */}
            {activeDesktopVideo && activeDesktopCreator && (
              <aside className="hidden h-full w-[360px] shrink-0 flex-col border-l border-zinc-900 bg-zinc-950 xl:flex">
                <div className="border-b border-zinc-900 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleOpenCreator(activeDesktopCreator.id)}
                      className="flex min-w-0 items-center gap-3 text-left"
                    >
                      <Avatar
                        src={activeDesktopCreator.avatar}
                        alt={activeDesktopCreator.displayName}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <p className="truncate font-display text-sm font-bold text-white">
                            {activeDesktopCreator.displayName}
                          </p>
                          {activeDesktopCreator.emailVerified && (
                            <BadgeCheck className="h-3.5 w-3.5 shrink-0 fill-[#00f2ea] text-zinc-950" />
                          )}
                        </div>
                        <p className="truncate text-xs text-zinc-400">
                          @{activeDesktopCreator.handle}
                        </p>
                      </div>
                    </button>

                    {activeDesktopCreator.id !== state.currentUserId && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStartChat(activeDesktopCreator.id)}
                          aria-label={`Message @${activeDesktopCreator.handle}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-[#00f2ea] ring-1 ring-zinc-800 hover:bg-zinc-800"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFollow(activeDesktopCreator.id)}
                          className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                            state.followedCreatorIds.includes(activeDesktopCreator.id)
                              ? 'bg-zinc-900 text-zinc-200 ring-1 ring-zinc-800 hover:bg-zinc-800'
                              : 'bg-[#ff2e63] text-white hover:bg-[#ff4274]'
                          }`}
                        >
                          {state.followedCreatorIds.includes(activeDesktopCreator.id)
                            ? 'Following'
                            : 'Follow'}
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="mt-3.5 text-sm leading-relaxed text-zinc-200">
                    {activeDesktopVideo.caption}
                  </p>
                  {activeDesktopVideo.hashtags.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {activeDesktopVideo.hashtags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleHashtagClick(tag)}
                          className="text-xs font-semibold text-[#00f2ea] hover:underline"
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="mt-4 flex items-center gap-4 text-xs tabular-nums text-zinc-400">
                    <span>{formatCompactNumber(activeDesktopVideo.viewsCount)} views</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatCompactNumber(activeDesktopVideo.likesCount)} likes</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(activeDesktopVideo.createdAt)}</span>
                  </div>
                </div>

                {/* Desktop Live Comments Feed */}
                <div className="flex items-center justify-between border-b border-zinc-900 px-5 py-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                    <MessageCircle className="h-4 w-4 text-[#00f2ea]" />
                    <span className="tabular-nums">
                      {activeDesktopVideo.comments.length}{' '}
                      {activeDesktopVideo.comments.length === 1 ? 'Comment' : 'Comments'}
                    </span>
                  </div>
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                  {activeDesktopVideo.comments.length === 0 ? (
                    <p className="py-10 text-center text-xs text-zinc-500">
                      Be the first to comment on this video.
                    </p>
                  ) : (
                    activeDesktopVideo.comments.map((comment) => {
                      const canModerate =
                        state.isAdmin ||
                        comment.authorId === state.currentUserId ||
                        activeDesktopVideo.creatorId === state.currentUserId;
                      return (
                        <div key={comment.id} className="flex items-start gap-2.5">
                          <Avatar src={comment.authorAvatar} alt={comment.authorName} size="xs" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                              <span className="truncate font-semibold text-zinc-300">
                                @{comment.authorHandle}
                              </span>
                              <span>·</span>
                              <span>{formatRelativeTime(comment.createdAt)}</span>
                            </div>
                            <p className="mt-0.5 break-words text-xs leading-relaxed text-zinc-200">
                              {comment.text}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {canModerate && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteComment(activeDesktopVideo.id, comment.id)
                                }
                                aria-label="Delete comment"
                                title="Delete comment"
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-rose-500/15 hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleCommentLike(activeDesktopVideo.id, comment.id)
                              }
                              aria-label="Like comment"
                              className="flex flex-col items-center gap-0.5 text-zinc-500 hover:text-white"
                            >
                              <Heart
                                className={`h-3.5 w-3.5 ${
                                  comment.isLiked ? 'fill-[#ff2e63] text-[#ff2e63]' : ''
                                }`}
                              />
                              <span className="text-[10px] tabular-nums">
                                {formatCompactNumber(comment.likes)}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleDesktopCommentSubmit}
                  className="flex items-center gap-2 border-t border-zinc-900 p-4"
                >
                  <input
                    type="text"
                    value={desktopCommentDraft}
                    onChange={(e) => setDesktopCommentDraft(e.target.value)}
                    placeholder="Add a comment..."
                    maxLength={240}
                    className="h-10 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!desktopCommentDraft.trim()}
                    aria-label="Post comment"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ff2e63] text-white transition-colors hover:bg-[#ff4274] disabled:bg-zinc-900 disabled:text-zinc-600"
                  >
                    <SendHorizontal className="h-4 w-4" />
                  </button>
                </form>
              </aside>
            )}
          </div>
        ) : activeTab === 'discover' ? (
          <DiscoverView
            videos={state.videos}
            creators={state.creators}
            currentUserId={state.currentUserId}
            followedCreatorIds={state.followedCreatorIds}
            followerCreatorIds={state.followerCreatorIds}
            onlineUserIds={state.onlineUserIds}
            searchQuery={discoverQuery}
            selectedTag={discoverTag}
            onSearchQueryChange={setDiscoverQuery}
            onSelectedTagChange={setDiscoverTag}
            onSelectVideo={handleOpenModalVideo}
            onOpenCreator={handleOpenCreator}
            onToggleFollow={handleToggleFollow}
            onStartChat={handleStartChat}
            onStartCall={callState.startCall}
          />
        ) : activeTab === 'upload' ? (
          <UploadView
            currentUser={currentUser}
            onPublish={handlePublishVideo}
            onCancel={() => handleSelectTab('home')}
          />
        ) : activeTab === 'inbox' ? (
          <InboxView
            currentUserId={state.currentUserId}
            creators={state.creators}
            videos={state.videos}
            activities={state.activities}
            messages={state.messages}
            onlineUserIds={state.onlineUserIds}
            typingPartnerIds={typingPartnerIds}
            activeChatPartnerId={activeChatPartnerId}
            onSelectChatPartner={setActiveChatPartnerId}
            onSendMessage={(recipientId, text) => handleSendMessage(recipientId, text)}
            onTypingChange={handleTypingChange}
            onMarkConversationRead={handleMarkConversationRead}
            onMarkAllActivitiesRead={handleMarkAllRead}
            onOpenVideo={(videoId) => handleOpenModalVideo(videoId, state.videos, 'Shared Video')}
            onOpenCreator={handleOpenCreator}
            onOpenHandleProfile={handleOpenHandleProfile}
            onStartCall={callState.startCall}
          />
        ) : activeTab === 'admin' && state.isAdmin ? (
          <AdminDashboardView
            authToken={authToken}
            creators={state.creators}
            liveAuditEntries={liveAuditEntries}
            onStateUpdated={setState}
            onSelectVideo={handleOpenModalVideo}
            onOpenFeed={() => handleSelectTab('home')}
            onLogout={handleLogout}
            onToast={showToast}
          />
        ) : (
          <ProfileView
            creator={currentUser}
            creators={state.creators}
            currentUserId={state.currentUserId}
            isOwnProfile
            isAdmin={state.isAdmin}
            isFollowed={false}
            allVideos={state.videos}
            likedVideoIds={state.likedVideoIds}
            followedCreatorIds={state.followedCreatorIds}
            followerCreatorIds={state.followerCreatorIds}
            onToggleFollow={handleToggleFollow}
            onStartChat={handleStartChat}
            onOpenCreator={handleOpenCreator}
            onSelectVideo={handleOpenModalVideo}
            onDeleteVideo={handleDeleteVideo}
            onUpdateProfile={handleUpdateProfile}
            onGoToUpload={() => handleSelectTab('upload')}
            onOpenAdmin={() => handleSelectTab('admin')}
            onLogout={handleLogout}
          />
        )}
        </main>
      </div>

      {/* Full-Screen Video Player Modal */}
      <AnimatePresence>
        {modalFeed && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-45 bg-black"
          >
            <FeedView
              authToken={authToken}
              videos={syncedModalVideos}
              creators={state.creators}
              currentUserId={state.currentUserId}
              likedVideoIds={state.likedVideoIds}
              followedCreatorIds={state.followedCreatorIds}
              isMuted={isMuted || Boolean(callState.activeCall)}
              initialVideoId={modalFeed.initialVideoId}
              modalTitle={modalFeed.title}
              onCloseModal={() => setModalFeed(null)}
              onToggleMute={() => setIsMuted((m) => !m)}
              onToggleLike={handleToggleLike}
              onForceLike={handleForceLike}
              onToggleFollow={handleToggleFollow}
              onOpenComments={(id) => setCommentsVideoId(id)}
              onOpenShare={(id) => setShareVideoId(id)}
              onOpenCreator={handleOpenCreator}
              onHashtagClick={handleHashtagClick}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Comments Slide-Up Drawer */}
      <CommentsDrawer
        video={commentsVideo}
        currentUser={currentUser}
        isAdmin={state.isAdmin}
        onClose={() => setCommentsVideoId(null)}
        onAddComment={handleAddComment}
        onToggleCommentLike={handleToggleCommentLike}
        onDeleteComment={handleDeleteComment}
      />

      {/* Share Sheet with In-Chat Video Sending */}
      <ShareSheet
        video={shareVideo}
        creator={shareCreator}
        peopleToShareWith={otherRegisteredCreators}
        onClose={() => setShareVideoId(null)}
        onShareRecorded={handleShareRecorded}
        onSendVideoToChat={handleSendVideoToChat}
      />

      {/* Live WebRTC Audio & Video Call Overlay */}
      <CallOverlay
        call={callState.activeCall}
        localStream={callState.localStream}
        remoteStream={callState.remoteStream}
        isMicMuted={callState.isMicMuted}
        isCameraOff={callState.isCameraOff}
        isSpeakerMuted={callState.isSpeakerMuted}
        isFrontCamera={callState.isFrontCamera}
        remoteAudioMuted={callState.remoteAudioMuted}
        remoteVideoOff={callState.remoteVideoOff}
        onAccept={callState.acceptCall}
        onReject={callState.rejectCall}
        onEnd={() => callState.endCall('ended')}
        onToggleMic={callState.toggleMic}
        onToggleCamera={callState.toggleCamera}
        onSwitchCamera={callState.switchCamera}
        onToggleSpeaker={callState.toggleSpeaker}
      />

      {/* Subtle Floating Toast Feedback */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.18 }}
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed left-1/2 top-5 z-[80] -translate-x-1/2 rounded-xl border border-zinc-800 bg-zinc-900/95 px-4 py-2.5 text-xs font-semibold text-white shadow-2xl backdrop-blur-md"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
