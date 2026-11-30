import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  Check,
  CheckCheck,
  Heart,
  MessageCircle,
  Phone,
  Play,
  Plus,
  Search,
  SendHorizontal,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { ActivityItem, CallMode, ChatMessage, Creator, VideoItem } from '../types';
import { formatRelativeTime } from '../lib/format';
import { Avatar } from './Avatar';

type InboxSection = 'messages' | 'activity';
type ActivityFilter = 'all' | 'like' | 'comment' | 'follow';

interface InboxViewProps {
  currentUserId: string;
  creators: Record<string, Creator>;
  videos: VideoItem[];
  activities: ActivityItem[];
  messages: ChatMessage[];
  onlineUserIds: string[];
  typingPartnerIds: string[];
  activeChatPartnerId: string | null;
  onSelectChatPartner: (partnerId: string | null) => void;
  onSendMessage: (recipientId: string, text: string) => Promise<void>;
  onTypingChange: (recipientId: string, isTyping: boolean) => void;
  onMarkConversationRead: (partnerId: string) => void;
  onMarkAllActivitiesRead: () => void;
  onOpenVideo: (videoId: string) => void;
  onOpenCreator: (creatorId: string) => void;
  onOpenHandleProfile: (handle: string) => void;
  onStartCall: (partnerId: string, mode: CallMode) => void;
}

