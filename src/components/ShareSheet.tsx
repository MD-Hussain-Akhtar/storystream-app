import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Link2, SendHorizontal, Share2, X } from 'lucide-react';
import { Creator, VideoItem } from '../types';
import { Avatar } from './Avatar';

interface ShareSheetProps {
  video: VideoItem | null;
  creator: Creator | null;
  peopleToShareWith: Creator[];
  onClose: () => void;
  onShareRecorded: (videoId: string, label: string) => void;
  onSendVideoToChat: (recipientId: string, videoId: string) => Promise<void>;
}

export function ShareSheet({
  video,
  creator,
  peopleToShareWith,
  onClose,
  onShareRecorded,
  onSendVideoToChat,
}: ShareSheetProps) {
  const [copied, setCopied] = useState(false);
  const [sentIds, setSentIds] = useState<string[]>([]);

  useEffect(() => {
    setCopied(false);
    setSentIds([]);
    if (!video) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [video, onClose]);

  const shareUrl = video
    ? `${window.location.origin}${window.location.pathname}?v=${encodeURIComponent(video.id)}`
    : '';

  const handleCopyLink = async () => {
    if (!video) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    onShareRecorded(video.id, 'Link copied to clipboard');
    window.setTimeout(() => {
      onClose();
    }, 650);
  };

  const handleNativeShare = async () => {
    if (!video || !creator) return;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Watch @${creator.handle} on Velo`,
          text: video.caption,
          url: shareUrl,
        });
        onShareRecorded(video.id, 'Shared video');
        onClose();
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
  };

  const handleSendToPerson = async (person: Creator) => {
    if (!video || sentIds.includes(person.id)) return;
    setSentIds((prev) => [...prev, person.id]);
    await onSendVideoToChat(person.id, video.id);
    onShareRecorded(video.id, `Sent video to @${person.handle}`);
  };

  return (
    <AnimatePresence>
      {video && creator && (
        <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/65 backdrop-blur-xs"
          />

          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Share video"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-t-3xl border-t border-zinc-800/90 bg-zinc-950/95 p-5 pb-safe backdrop-blur-xl lg:rounded-3xl lg:border"
          >
            <div className="mb-3 flex justify-center lg:hidden">
              <div className="h-1 w-10 rounded-full bg-zinc-700" />
            </div>

            <div className="flex items-center justify-between pb-4">
              <div>
                <h2 className="font-display text-base font-bold text-white">Share video</h2>
                <p className="mt-0.5 text-xs text-zinc-400">@{creator.handle}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close share sheet"
                className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Direct Send in Chat */}
            {peopleToShareWith.length > 0 && (
              <div className="mb-4">
                <p className="mb-2.5 text-xs font-semibold text-zinc-400">Send in chat</p>
                <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
                  {peopleToShareWith.slice(0, 8).map((person) => {
                    const alreadySent = sentIds.includes(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => handleSendToPerson(person)}
                        className="flex w-16 shrink-0 flex-col items-center gap-1.5 text-center"
                      >
                        <div className="relative">
                          <Avatar src={person.avatar} alt={person.displayName} size="md" />
                          <span
                            className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-zinc-950 ${
                              alreadySent
                                ? 'bg-[#00f2ea] text-zinc-950'
                                : 'bg-[#ff2e63] text-white'
                            }`}
                          >
                            {alreadySent ? (
                              <Check className="h-3 w-3 stroke-[3]" />
                            ) : (
                              <SendHorizontal className="h-2.5 w-2.5" />
                            )}
                          </span>
                        </div>
                        <span className="w-full truncate text-[11px] font-medium text-zinc-300">
                          {person.displayName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Direct Link Preview */}
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-2.5">
              <Link2 className="h-4 w-4 shrink-0 text-zinc-400" />
              <span className="flex-1 truncate text-xs text-zinc-300">{shareUrl}</span>
            </div>

            {/* Primary Share Actions */}
            <div className="grid grid-cols-2 gap-3 pb-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-3 text-sm font-semibold text-white ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 active:scale-[0.98]"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[#00f2ea]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleNativeShare}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#ff2e63] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#ff4274] active:scale-[0.98]"
              >
                <Share2 className="h-4 w-4" />
                <span>Share Sheet</span>
              </button>
            </div>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
}
