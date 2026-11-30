import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

interface StoredUser {
  id: string;
  handle: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  isBlocked?: boolean;
  avatar: string;
  bio: string;
  passwordHash: string;
  passwordSalt: string;
  followersCount: number;
  followingCount: number;
  totalLikes: number;
  createdAt: number;
}

interface PublicCreator {
  id: string;
  handle: string;
  displayName: string;
  avatar: string;
  bio: string;
  emailVerified: boolean;
  verified?: boolean;
  isAdmin: boolean;
  isBlocked: boolean;
  followersCount: number;
  followingCount: number;
  totalLikes: number;
}

interface StoredComment {
  id: string;
  authorId: string;
  authorHandle: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: number;
  likedBy: string[];
}

interface StoredVideo {
  id: string;
  creatorId: string;
  fileName: string;
  mimeType: string;
  posterUrl?: string;
  fallbackGradient: string;
  caption: string;
  hashtags: string[];
  soundName: string;
  likesCount: number;
  comments: StoredComment[];
  sharesCount: number;
  viewsCount: number;
  durationSec: number;
  createdAt: number;
}

interface StoredActivity {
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

interface StoredChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  recipientId: string;
  text: string;
  sharedVideoId?: string;
  createdAt: number;
  readAt?: number;
}

type AuditActionType =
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

type CallMode = 'audio' | 'video';

interface ActiveCall {
  id: string;
  callerId: string;
  calleeId: string;
  mode: CallMode;
  status: 'ringing' | 'connected';
  startedAt: number;
  connectedAt?: number;
}

interface StoredAuditLog {
  id: string;
  action: AuditActionType;
  actorHandle: string;
  actorEmail?: string;
  targetLabel?: string;
  details: string;
  createdAt: number;
}

interface StoredPersistentSession {
  tokenHash: string;
  userId: string;
  expiresAt: number;
  createdAt: number;
  revokedReason?: 'blocked' | 'deleted';
}

interface DatabaseSchema {
  users: Record<string, StoredUser>;
  videos: StoredVideo[];
  likesByUser: Record<string, string[]>;
  followsByUser: Record<string, string[]>;
  activitiesByUser: Record<string, StoredActivity[]>;
  messages: StoredChatMessage[];
  auditLogs: StoredAuditLog[];
  sessions: StoredPersistentSession[];
}

interface AuthenticatedRequest extends Request {
  authUserId?: string;
  authToken?: string;
  isAdmin?: boolean;
}

interface PendingUpload {
  userId: string;
  fileName: string;
  mimeType: string;
  createdAt: number;
}

interface PendingVerification {
  id: string;
  displayName: string;
  handle: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  otpHash: string;
  otpSalt: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

const PORT = 3000;
const SUPER_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'mhussainakhter@gmail.com')
  .trim()
  .toLowerCase();

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'velo-db.json');

const ALLOWED_VIDEO_MIMES: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/ogg': '.ogv',
};

const DATA_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const HANDLE_REGEX = /^[a-z0-9._]{3,24}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function isSuperAdminUser(user: StoredUser | undefined): boolean {
  if (!user) return false;
  return user.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

function createEmptyDb(): DatabaseSchema {
  return {
    users: {},
    videos: [],
    likesByUser: {},
    followsByUser: {},
    activitiesByUser: {},
    messages: [],
    auditLogs: [],
    sessions: [],
  };
}

function loadDb(): DatabaseSchema {
  try {
    if (!fs.existsSync(DB_FILE)) {
      return createEmptyDb();
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    const now = Date.now();
    const loadedSessions = Array.isArray(parsed.sessions)
      ? parsed.sessions.filter(
          (s) =>
            s &&
            typeof s.tokenHash === 'string' &&
            typeof s.userId === 'string' &&
            typeof s.expiresAt === 'number' &&
            s.expiresAt > now,
        )
      : [];
    return {
      users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
      videos: Array.isArray(parsed.videos) ? parsed.videos : [],
      likesByUser:
        parsed.likesByUser && typeof parsed.likesByUser === 'object' ? parsed.likesByUser : {},
      followsByUser:
        parsed.followsByUser && typeof parsed.followsByUser === 'object'
          ? parsed.followsByUser
          : {},
      activitiesByUser:
        parsed.activitiesByUser && typeof parsed.activitiesByUser === 'object'
          ? parsed.activitiesByUser
          : {},
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      sessions: loadedSessions,
    };
  } catch {
    return createEmptyDb();
  }
}

const db: DatabaseSchema = loadDb();

function persistDb(): void {
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

// Server-side session & transient stores
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE_NAME = 'velo_sid';
const SESSION_COOKIE_MAX_AGE_SEC = 30 * 24 * 60 * 60;
const OTP_TTL_MS = 10 * 60 * 1000;
const sessions = new Map<string, { userId: string; expiresAt: number }>();
const pendingUploads = new Map<string, PendingUpload>();
const pendingVerifications = new Map<string, PendingVerification>();

// Real-time WebSocket presence map (userId -> active sockets)
const userSockets = new Map<string, Set<WebSocket>>();

function getOnlineUserIds(): string[] {
  const online: string[] = [];
  for (const [userId, sockets] of userSockets.entries()) {
    if (sockets.size > 0 && db.users[userId] && !db.users[userId].isBlocked) {
      online.push(userId);
    }
  }
  return online;
}

function sendToUser(userId: string, event: string, payload: unknown): void {
  const sockets = userSockets.get(userId);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify({ event, payload });
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function broadcastToAllAuthenticated(event: string, payload: unknown): void {
  const serialized = JSON.stringify({ event, payload });
  for (const sockets of userSockets.values()) {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }
}

function sendToAdmins(event: string, payload: unknown): void {
  const serialized = JSON.stringify({ event, payload });
  for (const [userId, sockets] of userSockets.entries()) {
    if (!isSuperAdminUser(db.users[userId])) continue;
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }
}

const activeCalls = new Map<string, ActiveCall>();
const userActiveCall = new Map<string, string>();

function formatCallDuration(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function appendCallHistoryMessage(call: ActiveCall, reason: string): void {
  const caller = db.users[call.callerId];
  const callee = db.users[call.calleeId];
  if (!caller || !callee) return;

  const label = call.mode === 'video' ? 'Video call' : 'Audio call';
  let text: string;
  if (call.connectedAt) {
    text = `${label} · ${formatCallDuration(Date.now() - call.connectedAt)}`;
  } else if (reason === 'declined') {
    text = `${label} declined`;
  } else if (reason === 'missed' || reason === 'timeout') {
    text = `Missed ${label.toLowerCase()}`;
  } else {
    text = `${label} cancelled`;
  }

  const msg: StoredChatMessage = {
    id: `msg_${crypto.randomUUID()}`,
    conversationId: getConversationId(call.callerId, call.calleeId),
    senderId: call.callerId,
    recipientId: call.calleeId,
    text,
    createdAt: Date.now(),
  };
  db.messages.push(msg);
  persistDb();
  sendToUser(call.callerId, 'chat:message', { message: msg });
  sendToUser(call.calleeId, 'chat:message', { message: msg });
}

function finalizeCall(callId: string, endedBy: string | null, reason: string): void {
  const call = activeCalls.get(callId);
  if (!call) return;
  activeCalls.delete(callId);
  if (userActiveCall.get(call.callerId) === callId) {
    userActiveCall.delete(call.callerId);
  }
  if (userActiveCall.get(call.calleeId) === callId) {
    userActiveCall.delete(call.calleeId);
  }

  const payload = { callId, endedBy, reason };
  sendToUser(call.callerId, 'call:ended', payload);
  sendToUser(call.calleeId, 'call:ended', payload);
  appendCallHistoryMessage(call, reason);
}

function endActiveCallForUser(userId: string, reason: string): void {
  const callId = userActiveCall.get(userId);
  if (callId) {
    finalizeCall(callId, userId, reason);
  }
}

function revokeUserSessionsAndSockets(
  userId: string,
  reason: string,
  closeCode = 4003,
  revokeTag?: 'blocked' | 'deleted',
): void {
  endActiveCallForUser(userId, 'disconnected');
  for (const [token, session] of sessions.entries()) {
    if (session.userId === userId) {
      sessions.delete(token);
    }
  }
  if (revokeTag) {
    // Mark persistent sessions as revoked so auto-login shows the exact blocked/deleted message
    const tombstoneExpiry = Date.now() + 7 * 24 * 60 * 60 * 1000;
    db.sessions = db.sessions.map((s) =>
      s.userId === userId
        ? { ...s, revokedReason: revokeTag, expiresAt: Math.min(s.expiresAt, tombstoneExpiry) }
        : s,
    );
  } else {
    db.sessions = db.sessions.filter((s) => s.userId !== userId);
  }
  const sockets = userSockets.get(userId);
  if (sockets) {
    for (const ws of sockets) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: 'auth:revoked', payload: { reason } }));
        }
        ws.close(closeCode, reason);
      } catch {
        // Ignore socket teardown errors
      }
    }
    userSockets.delete(userId);
  }
  broadcastToAllAuthenticated('presence:update', {
    onlineUserIds: getOnlineUserIds(),
  });
}

