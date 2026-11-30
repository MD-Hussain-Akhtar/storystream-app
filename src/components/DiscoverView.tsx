import { useMemo, useState } from 'react';
import {
  BadgeCheck,
  MessageCircle,
  Phone,
  Play,
  Search,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { CallMode, Creator, VideoItem } from '../types';
import { formatCompactNumber } from '../lib/format';
import { Avatar } from './Avatar';

type DiscoverTab = 'all' | 'people' | 'following' | 'videos';

interface DiscoverViewProps {
  videos: VideoItem[];
  creators: Record<string, Creator>;
  currentUserId: string;
  followedCreatorIds: string[];
  followerCreatorIds: string[];
  onlineUserIds: string[];
  searchQuery: string;
  selectedTag: string;
  onSearchQueryChange: (q: string) => void;
  onSelectedTagChange: (tag: string) => void;
  onSelectVideo: (videoId: string, list: VideoItem[], title: string) => void;
  onOpenCreator: (creatorId: string) => void;
  onToggleFollow: (creatorId: string) => void;
  onStartChat: (creatorId: string) => void;
  onStartCall: (creatorId: string, mode: CallMode) => void;
}

export function DiscoverView({
  videos,
  creators,
  currentUserId,
  followedCreatorIds,
  followerCreatorIds,
  onlineUserIds,
  searchQuery,
  selectedTag,
  onSearchQueryChange,
  onSelectedTagChange,
  onSelectVideo,
  onOpenCreator,
  onToggleFollow,
  onStartChat,
  onStartCall,
}: DiscoverViewProps) {
  const [sectionTab, setSectionTab] = useState<DiscoverTab>('all');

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
      if (sectionTab === 'following' && !followedCreatorIds.includes(video.creatorId)) {
        return false;
      }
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
  }, [videos, creators, searchQuery, selectedTag, sectionTab, followedCreatorIds]);

  const matchingPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    return Object.values(creators)
      .filter((c) => c.id !== currentUserId)
      .filter((c) => {
        if (sectionTab === 'following') {
          if (!followedCreatorIds.includes(c.id)) return false;
        }
        if (!q) return true;
        return (
          c.displayName.toLowerCase().includes(q) ||
          c.handle.toLowerCase().includes(q) ||
          c.bio.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aOnline = onlineUserIds.includes(a.id) ? 1 : 0;
        const bOnline = onlineUserIds.includes(b.id) ? 1 : 0;
        if (aOnline !== bOnline) return bOnline - aOnline;
        return b.followersCount - a.followersCount;
      });
  }, [
    creators,
    currentUserId,
    searchQuery,
    sectionTab,
    followedCreatorIds,
    onlineUserIds,
  ]);

  const videoCountByCreator = useMemo(() => {
    const counts: Record<string, number> = {};
    videos.forEach((v) => {
      counts[v.creatorId] = (counts[v.creatorId] ?? 0) + 1;
    });
    return counts;
  }, [videos]);

  const showPeopleSection =
    sectionTab === 'all' || sectionTab === 'people' || sectionTab === 'following';
  const showVideosSection =
    sectionTab === 'all' || sectionTab === 'videos' || sectionTab === 'following';

  const navTabs: { key: DiscoverTab; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'people', label: 'People' },
    { key: 'following', label: `Following (${followedCreatorIds.length})` },
    { key: 'videos', label: 'Videos' },
  ];

  return (
    <div className="min-h-[100dvh] w-full overflow-y-auto bg-zinc-950 pb-24 lg:pb-10">
      <div className="mx-auto max-w-6xl px-4 pt-5 pt-safe sm:px-6 lg:px-8 lg:pt-8">
        {/* Search Header */}
        <header className="mb-6 space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
              Search & Connect
            </h1>
            <span className="text-xs font-medium tabular-nums text-zinc-500">
              {matchingPeople.length} {matchingPeople.length === 1 ? 'person' : 'people'} ·{' '}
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
              placeholder="Search people by name or @username, videos, or #hashtags..."
              aria-label="Search people and videos"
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

          {/* Section Switcher Tabs */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
            {navTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSectionTab(tab.key)}
                className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-4 py-1.5 text-xs font-semibold transition-colors ${
                  sectionTab === tab.key
                    ? 'bg-white text-zinc-950'
                    : 'bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800 hover:bg-zinc-800'
                }`}
              >
                {tab.label}
              </button>
            ))}

            {showVideosSection &&
              allHashtags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onSelectedTagChange(tag === selectedTag ? 'all' : tag)}
                  className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    selectedTag === tag
                      ? 'bg-[#ff2e63] text-white'
                      : 'bg-zinc-900/70 text-zinc-400 ring-1 ring-zinc-800/80 hover:text-zinc-200'
                  }`}
                >
                  #{tag}
                </button>
              ))}
          </div>
        </header>

        {/* People & Following Section */}
        {showPeopleSection && (
          <section className="mb-9">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-zinc-300">
                {sectionTab === 'following' ? 'Creators You Follow' : 'People on Velo'}
              </h2>
            </div>

            {matchingPeople.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-zinc-800/80 bg-zinc-900/40 px-6 py-12 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-500">
                  <Users className="h-6 w-6" />
                </div>
                <p className="font-display text-sm font-semibold text-white">
                  {sectionTab === 'following'
                    ? 'You are not following anyone yet'
                    : searchQuery
                      ? 'No users match your search'
                      : 'No other registered users yet'}
                </p>
                <p className="mt-1 max-w-xs text-xs text-zinc-400">
                  {sectionTab === 'following'
                    ? 'Follow creators from People or the video feed to see them here.'
                    : 'Invite friends to create an account so you can follow and chat live.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {matchingPeople.map((person) => {
                  const isFollowing = followedCreatorIds.includes(person.id);
                  const followsYou = followerCreatorIds.includes(person.id);
                  const isMutual = isFollowing && followsYou;
                  const isOnline = onlineUserIds.includes(person.id);
                  const clipCount = videoCountByCreator[person.id] ?? 0;

                  return (
                    <div
                      key={person.id}
                      className="flex flex-col justify-between rounded-2xl border border-zinc-800/80 bg-zinc-900/55 p-4"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenCreator(person.id)}
                        className="flex items-start gap-3 text-left focus-visible:outline-none"
                      >
                        <div className="relative shrink-0">
                          <Avatar src={person.avatar} alt={person.displayName} size="lg" />
                          {isOnline && (
                            <span
                              title="Online now"
                              className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-zinc-950"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-display text-sm font-bold text-white">
                              {person.displayName}
                            </span>
                            {person.emailVerified && (
                              <BadgeCheck className="h-3.5 w-3.5 shrink-0 fill-[#00f2ea] text-zinc-950" />
                            )}
                          </div>
                          <p className="truncate text-xs text-zinc-400">@{person.handle}</p>
                          <p className="mt-1 text-[11px] tabular-nums text-zinc-500">
                            {formatCompactNumber(person.followersCount)} followers · {clipCount}{' '}
                            {clipCount === 1 ? 'video' : 'videos'}
                            {isOnline ? ' · Online' : ''}
                          </p>
                          {person.bio && (
                            <p className="mt-1.5 line-clamp-2 text-xs text-zinc-300">
                              {person.bio}
                            </p>
                          )}
                        </div>
                      </button>

                      <div className="mt-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleFollow(person.id)}
                          className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                            isFollowing
                              ? 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                              : 'bg-[#ff2e63] text-white hover:bg-[#ff4274]'
                          }`}
                        >
                          {isFollowing ? (
                            <>
                              <UserCheck className="h-3.5 w-3.5 text-[#00f2ea]" />
                              <span>{isMutual ? 'Following · Mutual' : 'Following'}</span>
                            </>
                          ) : (
                            <>
                              <UserPlus className="h-3.5 w-3.5" />
                              <span>{followsYou ? 'Follow Back' : 'Follow'}</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onStartChat(person.id)}
                          aria-label={`Message @${person.handle}`}
                          title="Message"
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-100 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-[#00f2ea]" />
                          <span>Chat</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onStartCall(person.id, 'audio')}
                          aria-label={`Audio call @${person.handle}`}
                          title="Audio call"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-zinc-300 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 hover:text-[#00f2ea]"
                        >
                          <Phone className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onStartCall(person.id, 'video')}
                          aria-label={`Video call @${person.handle}`}
                          title="Video call"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-zinc-300 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 hover:text-[#ff2e63]"
                        >
                          <Video className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Video Discovery Grid */}
        {showVideosSection && (
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-zinc-300">
                {selectedTag === 'all' ? 'Uploaded Videos' : `#${selectedTag}`}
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
              <div className="flex flex-col items-center justify-center rounded-3xl border border-zinc-800/80 bg-zinc-900/40 px-6 py-14 text-center">
                <p className="font-display text-base font-semibold text-white">
                  {videos.length === 0 ? 'No videos uploaded yet' : 'No matching videos'}
                </p>
                <p className="mt-1.5 max-w-xs text-sm text-zinc-400">
                  {videos.length === 0
                    ? 'Click + to upload your first video and it will appear here.'
                    : 'Try another keyword, creator handle, or hashtag filter.'}
                </p>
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

                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />

                      <div className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-lg bg-black/50 px-2 py-1 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">
                        <Play className="h-3 w-3 fill-white" />
                        <span>{formatCompactNumber(video.viewsCount)}</span>
                      </div>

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
        )}
      </div>
    </div>
  );
}
