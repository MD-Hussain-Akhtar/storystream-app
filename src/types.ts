export type TabKey = 'home' | 'discover' | 'upload' | 'inbox' | 'profile';

export type FeedFilter = 'forYou' | 'following';

export interface Creator {
  id: string;
  handle: string;
  displayName: string;
  avatar: string;
  bio: string;
  verified?: boolean;
  followersCount: number;
  followingCount: number;
  totalLikes: number;
}

export interface CommentItem {
  id: string;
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
  actorName: string;
  actorHandle: string;
  actorAvatar: string;
  message: string;
  videoId?: string;
  createdAt: number;
  read: boolean;
}

export interface AppStatePayload {
  videos: VideoItem[];
  creators: Record<string, Creator>;
  currentUserId: string;
  likedVideoIds: string[];
  followedCreatorIds: string[];
  activities: ActivityItem[];
}