export function InboxView({
  currentUserId,
  creators,
  videos,
  activities,
  messages,
  onlineUserIds,
  typingPartnerIds,
  activeChatPartnerId,
  onSelectChatPartner,
  onSendMessage,
  onTypingChange,
  onMarkConversationRead,
  onMarkAllActivitiesRead,
  onOpenVideo,
  onOpenCreator,
  onOpenHandleProfile,
  onStartCall,
}: InboxViewProps) {
  const [section, setSection] = useState<InboxSection>('messages');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showNewChatPicker, setShowNewChatPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  // Switch straight to Messages whenever a chat partner is selected externally (e.g. from Discover/Profile)
  useEffect(() => {
    if (activeChatPartnerId) {
      setSection('messages');
    }
  }, [activeChatPartnerId]);

  // Build conversation threads sorted by most recent message
  const conversations = useMemo(() => {
    const byPartner = new Map<
      string,
      { partner: Creator; lastMessage?: ChatMessage; unreadCount: number }
    >();

    for (const msg of messages) {
      const partnerId = msg.senderId === currentUserId ? msg.recipientId : msg.senderId;
      const partner = creators[partnerId];
      if (!partner) continue;

      const existing = byPartner.get(partnerId);
      const isUnread = msg.recipientId === currentUserId && !msg.readAt;

      if (!existing) {
        byPartner.set(partnerId, {
          partner,
          lastMessage: msg,
          unreadCount: isUnread ? 1 : 0,
        });
      } else {
        if (!existing.lastMessage || msg.createdAt > existing.lastMessage.createdAt) {
          existing.lastMessage = msg;
        }
        if (isUnread) {
          existing.unreadCount += 1;
        }
      }
    }

    // Ensure currently opened partner appears in list even before first message
    if (activeChatPartnerId && creators[activeChatPartnerId] && !byPartner.has(activeChatPartnerId)) {
      byPartner.set(activeChatPartnerId, {
        partner: creators[activeChatPartnerId],
        lastMessage: undefined,
        unreadCount: 0,
      });
    }

    return Array.from(byPartner.values()).sort(
      (a, b) => (b.lastMessage?.createdAt ?? Date.now()) - (a.lastMessage?.createdAt ?? Date.now()),
    );
  }, [messages, currentUserId, creators, activeChatPartnerId]);

  const activePartner = activeChatPartnerId ? creators[activeChatPartnerId] ?? null : null;

  const activeMessages = useMemo(() => {
    if (!activeChatPartnerId) return [];
    return messages
      .filter(
        (m) =>
          (m.senderId === currentUserId && m.recipientId === activeChatPartnerId) ||
          (m.senderId === activeChatPartnerId && m.recipientId === currentUserId),
      )
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [messages, currentUserId, activeChatPartnerId]);

  // Mark messages as read & scroll to bottom when opening or receiving messages in active chat
  useEffect(() => {
    if (!activeChatPartnerId) return;
    const hasUnread = activeMessages.some(
      (m) => m.senderId === activeChatPartnerId && !m.readAt,
    );
    if (hasUnread) {
      onMarkConversationRead(activeChatPartnerId);
    }
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChatPartnerId, activeMessages.length, onMarkConversationRead]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  const unreadMessagesTotal = useMemo(
    () => messages.filter((m) => m.recipientId === currentUserId && !m.readAt).length,
    [messages, currentUserId],
  );

  const unreadActivityCount = useMemo(
    () => activities.filter((a) => !a.read).length,
    [activities],
  );

  const filteredActivities = useMemo(() => {
    if (activityFilter === 'all') return activities;
    return activities.filter((item) => item.type === activityFilter);
  }, [activities, activityFilter]);

  const otherUsers = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase().replace(/^@/, '');
    return Object.values(creators)
      .filter((c) => c.id !== currentUserId)
      .filter(
        (c) =>
          !q ||
          c.displayName.toLowerCase().includes(q) ||
          c.handle.toLowerCase().includes(q),
      );
  }, [creators, currentUserId, pickerQuery]);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (!activeChatPartnerId) return;

    onTypingChange(activeChatPartnerId, value.trim().length > 0);
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      onTypingChange(activeChatPartnerId, false);
    }, 2200);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChatPartnerId || !draft.trim() || sending) return;
    const text = draft.trim();
    setDraft('');
    setSending(true);
    onTypingChange(activeChatPartnerId, false);
    try {
      await onSendMessage(activeChatPartnerId, text);
    } finally {
      setSending(false);
    }
  };

  const isPartnerOnline = activePartner ? onlineUserIds.includes(activePartner.id) : false;
  const isPartnerTyping = activePartner ? typingPartnerIds.includes(activePartner.id) : false;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-zinc-950 pb-16 lg:pb-0">
      {/* Top Bar */}
      <header className="shrink-0 border-b border-zinc-900 bg-zinc-950/95 px-4 pb-3 pt-4 pt-safe sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSection('messages')}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                section === 'messages'
                  ? 'bg-zinc-900 text-white ring-1 ring-zinc-800'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <MessageCircle className="h-4 w-4 text-[#00f2ea]" />
              <span>Messages</span>
              {unreadMessagesTotal > 0 && (
                <span className="rounded-full bg-[#ff2e63] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                  {unreadMessagesTotal}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setSection('activity');
                onSelectChatPartner(null);
              }}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                section === 'activity'
                  ? 'bg-zinc-900 text-white ring-1 ring-zinc-800'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Bell className="h-4 w-4 text-[#ff2e63]" />
              <span>Activity</span>
              {unreadActivityCount > 0 && (
                <span className="rounded-full bg-[#ff2e63] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                  {unreadActivityCount}
                </span>
              )}
            </button>
          </div>

          {section === 'messages' ? (
            <button
              type="button"
              onClick={() => setShowNewChatPicker(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#ff2e63] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#ff4274]"
            >
              <Plus className="h-4 w-4" />
              <span>New Chat</span>
            </button>
          ) : (
            unreadActivityCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllActivitiesRead}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800 hover:bg-zinc-800"
              >
                <CheckCheck className="h-4 w-4 text-[#00f2ea]" />
                <span>Mark all read</span>
              </button>
            )
          )}
        </div>
      </header>

      {/* Main Content */}
      {section === 'messages' ? (
        <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 overflow-hidden">
          {/* Left Pane: Conversation List */}
          <aside
            className={`flex h-full w-full flex-col border-r border-zinc-900 lg:w-80 lg:shrink-0 ${
              activePartner ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {conversations.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-900 text-[#00f2ea]">
                  <MessageCircle className="h-7 w-7" />
                </div>
                <p className="font-display text-base font-bold text-white">No conversations yet</p>
                <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-zinc-400">
                  Search for registered users and start a real-time chat anytime.
                </p>
                <button
                  type="button"
                  onClick={() => setShowNewChatPicker(true)}
                  className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-white ring-1 ring-zinc-800 hover:bg-zinc-800"
                >
                  <Plus className="h-4 w-4 text-[#00f2ea]" />
                  Start a Chat
                </button>
              </div>
            ) : (
              <div className="flex-1 divide-y divide-zinc-900/90 overflow-y-auto">
                {conversations.map(({ partner, lastMessage, unreadCount }) => {
                  const selected = activeChatPartnerId === partner.id;
                  const online = onlineUserIds.includes(partner.id);
                  const typing = typingPartnerIds.includes(partner.id);

                  return (
                    <button
                      key={partner.id}
                      type="button"
                      onClick={() => onSelectChatPartner(partner.id)}
                      className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                        selected ? 'bg-zinc-900' : 'hover:bg-zinc-900/50'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <Avatar src={partner.avatar} alt={partner.displayName} size="md" />
                        {online && (
                          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-zinc-950" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-display text-sm font-semibold text-white">
                            {partner.displayName}
                          </span>
                          {lastMessage && (
                            <span className="shrink-0 text-[11px] text-zinc-500">
                              {formatRelativeTime(lastMessage.createdAt)}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <p
                            className={`truncate text-xs ${
                              typing
                                ? 'font-medium text-[#00f2ea]'
                                : unreadCount > 0
                                  ? 'font-semibold text-zinc-100'
                                  : 'text-zinc-400'
                            }`}
                          >
                            {typing
                              ? 'Typing...'
                              : lastMessage
                                ? `${lastMessage.senderId === currentUserId ? 'You: ' : ''}${lastMessage.text}`
                                : `@${partner.handle}`}
                          </p>
                          {unreadCount > 0 && (
                            <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#ff2e63] px-1.5 text-[10px] font-bold tabular-nums text-white">
                              {unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Right Pane: Active Real-Time Chat Room */}
          <section
            className={`flex min-w-0 flex-1 flex-col bg-zinc-950 ${
              activePartner ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {activePartner ? (
              <>
                {/* Chat Partner Header */}
                <div className="flex shrink-0 items-center justify-between border-b border-zinc-900 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectChatPartner(null)}
                      aria-label="Back to conversations"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white lg:hidden"
                    >
                      <ArrowLeft className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenCreator(activePartner.id)}
                      className="flex min-w-0 items-center gap-3 text-left"
                    >
                      <div className="relative shrink-0">
                        <Avatar
                          src={activePartner.avatar}
                          alt={activePartner.displayName}
                          size="sm"
                        />
                        {isPartnerOnline && (
                          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-zinc-950" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="truncate font-display text-sm font-bold text-white">
                            {activePartner.displayName}
                          </span>
                          {activePartner.emailVerified && (
                            <BadgeCheck className="h-3.5 w-3.5 shrink-0 fill-[#00f2ea] text-zinc-950" />
                          )}
                        </div>
                        <p className="truncate text-[11px] text-zinc-400">
                          {isPartnerTyping
                            ? 'Typing...'
                            : isPartnerOnline
                              ? `Online · @${activePartner.handle}`
                              : `@${activePartner.handle}`}
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* Audio & Video Call Triggers */}
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStartCall(activePartner.id, 'audio')}
                      aria-label={`Audio call @${activePartner.handle}`}
                      title={
                        isPartnerOnline
                          ? `Audio call @${activePartner.handle}`
                          : `@${activePartner.handle} is offline`
                      }
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 hover:text-[#00f2ea]"
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(activePartner.id, 'video')}
                      aria-label={`Video call @${activePartner.handle}`}
                      title={
                        isPartnerOnline
                          ? `Video call @${activePartner.handle}`
                          : `@${activePartner.handle} is offline`
                      }
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 hover:text-[#ff2e63]"
                    >
                      <Video className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Message Thread */}
                <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                  {activeMessages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center text-center">
                      <Avatar
                        src={activePartner.avatar}
                        alt={activePartner.displayName}
                        size="lg"
                      />
                      <p className="mt-3 font-display text-sm font-bold text-white">
                        {activePartner.displayName}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-400">@{activePartner.handle}</p>
                      <p className="mt-3 max-w-xs text-xs text-zinc-500">
                        Say hello to start a real-time conversation.
                      </p>
                    </div>
                  ) : (
                    activeMessages.map((msg) => {
                      const isMine = msg.senderId === currentUserId;
                      const sharedVideo = msg.sharedVideoId
                        ? videos.find((v) => v.id === msg.sharedVideoId)
                        : undefined;

                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:max-w-[70%] ${
                              isMine
                                ? 'rounded-br-md bg-[#ff2e63] text-white'
                                : 'rounded-bl-md bg-zinc-900 text-zinc-100 ring-1 ring-zinc-800/80'
                            }`}
                          >
                            {sharedVideo && (
                              <button
                                type="button"
                                onClick={() => onOpenVideo(sharedVideo.id)}
                                className="mb-2 flex w-44 items-center gap-2.5 overflow-hidden rounded-xl bg-black/35 p-2 text-left transition-colors hover:bg-black/50"
                              >
                                <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                                  {sharedVideo.posterUrl ? (
                                    <img
                                      src={sharedVideo.posterUrl}
                                      alt={sharedVideo.caption}
                                      referrerPolicy="no-referrer"
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <div
                                      style={{ background: sharedVideo.fallbackGradient }}
                                      className="flex h-full w-full items-center justify-center"
                                    >
                                      <Play className="h-3.5 w-3.5 text-white" />
                                    </div>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="line-clamp-2 text-xs font-semibold text-white">
                                    {sharedVideo.caption}
                                  </p>
                                  <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-[#00f2ea]">
                                    <Play className="h-2.5 w-2.5 fill-current" />
                                    Watch video
                                  </span>
                                </div>
                              </button>
                            )}

                            <p className="break-words">{msg.text}</p>
                          </div>

                          <div className="mt-1 flex items-center gap-1 px-1 text-[10px] text-zinc-500">
                            <span>{formatRelativeTime(msg.createdAt)}</span>
                            {isMine &&
                              (msg.readAt ? (
                                <CheckCheck className="h-3 w-3 text-[#00f2ea]" />
                              ) : (
                                <Check className="h-3 w-3 text-zinc-500" />
                              ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Message Composer */}
                <form
                  onSubmit={handleSend}
                  className="flex shrink-0 items-center gap-2.5 border-t border-zinc-900 bg-zinc-950 px-4 py-3"
                >
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => handleDraftChange(e.target.value)}
                    placeholder={`Message @${activePartner.handle}...`}
                    maxLength={1000}
                    className="h-11 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    aria-label="Send message"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ff2e63] text-white transition-all hover:bg-[#ff4274] active:scale-95 disabled:cursor-not-allowed disabled:bg-zinc-900 disabled:text-zinc-600"
                  >
                    <SendHorizontal className="h-4 w-4" />
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-400">
                  <MessageCircle className="h-7 w-7" />
                </div>
                <p className="font-display text-base font-bold text-white">Your Messages</p>
                <p className="mt-1.5 max-w-xs text-xs text-zinc-400">
                  Select a conversation on the left or start a new chat with a registered creator.
                </p>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Activity / Notifications View */
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-3xl">
            <div className="no-scrollbar mb-5 flex items-center gap-2 overflow-x-auto pb-1">
              {(
                [
                  { key: 'all', label: 'All Activity' },
                  { key: 'like', label: 'Likes' },
                  { key: 'comment', label: 'Comments' },
                  { key: 'follow', label: 'Connections' },
                ] as { key: ActivityFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActivityFilter(tab.key)}
                  className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    activityFilter === tab.key
                      ? 'bg-white text-zinc-950'
                      : 'bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredActivities.length === 0 ? (
              <div className="rounded-3xl border border-zinc-800/80 bg-zinc-900/40 px-6 py-16 text-center">
                <p className="font-display text-base font-semibold text-white">
                  No activity yet
                </p>
                <p className="mt-1.5 text-sm text-zinc-400">
                  Likes, comments, and new connections will appear here in real time.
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
                        } else if (item.actorId) {
                          onOpenCreator(item.actorId);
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
      )}

      {/* New Chat User Picker Modal */}
      {showNewChatPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Start new chat"
            className="flex max-h-[80dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-900 px-5 py-4">
              <h2 className="font-display text-base font-bold text-white">New Message</h2>
              <button
                type="button"
                onClick={() => setShowNewChatPicker(false)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-zinc-900 px-4 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Search registered users..."
                  className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-900 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 divide-y divide-zinc-900 overflow-y-auto">
              {otherUsers.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-semibold text-zinc-200">No users found</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    When another person creates an account, they will appear here for chatting.
                  </p>
                </div>
              ) : (
                otherUsers.map((person) => {
                  const online = onlineUserIds.includes(person.id);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => {
                        setShowNewChatPicker(false);
                        setPickerQuery('');
                        onSelectChatPartner(person.id);
                      }}
                      className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-zinc-900"
                    >
                      <div className="relative shrink-0">
                        <Avatar src={person.avatar} alt={person.displayName} size="sm" />
                        {online && (
                          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-zinc-950" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white">
                          {person.displayName}
                        </p>
                        <p className="truncate text-xs text-zinc-400">@{person.handle}</p>
                      </div>
                      <span className="text-xs font-semibold text-[#00f2ea]">Chat</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
