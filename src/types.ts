export type TabKey = 'home' | 'discover' | 'upload' | 'inbox' | 'profile' | 'admin';

export type FeedFilter = 'forYou' | 'following';

export interface Creator {
  id: string;
  handle: string;
  displayName: string;
  avatar: string;
  bio: string;
  emailVerified?: boolean;
  verified?: boolean;
  isAdmin?: boolean;
  isBlocked?: boolean;
  followersCount: number;
  followingCount: number;
  totalLikes: number;
}

export interface CommentItem {
  id: string;
  authorId: string;
  authorHandle: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: number;
  likes: number;
  isLiked?: boolean;
}

export interface VideoItem {
  id: string;
  creatorId: string;
  videoUrl: string;
  posterUrl?: string;
  fallbackGradient: string;
  caption: string;
  hashtags: string[];
  soundName: string;
  likesCount: number;
  comments: CommentItem[];
  sharesCount: number;
  viewsCount: number;
  durationSec: number;
  createdAt: number;
}

export interface ActivityItem {
  id: string;
  type: 'like' | 'comment' | 'follow';
  actorId?: string;
  actorName: string;
  actorHandle: string;
  actorAvatar: string;
  message: string;
  videoId?: string;
  createdAt: number;
  read: boolean;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  recipientId: string;
  text: string;
  sharedVideoId?: string;
  createdAt: number;
  readAt?: number;
}

export interface AppStatePayload {
  videos: VideoItem[];
  creators: Record<string, Creator>;
  currentUserId: string;
  isAdmin: boolean;
  likedVideoIds: string[];
  followedCreatorIds: string[];
  followerCreatorIds: string[];
  activities: ActivityItem[];
  messages: ChatMessage[];
  onlineUserIds: string[];
}

export type AuditActionType =
  | 'signup'
  | 'login'
  | 'video_upload'
  | 'video_delete'
  | 'follow'
  | 'unfollow'
  | 'comment'
  | 'comment_delete'
  | 'message'
  | 'message_delete'
  | 'call'
  | 'user_block'
  | 'user_unblock'
  | 'user_delete';

export type CallMode = 'audio' | 'video';

export type CallStatus = 'outgoing' | 'incoming' | 'connecting' | 'connected';

export interface ActiveCallSession {
  callId: string;
  peerId: string;
  peer: Creator;
  mode: CallMode;
  status: CallStatus;
  direction: 'outgoing' | 'incoming';
  connectedAt?: number;
}

export interface AuditLogEntry {
  id: string;
  action: AuditActionType;
  actorHandle: string;
  actorEmail?: string;
  targetLabel?: string;
  details: string;
  createdAt: number;
}

export interface AdminUserRecord {
  id: string;
  displayName: string;
  handle: string;
  email: string;
  avatar: string;
  emailVerified: boolean;
  isAdmin: boolean;
  isBlocked: boolean;
  isOnline: boolean;
  uploadsCount: number;
  followersCount: number;
  followingCount: number;
  createdAt: number;
}

export interface AdminCommentRecord {
  id: string;
  videoId: string;
  videoCaption: string;
  authorId: string;
  authorHandle: string;
  authorName: string;
  text: string;
  likes: number;
  createdAt: number;
}

export interface AdminMessageRecord {
  id: string;
  senderId: string;
  senderHandle: string;
  recipientId: string;
  recipientHandle: string;
  text: string;
  sharedVideoId?: string;
  createdAt: number;
}

export interface AdminOverviewPayload {
  stats: {
    totalUsers: number;
    activeUsers: number;
    blockedUsers: number;
    onlineUsers: number;
    totalVideos: number;
    totalComments: number;
    totalMessages: number;
  };
  users: AdminUserRecord[];
  videos: VideoItem[];
  comments: AdminCommentRecord[];
  messages: AdminMessageRecord[];
  auditLogs: AuditLogEntry[];
}
