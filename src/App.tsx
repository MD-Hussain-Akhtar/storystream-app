import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BadgeCheck, Heart, MessageCircle, SendHorizontal } from 'lucide-react';
import { AppStatePayload, FeedFilter, TabKey, VideoItem } from './types';
import {
  addVideoComment,
  AuthResponse,
  clearAuthenticatedVideoCache,
  createVideoPost,
  deleteVideoPost,
  logoutAccount,
  markActivitiesRead,
  recordVideoShare,
  toggleCommentLikeApi,
  toggleCreatorFollow,
  toggleVideoLike,
  updateUserProfile,
  uploadVideoMedia,
} from './lib/api';
import { formatCompactNumber, formatRelativeTime } from './lib/format';
import { AuthScreen } from './components/AuthScreen';
import { Navigation } from './components/Navigation';
import { FeedView } from './components/FeedView';
import { DiscoverView } from './components/DiscoverView';
import { UploadView, PublishVideoPayload } from './components/UploadView';
import { InboxView } from './components/InboxView';
import { ProfileView } from './components/ProfileView';
import { CommentsDrawer } from './components/CommentsDrawer';
import { ShareSheet } from './components/ShareSheet';
import { Avatar } from './components/Avatar';

interface ModalFeedState {
  videos: VideoItem[];
  initialVideoId: string;
  title: string;
}