function recordAudit(entry: Omit<StoredAuditLog, 'id' | 'createdAt'>): void {
  const fullEntry: StoredAuditLog = {
    id: `aud_${crypto.randomUUID()}`,
    createdAt: Date.now(),
    ...entry,
  };
  db.auditLogs = [fullEntry, ...db.auditLogs].slice(0, 300);
  sendToAdmins('admin:audit', { entry: fullEntry });
}

function hashSecret(secret: string, salt: string): string {
  return crypto.scryptSync(secret, salt, 64).toString('hex');
}

function verifySecret(secret: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(secret, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const parsed: Record<string, string> = {};
  if (!header) return parsed;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        parsed[key] = decodeURIComponent(val);
      } catch {
        parsed[key] = val;
      }
    }
  }
  return parsed;
}

function setPersistentSessionCookie(res: Response, cookieToken: string): void {
  const cookieStr = `${SESSION_COOKIE_NAME}=${encodeURIComponent(cookieToken)}; Path=/; Max-Age=${SESSION_COOKIE_MAX_AGE_SEC}; HttpOnly; Secure; SameSite=None; Partitioned`;
  res.append('Set-Cookie', cookieStr);
}

function clearPersistentSessionCookie(res: Response): void {
  const cookieStr = `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
  res.append('Set-Cookie', cookieStr);
}

function verifyCookieRequestOrigin(req: Request): boolean {
  const xRequestedWith = String(req.headers['x-requested-with'] || '');
  if (xRequestedWith !== 'VeloApp') {
    return false;
  }
  const originHeader = req.headers.origin;
  if (!originHeader) return true;
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const directHost = String(req.headers.host || '').trim().toLowerCase();
    return originHost === forwardedHost || originHost === directHost;
  } catch {
    return false;
  }
}

function buildSessionSummary(user: StoredUser) {
  return {
    userId: user.id,
    email: user.email,
    role: isSuperAdminUser(user) ? ('admin' as const) : ('user' as const),
    handle: user.handle,
    displayName: user.displayName,
  };
}

function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function issuePersistentSession(userId: string, res: Response): string {
  const now = Date.now();
  const cookieToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(cookieToken);

  // Prune expired sessions and cap active persistent sessions per user
  const activeForUser = db.sessions.filter(
    (s) => s.userId === userId && !s.revokedReason && s.expiresAt > now,
  );
  const keepHashes = new Set(
    activeForUser
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 9)
      .map((s) => s.tokenHash),
  );
  db.sessions = db.sessions.filter(
    (s) =>
      s.expiresAt > now &&
      (s.userId !== userId || Boolean(s.revokedReason) || keepHashes.has(s.tokenHash)),
  );

  db.sessions.push({
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  persistDb();
  setPersistentSessionCookie(res, cookieToken);
  return createSession(userId);
}

function getConversationId(userA: string, userB: string): string {
  return [userA, userB].sort().join('__');
}

function toPublicCreator(user: StoredUser): PublicCreator {
  return {
    id: user.id,
    handle: user.handle,
    displayName: user.displayName,
    avatar: user.avatar,
    bio: user.bio,
    emailVerified: Boolean(user.emailVerified),
    verified: Boolean(user.emailVerified),
    isAdmin: isSuperAdminUser(user),
    isBlocked: Boolean(user.isBlocked),
    followersCount: user.followersCount,
    followingCount: user.followingCount,
    totalLikes: user.totalLikes,
  };
}

function serializeVideoForUser(video: StoredVideo, userId: string) {
  return {
    id: video.id,
    creatorId: video.creatorId,
    videoUrl: `/api/videos/${encodeURIComponent(video.id)}/stream`,
    posterUrl: video.posterUrl,
    fallbackGradient: video.fallbackGradient,
    caption: video.caption,
    hashtags: video.hashtags,
    soundName: video.soundName,
    likesCount: video.likesCount,
    comments: video.comments.map((c) => {
      const author = db.users[c.authorId];
      return {
        id: c.id,
        authorId: c.authorId,
        authorHandle: author ? author.handle : c.authorHandle,
        authorName: author ? author.displayName : c.authorName,
        authorAvatar: author ? author.avatar : c.authorAvatar,
        text: c.text,
        createdAt: c.createdAt,
        likes: c.likedBy.length,
        isLiked: c.likedBy.includes(userId),
      };
    }),
    sharesCount: video.sharesCount,
    viewsCount: video.viewsCount,
    durationSec: video.durationSec,
    createdAt: video.createdAt,
  };
}

function getFollowerIdsForUser(userId: string): string[] {
  const followers: string[] = [];
  for (const [uid, followingList] of Object.entries(db.followsByUser)) {
    const u = db.users[uid];
    if (u && !u.isBlocked && followingList.includes(userId)) {
      followers.push(uid);
    }
  }
  return followers;
}

function buildStatePayload(userId: string) {
  const currentUser = db.users[userId];
  const admin = isSuperAdminUser(currentUser);
  const creators: Record<string, PublicCreator> = {};
  for (const user of Object.values(db.users)) {
    // Hide blocked accounts from non-admin discovery views
    if (!admin && user.isBlocked && user.id !== userId) continue;
    creators[user.id] = toPublicCreator(user);
  }
  const visibleVideos = db.videos.filter((v) => {
    const owner = db.users[v.creatorId];
    if (!owner) return false;
    if (!admin && owner.isBlocked) return false;
    return true;
  });
  const userMessages = db.messages.filter(
    (m) => m.senderId === userId || m.recipientId === userId,
  );
  return {
    currentUserId: userId,
    isAdmin: admin,
    creators,
    videos: visibleVideos.map((v) => serializeVideoForUser(v, userId)),
    likedVideoIds: db.likesByUser[userId] ?? [],
    followedCreatorIds: (db.followsByUser[userId] ?? []).filter(
      (id) => db.users[id] && !db.users[id].isBlocked,
    ),
    followerCreatorIds: getFollowerIdsForUser(userId),
    activities: db.activitiesByUser[userId] ?? [],
    messages: userMessages,
    onlineUserIds: getOnlineUserIds(),
  };
}

function buildAdminOverviewPayload(adminUserId: string) {
  const allUsers = Object.values(db.users);
  const onlineSet = new Set(getOnlineUserIds());

  const uploadsByUser: Record<string, number> = {};
  for (const video of db.videos) {
    uploadsByUser[video.creatorId] = (uploadsByUser[video.creatorId] ?? 0) + 1;
  }

  const users = allUsers
    .map((u) => ({
      id: u.id,
      displayName: u.displayName,
      handle: u.handle,
      email: u.email,
      avatar: u.avatar,
      emailVerified: Boolean(u.emailVerified),
      isAdmin: isSuperAdminUser(u),
      isBlocked: Boolean(u.isBlocked),
      isOnline: onlineSet.has(u.id),
      uploadsCount: uploadsByUser[u.id] ?? 0,
      followersCount: u.followersCount,
      followingCount: u.followingCount,
      createdAt: u.createdAt,
    }))
    .sort((a, b) => {
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
      return b.createdAt - a.createdAt;
    });

  const comments = db.videos
    .flatMap((v) =>
      v.comments.map((c) => {
        const author = db.users[c.authorId];
        return {
          id: c.id,
          videoId: v.id,
          videoCaption: v.caption,
          authorId: c.authorId,
          authorHandle: author ? author.handle : c.authorHandle,
          authorName: author ? author.displayName : c.authorName,
          text: c.text,
          likes: c.likedBy.length,
          createdAt: c.createdAt,
        };
      }),
    )
    .sort((a, b) => b.createdAt - a.createdAt);

  const messages = [...db.messages]
    .map((m) => {
      const sender = db.users[m.senderId];
      const recipient = db.users[m.recipientId];
      return {
        id: m.id,
        senderId: m.senderId,
        senderHandle: sender ? sender.handle : 'deleted_user',
        recipientId: m.recipientId,
        recipientHandle: recipient ? recipient.handle : 'deleted_user',
        text: m.text,
        sharedVideoId: m.sharedVideoId,
        createdAt: m.createdAt,
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  const blockedUsers = allUsers.filter((u) => Boolean(u.isBlocked)).length;
  const activeUsers = allUsers.length - blockedUsers;

  return {
    stats: {
      totalUsers: allUsers.length,
      activeUsers,
      blockedUsers,
      onlineUsers: onlineSet.size,
      totalVideos: db.videos.length,
      totalComments: comments.length,
      totalMessages: messages.length,
    },
    users,
    videos: db.videos.map((v) => serializeVideoForUser(v, adminUserId)),
    comments,
    messages,
    auditLogs: db.auditLogs,
  };
}

function safeUploadPath(fileName: string): string | null {
  const baseName = path.basename(fileName);
  const resolved = path.resolve(UPLOADS_DIR, baseName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessions.delete(token);
    res.status(401).json({ error: 'Session expired. Please log in again.' });
    return;
  }
  const user = db.users[session.userId];
  if (!user) {
    sessions.delete(token);
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  if (user.isBlocked) {
    sessions.delete(token);
    res.status(403).json({ error: 'Your account has been blocked by an administrator.' });
    return;
  }
  req.authUserId = session.userId;
  req.authToken = token;
  req.isAdmin = isSuperAdminUser(user);
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUserId || !req.isAdmin) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  next();
}

function sanitizeImageDataUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length === 0) return undefined;
  if (raw.length > 400_000) return undefined;
  if (!DATA_IMAGE_REGEX.test(raw)) return undefined;
  return raw;
}

function pushActivity(targetUserId: string, activity: StoredActivity): void {
  const list = db.activitiesByUser[targetUserId] ?? [];
  db.activitiesByUser[targetUserId] = [activity, ...list].slice(0, 100);
  sendToUser(targetUserId, 'activity:new', { activity });
}

function recomputeUserFollowCounts(): void {
  const followerCounts: Record<string, number> = {};
  for (const uid of Object.keys(db.users)) {
    followerCounts[uid] = 0;
  }
  for (const [uid, list] of Object.entries(db.followsByUser)) {
    if (!db.users[uid]) continue;
    const validTargets = list.filter((tid) => Boolean(db.users[tid]));
    db.followsByUser[uid] = validTargets;
    db.users[uid].followingCount = validTargets.length;
    for (const tid of validTargets) {
      followerCounts[tid] = (followerCounts[tid] ?? 0) + 1;
    }
  }
  for (const [uid, user] of Object.entries(db.users)) {
    user.followersCount = followerCounts[uid] ?? 0;
  }
}

function deleteVideoInternal(videoId: string): StoredVideo | null {
  const idx = db.videos.findIndex((v) => v.id === videoId);
  if (idx < 0) return null;
  const video = db.videos[idx];

  const filePath = safeUploadPath(video.fileName);
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  db.videos.splice(idx, 1);
  for (const uid of Object.keys(db.likesByUser)) {
    db.likesByUser[uid] = (db.likesByUser[uid] ?? []).filter((id) => id !== video.id);
  }
  const owner = db.users[video.creatorId];
  if (owner) {
    owner.totalLikes = Math.max(0, owner.totalLikes - video.likesCount);
  }
  broadcastToAllAuthenticated('video:deleted', { videoId: video.id });
  return video;
}

async function sendVerificationEmail(
  recipientEmail: string,
  displayName: string,
  code: string,
): Promise<{ sent: boolean; providerConfigured: boolean }> {
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (!smtpUser || !smtpPass) {
    return { sent: false, providerConfigured: false };
  }

  const smtpHost = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const smtpPort = Number(process.env.SMTP_PORT || 465);
  const smtpFrom = process.env.SMTP_FROM?.trim() || `Velo <${smtpUser}>`;

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  await transporter.sendMail({
    from: smtpFrom,
    to: recipientEmail,
    subject: `${code} is your Velo verification code`,
    text: `Hi ${displayName},\n\nYour Velo account verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#09090b; color:#fafafa; padding:32px; border-radius:16px; max-width:460px;">
        <h2 style="margin:0 0 8px 0; font-size:22px; color:#ffffff;">Verify your Velo account</h2>
        <p style="margin:0 0 20px 0; font-size:14px; color:#a1a1aa;">Hi ${displayName.replace(/[<>&"]/g, '')}, enter this 6-digit code to finish creating your account:</p>
        <div style="font-size:32px; font-weight:700; letter-spacing:8px; color:#00f2ea; background:#18181b; padding:16px 24px; border-radius:12px; text-align:center;">${code}</div>
        <p style="margin:20px 0 0 0; font-size:12px; color:#71717a;">This code expires in 10 minutes.</p>
      </div>
    `,
  });

  return { sent: true, providerConfigured: true };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  // Attach WebSocket upgrade handler strictly on /ws
  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname !== '/ws') {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    let authedUserId: string | null = null;

    const authTimeout = setTimeout(() => {
      if (!authedUserId) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 6000);

    ws.on('message', (rawData) => {
      try {
        const msg = JSON.parse(String(rawData)) as Record<string, unknown>;
        const eventType = typeof msg.type === 'string' ? msg.type : '';

        if (!authedUserId) {
          if (eventType !== 'auth' || typeof msg.token !== 'string') {
            ws.close(4001, 'Unauthorized');
            return;
          }
          const session = sessions.get(msg.token.trim());
          const user = session ? db.users[session.userId] : undefined;
          if (!session || session.expiresAt < Date.now() || !user || user.isBlocked) {
            ws.close(4001, 'Invalid or blocked session');
            return;
          }
          clearTimeout(authTimeout);
          authedUserId = session.userId;

          let set = userSockets.get(authedUserId);
          if (!set) {
            set = new Set();
            userSockets.set(authedUserId, set);
          }
          set.add(ws);

          ws.send(
            JSON.stringify({
              event: 'auth:ok',
              payload: { userId: authedUserId, onlineUserIds: getOnlineUserIds() },
            }),
          );
          broadcastToAllAuthenticated('presence:update', {
            onlineUserIds: getOnlineUserIds(),
          });
          return;
        }

        // Verify sender is still active and not blocked
        const authedUser = db.users[authedUserId];
        if (!authedUser || authedUser.isBlocked) {
          ws.close(4003, 'Account blocked or removed');
          return;
        }

        // Handle live typing indicator events
        if (eventType === 'chat:typing') {
          const recipientId = typeof msg.recipientId === 'string' ? msg.recipientId : '';
          const isTyping = Boolean(msg.isTyping);
          if (
            recipientId &&
            recipientId !== authedUserId &&
            db.users[recipientId] &&
            !db.users[recipientId].isBlocked
          ) {
            sendToUser(recipientId, 'chat:typing', {
              conversationId: getConversationId(authedUserId, recipientId),
              senderId: authedUserId,
              isTyping,
            });
          }
          return;
        }

        // --- WebRTC Audio & Video Call Signaling (Server-Authoritative) ---

        if (eventType === 'call:initiate') {
          const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
          const mode: CallMode = msg.mode === 'video' ? 'video' : 'audio';

          if (!targetUserId || targetUserId === authedUserId) {
            ws.send(JSON.stringify({ event: 'call:error', payload: { error: 'Invalid call recipient.' } }));
            return;
          }
          const targetUser = db.users[targetUserId];
          if (!targetUser || targetUser.isBlocked) {
            ws.send(JSON.stringify({ event: 'call:error', payload: { error: 'User is unavailable.' } }));
            return;
          }
          if (userActiveCall.has(authedUserId)) {
            ws.send(JSON.stringify({ event: 'call:error', payload: { error: 'You are already in a call.' } }));
            return;
          }
          const targetSockets = userSockets.get(targetUserId);
          if (!targetSockets || targetSockets.size === 0) {
            ws.send(
              JSON.stringify({
                event: 'call:error',
                payload: { error: `@${targetUser.handle} is currently offline.` },
              }),
            );
            return;
          }
          if (userActiveCall.has(targetUserId)) {
            ws.send(
              JSON.stringify({
                event: 'call:busy',
                payload: { error: `@${targetUser.handle} is currently on another call.` },
              }),
            );
            return;
          }

          const callId = `call_${crypto.randomUUID()}`;
          const call: ActiveCall = {
            id: callId,
            callerId: authedUserId,
            calleeId: targetUserId,
            mode,
            status: 'ringing',
            startedAt: Date.now(),
          };
          activeCalls.set(callId, call);
          userActiveCall.set(authedUserId, callId);
          userActiveCall.set(targetUserId, callId);

          recordAudit({
            action: 'call',
            actorHandle: authedUser.handle,
            actorEmail: authedUser.email,
            targetLabel: `@${targetUser.handle}`,
            details: `Started a ${mode} call with @${targetUser.handle}.`,
          });
          persistDb();

          sendToUser(authedUserId, 'call:ringing', {
            callId,
            targetUserId,
            peer: toPublicCreator(targetUser),
            mode,
          });
          sendToUser(targetUserId, 'call:incoming', {
            callId,
            callerId: authedUserId,
            caller: toPublicCreator(authedUser),
            mode,
          });
          return;
        }

        if (eventType === 'call:accept') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const call = activeCalls.get(callId);
          if (!call || call.calleeId !== authedUserId || call.status !== 'ringing') {
            ws.send(JSON.stringify({ event: 'call:ended', payload: { callId, reason: 'expired' } }));
            return;
          }
          call.status = 'connected';
          call.connectedAt = Date.now();

          sendToUser(call.callerId, 'call:accepted', {
            callId,
            calleeId: authedUserId,
            mode: call.mode,
          });
          sendToUser(call.calleeId, 'call:accepted_ack', {
            callId,
            callerId: call.callerId,
            mode: call.mode,
          });
          return;
        }

        if (eventType === 'call:reject') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const call = activeCalls.get(callId);
          if (!call) return;
          if (call.calleeId !== authedUserId && call.callerId !== authedUserId) return;
          const reason =
            typeof msg.reason === 'string' && ['declined', 'missed', 'timeout', 'cancelled'].includes(msg.reason)
              ? msg.reason
              : call.calleeId === authedUserId
                ? 'declined'
                : 'cancelled';
          finalizeCall(callId, authedUserId, reason);
          return;
        }

        if (eventType === 'call:end') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const call = activeCalls.get(callId);
          if (!call) return;
          if (call.callerId !== authedUserId && call.calleeId !== authedUserId) return;
          const reason =
            typeof msg.reason === 'string' && ['ended', 'timeout', 'cancelled', 'missed'].includes(msg.reason)
              ? msg.reason
              : 'ended';
          finalizeCall(callId, authedUserId, reason);
          return;
        }

        if (eventType === 'call:signal') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const signalType = typeof msg.signalType === 'string' ? msg.signalType : '';
          const call = activeCalls.get(callId);
          if (!call) return;
          if (call.callerId !== authedUserId && call.calleeId !== authedUserId) return;
          if (!['offer', 'answer', 'ice-candidate'].includes(signalType)) return;
          const data = msg.data;
          if (!data || typeof data !== 'object') return;
          const serializedSize = JSON.stringify(data).length;
          if (serializedSize > 65536) return;

          // Peer is strictly derived from server-side call record (never from client payload)
          const peerId = call.callerId === authedUserId ? call.calleeId : call.callerId;
          sendToUser(peerId, 'call:signal', {
            callId,
            fromUserId: authedUserId,
            signalType,
            data,
          });
          return;
        }

        if (eventType === 'call:media_state') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const call = activeCalls.get(callId);
          if (!call) return;
          if (call.callerId !== authedUserId && call.calleeId !== authedUserId) return;
          const peerId = call.callerId === authedUserId ? call.calleeId : call.callerId;
          sendToUser(peerId, 'call:media_state', {
            callId,
            audioMuted: Boolean(msg.audioMuted),
            videoOff: Boolean(msg.videoOff),
          });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (authedUserId) {
        const set = userSockets.get(authedUserId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            userSockets.delete(authedUserId);
            endActiveCallForUser(authedUserId, 'disconnected');
          }
        }
        broadcastToAllAuthenticated('presence:update', {
          onlineUserIds: getOnlineUserIds(),
        });
      }
    });
  });

  const jsonParser = express.json({ limit: '2mb' });

  // --- Public Auth & Gmail Verification Routes ---

  app.get('/api/auth/meta', (_req: Request, res: Response) => {
    res.json({
      hasAccounts: Object.keys(db.users).length > 0,
      smtpConfigured: Boolean(process.env.SMTP_USER && process.env.SMTP_PASS),
    });
  });

  app.post('/api/auth/request-verification', jsonParser, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const rawHandle =
      typeof body.handle === 'string'
        ? body.handle.trim().toLowerCase().replace(/^@+/, '')
        : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (displayName.length < 2 || displayName.length > 40) {
      res.status(400).json({ error: 'Display name must be between 2 and 40 characters.' });
      return;
    }
    if (!HANDLE_REGEX.test(rawHandle)) {
      res.status(400).json({
        error: 'Username must be 3–24 characters using only letters, numbers, dots, or underscores.',
      });
      return;
    }
    if (!EMAIL_REGEX.test(email) || email.length > 120) {
      res.status(400).json({ error: 'Please enter a valid Gmail or email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const existingUsers = Object.values(db.users);
    if (existingUsers.some((u) => u.handle.toLowerCase() === rawHandle)) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    if (existingUsers.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordSalt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashSecret(password, passwordSalt);
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const otpSalt = crypto.randomBytes(16).toString('hex');
    const otpHash = hashSecret(otpCode, otpSalt);
    const verificationId = crypto.randomUUID();

    const now = Date.now();
    for (const [key, item] of pendingVerifications.entries()) {
      if (item.expiresAt < now) pendingVerifications.delete(key);
    }

    pendingVerifications.set(verificationId, {
      id: verificationId,
      displayName,
      handle: rawHandle,
      email,
      passwordHash,
      passwordSalt,
      otpHash,
      otpSalt,
      expiresAt: now + OTP_TTL_MS,
      attempts: 0,
      lastSentAt: now,
    });

    try {
      const delivery = await sendVerificationEmail(email, displayName, otpCode);
      res.status(200).json({
        verificationId,
        email,
        emailSent: delivery.sent,
        smtpConfigured: delivery.providerConfigured,
        previewCode: delivery.providerConfigured ? undefined : otpCode,
      });
    } catch {
      pendingVerifications.delete(verificationId);
      res.status(502).json({
        error: 'Could not send verification email via SMTP. Check SMTP settings and try again.',
      });
    }
  });

  app.post('/api/auth/resend-verification', jsonParser, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const verificationId = typeof body.verificationId === 'string' ? body.verificationId.trim() : '';
    const pending = pendingVerifications.get(verificationId);

    if (!pending || pending.expiresAt < Date.now()) {
      pendingVerifications.delete(verificationId);
      res.status(404).json({ error: 'Verification session expired. Please start again.' });
      return;
    }

    const now = Date.now();
    if (now - pending.lastSentAt < 15_000) {
      res.status(429).json({ error: 'Please wait a few seconds before requesting a new code.' });
      return;
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const otpSalt = crypto.randomBytes(16).toString('hex');
    pending.otpSalt = otpSalt;
    pending.otpHash = hashSecret(otpCode, otpSalt);
    pending.expiresAt = now + OTP_TTL_MS;
    pending.attempts = 0;
    pending.lastSentAt = now;

    try {
      const delivery = await sendVerificationEmail(pending.email, pending.displayName, otpCode);
      res.json({
        verificationId: pending.id,
        email: pending.email,
        emailSent: delivery.sent,
        smtpConfigured: delivery.providerConfigured,
        previewCode: delivery.providerConfigured ? undefined : otpCode,
      });
    } catch {
      res.status(502).json({ error: 'Could not resend verification email.' });
    }
  });

  app.post('/api/auth/verify-signup', jsonParser, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const verificationId = typeof body.verificationId === 'string' ? body.verificationId.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim().replace(/\s+/g, '') : '';

    const pending = pendingVerifications.get(verificationId);
    if (!pending || pending.expiresAt < Date.now()) {
      pendingVerifications.delete(verificationId);
      res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
      return;
    }

    if (pending.attempts >= 5) {
      pendingVerifications.delete(verificationId);
      res.status(429).json({ error: 'Too many incorrect attempts. Please request a new code.' });
      return;
    }

    if (!/^\d{6}$/.test(code) || !verifySecret(code, pending.otpSalt, pending.otpHash)) {
      pending.attempts += 1;
      res.status(400).json({ error: 'Incorrect 6-digit verification code. Please try again.' });
      return;
    }

    const existingUsers = Object.values(db.users);
    if (existingUsers.some((u) => u.handle.toLowerCase() === pending.handle)) {
      pendingVerifications.delete(verificationId);
      res.status(409).json({ error: 'That username was just taken. Please pick another.' });
      return;
    }
    if (existingUsers.some((u) => u.email.toLowerCase() === pending.email)) {
      pendingVerifications.delete(verificationId);
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    pendingVerifications.delete(verificationId);

    const userId = `usr_${crypto.randomUUID()}`;
    const newUser: StoredUser = {
      id: userId,
      handle: pending.handle,
      displayName: pending.displayName,
      email: pending.email,
      emailVerified: true,
      isBlocked: false,
      avatar: '',
      bio: '',
      passwordHash: pending.passwordHash,
      passwordSalt: pending.passwordSalt,
      followersCount: 0,
      followingCount: 0,
      totalLikes: 0,
      createdAt: Date.now(),
    };

    db.users[userId] = newUser;
    db.likesByUser[userId] = [];
    db.followsByUser[userId] = [];
    db.activitiesByUser[userId] = [];

    recordAudit({
      action: 'signup',
      actorHandle: newUser.handle,
      actorEmail: newUser.email,
      details: `${newUser.displayName} (@${newUser.handle}) verified Gmail and registered${isSuperAdminUser(newUser) ? ' as Super Admin' : ''}.`,
    });

    persistDb();

    broadcastToAllAuthenticated('creator:joined', { creator: toPublicCreator(newUser) });

    const token = issuePersistentSession(userId, res);
    res.status(201).json({
      token,
      session: buildSessionSummary(newUser),
      state: buildStatePayload(userId),
    });
  });

  app.post('/api/auth/login', jsonParser, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const identifier =
      typeof body.identifier === 'string'
        ? body.identifier.trim().toLowerCase().replace(/^@+/, '')
        : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Enter your username or Gmail and password.' });
      return;
    }

    const user = Object.values(db.users).find(
      (u) => u.email.toLowerCase() === identifier || u.handle.toLowerCase() === identifier,
    );

    if (!user || !verifySecret(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
      return;
    }

    if (user.isBlocked) {
      res.status(403).json({ error: 'This account has been blocked by an administrator.' });
      return;
    }

    recordAudit({
      action: 'login',
      actorHandle: user.handle,
      actorEmail: user.email,
      details: `@${user.handle} signed in${isSuperAdminUser(user) ? ' (Admin Dashboard)' : ''}.`,
    });
    persistDb();

    const token = issuePersistentSession(user.id, res);
    res.json({
      token,
      session: buildSessionSummary(user),
      state: buildStatePayload(user.id),
    });
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    if (!verifyCookieRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden session origin.' });
      return;
    }

    const cookies = parseCookies(req);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    if (!cookieToken) {
      res.json({ authenticated: false });
      return;
    }

    const tokenHash = hashSessionToken(cookieToken);
    const now = Date.now();
    const idx = db.sessions.findIndex((s) => s.tokenHash === tokenHash);
    if (idx < 0) {
      clearPersistentSessionCookie(res);
      res.json({ authenticated: false });
      return;
    }

    const entry = db.sessions[idx];
    if (entry.expiresAt < now) {
      db.sessions.splice(idx, 1);
      persistDb();
      clearPersistentSessionCookie(res);
      res.json({ authenticated: false });
      return;
    }

    if (entry.revokedReason === 'blocked') {
      db.sessions.splice(idx, 1);
      persistDb();
      clearPersistentSessionCookie(res);
      res.status(403).json({
        authenticated: false,
        code: 'ACCOUNT_BLOCKED',
        error: 'Your account has been blocked by an administrator.',
      });
      return;
    }

    if (entry.revokedReason === 'deleted') {
      db.sessions.splice(idx, 1);
      persistDb();
      clearPersistentSessionCookie(res);
      res.status(401).json({
        authenticated: false,
        code: 'ACCOUNT_DELETED',
        error: 'Your account was permanently deleted by an administrator.',
      });
      return;
    }

    const user = db.users[entry.userId];
    if (!user) {
      db.sessions.splice(idx, 1);
      persistDb();
      clearPersistentSessionCookie(res);
      res.status(401).json({
        authenticated: false,
        code: 'ACCOUNT_DELETED',
        error: 'Your account no longer exists. Please sign in or create a new account.',
      });
      return;
    }

    if (user.isBlocked) {
      db.sessions.splice(idx, 1);
      persistDb();
      clearPersistentSessionCookie(res);
      res.status(403).json({
        authenticated: false,
        code: 'ACCOUNT_BLOCKED',
        error: 'Your account has been blocked by an administrator.',
      });
      return;
    }

    // Rolling 30-day persistence across browser reloads and reopens
    entry.expiresAt = now + SESSION_TTL_MS;
    persistDb();
    setPersistentSessionCookie(res, cookieToken);

    const token = createSession(user.id);
    res.json({
      authenticated: true,
      token,
      session: buildSessionSummary(user),
      state: buildStatePayload(user.id),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!verifyCookieRequestOrigin(req)) {
      res.status(403).json({ error: 'Forbidden logout origin.' });
      return;
    }

    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      const bearerToken = header.slice('Bearer '.length).trim();
      sessions.delete(bearerToken);
    }

    const cookies = parseCookies(req);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    if (cookieToken) {
      const tokenHash = hashSessionToken(cookieToken);
      const before = db.sessions.length;
      db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
      if (db.sessions.length !== before) {
        persistDb();
      }
    }

    clearPersistentSessionCookie(res);
    res.json({ ok: true });
  });

  // --- Authenticated App State, Video, Search, Follow & Chat Routes ---

  app.get('/api/state', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json(buildStatePayload(req.authUserId!));
  });

  app.post(
    '/api/media/upload',
    requireAuth,
    express.raw({
      type: ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'],
      limit: '50mb',
    }),
    (req: AuthenticatedRequest, res: Response) => {
      const rawContentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const ext = ALLOWED_VIDEO_MIMES[rawContentType];
      if (!ext) {
        res.status(400).json({ error: 'Unsupported video format. Upload MP4, WebM, MOV, or OGG.' });
        return;
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty video file.' });
        return;
      }

      const mediaId = crypto.randomUUID();
      const fileName = `${mediaId}${ext}`;
      const targetPath = safeUploadPath(fileName);
      if (!targetPath) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }

      fs.writeFileSync(targetPath, req.body);
      pendingUploads.set(mediaId, {
        userId: req.authUserId!,
        fileName,
        mimeType: rawContentType,
        createdAt: Date.now(),
      });

      res.status(201).json({ mediaId });
    },
  );

  app.post('/api/videos', requireAuth, jsonParser, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUserId!;
    const user = db.users[userId];
    const body = req.body as Record<string, unknown>;

    const mediaId = typeof body.mediaId === 'string' ? body.mediaId.trim() : '';
    const pending = pendingUploads.get(mediaId);
    if (!pending || pending.userId !== userId) {
      res.status(400).json({ error: 'Uploaded video file not found or unauthorized.' });
      return;
    }

    const caption =
      typeof body.caption === 'string' && body.caption.trim().length > 0
        ? body.caption.trim().slice(0, 220)
        : 'New video';

    const rawTags = Array.isArray(body.hashtags) ? body.hashtags : [];
    const hashtags = Array.from(
      new Set(
        rawTags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().toLowerCase().replace(/^#+/, '').replace(/[^a-z0-9_]/g, ''))
          .filter(Boolean),
      ),
    ).slice(0, 8);

    const soundName =
      typeof body.soundName === 'string' && body.soundName.trim().length > 0
        ? body.soundName.trim().slice(0, 80)
        : `Original Sound — @${user.handle}`;

    const durationSec =
      typeof body.durationSec === 'number' && Number.isFinite(body.durationSec) && body.durationSec > 0
        ? Math.min(600, Math.round(body.durationSec))
        : 15;

    const posterUrl = sanitizeImageDataUrl(body.posterUrl);

    pendingUploads.delete(mediaId);

    const newVideo: StoredVideo = {
      id: `vid_${crypto.randomUUID()}`,
      creatorId: userId,
      fileName: pending.fileName,
      mimeType: pending.mimeType,
      posterUrl,
      fallbackGradient: 'linear-gradient(155deg, #270b1a 0%, #09090b 52%, #082329 100%)',
      caption,
      hashtags,
      soundName,
      likesCount: 0,
      comments: [],
      sharesCount: 0,
      viewsCount: 1,
      durationSec,
      createdAt: Date.now(),
    };

    db.videos.unshift(newVideo);
    recordAudit({
      action: 'video_upload',
      actorHandle: user.handle,
      actorEmail: user.email,
      targetLabel: caption.slice(0, 48),
      details: `@${user.handle} uploaded video "${caption.slice(0, 64)}".`,
    });
    persistDb();

    broadcastToAllAuthenticated('video:created', {
      video: serializeVideoForUser(newVideo, userId),
    });

    res.status(201).json({
      video: serializeVideoForUser(newVideo, userId),
      state: buildStatePayload(userId),
    });
  });

  app.get('/api/videos/:id/stream', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const video = db.videos.find((v) => v.id === req.params.id);
    if (!video) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    const owner = db.users[video.creatorId];
    if (owner?.isBlocked && !req.isAdmin) {
      res.status(404).json({ error: 'Video unavailable.' });
      return;
    }

    const filePath = safeUploadPath(video.fileName);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Video file missing.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    res.setHeader('Content-Type', video.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=3600');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Number.parseInt(parts[0], 10);
      const end = parts[1] ? Number.parseInt(parts[1], 10) : fileSize - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
        res.status(416).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', chunkSize);
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.setHeader('Content-Length', fileSize);
      fs.createReadStream(filePath).pipe(res);
    }
  });

  app.delete('/api/videos/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUserId!;
    const actor = db.users[userId];
    const video = db.videos.find((v) => v.id === req.params.id);
    if (!video) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    if (video.creatorId !== userId && !req.isAdmin) {
      res.status(403).json({ error: 'You can only delete your own videos.' });
      return;
    }

    const removed = deleteVideoInternal(video.id);
    if (removed) {
      recordAudit({
        action: 'video_delete',
        actorHandle: actor.handle,
        actorEmail: actor.email,
        targetLabel: removed.caption.slice(0, 48),
        details: `@${actor.handle} deleted video "${removed.caption.slice(0, 64)}".`,
      });
      persistDb();
    }

    res.json({ state: buildStatePayload(userId) });
  });

  app.post('/api/videos/:id/like', requireAuth, jsonParser, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUserId!;
    const user = db.users[userId];
    const video = db.videos.find((v) => v.id === req.params.id);
    if (!video) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    const forceLike = Boolean((req.body as Record<string, unknown>)?.force);
    const liked = db.likesByUser[userId] ?? [];
    const alreadyLiked = liked.includes(video.id);

    if (forceLike && alreadyLiked) {
      res.json({ state: buildStatePayload(userId) });
      return;
    }

    if (alreadyLiked) {
      db.likesByUser[userId] = liked.filter((id) => id !== video.id);
      video.likesCount = Math.max(0, video.likesCount - 1);
      const owner = db.users[video.creatorId];
      if (owner) owner.totalLikes = Math.max(0, owner.totalLikes - 1);
    } else {
      db.likesByUser[userId] = [video.id, ...liked];
      video.likesCount += 1;
      const owner = db.users[video.creatorId];
      if (owner) owner.totalLikes += 1;
      if (video.creatorId !== userId) {
        pushActivity(video.creatorId, {
          id: `act_${crypto.randomUUID()}`,
          type: 'like',
          actorId: userId,
          actorName: user.displayName,
          actorHandle: user.handle,
          actorAvatar: user.avatar,
          message: `liked your video "${video.caption.slice(0, 48)}"`,
          videoId: video.id,
          createdAt: Date.now(),
          read: false,
        });
      }
    }

    persistDb();
    res.json({ state: buildStatePayload(userId) });
  });

  app.post(
    '/api/videos/:id/comments',
    requireAuth,
    jsonParser,
    (req: AuthenticatedRequest, res: Response) => {
      const userId = req.authUserId!;
      const user = db.users[userId];
      const video = db.videos.find((v) => v.id === req.params.id);
      if (!video) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }

      const rawText = (req.body as Record<string, unknown>)?.text;
      const text = typeof rawText === 'string' ? rawText.trim().slice(0, 240) : '';
      if (!text) {
        res.status(400).json({ error: 'Comment cannot be empty.' });
        return;
      }

      const comment: StoredComment = {
        id: `c_${crypto.randomUUID()}`,
        authorId: userId,
        authorHandle: user.handle,
        authorName: user.displayName,
        authorAvatar: user.avatar,
        text,
        createdAt: Date.now(),
        likedBy: [],
      };

      video.comments.push(comment);

      if (video.creatorId !== userId) {
        pushActivity(video.creatorId, {
          id: `act_${crypto.randomUUID()}`,
          type: 'comment',
          actorId: userId,
          actorName: user.displayName,
          actorHandle: user.handle,
          actorAvatar: user.avatar,
          message: `commented: "${text.slice(0, 64)}"`,
          videoId: video.id,
          createdAt: Date.now(),
          read: false,
        });
      }

      recordAudit({
        action: 'comment',
        actorHandle: user.handle,
        actorEmail: user.email,
        targetLabel: video.caption.slice(0, 40),
        details: `@${user.handle} commented: "${text.slice(0, 72)}"`,
      });

      persistDb();
      res.status(201).json({ state: buildStatePayload(userId) });
    },
  );

  // Comment deletion: allowed for Super Admin, comment author, or video owner
  app.delete(
    '/api/videos/:id/comments/:commentId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const userId = req.authUserId!;
      const actor = db.users[userId];
      const video = db.videos.find((v) => v.id === req.params.id);
      if (!video) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }

      const idx = video.comments.findIndex((c) => c.id === req.params.commentId);
      if (idx < 0) {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }

      const comment = video.comments[idx];
      if (!req.isAdmin && comment.authorId !== userId && video.creatorId !== userId) {
        res.status(403).json({ error: 'You do not have permission to delete this comment.' });
        return;
      }

      video.comments.splice(idx, 1);
      recordAudit({
        action: 'comment_delete',
        actorHandle: actor.handle,
        actorEmail: actor.email,
        targetLabel: `@${comment.authorHandle}`,
        details: `@${actor.handle} removed comment by @${comment.authorHandle}: "${comment.text.slice(0, 64)}"`,
      });
      persistDb();

      res.json({ state: buildStatePayload(userId) });
    },
  );

  app.post(
    '/api/videos/:id/comments/:commentId/like',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const userId = req.authUserId!;
      const video = db.videos.find((v) => v.id === req.params.id);
      if (!video) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      const comment = video.comments.find((c) => c.id === req.params.commentId);
      if (!comment) {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }

      if (comment.likedBy.includes(userId)) {
        comment.likedBy = comment.likedBy.filter((id) => id !== userId);
      } else {
        comment.likedBy.push(userId);
      }

      persistDb();
      res.json({ state: buildStatePayload(userId) });
    },
  );

  app.post('/api/videos/:id/share', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUserId!;
    const video = db.videos.find((v) => v.id === req.params.id);
    if (!video) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }
    video.sharesCount += 1;
    persistDb();
    res.json({ state: buildStatePayload(userId) });
  });

  app.post('/api/creators/:id/follow', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUserId!;
    const targetId = req.params.id;
    if (userId === targetId) {
      res.status(400).json({ error: 'You cannot follow yourself.' });
      return;
    }
    const target = db.users[targetId];
    const current = db.users[userId];
    if (!target || !current || target.isBlocked) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const following = db.followsByUser[userId] ?? [];
    const isFollowing = following.includes(targetId);

    if (isFollowing) {
      db.followsByUser[userId] = following.filter((id) => id !== targetId);
      recomputeUserFollowCounts();
      recordAudit({
        action: 'unfollow',
        actorHandle: current.handle,
        actorEmail: current.email,
        targetLabel: `@${target.handle}`,
        details: `@${current.handle} unfollowed @${target.handle}.`,
      });
    } else {
      db.followsByUser[userId] = [targetId, ...following];
      recomputeUserFollowCounts();
      const isMutual = (db.followsByUser[targetId] ?? []).includes(userId);
      pushActivity(targetId, {
        id: `act_${crypto.randomUUID()}`,
        type: 'follow',
        actorId: userId,
        actorName: current.displayName,
        actorHandle: current.handle,
        actorAvatar: current.avatar,
        message: isMutual ? 'followed you back (mutual connection).' : 'started following you.',
        createdAt: Date.now(),
        read: false,
      });
      recordAudit({
        action: 'follow',
        actorHandle: current.handle,
        actorEmail: current.email,
        targetLabel: `@${target.handle}`,
        details: `@${current.handle} followed @${target.handle}.`,
      });
    }

    persistDb();
    res.json({ state: buildStatePayload(userId), isFollowing: !isFollowing });
  });

  // --- Direct Messaging Routes ---

  app.post('/api/messages', requireAuth, jsonParser, (req: AuthenticatedRequest, res: Response) => {
    const senderId = req.authUserId!;
    const sender = db.users[senderId];
    const body = req.body as Record<string, unknown>;
    const recipientId = typeof body.recipientId === 'string' ? body.recipientId.trim() : '';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1000) : '';
    const sharedVideoId =
      typeof body.sharedVideoId === 'string' && body.sharedVideoId.trim().length > 0
        ? body.sharedVideoId.trim()
        : undefined;

    const recipient = db.users[recipientId];
    if (!recipientId || recipientId === senderId || !recipient || recipient.isBlocked) {
      res.status(400).json({ error: 'Valid recipient user is required.' });
      return;
    }

    if (!text && !sharedVideoId) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    if (sharedVideoId && !db.videos.some((v) => v.id === sharedVideoId)) {
      res.status(404).json({ error: 'Shared video not found.' });
      return;
    }

    const message: StoredChatMessage = {
      id: `msg_${crypto.randomUUID()}`,
      conversationId: getConversationId(senderId, recipientId),
      senderId,
      recipientId,
      text: text || 'Shared a video',
      sharedVideoId,
      createdAt: Date.now(),
    };

    db.messages.push(message);
    recordAudit({
      action: 'message',
      actorHandle: sender.handle,
      actorEmail: sender.email,
      targetLabel: `@${recipient.handle}`,
      details: `@${sender.handle} sent a message to @${recipient.handle}.`,
    });
    persistDb();

    sendToUser(recipientId, 'chat:message', { message });
    sendToUser(senderId, 'chat:message', { message });

    res.status(201).json({ message });
  });

  app.post(
    '/api/messages/:partnerId/read',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const userId = req.authUserId!;
      const partnerId = req.params.partnerId;
      const now = Date.now();
      let changed = false;

      for (const m of db.messages) {
        if (m.senderId === partnerId && m.recipientId === userId && !m.readAt) {
          m.readAt = now;
          changed = true;
        }
      }

      if (changed) {
        persistDb();
        sendToUser(partnerId, 'chat:read', {
          conversationId: getConversationId(userId, partnerId),
          readerId: userId,
          readAt: now,
        });
      }

      res.json({ ok: true });
    },
  );

  app.patch('/api/profile', requireAuth, jsonParser, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUserId!;
    const user = db.users[userId];
    const body = req.body as Record<string, unknown>;

    const nextDisplayName =
      typeof body.displayName === 'string' && body.displayName.trim().length >= 2
        ? body.displayName.trim().slice(0, 40)
        : user.displayName;

    const rawHandle =
      typeof body.handle === 'string'
        ? body.handle.trim().toLowerCase().replace(/^@+/, '')
        : user.handle;

    if (!HANDLE_REGEX.test(rawHandle)) {
      res.status(400).json({
        error: 'Username must be 3–24 characters using letters, numbers, dots, or underscores.',
      });
      return;
    }

    const handleCollision = Object.values(db.users).some(
      (u) => u.id !== userId && u.handle.toLowerCase() === rawHandle,
    );
    if (handleCollision) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }

    const nextBio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 140) : user.bio;

    user.displayName = nextDisplayName;
    user.handle = rawHandle;
    user.bio = nextBio;

    if (typeof body.avatar === 'string') {
      if (body.avatar === '') {
        user.avatar = '';
      } else {
        const cleanAvatar = sanitizeImageDataUrl(body.avatar);
        if (cleanAvatar) {
          user.avatar = cleanAvatar;
        }
      }
    }

    persistDb();
    res.json({ state: buildStatePayload(userId) });
  });

  app.post('/api/activities/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUserId!;
    db.activitiesByUser[userId] = (db.activitiesByUser[userId] ?? []).map((a) => ({
      ...a,
      read: true,
    }));
    persistDb();
    res.json({ state: buildStatePayload(userId) });
  });

  // --- Super Admin Moderation Routes (Strictly Gated by requireAuth + requireAdmin) ---

  app.get(
    '/api/admin/overview',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      res.json(buildAdminOverviewPayload(req.authUserId!));
    },
  );

  app.post(
    '/api/admin/users/:id/block',
    requireAuth,
    requireAdmin,
    jsonParser,
    (req: AuthenticatedRequest, res: Response) => {
      const adminUser = db.users[req.authUserId!];
      const targetId = req.params.id;
      const target = db.users[targetId];
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (targetId === req.authUserId || isSuperAdminUser(target)) {
        res.status(400).json({ error: 'Cannot block the Super Admin account.' });
        return;
      }

      const nextBlocked =
        typeof (req.body as Record<string, unknown>)?.blocked === 'boolean'
          ? Boolean((req.body as Record<string, unknown>).blocked)
          : !target.isBlocked;

      target.isBlocked = nextBlocked;

      if (nextBlocked) {
        revokeUserSessionsAndSockets(targetId, 'Account blocked by administrator', 4003, 'blocked');
      }

      recordAudit({
        action: nextBlocked ? 'user_block' : 'user_unblock',
        actorHandle: adminUser.handle,
        actorEmail: adminUser.email,
        targetLabel: `@${target.handle}`,
        details: nextBlocked
          ? `Admin blocked @${target.handle} (${target.email}) and terminated active sessions.`
          : `Admin unblocked @${target.handle} (${target.email}).`,
      });
      persistDb();

      res.json({
        overview: buildAdminOverviewPayload(req.authUserId!),
        state: buildStatePayload(req.authUserId!),
      });
    },
  );

  app.delete(
    '/api/admin/users/:id',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const adminUser = db.users[req.authUserId!];
      const targetId = req.params.id;
      const target = db.users[targetId];
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (targetId === req.authUserId || isSuperAdminUser(target)) {
        res.status(400).json({ error: 'Cannot delete the Super Admin account.' });
        return;
      }

      // Immediately kill active sessions and sockets
      revokeUserSessionsAndSockets(targetId, 'Account deleted by administrator', 4004, 'deleted');

      // Delete all videos uploaded by this user (files + records)
      const userVideoIds = db.videos.filter((v) => v.creatorId === targetId).map((v) => v.id);
      for (const vid of userVideoIds) {
        deleteVideoInternal(vid);
      }

      // Remove user's likes on other videos & update counts
      const likedIds = db.likesByUser[targetId] ?? [];
      for (const vid of likedIds) {
        const v = db.videos.find((item) => item.id === vid);
        if (v) {
          v.likesCount = Math.max(0, v.likesCount - 1);
          const owner = db.users[v.creatorId];
          if (owner) owner.totalLikes = Math.max(0, owner.totalLikes - 1);
        }
      }
      delete db.likesByUser[targetId];

      // Remove user's comments and comment likes across all remaining videos
      for (const v of db.videos) {
        v.comments = v.comments
          .filter((c) => c.authorId !== targetId)
          .map((c) => ({
            ...c,
            likedBy: c.likedBy.filter((uid) => uid !== targetId),
          }));
      }

      // Remove user's messages and notify peers
      const removedMessageIds = db.messages
        .filter((m) => m.senderId === targetId || m.recipientId === targetId)
        .map((m) => m.id);
      db.messages = db.messages.filter(
        (m) => m.senderId !== targetId && m.recipientId !== targetId,
      );
      if (removedMessageIds.length > 0) {
        broadcastToAllAuthenticated('chat:messages_purged', { messageIds: removedMessageIds });
      }

      // Remove follow relationships and activities
      delete db.followsByUser[targetId];
      for (const uid of Object.keys(db.followsByUser)) {
        db.followsByUser[uid] = (db.followsByUser[uid] ?? []).filter((id) => id !== targetId);
      }
      delete db.activitiesByUser[targetId];
      for (const uid of Object.keys(db.activitiesByUser)) {
        db.activitiesByUser[uid] = (db.activitiesByUser[uid] ?? []).filter(
          (a) => a.actorId !== targetId,
        );
      }

      const deletedHandle = target.handle;
      const deletedEmail = target.email;
      delete db.users[targetId];
      recomputeUserFollowCounts();

      recordAudit({
        action: 'user_delete',
        actorHandle: adminUser.handle,
        actorEmail: adminUser.email,
        targetLabel: `@${deletedHandle}`,
        details: `Admin permanently deleted @${deletedHandle} (${deletedEmail}) and ${userVideoIds.length} video(s).`,
      });
      persistDb();

      broadcastToAllAuthenticated('creator:deleted', { creatorId: targetId });

      res.json({
        overview: buildAdminOverviewPayload(req.authUserId!),
        state: buildStatePayload(req.authUserId!),
      });
    },
  );

  app.delete(
    '/api/admin/videos/:id',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const adminUser = db.users[req.authUserId!];
      const removed = deleteVideoInternal(req.params.id);
      if (!removed) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }

      recordAudit({
        action: 'video_delete',
        actorHandle: adminUser.handle,
        actorEmail: adminUser.email,
        targetLabel: removed.caption.slice(0, 48),
        details: `Admin moderated and deleted video "${removed.caption.slice(0, 64)}".`,
      });
      persistDb();

      res.json({
        overview: buildAdminOverviewPayload(req.authUserId!),
        state: buildStatePayload(req.authUserId!),
      });
    },
  );

  app.delete(
    '/api/admin/videos/:videoId/comments/:commentId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const adminUser = db.users[req.authUserId!];
      const video = db.videos.find((v) => v.id === req.params.videoId);
      if (!video) {
        res.status(404).json({ error: 'Video not found.' });
        return;
      }
      const idx = video.comments.findIndex((c) => c.id === req.params.commentId);
      if (idx < 0) {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }
      const [removed] = video.comments.splice(idx, 1);

      recordAudit({
        action: 'comment_delete',
        actorHandle: adminUser.handle,
        actorEmail: adminUser.email,
        targetLabel: `@${removed.authorHandle}`,
        details: `Admin deleted comment by @${removed.authorHandle}: "${removed.text.slice(0, 64)}"`,
      });
      persistDb();

      res.json({
        overview: buildAdminOverviewPayload(req.authUserId!),
        state: buildStatePayload(req.authUserId!),
      });
    },
  );

  app.delete(
    '/api/admin/messages/:id',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const adminUser = db.users[req.authUserId!];
      const idx = db.messages.findIndex((m) => m.id === req.params.id);
      if (idx < 0) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      const [removed] = db.messages.splice(idx, 1);
      const senderHandle = db.users[removed.senderId]?.handle ?? 'user';

      recordAudit({
        action: 'message_delete',
        actorHandle: adminUser.handle,
        actorEmail: adminUser.email,
        targetLabel: `@${senderHandle}`,
        details: `Admin deleted direct message by @${senderHandle}: "${removed.text.slice(0, 64)}"`,
      });
      persistDb();

      sendToUser(removed.senderId, 'chat:messages_purged', { messageIds: [removed.id] });
      sendToUser(removed.recipientId, 'chat:messages_purged', { messageIds: [removed.id] });

      res.json({
        overview: buildAdminOverviewPayload(req.authUserId!),
        state: buildStatePayload(req.authUserId!),
      });
    },
  );

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (status === 413) {
      res.status(413).json({ error: 'File too large. Maximum video size is 50 MB.' });
      return;
    }
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: status === 400 ? 'Invalid request payload.' : 'Unexpected server error.',
    });
  });

  // --- Vite Dev Middleware / Production Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Velo server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Velo server:', err);
  process.exit(1);
});
