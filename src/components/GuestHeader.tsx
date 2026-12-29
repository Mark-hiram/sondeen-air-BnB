import { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';

interface GuestHeaderProps {
  propertyName: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onBookNow: () => void;
  onOpenAdmin: () => void;
}

export function GuestHeader({
  propertyName,
  isDark,
  onToggleTheme,
  onBookNow,
  onOpenAdmin,
}: GuestHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#DDE3DF]/90 bg-white/95 backdrop-blur-sm transition-colors duration-200 dark:border-[#1E3A30] dark:bg-[#081410]/95">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-6 sm:px-6 lg:gap-8 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          className="font-display text-base font-bold tracking-tight text-[#0F3D2E] whitespace-nowrap shrink-0 transition-colors dark:text-[#E5C773] sm:text-xl"
        >
          {propertyName}
        </a>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav className="hidden items-center gap-6 text-sm font-medium text-[#52615A] dark:text-[#A7B8B0] md:flex">
          <a
            href="#units"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E] dark:hover:text-[#E5C773]"
          >
            Units
          </a>
          <a
            href="#amenities"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E] dark:hover:text-[#E5C773]"
          >
            Amenities
          </a>
          <a
            href="#location"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E] dark:hover:text-[#E5C773]"
          >
            Location
          </a>
          <a
            href="#lookup"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E] dark:hover:text-[#E5C773]"
          >
            My Booking
          </a>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E] dark:hover:text-[#E5C773]"
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: Theme switch + primary CTA */}
        <div className="flex items-center gap-2 shrink-0 sm:gap-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={isDark}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={onToggleTheme}
            className="relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border border-[#DDE3DF] bg-[#F4F7F5] p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C69C3A] dark:border-[#24463A] dark:bg-[#10261F]"
          >
            <Sun
              aria-hidden="true"
              className="pointer-events-none ml-1 h-3.5 w-3.5 text-[#8D6B1D] transition-opacity duration-200 dark:text-[#6B8478] dark:opacity-60"
            />
            <Moon
              aria-hidden="true"
              className="pointer-events-none ml-auto mr-1 h-3.5 w-3.5 text-[#6B8478] opacity-60 transition-opacity duration-200 dark:text-[#E5C773] dark:opacity-100"
            />
            <span
              aria-hidden="true"
              className={`absolute left-0.5 top-0.5 flex h-[26px] w-[26px] items-center justify-center rounded-full bg-white shadow-xs transition-transform duration-200 dark:bg-[#C69C3A] ${
                isDark ? 'translate-x-6' : 'translate-x-0'
              }`}
            >
              {isDark ? (
                <Moon className="h-3.5 w-3.5 text-[#0A291F]" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-[#AE8629]" />
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={onBookNow}
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#C69C3A] px-3 py-2 text-xs font-semibold text-[#0A291F] transition-colors hover:bg-[#AE8629] hover:text-white whitespace-nowrap shrink-0 sm:px-4 sm:text-sm"
          >
            Book Now
          </button>
          <button
            type="button"
            aria-label="Toggle menu"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#0F3D2E] hover:bg-[#F4F7F5] dark:text-[#E5C773] dark:hover:bg-[#10261F] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#DDE3DF] bg-white px-4 py-3 dark:border-[#1E3A30] dark:bg-[#0D1E18] md:hidden">
          <div className="flex flex-col space-y-1 text-sm font-medium text-[#18241E] dark:text-[#E8F0EC]">
            <a
              href="#units"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-[#F4F7F5] dark:hover:bg-[#132E24]"
            >
              Units & Rates
            </a>
            <a
              href="#amenities"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-[#F4F7F5] dark:hover:bg-[#132E24]"
            >
              Amenities
            </a>
            <a
              href="#location"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-[#F4F7F5] dark:hover:bg-[#132E24]"
            >
              Location & Contact
            </a>
            <a
              href="#lookup"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-[#F4F7F5] dark:hover:bg-[#132E24]"
            >
              My Booking
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAdmin();
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-[#0F3D2E] hover:bg-[#F4F7F5] dark:text-[#E5C773] dark:hover:bg-[#132E24]"
            >
              Admin Console
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
