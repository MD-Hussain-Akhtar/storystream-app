export interface PersistedSessionMeta {
  userId: string;
  email: string;
  role: 'admin' | 'user';
  handle: string;
  displayName: string;
  savedAt: number;
}

const SESSION_META_KEY = 'velo_active_session_v1';

export function saveSessionMeta(meta: Omit<PersistedSessionMeta, 'savedAt'>): void {
  try {
    const record: PersistedSessionMeta = {
      ...meta,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(SESSION_META_KEY, JSON.stringify(record));
  } catch {
    // Ignore private-browsing or quota storage errors
  }
}

export function loadSessionMeta(): PersistedSessionMeta | null {
  try {
    const raw = window.localStorage.getItem(SESSION_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSessionMeta>;
    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.email !== 'string' ||
      (parsed.role !== 'admin' && parsed.role !== 'user')
    ) {
      return null;
    }
    return {
      userId: parsed.userId,
      email: parsed.email,
      role: parsed.role,
      handle: typeof parsed.handle === 'string' ? parsed.handle : '',
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearSessionMeta(): void {
  try {
    window.localStorage.removeItem(SESSION_META_KEY);
  } catch {
    // Ignore storage access errors
  }
}
