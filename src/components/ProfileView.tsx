import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  Film,
  Grid3X3,
  Heart,
  LogOut,
  MessageCircle,
  Pencil,
  Phone,
  Play,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { CallMode, Creator, VideoItem } from '../types';
import { formatCompactNumber } from '../lib/format';
import { Avatar } from './Avatar';

interface ProfileViewProps {
  creator: Creator;
  creators: Record<string, Creator>;
  currentUserId: string;
  isOwnProfile: boolean;
  isAdmin?: boolean;
  isFollowed: boolean;
  followsYou?: boolean;
  isOnline?: boolean;
  allVideos: VideoItem[];
  likedVideoIds: string[];
  followedCreatorIds: string[];
  followerCreatorIds: string[];
  onBack?: () => void;
  onToggleFollow: (creatorId: string) => void;
  onStartChat?: (creatorId: string) => void;
  onStartCall?: (creatorId: string, mode: CallMode) => void;
  onOpenCreator?: (creatorId: string) => void;
  onSelectVideo: (videoId: string, list: VideoItem[], title: string) => void;
  onDeleteVideo?: (videoId: string) => void;
  onUpdateProfile?: (updates: {
    displayName: string;
    handle: string;
    bio: string;
    avatar?: string;
  }) => Promise<void>;
  onGoToUpload?: () => void;
  onOpenAdmin?: () => void;
  onLogout?: () => void;
}

