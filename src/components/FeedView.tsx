import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Film,
  Plus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Creator, FeedFilter, VideoItem } from '../types';
import { VideoCard } from './VideoCard';

interface FeedViewProps {
  authToken: string;
  videos: VideoItem[];
  creators: Record<string, Creator>;
  currentUserId: string;
  likedVideoIds: string[];
  followedCreatorIds: string[];
  isMuted: boolean;
  feedFilter?: FeedFilter;
  initialVideoId?: string | null;
  modalTitle?: string;
  onCloseModal?: () => void;
  onFeedFilterChange?: (filter: FeedFilter) => void;
  onToggleMute: () => void;
  onToggleLike: (videoId: string) => void;
  onForceLike: (videoId: string) => void;
  onToggleFollow: (creatorId: string) => void;
  onOpenComments: (videoId: string) => void;
  onOpenShare: (videoId: string) => void;
  onOpenCreator: (creatorId: string) => void;
  onHashtagClick: (hashtag: string) => void;
  onGoToUpload?: () => void;
  onActiveVideoChange?: (videoId: string | null) => void;
}

export function FeedView({
  authToken,
  videos,
  creators,
  currentUserId,
  likedVideoIds,
  followedCreatorIds,
  isMuted,
  feedFilter = 'forYou',
  initialVideoId = null,
  modalTitle,
  onCloseModal,
  onFeedFilterChange,
  onToggleMute,
  onToggleLike,
  onForceLike,
  onToggleFollow,
  onOpenComments,
  onOpenShare,
  onOpenCreator,
  onHashtagClick,
  onGoToUpload,
  onActiveVideoChange,
}: FeedViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!initialVideoId) {
      setActiveIndex(0);
      if (containerRef.current) {
        containerRef.current.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
      return;
    }

    const idx = videos.findIndex((v) => v.id === initialVideoId);
    if (idx >= 0) {
      setActiveIndex(idx);
      const target = slideRefs.current.get(initialVideoId);
      if (target) {
        target.scrollIntoView({ behavior: 'instant' as ScrollBehavior });
      }
    }
  }, [initialVideoId, videos.length]);

  useEffect(() => {
    const activeVideo = videos[activeIndex] ?? null;
    onActiveVideoChange?.(activeVideo ? activeVideo.id : null);
  }, [activeIndex, videos, onActiveVideoChange]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || videos.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idxAttr = entry.target.getAttribute('data-index');
            if (idxAttr !== null) {
              setActiveIndex(Number(idxAttr));
            }
          }
        }
      },
      {
        root,
        threshold: [0.6, 0.85],
      },
    );

    slideRefs.current.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, [videos]);

  const scrollToIndex = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(videos.length - 1, nextIndex));
    const targetVideo = videos[clamped];
    if (!targetVideo) return;
    const node = slideRefs.current.get(targetVideo.id);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth' });
      setActiveIndex(clamped);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.key.toLowerCase() === 'm') {
        onToggleMute();
      } else if (e.key === 'Escape' && onCloseModal) {
        onCloseModal();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, videos.length, onToggleMute, onCloseModal]);

  const isModal = Boolean(onCloseModal);

  // Clean centered dark-mode empty state when no videos exist
  if (videos.length === 0 && !isModal) {
    return (
      <div className="relative flex h-[100dvh] w-full flex-col bg-zinc-950">
        {/* Top Switcher Bar */}
        <header className="flex items-center justify-between px-4 pb-3 pt-4 pt-safe">
          <span className="font-display text-lg font-extrabold tracking-tight text-white lg:invisible">
            Velo
          </span>

          {onFeedFilterChange && (
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => onFeedFilterChange('following')}
                className={`relative whitespace-nowrap py-1 text-[15px] font-semibold transition-colors ${
                  feedFilter === 'following'
                    ? 'text-white'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Following
                {feedFilter === 'following' && (
                  <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-[#00f2ea]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onFeedFilterChange('forYou')}
                className={`relative whitespace-nowrap py-1 text-[15px] font-semibold transition-colors ${
                  feedFilter === 'forYou'
                    ? 'text-white'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                For You
                {feedFilter === 'forYou' && (
                  <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-[#ff2e63]" />
                )}
              </button>
            </div>
          )}

          <div className="w-10" />
        </header>

        {/* Centered Empty Feed State */}
        <div className="flex flex-1 flex-col items-center justify-center px-6 pb-20 text-center lg:pb-8">
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-900 ring-1 ring-zinc-800 text-[#00f2ea]">
            <Film className="h-8 w-8" />
          </div>
          <h2 className="max-w-sm font-display text-xl font-bold tracking-tight text-white text-balance">
            No videos uploaded yet. Click + to upload your first video!
          </h2>
          <p className="mt-2.5 max-w-xs text-sm text-zinc-400">
            Videos uploaded by registered creators will appear right here in your feed.
          </p>
          {onGoToUpload && (
            <button
              type="button"
              onClick={onGoToUpload}
              className="mt-7 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#ff2e63] px-7 py-3 text-sm font-bold text-white shadow-lg shadow-[#ff2e63]/20 transition-all hover:bg-[#ff4274] active:scale-[0.98]"
            >
              <Plus className="h-4 w-4 stroke-[2.75]" />
              <span>Upload Now</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-[100dvh] w-full items-center justify-center bg-black lg:bg-zinc-950">
      {/* Center Vertical 9:16 Stage */}
      <div className="relative h-full w-full overflow-hidden bg-black lg:my-4 lg:h-[calc(100dvh-2rem)] lg:w-auto lg:aspect-[9/16] lg:rounded-3xl lg:ring-1 lg:ring-zinc-800/90 lg:shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        {/* Top Overlay Bar */}
        <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between px-4 pb-3 pt-4 pt-safe">
          <div className="pointer-events-auto flex min-w-[44px] items-center">
            {isModal ? (
              <button
                type="button"
                onClick={onCloseModal}
                aria-label="Go back"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/70 active:scale-95"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : (
              <span className="font-display text-lg font-extrabold tracking-tight text-white drop-shadow lg:hidden">
                Velo
              </span>
            )}
          </div>

          <div className="pointer-events-auto flex items-center justify-center">
            {isModal ? (
              <span className="max-w-[180px] truncate text-sm font-semibold text-white drop-shadow">
                {modalTitle || 'Reels'}
              </span>
            ) : (
              onFeedFilterChange && (
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    onClick={() => onFeedFilterChange('following')}
                    className={`relative whitespace-nowrap py-1 text-[15px] font-semibold transition-colors ${
                      feedFilter === 'following'
                        ? 'text-white'
                        : 'text-white/60 hover:text-white/85'
                    }`}
                  >
                    Following
                    {feedFilter === 'following' && (
                      <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-[#00f2ea]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onFeedFilterChange('forYou')}
                    className={`relative whitespace-nowrap py-1 text-[15px] font-semibold transition-colors ${
                      feedFilter === 'forYou'
                        ? 'text-white'
                        : 'text-white/60 hover:text-white/85'
                    }`}
                  >
                    For You
                    {feedFilter === 'forYou' && (
                      <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-[#ff2e63]" />
                    )}
                  </button>
                </div>
              )
            )}
          </div>

          <div className="pointer-events-auto flex min-w-[44px] justify-end">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute video audio' : 'Mute video audio'}
              aria-pressed={!isMuted}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/70 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f2ea]"
            >
              {isMuted ? (
                <VolumeX className="h-5 w-5 text-zinc-200" />
              ) : (
                <Volume2 className="h-5 w-5 text-[#00f2ea]" />
              )}
            </button>
          </div>
        </header>

        {/* Snap-Scrolling Vertical Video Stack */}
        <div
          ref={containerRef}
          className="no-scrollbar h-full w-full snap-y snap-mandatory overflow-y-scroll scroll-smooth"
        >
          {videos.map((video, idx) => {
            const creator = creators[video.creatorId];
            if (!creator) return null;

            return (
              <div
                key={video.id}
                data-index={idx}
                ref={(node) => {
                  if (node) {
                    slideRefs.current.set(video.id, node);
                  } else {
                    slideRefs.current.delete(video.id);
                  }
                }}
                className="h-full w-full snap-start snap-always"
              >
                <VideoCard
                  authToken={authToken}
                  video={video}
                  creator={creator}
                  isActive={idx === activeIndex}
                  isMuted={isMuted}
                  isLiked={likedVideoIds.includes(video.id)}
                  isFollowed={followedCreatorIds.includes(creator.id)}
                  isOwnVideo={creator.id === currentUserId}
                  bottomOffsetClass={isModal ? 'bottom-8' : 'bottom-20 lg:bottom-6'}
                  onToggleLike={onToggleLike}
                  onForceLike={onForceLike}
                  onToggleFollow={onToggleFollow}
                  onOpenComments={onOpenComments}
                  onOpenShare={onOpenShare}
                  onOpenCreator={onOpenCreator}
                  onHashtagClick={onHashtagClick}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Desktop Up / Down Reel Stepper Controls */}
      {videos.length > 1 && (
        <div className="ml-5 hidden flex-col items-center gap-3 lg:flex">
          <button
            type="button"
            disabled={activeIndex === 0}
            onClick={() => scrollToIndex(activeIndex - 1)}
            aria-label="Previous video"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-900 text-zinc-100 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronUp className="h-5 w-5" />
          </button>
          <span className="text-xs font-medium tabular-nums text-zinc-500">
            {activeIndex + 1}/{videos.length}
          </span>
          <button
            type="button"
            disabled={activeIndex >= videos.length - 1}
            onClick={() => scrollToIndex(activeIndex + 1)}
            aria-label="Next video"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-900 text-zinc-100 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronDown className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}
