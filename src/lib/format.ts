export function formatCompactNumber(num: number): string {
  if (num < 1000) return String(num);
  if (num < 1_000_000) {
    const val = num / 1000;
    return `${val >= 100 ? Math.round(val) : val.toFixed(1).replace(/\.0$/, '')}K`;
  }
  const val = num / 1_000_000;
  return `${val.toFixed(1).replace(/\.0$/, '')}M`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  const diffWeek = Math.floor(diffDay / 7);
  return `${diffWeek}w`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:15';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function parseHashtags(raw: string): string[] {
  const tokens = raw
    .split(/[\s,]+/)
    .map((t) => t.trim().replace(/^#+/, '').replace(/[^a-zA-Z0-9_]/g, ''))
    .filter(Boolean);
  const unique = Array.from(new Set(tokens.map((t) => t.toLowerCase())));
  return unique.slice(0, 8);
}

/**
 * Extracts a JPEG data-URL thumbnail from a local video Blob/File so uploaded
 * clips display crisp posters in the 3-column profile and discovery grids.
 */
export function captureVideoThumbnail(videoUrl: string): Promise<{ posterUrl?: string; durationSec: number }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = videoUrl;

    let settled = false;
    const finish = (posterUrl: string | undefined, durationSec: number) => {
      if (settled) return;
      settled = true;
      video.pause();
      video.removeAttribute('src');
      video.load();
      resolve({ posterUrl, durationSec: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : 15 });
    };

    const timeout = window.setTimeout(() => finish(undefined, 15), 4500);

    video.onloadedmetadata = () => {
      const seekTime = Math.min(0.6, Math.max(0.1, (video.duration || 1) * 0.15));
      try {
        video.currentTime = seekTime;
      } catch {
        window.clearTimeout(timeout);
        finish(undefined, video.duration);
      }
    };

    video.onseeked = () => {
      window.clearTimeout(timeout);
      try {
        const targetWidth = 360;
        const aspect = video.videoHeight && video.videoWidth ? video.videoHeight / video.videoWidth : 16 / 9;
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = Math.min(720, Math.max(200, Math.round(targetWidth * aspect)));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          finish(dataUrl, video.duration);
          return;
        }
      } catch {
        // Canvas taint or unsupported codec; fall back gracefully
      }
      finish(undefined, video.duration);
    };

    video.onerror = () => {
      window.clearTimeout(timeout);
      finish(undefined, 15);
    };
  });
}
