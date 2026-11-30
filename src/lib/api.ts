import { AdminOverviewPayload, AppStatePayload, ChatMessage } from '../types';

export interface SessionSummary {
  userId: string;
  email: string;
  role: 'admin' | 'user';
  handle: string;
  displayName: string;
}

export interface AuthResponse {
  token: string;
  session?: SessionSummary;
  state: AppStatePayload;
}

export type SessionRestoreResult =
  | { status: 'authenticated'; auth: AuthResponse }
  | { status: 'revoked'; reason: string }
  | { status: 'none' };

export interface VerificationRequestResponse {
  verificationId: string;
  email: string;
  emailSent: boolean;
  smtpConfigured: boolean;
  previewCode?: string;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchAuthMeta(): Promise<{ hasAccounts: boolean; smtpConfigured: boolean }> {
  const res = await fetch('/api/auth/meta');
  return parseResponse<{ hasAccounts: boolean; smtpConfigured: boolean }>(res);
}

export async function requestSignupVerification(payload: {
  displayName: string;
  handle: string;
  email: string;
  password: string;
}): Promise<VerificationRequestResponse> {
  const res = await fetch('/api/auth/request-verification', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<VerificationRequestResponse>(res);
}

export async function resendSignupVerification(
  verificationId: string,
): Promise<VerificationRequestResponse> {
  const res = await fetch('/api/auth/resend-verification', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ verificationId }),
  });
  return parseResponse<VerificationRequestResponse>(res);
}

export async function verifySignupCode(payload: {
  verificationId: string;
  code: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/verify-signup', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'VeloApp',
    },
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
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'VeloApp',
    },
    body: JSON.stringify(payload),
  });
  return parseResponse<AuthResponse>(res);
}

export async function restorePersistentSession(): Promise<SessionRestoreResult> {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'VeloApp',
      },
    });
    const data = (await res.json().catch(() => ({}))) as {
      authenticated?: boolean;
      token?: string;
      session?: SessionSummary;
      state?: AppStatePayload;
      code?: string;
      error?: string;
    };

    if (res.status === 401 || res.status === 403) {
      if (data.code === 'ACCOUNT_BLOCKED' || data.code === 'ACCOUNT_DELETED') {
        return {
          status: 'revoked',
          reason: data.error || 'Your account is no longer active. Please contact support.',
        };
      }
      return { status: 'none' };
    }

    if (res.ok && data.authenticated && data.token && data.state) {
      return {
        status: 'authenticated',
        auth: {
          token: data.token,
          session: data.session,
          state: data.state,
        },
      };
    }

    return { status: 'none' };
  } catch {
    return { status: 'none' };
  }
}

export async function logoutAccount(token?: string | null): Promise<void> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'VeloApp',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers,
  }).catch(() => {});
}

export async function fetchAppState(token: string): Promise<AppStatePayload> {
  const res = await fetch('/api/state', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<AppStatePayload>(res);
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

export async function deleteVideoComment(
  token: string,
  videoId: string,
  commentId: string,
): Promise<{ state: AppStatePayload }> {
  const res = await fetch(
    `/api/videos/${encodeURIComponent(videoId)}/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    },
  );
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

export async function sendDirectMessage(
  token: string,
  payload: { recipientId: string; text: string; sharedVideoId?: string },
): Promise<{ message: ChatMessage }> {
  const res = await fetch('/api/messages', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return parseResponse<{ message: ChatMessage }>(res);
}

export async function markConversationRead(token: string, partnerId: string): Promise<void> {
  await fetch(`/api/messages/${encodeURIComponent(partnerId)}/read`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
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

// --- Super Admin APIs ---

export async function fetchAdminOverview(token: string): Promise<AdminOverviewPayload> {
  const res = await fetch('/api/admin/overview', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<AdminOverviewPayload>(res);
}

export async function adminToggleBlockUser(
  token: string,
  userId: string,
  blocked: boolean,
): Promise<{ overview: AdminOverviewPayload; state: AppStatePayload }> {
  const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/block`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ blocked }),
  });
  return parseResponse<{ overview: AdminOverviewPayload; state: AppStatePayload }>(res);
}

export async function adminDeleteUser(
  token: string,
  userId: string,
): Promise<{ overview: AdminOverviewPayload; state: AppStatePayload }> {
  const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<{ overview: AdminOverviewPayload; state: AppStatePayload }>(res);
}

export async function adminDeleteVideo(
  token: string,
  videoId: string,
): Promise<{ overview: AdminOverviewPayload; state: AppStatePayload }> {
  const res = await fetch(`/api/admin/videos/${encodeURIComponent(videoId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<{ overview: AdminOverviewPayload; state: AppStatePayload }>(res);
}

export async function adminDeleteComment(
  token: string,
  videoId: string,
  commentId: string,
): Promise<{ overview: AdminOverviewPayload; state: AppStatePayload }> {
  const res = await fetch(
    `/api/admin/videos/${encodeURIComponent(videoId)}/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  return parseResponse<{ overview: AdminOverviewPayload; state: AppStatePayload }>(res);
}

export async function adminDeleteMessage(
  token: string,
  messageId: string,
): Promise<{ overview: AdminOverviewPayload; state: AppStatePayload }> {
  const res = await fetch(`/api/admin/messages/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<{ overview: AdminOverviewPayload; state: AppStatePayload }>(res);
}

// Memory-only authenticated video object URL cache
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
