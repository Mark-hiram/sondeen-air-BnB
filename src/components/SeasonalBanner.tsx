import { useState } from 'react';
import { CalendarRange, MessageCircle, X } from 'lucide-react';
import type { PropertySettings } from '../types';
import { formatKes, toWhatsAppHref } from '../lib/format';

interface SeasonalBannerProps {
  settings: PropertySettings;
  lowestNightlyRate: number;
  onBookNow: () => void;
}

const DISMISS_KEY = 'sondeep-seasonal-banner-dismissed';

export function SeasonalBanner({
  settings,
  lowestNightlyRate,
  onBookNow,
}: SeasonalBannerProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage access errors
    }
  };

  const whatsappMessage =
    'Hello Sondeep Air BnB, I would like to inquire about the seasonal discounted weekly rate for an extended stay (7+ nights) in Kimathi, Nyeri.';

  return (
    <aside
      aria-label="Seasonal extended-stay offer"
      className="relative z-20 border-b border-[#C69C3A]/45 bg-[#F9F2DF] text-[#0F3D2E] transition-colors duration-200 dark:border-[#C69C3A]/35 dark:bg-[#162920] dark:text-[#F5E9C4]"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-2.5 px-4 py-2.5 pr-11 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 lg:px-8">
        <div className="flex items-start gap-2.5 sm:items-center">
          <CalendarRange
            className="mt-0.5 h-4 w-4 shrink-0 text-[#8D6B1D] dark:text-[#E5C773] sm:mt-0"
            strokeWidth={2}
            aria-hidden="true"
          />
          <p className="text-xs leading-snug sm:text-[13px]">
            <span className="font-semibold">Seasonal Extended-Stay Offer:</span>{' '}
            <span>
              Staying 7+ nights in Kimathi, Nyeri? Enjoy discounted weekly rates starting below{' '}
              <span className="font-mono font-semibold tabular-nums">
                {formatKes(lowestNightlyRate)}/night
              </span>{' '}
              — pay on arrival with no deposit required.
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={toWhatsAppHref(settings.primaryPhone, whatsappMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg bg-[#0F3D2E] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#164E3B] dark:bg-[#C69C3A] dark:text-[#0A291F] dark:hover:bg-[#D8B55B] whitespace-nowrap"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
            <span>Get Weekly Rate</span>
          </a>
          <button
            type="button"
            onClick={onBookNow}
            className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-[#0F3D2E]/30 px-3 py-1.5 text-xs font-semibold text-[#0F3D2E] transition-colors hover:bg-[#0F3D2E]/8 dark:border-[#E5C773]/40 dark:text-[#F5E9C4] dark:hover:bg-[#E5C773]/10 whitespace-nowrap"
          >
            Check Dates
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss seasonal offer banner"
        className="absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-[#52615A] transition-colors hover:bg-[#0F3D2E]/10 hover:text-[#0F3D2E] dark:text-[#A7B8B0] dark:hover:bg-white/10 dark:hover:text-[#F5E9C4] sm:top-1/2 sm:-translate-y-1/2"
      >
        <X className="h-4 w-4" />
      </button>
    </aside>
  );
}
