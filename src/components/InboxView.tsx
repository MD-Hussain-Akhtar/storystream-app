import { useMemo, useState } from 'react';
import { CheckCheck, Heart, MessageCircle, UserPlus } from 'lucide-react';
import { ActivityItem, VideoItem } from '../types';
import { formatRelativeTime } from '../lib/format';
import { Avatar } from './Avatar';

type ActivityFilter = 'all' | 'like' | 'comment' | 'follow';

interface InboxViewProps {
  activities: ActivityItem[];
  videos: VideoItem[];
  onMarkAllRead: () => void;
  onOpenVideo: (videoId: string) => void;
  onOpenHandleProfile: (handle: string) => void;
}

export function InboxView({
  activities,
  videos,
  onMarkAllRead,
  onOpenVideo,
  onOpenHandleProfile,
}: InboxViewProps) {
  const [filter, setFilter] = useState<ActivityFilter>('all');

  const filteredActivities = useMemo(() => {
    if (filter === 'all') return activities;
    return activities.filter((item) => item.type === filter);
  }, [activities, filter]);

  const unreadCount = activities.filter((a) => !a.read).length;

  const tabs: { key: ActivityFilter; label: string }[] = [
    { key: 'all', label: 'All Activity' },
    { key: 'like', label: 'Likes' },
    { key: 'comment', label: 'Comments' },
    { key: 'follow', label: 'Followers' },
  ];

  return (
    <div className="min-h-[100dvh] w-full overflow-y-auto bg-zinc-950 pb-24 lg:pb-10">
      <div className="mx-auto max-w-3xl px-4 pt-5 pt-safe sm:px-6 lg:px-8 lg:pt-8">
        <header className="mb-5 flex items-center justify-between">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
              Inbox
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              {unreadCount > 0
                ? `${unreadCount} unread notifications`
                : 'You are all caught up'}
            </p>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800"
            >
              <CheckCheck className="h-4 w-4 text-[#00f2ea]" />
              Mark all read
            </button>
          )}
        </header>

        {/* Filter Tabs */}
        <div className="no-scrollbar mb-6 flex items-center gap-2 overflow-x-auto pb-1">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filter === tab.key
                  ? 'bg-white text-zinc-950'
                  : 'bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Activity Rows */}
        {filteredActivities.length === 0 ? (
          <div className="rounded-3xl border border-zinc-800/80 bg-zinc-900/40 px-6 py-16 text-center">
            <p className="font-display text-base font-semibold text-white">No activity here yet</p>
            <p className="mt-1.5 text-sm text-zinc-400">
              Likes, comments, and new followers will appear here in real time.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/70 rounded-3xl border border-zinc-800/80 bg-zinc-900/45">
            {filteredActivities.map((item) => {
              const relatedVideo = item.videoId
                ? videos.find((v) => v.id === item.videoId)
                : undefined;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (relatedVideo) {
                      onOpenVideo(relatedVideo.id);
                    } else {
                      onOpenHandleProfile(item.actorHandle);
                    }
                  }}
                  className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-zinc-900/90 first:rounded-t-3xl last:rounded-b-3xl"
                >
                  <div className="relative shrink-0">
                    <Avatar src={item.actorAvatar} alt={item.actorName} size="md" />
                    <span
                      className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-zinc-950 ${
                        item.type === 'like'
                          ? 'bg-[#ff2e63] text-white'
                          : item.type === 'comment'
                            ? 'bg-[#00f2ea] text-zinc-950'
                            : 'bg-zinc-100 text-zinc-950'
                      }`}
                    >
                      {item.type === 'like' && <Heart className="h-3 w-3 fill-current" />}
                      {item.type === 'comment' && <MessageCircle className="h-3 w-3" />}
                      {item.type === 'follow' && <UserPlus className="h-3 w-3" />}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug text-zinc-200">
                      <span className="font-semibold text-white">{item.actorName}</span>{' '}
                      <span className="text-zinc-300">{item.message}</span>
                    </p>
                    <p className="mt-1 text-xs text-zinc-500">
                      @{item.actorHandle} · {formatRelativeTime(item.createdAt)}
                    </p>
                  </div>

                  {relatedVideo && (
                    <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-800 ring-1 ring-zinc-700/80">
                      {relatedVideo.posterUrl ? (
                        <img
                          src={relatedVideo.posterUrl}
                          alt={relatedVideo.caption}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          style={{ background: relatedVideo.fallbackGradient }}
                          className="h-full w-full"
                        />
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
