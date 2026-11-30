import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

interface StoredUser {
  id: string;
  handle: string;
  displayName: string;
  email: string;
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
  verified?: boolean;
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
  actorName: string;
  actorHandle: string;
  actorAvatar: string;
  message: string;
  videoId?: string;
  createdAt: number;
  read: boolean;
}

interface DatabaseSchema {
  users: Record<string, StoredUser>;
  videos: StoredVideo[];
  likesByUser: Record<string, string[]>;
  followsByUser: Record<string, string[]>;
  activitiesByUser: Record<string, StoredActivity[]>;
}

interface AuthenticatedRequest extends Request {
  authUserId?: string;
  authToken?: string;
}

interface PendingUpload {
  userId: string;
  fileName: string;
  mimeType: string;
  createdAt: number;
}

const PORT = 3000;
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

function createEmptyDb(): DatabaseSchema {
  return {
    users: {},
    videos: [],
    likesByUser: {},
    followsByUser: {},
    activitiesByUser: {},
  };
}

function loadDb(): DatabaseSchema {
  try {
    if (!fs.existsSync(DB_FILE)) {
      return createEmptyDb();
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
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

// Server-side in-memory session store (token -> userId + expiry)
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const sessions = new Map<string, { userId: string; expiresAt: number }>();

// Tracks uploaded binary files awaiting metadata binding by their owning user
const pendingUploads = new Map<string, PendingUpload>();

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function toPublicCreator(user: StoredUser): PublicCreator {
  return {
    id: user.id,
    handle: user.handle,
    displayName: user.displayName,
    avatar: user.avatar,
    bio: user.bio,
    verified: false,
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

function buildStatePayload(userId: string) {
  const creators: Record<string, PublicCreator> = {};
  for (const user of Object.values(db.users)) {
    creators[user.id] = toPublicCreator(user);
  }
  return {
    currentUserId: userId,
    creators,
    videos: db.videos.map((v) => serializeVideoForUser(v, userId)),
    likedVideoIds: db.likesByUser[userId] ?? [],
    followedCreatorIds: db.followsByUser[userId] ?? [],
    activities: db.activitiesByUser[userId] ?? [],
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
  if (!db.users[session.userId]) {
    sessions.delete(token);
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  req.authUserId = session.userId;
  req.authToken = token;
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
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  const jsonParser = express.json({ limit: '2mb' });

  // --- Public Auth Routes ---

  app.get('/api/auth/meta', (_req: Request, res: Response) => {
    res.json({ hasAccounts: Object.keys(db.users).length > 0 });
  });

  app.post('/api/auth/signup', jsonParser, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const rawHandle = typeof body.handle === 'string' ? body.handle.trim().toLowerCase().replace(/^@+/, '') : '';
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
      res.status(400).json({ error: 'Please enter a valid email address.' });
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

    const userId = `usr_${crypto.randomUUID()}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);

    const newUser: StoredUser = {
      id: userId,
      handle: rawHandle,
      displayName,
      email,
      avatar: '',
      bio: '',
      passwordHash,
      passwordSalt: salt,
      followersCount: 0,
      followingCount: 0,
      totalLikes: 0,
      createdAt: Date.now(),
    };

    db.users[userId] = newUser;
    db.likesByUser[userId] = [];
    db.followsByUser[userId] = [];
    db.activitiesByUser[userId] = [];
    persistDb();

    const token = createSession(userId);
    res.status(201).json({
      token,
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
      res.status(400).json({ error: 'Enter your username or email and password.' });
      return;
    }

    const user = Object.values(db.users).find(
      (u) => u.email.toLowerCase() === identifier || u.handle.toLowerCase() === identifier,
    );

    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
      return;
    }

    const token = createSession(user.id);
    res.json({
      token,
      state: buildStatePayload(user.id),
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authToken) {
      sessions.delete(req.authToken);
    }
    res.json({ ok: true });
  });

  // --- Authenticated App State & Media Routes ---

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
    persistDb();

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
    const idx = db.videos.findIndex((v) => v.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    const video = db.videos[idx];
    if (video.creatorId !== userId) {
      res.status(403).json({ error: 'You can only delete your own videos.' });
      return;
    }

    const filePath = safeUploadPath(video.fileName);
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    db.videos.splice(idx, 1);
    for (const uid of Object.keys(db.likesByUser)) {
      db.likesByUser[uid] = (db.likesByUser[uid] ?? []).filter((id) => id !== video.id);
    }
    const creator = db.users[userId];
    if (creator) {
      creator.totalLikes = Math.max(0, creator.totalLikes - video.likesCount);
    }
    persistDb();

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
          actorName: user.displayName,
          actorHandle: user.handle,
          actorAvatar: user.avatar,
          message: `commented: "${text.slice(0, 64)}"`,
          videoId: video.id,
          createdAt: Date.now(),
          read: false,
        });
      }

      persistDb();
      res.status(201).json({ state: buildStatePayload(userId) });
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
    if (!target || !current) {
      res.status(404).json({ error: 'Creator not found.' });
      return;
    }

    const following = db.followsByUser[userId] ?? [];
    const isFollowing = following.includes(targetId);

    if (isFollowing) {
      db.followsByUser[userId] = following.filter((id) => id !== targetId);
      target.followersCount = Math.max(0, target.followersCount - 1);
      current.followingCount = Math.max(0, current.followingCount - 1);
    } else {
      db.followsByUser[userId] = [targetId, ...following];
      target.followersCount += 1;
      current.followingCount += 1;
      pushActivity(targetId, {
        id: `act_${crypto.randomUUID()}`,
        type: 'follow',
        actorName: current.displayName,
        actorHandle: current.handle,
        actorAvatar: current.avatar,
        message: 'started following you.',
        createdAt: Date.now(),
        read: false,
      });
    }

    persistDb();
    res.json({ state: buildStatePayload(userId), isFollowing: !isFollowing });
  });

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

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Velo server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Velo server:', err);
  process.exit(1);
});
