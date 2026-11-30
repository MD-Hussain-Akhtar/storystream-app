import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  Film,
  Grid3X3,
  Heart,
  LogOut,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Creator, VideoItem } from '../types';
import { formatCompactNumber } from '../lib/format';
import { Avatar } from './Avatar';

interface ProfileViewProps {
  creator: Creator;
  isOwnProfile: boolean;
  isFollowed: boolean;
  allVideos: VideoItem[];
  likedVideoIds: string[];
  followingCountOverride?: number;
  onBack?: () => void;
  onToggleFollow: (creatorId: string) => void;
  onSelectVideo: (videoId: string, list: VideoItem[], title: string) => void;
  onDeleteVideo?: (videoId: string) => void;
  onUpdateProfile?: (updates: {
    displayName: string;
    handle: string;
    bio: string;
    avatar?: string;
  }) => Promise<void>;
  onGoToUpload?: () => void;
  onLogout?: () => void;
}

export function ProfileView({
  creator,
  isOwnProfile,
  isFollowed,
  allVideos,
  likedVideoIds,
  followingCountOverride,
  onBack,
  onToggleFollow,
  onSelectVideo,
  onDeleteVideo,
  onUpdateProfile,
  onGoToUpload,
  onLogout,
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<'videos' | 'liked'>('videos');
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(creator.displayName);
  const [editHandle, setEditHandle] = useState(creator.handle);
  const [editBio, setEditBio] = useState(creator.bio);
  const [editAvatar, setEditAvatar] = useState(creator.avatar);
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const creatorVideos = useMemo(
    () => allVideos.filter((v) => v.creatorId === creator.id),
    [allVideos, creator.id],
  );

  const likedVideos = useMemo(
    () => allVideos.filter((v) => likedVideoIds.includes(v.id)),
    [allVideos, likedVideoIds],
  );

  const liveTotalLikes = useMemo(() => {
    const uploadedLikes = creatorVideos.reduce((acc, v) => acc + v.likesCount, 0);
    return Math.max(creator.totalLikes, uploadedLikes);
  }, [creator.totalLikes, creatorVideos]);

  const displayedVideos = activeTab === 'videos' || !isOwnProfile ? creatorVideos : likedVideos;

  const openEditModal = () => {
    setEditName(creator.displayName);
    setEditHandle(creator.handle);
    setEditBio(creator.bio);
    setEditAvatar(creator.avatar);
    setEditError(null);
    setIsEditing(true);
  };

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setEditError('Please choose a JPEG, PNG, or WebP image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        setEditAvatar(canvas.toDataURL('image/jpeg', 0.82));
        setEditError(null);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateProfile) return;
    setEditError(null);
    setSaving(true);
    const cleanedHandle = editHandle
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9._]/g, '');

    try {
      await onUpdateProfile({
        displayName: editName.trim() || creator.displayName,
        handle: cleanedHandle || creator.handle,
        bio: editBio.trim(),
        avatar: editAvatar,
      });
      setIsEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const followingCount =
    isOwnProfile && typeof followingCountOverride === 'number'
      ? followingCountOverride
      : creator.followingCount;

  return (
    <div className="min-h-[100dvh] w-full overflow-y-auto bg-zinc-950 pb-24 lg:pb-10">
      <div className="mx-auto max-w-4xl px-4 pt-5 pt-safe sm:px-6 lg:px-8 lg:pt-8">
        {/* Top Header */}
        <div className="mb-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-900 text-zinc-200 ring-1 ring-zinc-800 hover:bg-zinc-800"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div className="flex items-center gap-1.5">
              <h1 className="font-display text-lg font-bold tracking-tight text-white">
                @{creator.handle}
              </h1>
              {creator.verified && (
                <BadgeCheck className="h-4 w-4 fill-[#00f2ea] text-zinc-950" />
              )}
            </div>
          </div>

          {isOwnProfile && (
            <div className="flex items-center gap-2">
              {onGoToUpload && (
                <button
                  type="button"
                  onClick={onGoToUpload}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800"
                >
                  <Plus className="h-4 w-4 text-[#00f2ea]" />
                  <span>Upload</span>
                </button>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Log out"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-300 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 hover:text-white"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Log Out</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Profile Identity & Stats */}
        <section className="flex flex-col items-center text-center">
          <div className="rounded-full p-1 ring-2 ring-[#ff2e63]/65">
            <Avatar src={creator.avatar} alt={creator.displayName} size="xl" />
          </div>

          <h2 className="mt-4 font-display text-xl font-bold text-white">
            {creator.displayName}
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
            {creator.bio || 'No bio yet.'}
          </p>

          {/* Following / Followers / Likes Stats */}
          <div className="mt-6 grid w-full max-w-sm grid-cols-3 divide-x divide-zinc-800/90">
            <div className="px-3">
              <p className="font-display text-lg font-bold tabular-nums text-white">
                {formatCompactNumber(followingCount)}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">Following</p>
            </div>
            <div className="px-3">
              <p className="font-display text-lg font-bold tabular-nums text-white">
                {formatCompactNumber(creator.followersCount)}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">Followers</p>
            </div>
            <div className="px-3">
              <p className="font-display text-lg font-bold tabular-nums text-white">
                {formatCompactNumber(liveTotalLikes)}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">Likes</p>
            </div>
          </div>

          {/* Primary Action Button */}
          <div className="mt-6 flex items-center gap-3">
            {isOwnProfile ? (
              <button
                type="button"
                onClick={openEditModal}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-zinc-900 px-6 py-2.5 text-sm font-semibold text-white ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800"
              >
                <Pencil className="h-4 w-4 text-zinc-400" />
                Edit Profile
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onToggleFollow(creator.id)}
                className={`min-h-[44px] min-w-[148px] rounded-xl px-6 py-2.5 text-sm font-semibold transition-colors ${
                  isFollowed
                    ? 'bg-zinc-900 text-zinc-100 ring-1 ring-zinc-700 hover:bg-zinc-800'
                    : 'bg-[#ff2e63] text-white hover:bg-[#ff4274]'
                }`}
              >
                {isFollowed ? 'Following' : 'Follow'}
              </button>
            )}
          </div>
        </section>

        {/* Videos / Liked Tabs */}
        <div className="mt-8 flex border-b border-zinc-800/90">
          <button
            type="button"
            onClick={() => setActiveTab('videos')}
            className={`relative flex min-h-[48px] flex-1 items-center justify-center gap-2 text-sm font-semibold transition-colors ${
              activeTab === 'videos' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Grid3X3 className="h-4 w-4" />
            <span>Videos</span>
            <span className="text-xs tabular-nums text-zinc-500">({creatorVideos.length})</span>
            {activeTab === 'videos' && (
              <span className="absolute inset-x-10 bottom-0 h-0.5 rounded-full bg-[#ff2e63]" />
            )}
          </button>

          {isOwnProfile && (
            <button
              type="button"
              onClick={() => setActiveTab('liked')}
              className={`relative flex min-h-[48px] flex-1 items-center justify-center gap-2 text-sm font-semibold transition-colors ${
                activeTab === 'liked' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Heart className="h-4 w-4" />
              <span>Liked</span>
              <span className="text-xs tabular-nums text-zinc-500">({likedVideos.length})</span>
              {activeTab === 'liked' && (
                <span className="absolute inset-x-10 bottom-0 h-0.5 rounded-full bg-[#00f2ea]" />
              )}
            </button>
          )}
        </div>

        {/* 3-Column Video Grid */}
        <section className="mt-3">
          {displayedVideos.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-zinc-800/70 bg-zinc-900/35 px-6 py-16 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-500">
                <Film className="h-6 w-6" />
              </div>
              <p className="font-display text-base font-semibold text-white">
                {activeTab === 'liked' ? 'No liked videos yet' : 'No videos uploaded yet'}
              </p>
              <p className="mt-1 text-sm text-zinc-400">
                {activeTab === 'liked'
                  ? 'Double-tap videos in the feed to save them here.'
                  : 'Click + to upload your first video.'}
              </p>
              {isOwnProfile && activeTab === 'videos' && onGoToUpload && (
                <button
                  type="button"
                  onClick={onGoToUpload}
                  className="mt-5 min-h-[44px] rounded-xl bg-[#ff2e63] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#ff4274]"
                >
                  Upload Now
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1 sm:gap-2.5">
              {displayedVideos.map((video) => (
                <div
                  key={video.id}
                  className="group relative aspect-[9/16] w-full overflow-hidden rounded-lg bg-zinc-900 sm:rounded-xl"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onSelectVideo(
                        video.id,
                        displayedVideos,
                        activeTab === 'liked' ? 'Liked Videos' : `@${creator.handle}`,
                      )
                    }
                    className="relative h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f2ea]"
                  >
                    {video.posterUrl ? (
                      <img
                        src={video.posterUrl}
                        alt={video.caption}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div
                        style={{ background: video.fallbackGradient }}
                        className="flex h-full w-full items-center justify-center p-2"
                      >
                        <Play className="h-6 w-6 text-white/60" />
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />

                    <div className="absolute bottom-2 left-2 flex items-center gap-1 text-[11px] font-semibold tabular-nums text-white drop-shadow">
                      <Play className="h-3 w-3 fill-white" />
                      <span>{formatCompactNumber(video.viewsCount)}</span>
                    </div>
                  </button>

                  {isOwnProfile && activeTab === 'videos' && onDeleteVideo && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteVideo(video.id);
                      }}
                      aria-label="Delete video"
                      className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-zinc-200 opacity-0 backdrop-blur-sm transition-opacity hover:bg-rose-600 hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Edit Profile Modal */}
      {isEditing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit profile"
            className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Edit Profile</h2>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                aria-label="Close edit profile"
                className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatarFileChange}
              className="hidden"
            />

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="group relative rounded-full focus-visible:outline-none"
                >
                  <Avatar src={editAvatar} alt={editName || creator.displayName} size="xl" />
                  <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100">
                    <Camera className="h-5 w-5" />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="mt-2 text-xs font-semibold text-[#00f2ea] hover:underline"
                >
                  Change photo
                </button>
              </div>

              <div>
                <label htmlFor="edit-name" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  Display Name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-white focus:border-[#00f2ea]/60 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-handle" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  Username
                </label>
                <input
                  id="edit-handle"
                  type="text"
                  required
                  minLength={3}
                  maxLength={24}
                  value={editHandle}
                  onChange={(e) =>
                    setEditHandle(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))
                  }
                  className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-white focus:border-[#00f2ea]/60 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-bio" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  Bio
                </label>
                <textarea
                  id="edit-bio"
                  rows={3}
                  maxLength={140}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full resize-none rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white focus:border-[#00f2ea]/60 focus:outline-none"
                />
              </div>

              {editError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  {editError}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="min-h-[42px] rounded-xl px-4 py-2 text-sm font-medium text-zinc-400 hover:bg-zinc-900 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] rounded-xl bg-[#ff2e63] px-5 py-2 text-sm font-semibold text-white hover:bg-[#ff4274] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
