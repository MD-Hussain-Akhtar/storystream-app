import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BadgeCheck,
  Check,
  Heart,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Share2,
} from 'lucide-react';
import { Creator, VideoItem } from '../types';
import { formatCompactNumber } from '../lib/format';
import { fetchAuthenticatedVideoUrl } from '../lib/api';
import { Avatar } from './Avatar';

interface FloatingHeart {
  id: number;
  x: number;
  y: number;
  rotation: number;
  scale: number;
}

interface VideoCardProps {
  authToken: string;
  video: VideoItem;
  creator: Creator;
  isActive: boolean;
  isMuted: boolean;
  isLiked: boolean;
  isFollowed: boolean;
  isOwnVideo: boolean;
  bottomOffsetClass?: string;
  onToggleLike: (videoId: string) => void;
  onForceLike: (videoId: string) => void;
  onToggleFollow: (creatorId: string) => void;
  onOpenComments: (videoId: string) => void;
  onOpenShare: (videoId: string) => void;
  onOpenCreator: (creatorId: string) => void;
  onHashtagClick: (hashtag: string) => void;
}

export function VideoCard({
  authToken,
  video,
  creator,
  isActive,
  isMuted,
  isLiked,
  isFollowed,
  isOwnVideo,
  bottomOffsetClass = 'bottom-20 lg:bottom-6',
  onToggleLike,
  onForceLike,
  onToggleFollow,
  onOpenComments,
  onOpenShare,
  onOpenCreator,
  onHashtagClick,
}: VideoCardProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);

  const [resolvedSrc, setResolvedSrc] = useState<string | null>(
    video.videoUrl.startsWith('blob:') ? video.videoUrl : null,
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [videoError, setVideoError] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [centerIndicator, setCenterIndicator] = useState<'play' | 'pause' | null>(null);
  const [hearts, setHearts] = useState<FloatingHeart[]>([]);
  const [expandedCaption, setExpandedCaption] = useState(false);
  const [justFollowed, setJustFollowed] = useState(false);

  // Fetch authenticated video stream into a cached in-memory ObjectURL
  useEffect(() => {
    let cancelled = false;
    setVideoError(false);

    if (video.videoUrl.startsWith('blob:')) {
      setResolvedSrc(video.videoUrl);
      return;
    }

    setIsBuffering(true);
    fetchAuthenticatedVideoUrl(authToken, video.videoUrl)
      .then((objectUrl) => {
        if (!cancelled) {
          setResolvedSrc(objectUrl);
          setIsBuffering(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVideoError(true);
          setIsBuffering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authToken, video.videoUrl]);

  // Sync play/pause with active viewport slide
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !resolvedSrc) return;

    if (isActive) {
      setUserPaused(false);
      el.currentTime = el.currentTime >= (el.duration || 1) - 0.2 ? 0 : el.currentTime;
      const playPromise = el.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsPlaying(true);
            setIsBuffering(false);
          })
          .catch(() => {
            el.muted = true;
            el.play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          });
      }
    } else {
      el.pause();
      setIsPlaying(false);
      setCenterIndicator(null);
    }
  }, [isActive, resolvedSrc]);

  useEffect(() => {
    const el = videoRef.current;
    if (el) {
      el.muted = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    };
  }, []);

  const flashCenterIcon = (state: 'play' | 'pause') => {
    setCenterIndicator(state);
    window.setTimeout(() => {
      setCenterIndicator((current) => (current === state ? null : current));
    }, 520);
  };

  const togglePlayPause = () => {
    const el = videoRef.current;
    if (!el || videoError) {
      const next = !isPlaying;
      setIsPlaying(next);
      setUserPaused(!next);
      flashCenterIcon(next ? 'play' : 'pause');
      return;
    }

    if (el.paused) {
      setUserPaused(false);
      el.play()
        .then(() => {
          setIsPlaying(true);
          flashCenterIcon('play');
        })
        .catch(() => {
          setIsPlaying(false);
        });
    } else {
      setUserPaused(true);
      el.pause();
      setIsPlaying(false);
      flashCenterIcon('pause');
    }
  };

  const spawnFloatingHeart = (clientX: number, clientY: number, rect: DOMRect) => {
    const id = Date.now() + Math.random();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const rotation = (Math.random() - 0.5) * 34;
    const scale = 0.92 + Math.random() * 0.35;
    setHearts((prev) => [...prev, { id, x, y, rotation, scale }]);
    window.setTimeout(() => {
      setHearts((prev) => prev.filter((item) => item.id !== id));
    }, 820);
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const now = Date.now();
    const rect = e.currentTarget.getBoundingClientRect();

    if (now - lastTapRef.current < 260) {
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      lastTapRef.current = 0;
      spawnFloatingHeart(e.clientX, e.clientY, rect);
      onForceLike(video.id);
    } else {
      lastTapRef.current = now;
      tapTimerRef.current = window.setTimeout(() => {
        togglePlayPause();
        tapTimerRef.current = null;
      }, 240);
    }
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || !el.duration) return;
    setProgress((el.currentTime / el.duration) * 100);
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = videoRef.current;
    if (!el || !el.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    el.currentTime = pct * el.duration;
    setProgress(pct * 100);
  };

  const handleFollowClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isFollowed) {
      setJustFollowed(true);
      window.setTimeout(() => setJustFollowed(false), 1200);
    }
    onToggleFollow(creator.id);
  };

  const retryVideo = (e: React.MouseEvent) => {
    e.stopPropagation();
    setVideoError(false);
    setIsBuffering(true);
    fetchAuthenticatedVideoUrl(authToken, video.videoUrl)
      .then((objectUrl) => {
        setResolvedSrc(objectUrl);
        setIsBuffering(false);
      })
      .catch(() => {
        setVideoError(true);
        setIsBuffering(false);
      });
  };

  const shouldAnimateMotion = isActive && isPlaying && !userPaused;

  return (
    <article
      className="relative h-full w-full select-none overflow-hidden bg-black"
      aria-label={`Video by @${creator.handle}`}
    >
      {/* Interactive Full-Screen Video Tap Canvas */}
      <div
        onClick={handleSurfaceClick}
        className="relative h-full w-full cursor-pointer overflow-hidden bg-zinc-950"
      >
        {!videoError && resolvedSrc ? (
          <video
            ref={videoRef}
            src={resolvedSrc}
            poster={video.posterUrl}
            playsInline
            loop
            muted={isMuted}
            preload={isActive ? 'auto' : 'metadata'}
            onTimeUpdate={handleTimeUpdate}
            onWaiting={() => setIsBuffering(true)}
            onPlaying={() => {
              setIsBuffering(false);
              setIsPlaying(true);
            }}
            onPause={() => setIsPlaying(false)}
            onError={() => {
              setVideoError(true);
              setIsBuffering(false);
            }}
            className="h-full w-full object-cover"
          />
        ) : videoError ? (
          <div
            style={{ background: video.fallbackGradient }}
            className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden"
          >
            {video.posterUrl && (
              <img
                src={video.posterUrl}
                alt={video.caption}
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover opacity-50"
              />
            )}
            <div className="relative z-10 flex flex-col items-center gap-3 rounded-2xl bg-black/60 px-5 py-4 text-center backdrop-blur-md">
              <p className="text-sm font-medium text-zinc-100">Unable to play video</p>
              <button
                type="button"
                onClick={retryVideo}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/25"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry playback
              </button>
            </div>
          </div>
        ) : (
          <div
            style={{ background: video.fallbackGradient }}
            className="flex h-full w-full items-center justify-center"
          />
        )}

        {/* Top & Bottom Contrast Scrims */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 via-black/25 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/90 via-black/45 to-transparent"
        />

        {/* Buffering Spinner */}
        {isBuffering && isActive && !userPaused && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-[#00f2ea]" />
          </div>
        )}

        {/* Persistent Play Indicator when Explicitly Paused */}
        <AnimatePresence>
          {userPaused && isActive && !centerIndicator && (
            <motion.div
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.16 }}
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/45 text-white/95 backdrop-blur-md">
                <Play className="ml-1 h-7 w-7 fill-white" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Single-Tap Center Play/Pause Flash */}
        <AnimatePresence>
          {centerIndicator && (
            <motion.div
              key={centerIndicator}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1.05 }}
              exit={{ opacity: 0, scale: 1.25 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="flex h-18 w-18 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md">
                {centerIndicator === 'play' ? (
                  <Play className="ml-1 h-8 w-8 fill-white" />
                ) : (
                  <Pause className="h-8 w-8 fill-white" />
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Double-Tap Floating Hearts */}
        <AnimatePresence>
          {hearts.map((heart) => (
            <motion.div
              key={heart.id}
              initial={{
                opacity: 0,
                scale: 0.4,
                x: heart.x - 42,
                y: heart.y - 42,
                rotate: heart.rotation,
              }}
              animate={{
                opacity: [0, 1, 1, 0],
                scale: [0.4, heart.scale * 1.2, heart.scale * 1.05, heart.scale * 1.35],
                y: heart.y - 118,
              }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.78, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-none absolute left-0 top-0 z-30"
            >
              <Heart className="h-20 w-20 fill-[#ff2e63] text-[#ff2e63] drop-shadow-[0_6px_24px_rgba(255,46,99,0.65)]" />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Right-Side Interactive Action Bar */}
      <div
        className={`absolute right-3 z-20 flex flex-col items-center gap-4 ${bottomOffsetClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative mb-1.5 flex flex-col items-center">
          <button
            type="button"
            onClick={() => onOpenCreator(creator.id)}
            aria-label={`View @${creator.handle}'s profile`}
            className="rounded-full p-0.5 ring-2 ring-white/85 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-[#00f2ea]"
          >
            <Avatar src={creator.avatar} alt={creator.displayName} size="lg" />
          </button>

          {!isOwnVideo && (!isFollowed || justFollowed) && (
            <button
              type="button"
              onClick={handleFollowClick}
              aria-label={isFollowed ? `Following @${creator.handle}` : `Follow @${creator.handle}`}
              className={`-mt-3 flex h-6 w-6 items-center justify-center rounded-full shadow-md transition-all active:scale-90 ${
                justFollowed || isFollowed
                  ? 'bg-[#00f2ea] text-zinc-950'
                  : 'bg-[#ff2e63] text-white hover:bg-[#ff4274]'
              }`}
            >
              {justFollowed || isFollowed ? (
                <Check className="h-3.5 w-3.5 stroke-[3]" />
              ) : (
                <Plus className="h-3.5 w-3.5 stroke-[3]" />
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onToggleLike(video.id)}
          aria-label={isLiked ? 'Unlike video' : 'Like video'}
          aria-pressed={isLiked}
          className="group flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 focus-visible:outline-none"
        >
          <motion.span
            whileTap={{ scale: 0.8 }}
            animate={isLiked ? { scale: [1, 1.24, 1] } : { scale: 1 }}
            transition={{ duration: 0.24 }}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 backdrop-blur-md transition-colors group-hover:bg-black/55"
          >
            <Heart
              className={`h-6 w-6 transition-colors ${
                isLiked
                  ? 'fill-[#ff2e63] text-[#ff2e63] drop-shadow-[0_0_12px_rgba(255,46,99,0.55)]'
                  : 'text-white'
              }`}
            />
          </motion.span>
          <span className="text-xs font-semibold tabular-nums text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
            {formatCompactNumber(video.likesCount)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenComments(video.id)}
          aria-label={`Open comments (${video.comments.length})`}
          className="group flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 backdrop-blur-md transition-transform group-hover:bg-black/55 active:scale-90">
            <MessageCircle className="h-6 w-6 text-white" />
          </span>
          <span className="text-xs font-semibold tabular-nums text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
            {formatCompactNumber(video.comments.length)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenShare(video.id)}
          aria-label="Share video"
          className="group flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 backdrop-blur-md transition-transform group-hover:bg-black/55 active:scale-90">
            <Share2 className="h-6 w-6 text-white" />
          </span>
          <span className="text-xs font-semibold tabular-nums text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
            {formatCompactNumber(video.sharesCount)}
          </span>
        </button>

        {/* Rotating Vinyl Audio Disc */}
        <button
          type="button"
          onClick={() => onOpenCreator(creator.id)}
          aria-label={`Audio: ${video.soundName}`}
          className="mt-1 flex h-11 w-11 items-center justify-center rounded-full bg-zinc-900 p-1.5 ring-1 ring-white/25 shadow-lg focus-visible:outline-none"
        >
          <div
            className={`relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-gradient-to-tr from-zinc-800 via-zinc-950 to-zinc-700 animate-disc-spin ${
              !shouldAnimateMotion ? 'animate-disc-paused' : ''
            }`}
          >
            <Avatar src={creator.avatar} alt={creator.displayName} size="xs" className="h-6 w-6 ring-2 ring-zinc-950" />
          </div>
        </button>
      </div>

      {/* Bottom-Left Creator Metadata, Caption & Marquee Sound */}
      <div
        className={`absolute left-4 right-20 z-20 flex flex-col gap-2 ${bottomOffsetClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenCreator(creator.id)}
            className="inline-flex items-center gap-1.5 text-left font-display text-[15px] font-bold tracking-tight text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] hover:underline"
          >
            <span>@{creator.handle}</span>
            {creator.verified && (
              <BadgeCheck className="h-4 w-4 shrink-0 fill-[#00f2ea] text-zinc-950" />
            )}
          </button>

          {!isOwnVideo && (
            <button
              type="button"
              onClick={handleFollowClick}
              aria-pressed={isFollowed}
              className={`min-h-[28px] rounded-lg px-2.5 py-0.5 text-xs font-semibold transition-colors ${
                isFollowed
                  ? 'bg-white/15 text-white backdrop-blur-md hover:bg-white/25'
                  : 'bg-[#ff2e63] text-white hover:bg-[#ff4274]'
              }`}
            >
              {isFollowed ? 'Following' : 'Follow'}
            </button>
          )}
        </div>

        <div className="max-w-[92%] text-[14px] leading-snug text-zinc-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
          <p
            onClick={() => setExpandedCaption((prev) => !prev)}
            className={`cursor-pointer ${expandedCaption ? '' : 'line-clamp-2'}`}
          >
            {video.caption}
          </p>
          {video.hashtags.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {video.hashtags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onHashtagClick(tag)}
                  className="text-[13px] font-semibold text-white/95 transition-colors hover:text-[#00f2ea]"
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-0.5 flex max-w-[240px] items-center gap-2 overflow-hidden text-xs font-medium text-zinc-100/95">
          <Music2 className="h-3.5 w-3.5 shrink-0 text-[#00f2ea]" />
          <div className="relative flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_90%,transparent)]">
            <div
              className={`animate-marquee ${!shouldAnimateMotion ? 'animate-marquee-paused' : ''}`}
            >
              <span className="pr-8">{video.soundName}</span>
              <span className="pr-8" aria-hidden="true">
                {video.soundName}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Video Progress Bar */}
      <div
        role="slider"
        aria-label="Video playback progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        tabIndex={0}
        onClick={handleScrub}
        className="group absolute inset-x-0 bottom-16 z-30 flex h-4 cursor-pointer items-end lg:bottom-0"
      >
        <div className="h-[2.5px] w-full bg-white/20 transition-all group-hover:h-1">
          <div
            className="h-full bg-gradient-to-r from-[#00f2ea] to-[#ff2e63] transition-[width] duration-100"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      </div>
    </article>
  );
}
