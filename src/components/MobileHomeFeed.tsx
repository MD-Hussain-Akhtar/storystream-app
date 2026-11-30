import { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Clapperboard,
  Film,
  Heart,
  Maximize2,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Share2,
  UserCheck,
  UserPlus,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Creator, FeedFilter, VideoItem } from '../types';
import { fetchAuthenticatedVideoUrl } from '../lib/api';
import { formatCompactNumber, formatRelativeTime } from '../lib/format';
import { Avatar } from './Avatar';

interface MobileHomeFeedProps {
  authToken: string;
  currentUser: Creator;
  videos: VideoItem[];
  creators: Record<string, Creator>;
  likedVideoIds: string[];
  followedCreatorIds: string[];
  onlineUserIds: string[];
  isMuted: boolean;
  feedFilter: FeedFilter;
  onFeedFilterChange: (filter: FeedFilter) => void;
  onToggleMute: () => void;
  onToggleLike: (videoId: string) => void;
  onToggleFollow: (creatorId: string) => void;
  onOpenComments: (videoId: string) => void;
  onOpenShare: (videoId: string) => void;
  onOpenCreator: (creatorId: string) => void;
  onHashtagClick: (hashtag: string) => void;
  onGoToUpload: () => void;
  onOpenReelsModal: (videoId: string) => void;
  onSwitchToReels: () => void;
}

interface FeedPostVideoPlayerProps {
  authToken: string;
  video: VideoItem;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenFullScreen: () => void;
}

