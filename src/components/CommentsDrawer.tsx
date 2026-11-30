import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Heart, SendHorizontal, Trash2, X } from 'lucide-react';
import { Creator, VideoItem } from '../types';
import { formatCompactNumber, formatRelativeTime } from '../lib/format';
import { Avatar } from './Avatar';

interface CommentsDrawerProps {
  video: VideoItem | null;
  currentUser: Creator;
  isAdmin: boolean;
  onClose: () => void;
  onAddComment: (videoId: string, text: string) => void;
  onToggleCommentLike: (videoId: string, commentId: string) => void;
  onDeleteComment: (videoId: string, commentId: string) => void;
}

export function CommentsDrawer({
  video,
  currentUser,
  isAdmin,
  onClose,
  onAddComment,
  onToggleCommentLike,
  onDeleteComment,
}: CommentsDrawerProps) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!video) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [video, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!video) return;
    const cleaned = draft.trim();
    if (!cleaned) return;
    onAddComment(video.id, cleaned);
    setDraft('');
    window.setTimeout(() => {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  return (
    <AnimatePresence>
      {video && (
        <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center lg:justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/65 backdrop-blur-xs"
          />

          {/* Glassmorphic Bottom Sheet (Mobile) / Right Drawer (Desktop) */}
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Comments"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex h-[74dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-zinc-800/90 bg-zinc-950/95 backdrop-blur-xl lg:mr-5 lg:h-[86dvh] lg:w-[410px] lg:rounded-3xl lg:border"
          >
            {/* Mobile Drag Handle */}
            <div className="flex justify-center pt-3 lg:hidden">
              <div className="h-1 w-10 rounded-full bg-zinc-700" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3.5">
              <h2 className="font-display text-sm font-bold text-zinc-100">
                <span className="tabular-nums">{formatCompactNumber(video.comments.length)}</span>{' '}
                {video.comments.length === 1 ? 'Comment' : 'Comments'}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close comments"
                className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Comment List */}
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {video.comments.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                  <p className="text-sm font-semibold text-zinc-200">No comments yet</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Start the conversation on this video.
                  </p>
                </div>
              ) : (
                video.comments.map((comment) => {
                  const canDelete =
                    isAdmin ||
                    comment.authorId === currentUser.id ||
                    video.creatorId === currentUser.id;

                  return (
                    <div key={comment.id} className="flex items-start gap-3">
                      <Avatar src={comment.authorAvatar} alt={comment.authorName} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs text-zinc-400">
                          <span className="truncate font-semibold text-zinc-200">
                            @{comment.authorHandle}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0">{formatRelativeTime(comment.createdAt)}</span>
                        </div>
                        <p className="mt-1 break-words text-sm leading-relaxed text-zinc-100">
                          {comment.text}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => onDeleteComment(video.id, comment.id)}
                            aria-label="Delete comment"
                            title={isAdmin ? 'Remove comment (Admin)' : 'Delete comment'}
                            className="flex h-9 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-rose-500/15 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleCommentLike(video.id, comment.id)}
                          aria-label={comment.isLiked ? 'Unlike comment' : 'Like comment'}
                          className="flex min-h-[40px] min-w-[36px] flex-col items-center justify-center gap-0.5 text-zinc-400 transition-colors hover:text-white"
                        >
                          <Heart
                            className={`h-4 w-4 ${
                              comment.isLiked ? 'fill-[#ff2e63] text-[#ff2e63]' : ''
                            }`}
                          />
                          <span className="text-[11px] tabular-nums">
                            {formatCompactNumber(comment.likes)}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={listEndRef} />
            </div>

            {/* Comment Composer */}
            <div className="border-t border-zinc-800/80 bg-zinc-950/95 px-4 pb-4 pt-3 pb-safe">
              <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
                <Avatar src={currentUser.avatar} alt={currentUser.displayName} size="sm" />
                <input
                  ref={inputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Add a comment..."
                  maxLength={240}
                  className="h-11 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label="Post comment"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ff2e63] text-white transition-all hover:bg-[#ff4274] active:scale-95 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
                >
                  <SendHorizontal className="h-4 w-4" />
                </button>
              </form>
            </div>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
}
