import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Film,
  LogOut,
  MessageSquare,
  Play,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AdminOverviewPayload,
  AppStatePayload,
  AuditActionType,
  AuditLogEntry,
  Creator,
  VideoItem,
} from '../types';
import {
  adminDeleteComment,
  adminDeleteMessage,
  adminDeleteUser,
  adminDeleteVideo,
  adminToggleBlockUser,
  fetchAdminOverview,
} from '../lib/api';
import { formatCompactNumber, formatRelativeTime } from '../lib/format';
import { Avatar } from './Avatar';

type AdminSection = 'users' | 'videos' | 'moderation' | 'audit';

interface AdminDashboardViewProps {
  authToken: string;
  creators: Record<string, Creator>;
  liveAuditEntries: AuditLogEntry[];
  onStateUpdated: (nextState: AppStatePayload) => void;
  onSelectVideo: (videoId: string, list: VideoItem[], title: string) => void;
  onOpenFeed: () => void;
  onLogout: () => void;
  onToast: (message: string) => void;
}

const AUDIT_LABELS: Record<AuditActionType, string> = {
  signup: 'Sign Up',
  login: 'Login',
  video_upload: 'Video Upload',
  video_delete: 'Video Deleted',
  follow: 'Follow',
  unfollow: 'Unfollow',
  comment: 'Comment',
  comment_delete: 'Comment Deleted',
  message: 'Message',
  message_delete: 'Message Deleted',
  call: 'Audio / Video Call',
  user_block: 'User Blocked',
  user_unblock: 'User Unblocked',
  user_delete: 'User Deleted',
};

