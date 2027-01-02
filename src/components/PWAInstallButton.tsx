import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'footer' | 'drawer';
  onActionComplete?: () => void;
}

export function PWAInstallButton({
  variant = 'footer',
  onActionComplete,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      onActionComplete?.();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClass =
    variant === 'drawer'
      ? 'animate-drawer-item flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-[#C69C3A]/45 bg-[#F9F2DF] px-3 text-left text-sm font-semibold text-[#0F3D2E] transition-colors hover:bg-[#F3E6BE] dark:border-[#C69C3A]/40 dark:bg-[#1A3327] dark:text-[#F0D68A] dark:hover:bg-[#234334]'
      : 'mt-3 inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[#C69C3A]/50 bg-[#C69C3A]/15 px-3.5 py-2 text-xs font-semibold text-[#E5C773] transition-colors hover:bg-[#C69C3A] hover:text-[#0A291F]';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        {isInstallable ? (
          <Download className="h-4 w-4 shrink-0" />
        ) : (
          <Share className="h-4 w-4 shrink-0" />
        )}
        <span>{isInstallable ? 'Install Sondip App' : 'Install on iPhone / iPad'}</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install Sondip Air BnB on iPhone or iPad"
          onClick={() => {
            setShowIOSGuide(false);
            onActionComplete?.();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-rise-in w-full max-w-sm rounded-2xl border border-[#DDE3DF] bg-white p-6 text-[#18241E] shadow-2xl dark:border-[#1E3A30] dark:bg-[#0E2019] dark:text-[#E8F0EC]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#0F3D2E] dark:text-[#E5C773]">
                  Install Sondip Air BnB
                </h3>
                <p className="mt-0.5 text-xs text-[#52615A] dark:text-[#A7B8B0]">
                  Add to your home screen for quick one-tap booking.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close instructions"
                onClick={() => {
                  setShowIOSGuide(false);
                  onActionComplete?.();
                }}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#52615A] hover:bg-[#F4F7F5] dark:text-[#A7B8B0] dark:hover:bg-[#163329]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#2F3E37] dark:text-[#CBD8D2]">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0F3D2E] text-xs font-semibold text-[#E5C773]">
                  1
                </span>
                <span>
                  Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0F3D2E] text-xs font-semibold text-[#E5C773]">
                  2
                </span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0F3D2E] text-xs font-semibold text-[#E5C773]">
                  3
                </span>
                <span>
                  Tap <strong>Add</strong> in the top-right corner.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => {
                setShowIOSGuide(false);
                onActionComplete?.();
              }}
              className="mt-5 inline-flex min-h-[42px] w-full items-center justify-center rounded-lg bg-[#0F3D2E] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#164E3B] dark:bg-[#C69C3A] dark:text-[#0A291F] dark:hover:bg-[#D8B55B]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