export function ProfileView({
  creator,
  creators,
  currentUserId,
  isOwnProfile,
  isAdmin = false,
  isFollowed,
  followsYou = false,
  isOnline = false,
  allVideos,
  likedVideoIds,
  followedCreatorIds,
  followerCreatorIds,
  onBack,
  onToggleFollow,
  onStartChat,
  onStartCall,
  onOpenCreator,
  onSelectVideo,
  onDeleteVideo,
  onUpdateProfile,
  onGoToUpload,
  onOpenAdmin,
  onLogout,
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<'videos' | 'liked'>('videos');
  const [connectionsModal, setConnectionsModal] = useState<'following' | 'followers' | null>(null);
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

  const modalPeople = useMemo(() => {
    if (!connectionsModal || !isOwnProfile) return [];
    const ids = connectionsModal === 'following' ? followedCreatorIds : followerCreatorIds;
    return ids.map((id) => creators[id]).filter((c): c is Creator => Boolean(c));
  }, [connectionsModal, isOwnProfile, followedCreatorIds, followerCreatorIds, creators]);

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

  const followingCount = isOwnProfile ? followedCreatorIds.length : creator.followingCount;
  const followersCount = isOwnProfile ? followerCreatorIds.length : creator.followersCount;
  const isMutual = isFollowed && followsYou;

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
              {creator.emailVerified && (
                <BadgeCheck className="h-4 w-4 fill-[#00f2ea] text-zinc-950" />
              )}
            </div>
          </div>

          {isOwnProfile && (
            <div className="flex items-center gap-2">
              {isAdmin && onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#00f2ea]/15 px-3.5 py-2 text-xs font-semibold text-[#00f2ea] ring-1 ring-[#00f2ea]/35 transition-colors hover:bg-[#00f2ea]/25"
                >
                  <Shield className="h-4 w-4" />
                  <span>Admin Panel</span>
                </button>
              )}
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
          <div className="relative rounded-full p-1 ring-2 ring-[#ff2e63]/65">
            <Avatar src={creator.avatar} alt={creator.displayName} size="xl" />
            {isOnline && !isOwnProfile && (
              <span
                title="Online now"
                className="absolute bottom-1 right-1 h-4 w-4 rounded-full bg-emerald-400 ring-2 ring-zinc-950"
              />
            )}
          </div>

          <h2 className="mt-4 font-display text-xl font-bold text-white">
            {creator.displayName}
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            {creator.emailVerified ? 'Verified Gmail Account' : 'Creator Account'}
            {!isOwnProfile && isOnline ? ' · Online now' : ''}
          </p>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
            {creator.bio || 'No bio yet.'}
          </p>

          {/* Following / Followers / Likes Stats */}
          <div className="mt-6 grid w-full max-w-sm grid-cols-3 divide-x divide-zinc-800/90">
            <button
              type="button"
              disabled={!isOwnProfile}
              onClick={() => isOwnProfile && setConnectionsModal('following')}
              className="px-3 text-center transition-opacity hover:opacity-85 disabled:cursor-default"
            >
              <p className="font-display text-lg font-bold tabular-nums text-white">
                {formatCompactNumber(followingCount)}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">Following</p>
            </button>

            <button
              type="button"
              disabled={!isOwnProfile}
              onClick={() => isOwnProfile && setConnectionsModal('followers')}
              className="px-3 text-center transition-opacity hover:opacity-85 disabled:cursor-default"
            >
              <p className="font-display text-lg font-bold tabular-nums text-white">
                {formatCompactNumber(followersCount)}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">Followers</p>
            </button>

            <div className="px-3">
              <p className="font-display text-lg font-bold tabular-nums text-white">
                {formatCompactNumber(liveTotalLikes)}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">Likes</p>
            </div>
          </div>

          {/* Primary Action Buttons */}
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
              <>
                <button
                  type="button"
                  onClick={() => onToggleFollow(creator.id)}
                  aria-label={isFollowed ? `Unfollow @${creator.handle}` : `Follow @${creator.handle}`}
                  className={`inline-flex min-h-[44px] min-w-[136px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors ${
                    isFollowed
                      ? 'bg-zinc-900 text-zinc-100 ring-1 ring-zinc-700 hover:bg-zinc-800'
                      : 'bg-[#ff2e63] text-white hover:bg-[#ff4274]'
                  }`}
                >
                  {isFollowed ? (
                    <>
                      <UserCheck className="h-4 w-4 text-[#00f2ea]" />
                      <span>{isMutual ? 'Following · Mutual' : 'Following'}</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" />
                      <span>{followsYou ? 'Follow Back' : 'Follow'}</span>
                    </>
                  )}
                </button>

                {onStartChat && (
                  <button
                    type="button"
                    onClick={() => onStartChat(creator.id)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800"
                  >
                    <MessageCircle className="h-4 w-4 text-[#00f2ea]" />
                    <span>Message</span>
                  </button>
                )}

                {onStartCall && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartCall(creator.id, 'audio')}
                      aria-label={`Audio call @${creator.handle}`}
                      title="Audio call"
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 hover:text-[#00f2ea]"
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(creator.id, 'video')}
                      aria-label={`Video call @${creator.handle}`}
                      title="Video call"
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800 hover:text-[#ff2e63]"
                    >
                      <Video className="h-4 w-4" />
                    </button>
                  </>
                )}
              </>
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

      {/* Followers / Following Connections Modal */}
      {connectionsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={connectionsModal === 'following' ? 'Following' : 'Followers'}
            className="flex max-h-[75dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-900 px-5 py-4">
              <h2 className="font-display text-base font-bold text-white">
                {connectionsModal === 'following' ? 'Following' : 'Followers'}
              </h2>
              <button
                type="button"
                onClick={() => setConnectionsModal(null)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 divide-y divide-zinc-900 overflow-y-auto">
              {modalPeople.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-zinc-400">
                  {connectionsModal === 'following'
                    ? 'You are not following anyone yet.'
                    : 'No followers yet.'}
                </div>
              ) : (
                modalPeople.map((person) => {
                  const followingThisPerson = followedCreatorIds.includes(person.id);
                  return (
                    <div
                      key={person.id}
                      className="flex items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setConnectionsModal(null);
                          onOpenCreator?.(person.id);
                        }}
                        className="flex min-w-0 items-center gap-3 text-left"
                      >
                        <Avatar src={person.avatar} alt={person.displayName} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">
                            {person.displayName}
                          </p>
                          <p className="truncate text-xs text-zinc-400">@{person.handle}</p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-2">
                        {onStartChat && person.id !== currentUserId && (
                          <button
                            type="button"
                            onClick={() => {
                              setConnectionsModal(null);
                              onStartChat(person.id);
                            }}
                            aria-label={`Message @${person.handle}`}
                            className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-[#00f2ea] ring-1 ring-zinc-800 hover:bg-zinc-800"
                          >
                            <MessageCircle className="h-4 w-4" />
                          </button>
                        )}
                        {person.id !== currentUserId && (
                          <button
                            type="button"
                            onClick={() => onToggleFollow(person.id)}
                            className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-semibold ${
                              followingThisPerson
                                ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                                : 'bg-[#ff2e63] text-white hover:bg-[#ff4274]'
                            }`}
                          >
                            {followingThisPerson ? 'Following' : 'Follow'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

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