export function AdminDashboardView({
  authToken,
  creators,
  liveAuditEntries,
  onStateUpdated,
  onSelectVideo,
  onOpenFeed,
  onLogout,
  onToast,
}: AdminDashboardViewProps) {
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [section, setSection] = useState<AdminSection>('users');
  const [searchQuery, setSearchQuery] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [moderationKind, setModerationKind] = useState<'all' | 'comments' | 'messages'>('all');
  const [auditFilter, setAuditFilter] = useState<string>('all');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const data = await fetchAdminOverview(authToken);
        setOverview(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authToken],
  );

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  // Merge incoming WebSocket live audit entries seamlessly
  const combinedAuditLogs = useMemo(() => {
    const base = overview?.auditLogs ?? [];
    if (liveAuditEntries.length === 0) return base;
    const seen = new Set(base.map((e) => e.id));
    const extras = liveAuditEntries.filter((e) => !seen.has(e.id));
    return [...extras, ...base].sort((a, b) => b.createdAt - a.createdAt);
  }, [overview?.auditLogs, liveAuditEntries]);

  const q = searchQuery.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    const list = overview?.users ?? [];
    return list.filter((u) => {
      if (userStatusFilter === 'active' && u.isBlocked) return false;
      if (userStatusFilter === 'blocked' && !u.isBlocked) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.handle.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [overview?.users, userStatusFilter, q]);

  const filteredVideos = useMemo(() => {
    const list = overview?.videos ?? [];
    if (!q) return list;
    return list.filter((v) => {
      const owner = creators[v.creatorId];
      return (
        v.caption.toLowerCase().includes(q) ||
        v.hashtags.some((t) => t.toLowerCase().includes(q)) ||
        (owner &&
          (owner.handle.toLowerCase().includes(q) || owner.displayName.toLowerCase().includes(q)))
      );
    });
  }, [overview?.videos, creators, q]);

  const filteredComments = useMemo(() => {
    const list = overview?.comments ?? [];
    if (!q) return list;
    return list.filter(
      (c) =>
        c.text.toLowerCase().includes(q) ||
        c.authorHandle.toLowerCase().includes(q) ||
        c.videoCaption.toLowerCase().includes(q),
    );
  }, [overview?.comments, q]);

  const filteredMessages = useMemo(() => {
    const list = overview?.messages ?? [];
    if (!q) return list;
    return list.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.senderHandle.toLowerCase().includes(q) ||
        m.recipientHandle.toLowerCase().includes(q),
    );
  }, [overview?.messages, q]);

  const filteredAuditLogs = useMemo(() => {
    return combinedAuditLogs.filter((entry) => {
      if (auditFilter !== 'all' && entry.action !== auditFilter) return false;
      if (!q) return true;
      return (
        entry.details.toLowerCase().includes(q) ||
        entry.actorHandle.toLowerCase().includes(q) ||
        (entry.actorEmail && entry.actorEmail.toLowerCase().includes(q))
      );
    });
  }, [combinedAuditLogs, auditFilter, q]);

  // --- Moderation Handlers ---

  const handleBlockToggle = async (userId: string, currentlyBlocked: boolean, handle: string) => {
    setBusyId(userId);
    try {
      const res = await adminToggleBlockUser(authToken, userId, !currentlyBlocked);
      setOverview(res.overview);
      onStateUpdated(res.state);
      onToast(currentlyBlocked ? `Unblocked @${handle}` : `Blocked @${handle}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (userId: string, handle: string) => {
    setBusyId(userId);
    try {
      const res = await adminDeleteUser(authToken, userId);
      setOverview(res.overview);
      onStateUpdated(res.state);
      setConfirmDeleteUserId(null);
      onToast(`Permanently deleted @${handle}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete user.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    setBusyId(videoId);
    try {
      const res = await adminDeleteVideo(authToken, videoId);
      setOverview(res.overview);
      onStateUpdated(res.state);
      onToast('Video removed by admin');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete video.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteComment = async (videoId: string, commentId: string) => {
    setBusyId(commentId);
    try {
      const res = await adminDeleteComment(authToken, videoId, commentId);
      setOverview(res.overview);
      onStateUpdated(res.state);
      onToast('Comment removed');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete comment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    setBusyId(messageId);
    try {
      const res = await adminDeleteMessage(authToken, messageId);
      setOverview(res.overview);
      onStateUpdated(res.state);
      onToast('Message removed');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete message.');
    } finally {
      setBusyId(null);
    }
  };

  const stats = overview?.stats;

  return (
    <div className="min-h-[100dvh] w-full overflow-y-auto bg-zinc-950 pb-24 lg:pb-10">
      <div className="mx-auto max-w-7xl px-4 pt-5 pt-safe sm:px-6 lg:px-8 lg:pt-8">
        {/* Top Admin Header */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800/90 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#00f2ea]">
              <Shield className="h-4 w-4" />
              <span>Super Admin Console</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white">
              Admin Dashboard
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadOverview(true)}
              disabled={refreshing}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onOpenFeed}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800"
            >
              <Film className="h-3.5 w-3.5 text-[#ff2e63]" />
              <span>View Feed</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Log out"
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-300 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 hover:text-white lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Overview KPI Strip */}
        <section aria-label="Platform overview metrics" className="mb-7">
          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-2xl border border-zinc-800/80 bg-zinc-900/50"
                />
              ))}
            </div>
          ) : stats ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/45 p-4">
                <p className="text-xs font-medium text-zinc-400">Total Users</p>
                <p className="mt-2 font-display text-2xl font-bold tabular-nums text-white">
                  {formatCompactNumber(stats.totalUsers)}
                </p>
                <p className="mt-1 text-[11px] tabular-nums text-zinc-500">
                  {stats.onlineUsers} online now
                </p>
              </div>

              <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/45 p-4">
                <p className="text-xs font-medium text-zinc-400">Active Users</p>
                <p className="mt-2 font-display text-2xl font-bold tabular-nums text-emerald-400">
                  {formatCompactNumber(stats.activeUsers)}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">Verified accounts</p>
              </div>

              <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/45 p-4">
                <p className="text-xs font-medium text-zinc-400">Blocked Users</p>
                <p className="mt-2 font-display text-2xl font-bold tabular-nums text-rose-400">
                  {formatCompactNumber(stats.blockedUsers)}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">Access suspended</p>
              </div>

              <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/45 p-4">
                <p className="text-xs font-medium text-zinc-400">Total Videos</p>
                <p className="mt-2 font-display text-2xl font-bold tabular-nums text-white">
                  {formatCompactNumber(stats.totalVideos)}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">Published uploads</p>
              </div>

              <div className="col-span-2 rounded-2xl border border-zinc-800/90 bg-zinc-900/45 p-4 sm:col-span-1">
                <p className="text-xs font-medium text-zinc-400">Comments & Messages</p>
                <p className="mt-2 font-display text-2xl font-bold tabular-nums text-[#00f2ea]">
                  {formatCompactNumber(stats.totalComments + stats.totalMessages)}
                </p>
                <p className="mt-1 text-[11px] tabular-nums text-zinc-500">
                  {stats.totalComments} comments · {stats.totalMessages} chats
                </p>
              </div>
            </div>
          ) : null}
        </section>

        {/* Navigation Tabs + Search Control */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {(
              [
                { key: 'users', label: 'Users', icon: Users },
                { key: 'videos', label: 'Videos', icon: Film },
                { key: 'moderation', label: 'Comments & Chats', icon: MessageSquare },
                { key: 'audit', label: 'Audit Log', icon: Activity },
              ] as { key: AdminSection; label: string; icon: typeof Users }[]
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setSection(tab.key);
                    setSearchQuery('');
                  }}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                    section === tab.key
                      ? 'bg-white text-zinc-950'
                      : 'bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800 hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${section}...`}
              aria-label={`Search ${section}`}
              className="h-10 w-full rounded-xl border border-zinc-800 bg-zinc-900 pl-10 pr-9 text-xs text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Section 1: User Management Table */}
        {section === 'users' && (
          <section className="overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/35">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-4 py-3">
              <h2 className="font-display text-sm font-semibold text-white">
                Registered Users ({filteredUsers.length})
              </h2>
              <div className="flex items-center gap-1 rounded-lg bg-zinc-950 p-1 ring-1 ring-zinc-800">
                {(['all', 'active', 'blocked'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setUserStatusFilter(status)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                      userStatusFilter === status
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="px-6 py-14 text-center text-sm text-zinc-400">
                No users match this filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-zinc-800/80 text-xs font-semibold text-zinc-400">
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Uploads</th>
                      <th className="px-4 py-3 text-right">Followers</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {filteredUsers.map((u) => {
                      const isConfirming = confirmDeleteUserId === u.id;
                      const isBusy = busyId === u.id;

                      return (
                        <tr
                          key={u.id}
                          className="transition-colors hover:bg-zinc-900/70"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <Avatar src={u.avatar} alt={u.displayName} size="sm" />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-white">
                                  {u.displayName}
                                  {u.isAdmin && (
                                    <span className="ml-2 text-[11px] font-semibold text-[#00f2ea]">
                                      · Super Admin
                                    </span>
                                  )}
                                </p>
                                <p className="truncate text-xs text-zinc-400">@{u.handle}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-zinc-300">{u.email}</td>
                          <td className="px-4 py-3">
                            {u.isBlocked ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                                <Ban className="h-3.5 w-3.5" />
                                Blocked
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {u.isOnline ? 'Active · Online' : 'Active'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-zinc-200">
                            {u.uploadsCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-zinc-200">
                            {u.followersCount}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {u.isAdmin ? (
                              <span className="text-xs text-zinc-500">Protected</span>
                            ) : isConfirming ? (
                              <div className="inline-flex items-center gap-2">
                                <span className="text-xs text-rose-300">Delete permanently?</span>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDeleteUser(u.id, u.handle)}
                                  className="min-h-[34px] rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(null)}
                                  className="min-h-[34px] rounded-lg bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-700"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleBlockToggle(u.id, u.isBlocked, u.handle)}
                                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                    u.isBlocked
                                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25'
                                      : 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25'
                                  }`}
                                >
                                  {u.isBlocked ? (
                                    <>
                                      <UserCheck className="h-3.5 w-3.5" />
                                      <span>Unblock</span>
                                    </>
                                  ) : (
                                    <>
                                      <Ban className="h-3.5 w-3.5" />
                                      <span>Block</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteUserId(u.id)}
                                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30 transition-colors hover:bg-rose-500/25 disabled:opacity-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Section 2: Video Moderation */}
        {section === 'videos' && (
          <section className="overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/35">
            <div className="border-b border-zinc-800/80 px-4 py-3">
              <h2 className="font-display text-sm font-semibold text-white">
                All Uploaded Videos ({filteredVideos.length})
              </h2>
            </div>

            {filteredVideos.length === 0 ? (
              <div className="px-6 py-14 text-center text-sm text-zinc-400">
                No uploaded videos found.
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/70">
                {filteredVideos.map((video) => {
                  const owner = creators[video.creatorId];
                  const isBusy = busyId === video.id;

                  return (
                    <div
                      key={video.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-zinc-900/65"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3.5">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectVideo(video.id, filteredVideos, 'Admin Video Review')
                          }
                          aria-label="Preview video"
                          className="relative h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-zinc-800 ring-1 ring-zinc-700/80"
                        >
                          {video.posterUrl ? (
                            <img
                              src={video.posterUrl}
                              alt={video.caption}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div
                              style={{ background: video.fallbackGradient }}
                              className="flex h-full w-full items-center justify-center"
                            >
                              <Play className="h-4 w-4 text-white/80" />
                            </div>
                          )}
                        </button>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-white">
                            {video.caption}
                          </p>
                          <p className="mt-1 text-xs text-zinc-400">
                            @{owner?.handle ?? 'user'} · {formatRelativeTime(video.createdAt)} ·{' '}
                            <span className="tabular-nums">
                              {formatCompactNumber(video.likesCount)} likes · {video.comments.length}{' '}
                              comments
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectVideo(video.id, filteredVideos, 'Admin Video Review')
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>Watch</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteVideo(video.id)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Section 3: Comments & Messages Moderation */}
        {section === 'moderation' && (
          <section className="space-y-5">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { key: 'all', label: `All (${filteredComments.length + filteredMessages.length})` },
                  { key: 'comments', label: `Comments (${filteredComments.length})` },
                  { key: 'messages', label: `Direct Messages (${filteredMessages.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setModerationKind(tab.key)}
                  className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    moderationKind === tab.key
                      ? 'bg-zinc-800 text-white'
                      : 'bg-zinc-900/60 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(moderationKind === 'all' || moderationKind === 'comments') && (
              <div className="overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/35">
                <div className="border-b border-zinc-800/80 px-4 py-3">
                  <h2 className="font-display text-sm font-semibold text-white">
                    Video Comments ({filteredComments.length})
                  </h2>
                </div>
                {filteredComments.length === 0 ? (
                  <p className="px-6 py-10 text-center text-sm text-zinc-400">
                    No comments on the platform yet.
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-800/70">
                    {filteredComments.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-start justify-between gap-4 px-4 py-3.5 hover:bg-zinc-900/60"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-zinc-400">
                            <span className="font-semibold text-white">@{c.authorHandle}</span> on{' '}
                            <span className="text-zinc-300">"{c.videoCaption.slice(0, 48)}"</span> ·{' '}
                            {formatRelativeTime(c.createdAt)}
                          </p>
                          <p className="mt-1 break-words text-sm text-zinc-100">{c.text}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => handleDeleteComment(c.videoId, c.id)}
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(moderationKind === 'all' || moderationKind === 'messages') && (
              <div className="overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/35">
                <div className="border-b border-zinc-800/80 px-4 py-3">
                  <h2 className="font-display text-sm font-semibold text-white">
                    Direct Messages ({filteredMessages.length})
                  </h2>
                </div>
                {filteredMessages.length === 0 ? (
                  <p className="px-6 py-10 text-center text-sm text-zinc-400">
                    No direct messages on the platform yet.
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-800/70">
                    {filteredMessages.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-start justify-between gap-4 px-4 py-3.5 hover:bg-zinc-900/60"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-zinc-400">
                            <span className="font-semibold text-white">@{m.senderHandle}</span> to{' '}
                            <span className="font-semibold text-zinc-200">
                              @{m.recipientHandle}
                            </span>{' '}
                            · {formatRelativeTime(m.createdAt)}
                          </p>
                          <p className="mt-1 break-words text-sm text-zinc-100">{m.text}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === m.id}
                          onClick={() => handleDeleteMessage(m.id)}
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Section 4: Platform Activity / Audit Log */}
        {section === 'audit' && (
          <section className="overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/35">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-4 py-3">
              <h2 className="font-display text-sm font-semibold text-white">
                Platform Audit Log ({filteredAuditLogs.length})
              </h2>
              <select
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                aria-label="Filter audit events"
                className="h-9 rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 focus:border-[#00f2ea]/60 focus:outline-none"
              >
                <option value="all">All events</option>
                {(Object.keys(AUDIT_LABELS) as AuditActionType[]).map((actionKey) => (
                  <option key={actionKey} value={actionKey}>
                    {AUDIT_LABELS[actionKey]}
                  </option>
                ))}
              </select>
            </div>

            {filteredAuditLogs.length === 0 ? (
              <p className="px-6 py-12 text-center text-sm text-zinc-400">
                No platform activity logged yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-800/70">
                {filteredAuditLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-zinc-900/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span className="font-semibold text-[#00f2ea]">
                          {AUDIT_LABELS[entry.action] ?? entry.action}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-zinc-200">@{entry.actorHandle}</span>
                        {entry.actorEmail && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{entry.actorEmail}</span>
                          </>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-300">{entry.details}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-500">
                      {formatRelativeTime(entry.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
