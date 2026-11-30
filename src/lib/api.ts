import { AppStatePayload } from '../types';

export interface AuthResponse {
  token: string;
  state: AppStatePayload;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchAuthMeta(): Promise<{ hasAccounts: boolean }> {
  const res = await fetch('/api/auth/meta');
  return parseResponse<{ hasAccounts: boolean }>(res);
}

export async function signUpAccount(payload: {
  displayName: string;
  handle: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<AuthResponse>(res);
}

export async function loginAccount(payload: {
  identifier: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<AuthResponse>(res);
}

export async function logoutAccount(token: string): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
}

export async function uploadVideoMedia(token: string, blob: Blob): Promise<{ mediaId: string }> {
  const normalizedType = blob.type.split(';')[0].trim().toLowerCase() || 'video/mp4';
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': normalizedType,
    },
    body: blob,
  });
  return parseResponse<{ mediaId: string }>(res);
}

export async function createVideoPost(
  token: string,
  payload: {
    mediaId: string;
    caption: string;
    hashtags: string[];
    soundName: string;
    durationSec: number;
    posterUrl?: string;
  },
): Promise<{ video: AppStatePayload['videos'][number]; state: AppStatePayload }> {
  const res = await fetch('/api/videos', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return parseResponse<{ video: AppStatePayload['videos'][number]; state: AppStatePayload }>(res);
}

export async function deleteVideoPost(
  token: string,
  videoId: string,
): Promise<{ state: AppStatePayload }> {
  const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<{ state: AppStatePayload }>(res);
}

export async function toggleVideoLike(
  token: string,
  videoId: string,
  force = false,
): Promise<{ state: AppStatePayload }> {
  const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/like`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ force }),
  });
  return parseResponse<{ state: AppStatePayload }>(res);
}

export async function addVideoComment(
  token: string,
  videoId: string,
  text: string,
): Promise<{ state: AppStatePayload }> {
  const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/comments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });
  return parseResponse<{ state: AppStatePayload }>(res);
}

export async function toggleCommentLikeApi(
  token: string,
  videoId: string,
  commentId: string,
): Promise<{ state: AppStatePayload }> {
  const res = await fetch(
    `/api/videos/${encodeURIComponent(videoId)}/comments/${encodeURIComponent(commentId)}/like`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  return parseResponse<{ state: AppStatePayload }>(res);
}

export async function recordVideoShare(
  token: string,
  videoId: string,
): Promise<{ state: AppStatePayload }> {
  const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/share`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<{ state: AppStatePayload }>(res);
}

export async function toggleCreatorFollow(
  token: string,
  creatorId: string,
): Promise<{ state: AppStatePayload; isFollowing: boolean }> {
  const res = await fetch(`/api/creators/${encodeURIComponent(creatorId)}/follow`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<{ state: AppStatePayload; isFollowing: boolean }>(res);
}

export async function updateUserProfile(
  token: string,
  updates: { displayName: string; handle: string; bio: string; avatar?: string },
): Promise<{ state: AppStatePayload }> {
  const res = await fetch('/api/profile', {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(updates),
  });
  return parseResponse<{ state: AppStatePayload }>(res);
}

export async function markActivitiesRead(token: string): Promise<{ state: AppStatePayload }> {
  const res = await fetch('/api/activities/read', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<{ state: AppStatePayload }>(res);
}

// Memory-only authenticated video object URL cache so <video> streams securely via Bearer auth
const videoBlobUrlCache = new Map<string, string>();

export async function fetchAuthenticatedVideoUrl(token: string, videoUrl: string): Promise<string> {
  if (videoUrl.startsWith('blob:')) return videoUrl;
  const cached = videoBlobUrlCache.get(videoUrl);
  if (cached) return cached;

  const res = await fetch(videoUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('Could not load video stream.');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  videoBlobUrlCache.set(videoUrl, objectUrl);
  return objectUrl;
}

export function clearAuthenticatedVideoCache(): void {
  videoBlobUrlCache.forEach((url) => URL.revokeObjectURL(url));
  videoBlobUrlCache.clear();
}
