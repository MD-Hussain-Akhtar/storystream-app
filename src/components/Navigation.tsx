import { Compass, Home, Inbox, LogOut, Plus, Shield, User } from 'lucide-react';
import { Creator, TabKey } from '../types';
import { Avatar } from './Avatar';

interface NavigationProps {
  activeTab: TabKey;
  unreadInboxCount: number;
  followedCreators: Creator[];
  currentUser: Creator;
  isAdmin: boolean;
  onSelectTab: (tab: TabKey) => void;
  onSelectCreator: (creatorId: string) => void;
  onLogout: () => void;
}

export function Navigation({
  activeTab,
  unreadInboxCount,
  followedCreators,
  currentUser,
  isAdmin,
  onSelectTab,
  onSelectCreator,
  onLogout,
}: NavigationProps) {
  const desktopItems: { key: TabKey; label: string; icon: typeof Home }[] = [
    { key: 'home', label: 'For You', icon: Home },
    { key: 'discover', label: 'Discover', icon: Compass },
    { key: 'upload', label: 'Upload', icon: Plus },
    { key: 'inbox', label: 'Inbox', icon: Inbox },
    { key: 'profile', label: 'Profile', icon: User },
    ...(isAdmin ? [{ key: 'admin' as TabKey, label: 'Admin Panel', icon: Shield }] : []),
  ];

  return (
    <>
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden h-full w-60 shrink-0 flex-col justify-between border-r border-zinc-900 bg-zinc-950 px-4 py-6 lg:flex">
        <div>
          {/* Brand Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="mb-8 flex items-center gap-2.5 px-3 text-left focus-visible:outline-none"
          >
            <span className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-900 ring-1 ring-zinc-800">
              <span className="h-3.5 w-3.5 rounded-sm bg-gradient-to-tr from-[#ff2e63] to-[#00f2ea]" />
            </span>
            <span className="font-display text-xl font-extrabold tracking-tight text-white">
              Velo
            </span>
          </button>

          {/* Primary Nav Destinations */}
          <nav aria-label="Main navigation" className="space-y-1">
            {desktopItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              const isUpload = item.key === 'upload';
              const isAdminItem = item.key === 'admin';

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectTab(item.key)}
                  className={`flex min-h-[46px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-zinc-900 text-white'
                      : isAdminItem
                        ? 'text-[#00f2ea] hover:bg-zinc-900/70'
                        : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-100'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {isUpload ? (
                      <span className="relative flex h-6 w-8 items-center justify-center rounded-md bg-white text-zinc-950 shadow-[-2px_0_0_#00f2ea,2px_0_0_#ff2e63]">
                        <Plus className="h-4 w-4 stroke-[3]" />
                      </span>
                    ) : (
                      <Icon
                        className={`h-5 w-5 ${
                          isAdminItem
                            ? 'text-[#00f2ea]'
                            : isActive
                              ? 'text-[#ff2e63]'
                              : 'text-current'
                        }`}
                      />
                    )}
                    <span className="whitespace-nowrap">{item.label}</span>
                  </span>

                  {item.key === 'inbox' && unreadInboxCount > 0 && (
                    <span className="rounded-full bg-[#ff2e63] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                      {unreadInboxCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Followed Creators Quick List */}
          {followedCreators.length > 0 && (
            <div className="mt-8 border-t border-zinc-900 pt-5">
              <p className="mb-3 px-3 text-xs font-semibold text-zinc-500">Following</p>
              <div className="space-y-1">
                {followedCreators.slice(0, 5).map((creator) => (
                  <button
                    key={creator.id}
                    type="button"
                    onClick={() => onSelectCreator(creator.id)}
                    className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-1.5 text-left transition-colors hover:bg-zinc-900/70"
                  >
                    <Avatar src={creator.avatar} alt={creator.displayName} size="xs" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-zinc-200">
                        {creator.displayName}
                      </p>
                      <p className="truncate text-[11px] text-zinc-500">@{creator.handle}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Logged-in Account Footer & Logout */}
        <div className="space-y-2 border-t border-zinc-900 pt-4">
          <div className="flex items-center justify-between gap-2 px-2">
            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <Avatar src={currentUser.avatar} alt={currentUser.displayName} size="xs" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-zinc-100">
                  {currentUser.displayName}
                </p>
                <p className="truncate text-[11px] text-zinc-500">@{currentUser.handle}</p>
              </div>
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Log out"
              title="Log out"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Bottom navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800/80 bg-zinc-950/92 backdrop-blur-md pb-safe lg:hidden"
      >
        <div className={`grid h-16 items-center px-1 ${isAdmin ? 'grid-cols-6' : 'grid-cols-5'}`}>
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'home' ? 'text-white' : 'text-zinc-500'
            }`}
          >
            <Home className={`h-5 w-5 ${activeTab === 'home' ? 'stroke-[2.5]' : ''}`} />
            <span className="text-[10px] font-semibold tracking-tight">Home</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('discover')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'discover' ? 'text-white' : 'text-zinc-500'
            }`}
          >
            <Compass className={`h-5 w-5 ${activeTab === 'discover' ? 'stroke-[2.5]' : ''}`} />
            <span className="text-[10px] font-semibold tracking-tight">Discover</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('upload')}
            aria-label="Upload video"
            className="flex min-h-[48px] items-center justify-center transition-transform active:scale-90"
          >
            <span className="flex h-8 w-10 items-center justify-center rounded-lg bg-white text-zinc-950 shadow-[-3px_0_0_#00f2ea,3px_0_0_#ff2e63]">
              <Plus className="h-5 w-5 stroke-[3]" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('inbox')}
            className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'inbox' ? 'text-white' : 'text-zinc-500'
            }`}
          >
            <span className="relative">
              <Inbox className={`h-5 w-5 ${activeTab === 'inbox' ? 'stroke-[2.5]' : ''}`} />
              {unreadInboxCount > 0 && (
                <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ff2e63] px-1 text-[9px] font-bold tabular-nums text-white">
                  {unreadInboxCount > 9 ? '9+' : unreadInboxCount}
                </span>
              )}
            </span>
            <span className="text-[10px] font-semibold tracking-tight">Inbox</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'profile' ? 'text-white' : 'text-zinc-500'
            }`}
          >
            <User className={`h-5 w-5 ${activeTab === 'profile' ? 'stroke-[2.5]' : ''}`} />
            <span className="text-[10px] font-semibold tracking-tight">Profile</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => onSelectTab('admin')}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
                activeTab === 'admin' ? 'text-[#00f2ea]' : 'text-zinc-500'
              }`}
            >
              <Shield className={`h-5 w-5 ${activeTab === 'admin' ? 'stroke-[2.5]' : ''}`} />
              <span className="text-[10px] font-semibold tracking-tight">Admin</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
