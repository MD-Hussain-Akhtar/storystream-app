import { useMemo } from 'react';
import { BadgeCheck, Play, Search, X } from 'lucide-react';
import { Creator, VideoItem } from '../types';
import { formatCompactNumber } from '../lib/format';
import { Avatar } from './Avatar';

interface DiscoverViewProps {
  videos: VideoItem[];
  creators: Record<string, Creator>;
  currentUserId: string;
  followedCreatorIds: string[];
  searchQuery: string;
  selectedTag: string;
  onSearchQueryChange: (q: string) => void;
  onSelectedTagChange: (tag: string) => void;
  onSelectVideo: (videoId: string, list: VideoItem[], title: string) => void;
  onOpenCreator: (creatorId: string) => void;
  onToggleFollow: (creatorId: string) => void;
}

export function DiscoverView({
  videos,
  creators,
  currentUserId,
  followedCreatorIds,
  searchQuery,
  selectedTag,
  onSearchQueryChange,
  onSelectedTagChange,
  onSelectVideo,
  onOpenCreator,
  onToggleFollow,
}: DiscoverViewProps) {
  const allHashtags = useMemo(() => {
    const counts = new Map<string, number>();
    videos.forEach((v) => {
      v.hashtags.forEach((tag) => {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([tag]) => tag)
      .slice(0, 10);
  }, [videos]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((video) => {
      const creator = creators[video.creatorId];
      const matchesTag = selectedTag === 'all' || video.hashtags.includes(selectedTag);
      if (!matchesTag) return false;
      if (!q) return true;

      const cleanQ = q.replace(/^#/, '').replace(/^@/, '');
      const captionMatch = video.caption.toLowerCase().includes(cleanQ);
      const tagMatch = video.hashtags.some((t) => t.toLowerCase().includes(cleanQ));
      const soundMatch = video.soundName.toLowerCase().includes(cleanQ);
      const creatorMatch =
        creator &&
        (creator.handle.toLowerCase().includes(cleanQ) ||
          creator.displayName.toLowerCase().includes(cleanQ));

      return Boolean(captionMatch || tagMatch || soundMatch || creatorMatch);
    });
  }, [videos, creators, searchQuery, selectedTag]);

  const featuredCreators = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    return Object.values(creators)
      .filter((c) => c.id !== currentUserId)
      .filter(
        (c) =>
          !q ||
          c.displayName.toLowerCase().includes(q) ||
          c.handle.toLowerCase().includes(q),
      );
  }, [creators, currentUserId, searchQuery]);

  return (
    <div className="min-h-[100dvh] w-full overflow-y-auto bg-zinc-950 pb-24 lg:pb-10">
      <div className="mx-auto max-w-6xl px-4 pt-5 pt-safe sm:px-6 lg:px-8 lg:pt-8">
        {/* Search Header */}
        <header className="mb-6 space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
              Discover
            </h1>
            <span className="text-xs font-medium tabular-nums text-zinc-500">
              {filteredVideos.length} {filteredVideos.length === 1 ? 'video' : 'videos'}
            </span>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search captions, #hashtags, creators, or sounds..."
              aria-label="Search videos and creators"
              className="h-12 w-full rounded-2xl border border-zinc-800 bg-zinc-900/90 pl-11 pr-11 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Interactive Hashtag Filter Bar */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => onSelectedTagChange('all')}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                selectedTag === 'all'
                  ? 'bg-white text-zinc-950'
                  : 'bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800 hover:bg-zinc-800'
              }`}
            >
              All Clips
            </button>
            {allHashtags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSelectedTagChange(tag === selectedTag ? 'all' : tag)}
                className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  selectedTag === tag
                    ? 'bg-[#ff2e63] text-white'
                    : 'bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800 hover:bg-zinc-800'
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        </header>

        {/* Creators Strip */}
        {featuredCreators.length > 0 && (
          <section className="mb-8">
            <h2 className="mb-3 font-display text-sm font-semibold text-zinc-300">Creators</h2>
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
              {featuredCreators.map((creator) => {
                const isFollowed = followedCreatorIds.includes(creator.id);
                return (
                  <div
                    key={creator.id}
                    className="flex w-44 shrink-0 flex-col items-center rounded-2xl border border-zinc-800/80 bg-zinc-900/55 p-4 text-center"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenCreator(creator.id)}
                      className="flex flex-col items-center focus-visible:outline-none"
                    >
                      <Avatar src={creator.avatar} alt={creator.displayName} size="lg" />
                      <div className="mt-2.5 flex items-center gap-1">
                        <span className="max-w-[120px] truncate text-sm font-semibold text-white">
                          {creator.displayName}
                        </span>
                        {creator.verified && (
                          <BadgeCheck className="h-3.5 w-3.5 shrink-0 fill-[#00f2ea] text-zinc-950" />
                        )}
                      </div>
                      <span className="mt-0.5 text-xs text-zinc-400">@{creator.handle}</span>
                      <span className="mt-1 text-[11px] tabular-nums text-zinc-500">
                        {formatCompactNumber(creator.followersCount)} followers
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleFollow(creator.id)}
                      className={`mt-3 min-h-[36px] w-full rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                        isFollowed
                          ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                          : 'bg-[#ff2e63] text-white hover:bg-[#ff4274]'
                      }`}
                    >
                      {isFollowed ? 'Following' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Video Discovery Grid */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-zinc-300">
              {selectedTag === 'all' ? 'Trending Reels' : `#${selectedTag}`}
            </h2>
            {(searchQuery || selectedTag !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  onSearchQueryChange('');
                  onSelectedTagChange('all');
                }}
                className="text-xs font-medium text-[#00f2ea] hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>

          {filteredVideos.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-zinc-800/80 bg-zinc-900/40 px-6 py-16 text-center">
              <p className="font-display text-base font-semibold text-white">
                {videos.length === 0 ? 'No videos uploaded yet' : 'No matching videos'}
              </p>
              <p className="mt-1.5 max-w-xs text-sm text-zinc-400">
                {videos.length === 0
                  ? 'Click + to upload your first video and it will appear here.'
                  : 'Try another keyword, creator handle, or hashtag filter.'}
              </p>
              {(searchQuery || selectedTag !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    onSearchQueryChange('');
                    onSelectedTagChange('all');
                  }}
                  className="mt-5 min-h-[42px] rounded-xl bg-zinc-800 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-700"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filteredVideos.map((video) => {
                const creator = creators[video.creatorId];
                return (
                  <button
                    key={video.id}
                    type="button"
                    onClick={() =>
                      onSelectVideo(
                        video.id,
                        filteredVideos,
                        selectedTag !== 'all' ? `#${selectedTag}` : 'Discover',
                      )
                    }
                    className="group relative aspect-[9/16] w-full overflow-hidden rounded-2xl bg-zinc-900 text-left ring-1 ring-zinc-800/80 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f2ea]"
                  >
                    {video.posterUrl ? (
                      <img
                        src={video.posterUrl}
                        alt={video.caption}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div
                        style={{ background: video.fallbackGradient }}
                        className="h-full w-full"
                      />
                    )}

                    {/* Contrast Scrim */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />

                    {/* Top Play Count */}
                    <div className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-lg bg-black/50 px-2 py-1 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">
                      <Play className="h-3 w-3 fill-white" />
                      <span>{formatCompactNumber(video.viewsCount)}</span>
                    </div>

                    {/* Bottom Info */}
                    <div className="absolute inset-x-3 bottom-3">
                      <p className="line-clamp-2 text-xs font-medium leading-snug text-zinc-100">
                        {video.caption}
                      </p>
                      {creator && (
                        <div className="mt-2 flex items-center gap-1.5">
                          <Avatar src={creator.avatar} alt={creator.displayName} size="xs" />
                          <span className="truncate text-[11px] font-medium text-zinc-300">
                            @{creator.handle}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
