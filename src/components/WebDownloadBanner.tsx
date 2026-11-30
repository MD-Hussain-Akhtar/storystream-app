import { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface WebDownloadBannerProps {
  onToast?: (message: string) => void;
}

export function WebDownloadBanner({ onToast }: WebDownloadBannerProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleDownloadClick = async () => {
    if (isInstallable) {
      setInstalling(true);
      const accepted = await install();
      setInstalling(false);
      if (accepted) {
        onToast?.('Velo app installed on your device');
      }
      return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      onToast?.('App link copied');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onToast?.('Copy the address from your browser bar');
    }
  };

  return (
    <>
      {/* Top Download App Bar: Shown only when opened in Web browser (hidden in installed standalone app) */}
      {!isInstalled && !dismissed && (
        <div
          role="region"
          aria-label="Download Velo app"
          className="z-50 flex shrink-0 items-center justify-between gap-3 border-b border-zinc-800/90 bg-zinc-950/95 px-3 py-2 pt-safe backdrop-blur-md sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 ring-1 ring-zinc-800">
              <span className="h-3.5 w-3.5 rounded-sm bg-gradient-to-tr from-[#ff2e63] to-[#00f2ea]" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-xs font-bold text-white sm:text-sm">
                Velo App
              </p>
              <p className="truncate text-[11px] text-zinc-400">
                {isIOS
                  ? 'Add to your iPhone Home Screen'
                  : isAndroid
                    ? 'Install for faster video & calls'
                    : 'Download app on your device'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleDownloadClick}
              disabled={installing}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#ff2e63] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#ff4274] active:scale-[0.98] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{installing ? 'Installing...' : 'Download'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Dismiss download bar"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Non-intrusive Offline Notice */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-[65] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-xl border border-amber-500/35 bg-zinc-900/95 px-3.5 py-2 text-xs font-semibold text-amber-200 shadow-2xl backdrop-blur-md lg:bottom-5"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>Offline mode — waiting for connection</span>
        </div>
      )}

      {/* Guided Install Modal (iOS Safari / Desktop / Preview Fallback) */}
      {showGuideModal && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Download Velo App"
            className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-zinc-900 ring-1 ring-zinc-800">
                  <Smartphone className="h-5 w-5 text-[#00f2ea]" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    Download Velo App
                  </h2>
                  <p className="text-xs text-zinc-400">Install directly from your browser</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-4 text-xs leading-relaxed text-zinc-300">
              {isIOS ? (
                <>
                  <p className="font-semibold text-white">Install on iPhone / iPad (Safari):</p>
                  <ol className="list-decimal space-y-2 pl-4">
                    <li>
                      Tap the <span className="inline-flex items-center gap-1 font-semibold text-white"><Share className="inline h-3.5 w-3.5 text-[#00f2ea]" /> Share</span> button in the Safari toolbar.
                    </li>
                    <li>
                      Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                    </li>
                    <li>
                      Tap <strong className="text-white">Add</strong> in the top-right corner to launch Velo as a full-screen app.
                    </li>
                  </ol>
                </>
              ) : isAndroid ? (
                <>
                  <p className="font-semibold text-white">Install on Android (Chrome):</p>
                  <ol className="list-decimal space-y-2 pl-4">
                    <li>
                      Open this link directly in <strong className="text-white">Google Chrome</strong>.
                    </li>
                    <li>
                      Tap the <strong className="text-white">three-dot menu (⋮)</strong> in the top-right corner.
                    </li>
                    <li>
                      Tap <strong className="text-white">Install app</strong> or <strong className="text-white">Add to Home screen</strong>.
                    </li>
                  </ol>
                </>
              ) : (
                <>
                  <p className="font-semibold text-white">Install on Desktop or Mobile:</p>
                  <ol className="list-decimal space-y-2 pl-4">
                    <li>
                      {isInIframe
                        ? 'Open the app URL directly in a standalone Chrome, Edge, or Safari tab.'
                        : 'Click the Install icon in your browser address bar (or open browser menu → Install Velo).'}
                    </li>
                    <li>
                      Confirm <strong className="text-white">Install</strong> to add Velo to your Home Screen or Apps launcher.
                    </li>
                  </ol>
                </>
              )}
            </div>

            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white ring-1 ring-zinc-800 transition-colors hover:bg-zinc-800"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#00f2ea]" />
                    <span>Copy App Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="min-h-[42px] rounded-xl bg-[#ff2e63] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#ff4274]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