export default function App() {
  // Strict memory-only authentication state: starts unauthenticated so AuthScreen is shown first
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [state, setState] = useState<AppStatePayload | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('forYou');
  const [isMuted, setIsMuted] = useState(true);

  const [homeTargetVideoId, setHomeTargetVideoId] = useState<string | null>(null);
  const [activeFeedVideoId, setActiveFeedVideoId] = useState<string | null>(null);

  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverTag, setDiscoverTag] = useState('all');

  const [viewingCreatorId, setViewingCreatorId] = useState<string | null>(null);
  const [modalFeed, setModalFeed] = useState<ModalFeedState | null>(null);

  const [commentsVideoId, setCommentsVideoId] = useState<string | null>(null);
  const [shareVideoId, setShareVideoId] = useState<string | null>(null);
  const [desktopCommentDraft, setDesktopCommentDraft] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Clear any legacy dummy state from localStorage on boot
  useEffect(() => {
    try {
      window.localStorage.removeItem('velo_app_state_v1');
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === message ? null : curr));
    }, 2400);
  }, []);

  const handleAuthenticated = useCallback((auth: AuthResponse) => {
    setAuthToken(auth.token);
    setState(auth.state);
    setActiveTab('home');
    setFeedFilter('forYou');
    setViewingCreatorId(null);
    setModalFeed(null);
    setHomeTargetVideoId(null);
  }, []);

  const handleLogout = useCallback(async () => {
    if (authToken) {
      await logoutAccount(authToken);
    }
    clearAuthenticatedVideoCache();
    setAuthToken(null);
    setState(null);
    setViewingCreatorId(null);
    setModalFeed(null);
    setCommentsVideoId(null);
    setShareVideoId(null);
    setActiveTab('home');
  }, [authToken]);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      const msg = err instanceof Error ? err.message : fallbackMessage;
      if (msg.toLowerCase().includes('session expired') || msg.toLowerCase().includes('authentication required')) {
        clearAuthenticatedVideoCache();
        setAuthToken(null);
        setState(null);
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

  const unreadInboxCount = useMemo(
    () => (state ? state.activities.filter((a) => !a.read).length : 0),
    [state],
  );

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

  // Strict Authentication Gate: show ONLY the Sign Up / Login screen when not logged in
  if (!authToken || !state || !currentUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const handleSelectTab = (tab: TabKey) => {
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
    <div className="flex h-[100dvh] w-full overflow-hidden bg-zinc-950 text-zinc-50">
      {/* Responsive Left Rail (Desktop) & Fixed Bottom Bar (Mobile) */}
      <Navigation
        activeTab={viewingCreatorId ? 'discover' : activeTab}
        unreadInboxCount={unreadInboxCount}
        followedCreators={followedCreators}
        currentUser={currentUser}
        onSelectTab={handleSelectTab}
        onSelectCreator={handleOpenCreator}
        onLogout={handleLogout}
      />

      {/* Primary Workspace */}
      <main className="relative flex min-w-0 flex-1 overflow-hidden">
        {viewedCreator ? (
          <ProfileView
            creator={viewedCreator}
            isOwnProfile={false}
            isFollowed={state.followedCreatorIds.includes(viewedCreator.id)}
            allVideos={state.videos}
            likedVideoIds={state.likedVideoIds}
            onBack={() => setViewingCreatorId(null)}
            onToggleFollow={handleToggleFollow}
            onSelectVideo={handleOpenModalVideo}
          />
        ) : activeTab === 'home' ? (
          <div className="flex h-full w-full">
            <div className="flex-1 overflow-hidden">
              <FeedView
                authToken={authToken}
                videos={feedVideos}
                creators={state.creators}
                currentUserId={state.currentUserId}
                likedVideoIds={state.likedVideoIds}
                followedCreatorIds={state.followedCreatorIds}
                isMuted={isMuted}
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
              <aside className="hidden h-[100dvh] w-[360px] shrink-0 flex-col border-l border-zinc-900 bg-zinc-950 xl:flex">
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
                          {activeDesktopCreator.verified && (
                            <BadgeCheck className="h-3.5 w-3.5 shrink-0 fill-[#00f2ea] text-zinc-950" />
                          )}
                        </div>
                        <p className="truncate text-xs text-zinc-400">
                          @{activeDesktopCreator.handle}
                        </p>
                      </div>
                    </button>

                    {activeDesktopCreator.id !== state.currentUserId && (
                      <button
                        type="button"
                        onClick={() => handleToggleFollow(activeDesktopCreator.id)}
                        className={`min-h-[36px] shrink-0 rounded-xl px-4 py-1.5 text-xs font-semibold transition-colors ${
                          state.followedCreatorIds.includes(activeDesktopCreator.id)
                            ? 'bg-zinc-900 text-zinc-200 ring-1 ring-zinc-800 hover:bg-zinc-800'
                            : 'bg-[#ff2e63] text-white hover:bg-[#ff4274]'
                        }`}
                      >
                        {state.followedCreatorIds.includes(activeDesktopCreator.id)
                          ? 'Following'
                          : 'Follow'}
                      </button>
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
                    activeDesktopVideo.comments.map((comment) => (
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
                    ))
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
            searchQuery={discoverQuery}
            selectedTag={discoverTag}
            onSearchQueryChange={setDiscoverQuery}
            onSelectedTagChange={setDiscoverTag}
            onSelectVideo={handleOpenModalVideo}
            onOpenCreator={handleOpenCreator}
            onToggleFollow={handleToggleFollow}
          />
        ) : activeTab === 'upload' ? (
          <UploadView
            currentUser={currentUser}
            onPublish={handlePublishVideo}
            onCancel={() => handleSelectTab('home')}
          />
        ) : activeTab === 'inbox' ? (
          <InboxView
            activities={state.activities}
            videos={state.videos}
            onMarkAllRead={handleMarkAllRead}
            onOpenVideo={(videoId) => handleOpenModalVideo(videoId, state.videos, 'Activity')}
            onOpenHandleProfile={handleOpenHandleProfile}
          />
        ) : (
          <ProfileView
            creator={currentUser}
            isOwnProfile
            isFollowed={false}
            allVideos={state.videos}
            likedVideoIds={state.likedVideoIds}
            followingCountOverride={state.followedCreatorIds.length}
            onToggleFollow={handleToggleFollow}
            onSelectVideo={handleOpenModalVideo}
            onDeleteVideo={handleDeleteVideo}
            onUpdateProfile={handleUpdateProfile}
            onGoToUpload={() => handleSelectTab('upload')}
            onLogout={handleLogout}
          />
        )}
      </main>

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
              isMuted={isMuted}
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
        onClose={() => setCommentsVideoId(null)}
        onAddComment={handleAddComment}
        onToggleCommentLike={handleToggleCommentLike}
      />

      {/* Share Sheet */}
      <ShareSheet
        video={shareVideo}
        creator={shareCreator}
        onClose={() => setShareVideoId(null)}
        onShareRecorded={handleShareRecorded}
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
            className="pointer-events-none fixed left-1/2 top-5 z-[60] -translate-x-1/2 rounded-xl border border-zinc-800 bg-zinc-900/95 px-4 py-2.5 text-xs font-semibold text-white shadow-2xl backdrop-blur-md"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