function FeedPostVideoPlayer({
  authToken,
  video,
  isMuted,
  onToggleMute,
  onOpenFullScreen,
}: FeedPostVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(
    video.videoUrl.startsWith('blob:') ? video.videoUrl : null,
  );
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (video.videoUrl.startsWith('blob:')) {
      setResolvedSrc(video.videoUrl);
      return;
    }
    fetchAuthenticatedVideoUrl(authToken, video.videoUrl)
      .then((url) => {
        if (!cancelled) setResolvedSrc(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authToken, video.videoUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !resolvedSrc) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
            el.muted = isMuted;
            el.play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          } else {
            el.pause();
            setIsPlaying(false);
          }
        }
      },
      { threshold: [0.65] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [resolvedSrc, isMuted]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  return (
    <div className="relative w-full overflow-hidden bg-black">
      <div
        onClick={togglePlay}
        className="relative flex aspect-[4/5] max-h-[460px] w-full cursor-pointer items-center justify-center bg-black"
      >
        {resolvedSrc ? (
          <video
            ref={videoRef}
            src={resolvedSrc}
            poster={video.posterUrl}
            playsInline
            loop
            muted={isMuted}
            preload="metadata"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div
            style={{ background: video.fallbackGradient }}
            className="flex h-full w-full items-center justify-center"
          >
            <Play className="h-10 w-10 text-white/70" />
          </div>
        )}

        {!isPlaying && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm">
              <Play className="ml-0.5 h-6 w-6 fill-white" />
            </span>
          </div>
        )}

        {/* Corner Audio & Full-Screen Controls */}
        <div
          className="absolute bottom-3 right-3 flex items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause video' : 'Play video'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-white" />}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm"
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenFullScreen}
            aria-label="Open full-screen reel"
            className="flex h-9 items-center gap-1.5 rounded-full bg-black/65 px-3 text-xs font-semibold text-white backdrop-blur-sm"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Reels</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function MobileHomeFeed({
  authToken,
  currentUser,
  videos,
  creators,
  likedVideoIds,
  followedCreatorIds,
  onlineUserIds,
  isMuted,
  feedFilter,
  onFeedFilterChange,
  onToggleMute,
  onToggleLike,
  onToggleFollow,
  onOpenComments,
  onOpenShare,
  onOpenCreator,
  onHashtagClick,
  onGoToUpload,
  onOpenReelsModal,
  onSwitchToReels,
}: MobileHomeFeedProps) {
  const otherPeople = Object.values(creators)
    .filter((c) => c.id !== currentUser.id)
    .sort((a, b) => {
      const aOnline = onlineUserIds.includes(a.id) ? 1 : 0;
      const bOnline = onlineUserIds.includes(b.id) ? 1 : 0;
      if (aOnline !== bOnline) return bOnline - aOnline;
      return b.followersCount - a.followersCount;
    });

  return (
    <div className="h-full w-full overflow-y-auto bg-[#18191a] pb-6 text-[#e4e6eb]">
      {/* Facebook-style Quick Composer Card */}
      <section className="border-b border-[#3e4042]/60 bg-[#242526] px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenCreator(currentUser.id)}
            aria-label="Open your profile"
            className="shrink-0"
          >
            <Avatar src={currentUser.avatar} alt={currentUser.displayName} size="md" />
          </button>

          <button
            type="button"
            onClick={onGoToUpload}
            className="flex h-10 flex-1 items-center rounded-full border border-[#3e4042] bg-[#3a3b3c] px-4 text-left text-sm text-[#b0b3b8] transition-colors active:bg-[#4e4f50]"
          >
            Upload a video or reel...
          </button>

          <button
            type="button"
            onClick={onGoToUpload}
            aria-label="Upload video"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-emerald-400 transition-colors hover:bg-[#3a3b3c]"
          >
            <Video className="h-5 w-5" />
          </button>
        </div>
      </section>

      {/* Active / Registered Creators Strip (only shown when real users exist) */}
      {otherPeople.length > 0 && (
        <section className="mt-2 border-y border-[#3e4042]/60 bg-[#242526] py-3">
          <div className="no-scrollbar flex items-center gap-3 overflow-x-auto px-3.5">
            {otherPeople.slice(0, 12).map((person) => {
              const online = onlineUserIds.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onOpenCreator(person.id)}
                  className="flex w-16 shrink-0 flex-col items-center gap-1.5 text-center"
                >
                  <div
                    className={`relative rounded-full p-0.5 ${
                      online ? 'ring-2 ring-[#2e89ff]' : 'ring-1 ring-[#3e4042]'
                    }`}
                  >
                    <Avatar src={person.avatar} alt={person.displayName} size="md" />
                    {online && (
                      <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-[#31a24c] ring-2 ring-[#242526]" />
                    )}
                  </div>
                  <span className="w-full truncate text-[11px] font-medium text-[#e4e6eb]">
                    {person.displayName.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Feed Filter & Reels Mode Bar */}
      <div className="mt-2 flex items-center justify-between border-y border-[#3e4042]/60 bg-[#242526] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onFeedFilterChange('forYou')}
            className={`min-h-[36px] rounded-full px-3.5 text-xs font-semibold transition-colors ${
              feedFilter === 'forYou'
                ? 'bg-[#2e89ff]/20 text-[#2e89ff]'
                : 'bg-[#3a3b3c] text-[#b0b3b8]'
            }`}
          >
            For You
          </button>
          <button
            type="button"
            onClick={() => onFeedFilterChange('following')}
            className={`min-h-[36px] rounded-full px-3.5 text-xs font-semibold transition-colors ${
              feedFilter === 'following'
                ? 'bg-[#2e89ff]/20 text-[#2e89ff]'
                : 'bg-[#3a3b3c] text-[#b0b3b8]'
            }`}
          >
            Following
          </button>
        </div>

        {videos.length > 0 && (
          <button
            type="button"
            onClick={onSwitchToReels}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#3a3b3c] px-3.5 text-xs font-semibold text-[#e4e6eb] transition-colors active:bg-[#4e4f50]"
          >
            <Clapperboard className="h-3.5 w-3.5 text-[#ff2e63]" />
            <span>Reels View</span>
          </button>
        )}
      </div>

      {/* Video Feed Posts */}
      {videos.length === 0 ? (
        <div className="mt-2 border-y border-[#3e4042]/60 bg-[#242526] px-6 py-14 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#3a3b3c] text-[#2e89ff]">
            <Film className="h-7 w-7" />
          </div>
          <h2 className="mx-auto max-w-xs font-display text-lg font-bold text-[#e4e6eb] text-balance">
            No videos uploaded yet. Click + to upload your first video!
          </h2>
          <p className="mx-auto mt-2 max-w-xs text-xs leading-relaxed text-[#b0b3b8]">
            {feedFilter === 'following'
              ? 'Follow creators or upload your first video to see posts here.'
              : 'Videos shared by registered creators will show up in your feed.'}
          </p>
          <button
            type="button"
            onClick={onGoToUpload}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2e89ff] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#3b93ff] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>Upload Now</span>
          </button>
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          {videos.map((video) => {
            const creator = creators[video.creatorId];
            if (!creator) return null;
            const isLiked = likedVideoIds.includes(video.id);
            const isFollowed = followedCreatorIds.includes(creator.id);
            const isOwnVideo = creator.id === currentUser.id;

            return (
              <article
                key={video.id}
                className="border-y border-[#3e4042]/60 bg-[#242526]"
              >
                {/* Facebook-Style Post Header */}
                <div className="flex items-center justify-between gap-2 px-3.5 pb-2.5 pt-3">
                  <button
                    type="button"
                    onClick={() => onOpenCreator(creator.id)}
                    className="flex min-w-0 items-center gap-2.5 text-left"
                  >
                    <Avatar src={creator.avatar} alt={creator.displayName} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="truncate font-display text-sm font-bold text-[#e4e6eb]">
                          {creator.displayName}
                        </span>
                        {creator.emailVerified && (
                          <BadgeCheck className="h-3.5 w-3.5 shrink-0 fill-[#2e89ff] text-white" />
                        )}
                      </div>
                      <p className="truncate text-xs text-[#b0b3b8]">
                        @{creator.handle} · {formatRelativeTime(video.createdAt)}
                      </p>
                    </div>
                  </button>

                  {!isOwnVideo && (
                    <button
                      type="button"
                      onClick={() => onToggleFollow(creator.id)}
                      className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                        isFollowed
                          ? 'bg-[#3a3b3c] text-[#e4e6eb]'
                          : 'bg-[#2e89ff]/20 text-[#2e89ff]'
                      }`}
                    >
                      {isFollowed ? (
                        <>
                          <UserCheck className="h-3.5 w-3.5" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-3.5 w-3.5" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* Caption & Hashtags */}
                {(video.caption || video.hashtags.length > 0) && (
                  <div className="px-3.5 pb-2.5 text-sm leading-snug text-[#e4e6eb]">
                    {video.caption && <p>{video.caption}</p>}
                    {video.hashtags.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                        {video.hashtags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => onHashtagClick(tag)}
                            className="text-xs font-semibold text-[#2e89ff]"
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Inline Video Player */}
                <FeedPostVideoPlayer
                  authToken={authToken}
                  video={video}
                  isMuted={isMuted}
                  onToggleMute={onToggleMute}
                  onOpenFullScreen={() => onOpenReelsModal(video.id)}
                />

                {/* Counts Summary Strip */}
                <div className="flex items-center justify-between px-3.5 py-2 text-xs tabular-nums text-[#b0b3b8]">
                  <span>
                    {formatCompactNumber(video.likesCount)}{' '}
                    {video.likesCount === 1 ? 'like' : 'likes'}
                  </span>
                  <div className="flex items-center gap-3">
                    <span>
                      {formatCompactNumber(video.comments.length)}{' '}
                      {video.comments.length === 1 ? 'comment' : 'comments'}
                    </span>
                    <span>
                      {formatCompactNumber(video.sharesCount)}{' '}
                      {video.sharesCount === 1 ? 'share' : 'shares'}
                    </span>
                  </div>
                </div>

                {/* Facebook 3-Column Bottom Action Row */}
                <div className="grid grid-cols-3 border-t border-[#3e4042]/70 px-1 py-1">
                  <button
                    type="button"
                    onClick={() => onToggleLike(video.id)}
                    className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors active:bg-[#3a3b3c] ${
                      isLiked ? 'text-[#ff2e63]' : 'text-[#b0b3b8]'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${isLiked ? 'fill-[#ff2e63]' : ''}`} />
                    <span>Like</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenComments(video.id)}
                    className="flex min-h-[42px] items-center justify-center gap-2 rounded-lg text-xs font-semibold text-[#b0b3b8] transition-colors active:bg-[#3a3b3c]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Comment</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenShare(video.id)}
                    className="flex min-h-[42px] items-center justify-center gap-2 rounded-lg text-xs font-semibold text-[#b0b3b8] transition-colors active:bg-[#3a3b3c]"
                  >
                    <Share2 className="h-4 w-4" />
                    <span>Share</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
