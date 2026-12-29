import { useState } from 'react';
import { Menu, X } from 'lucide-react';

interface GuestHeaderProps {
  propertyName: string;
  onBookNow: () => void;
  onOpenAdmin: () => void;
}

export function GuestHeader({ propertyName, onBookNow, onOpenAdmin }: GuestHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#DDE3DF]/90 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          className="font-display text-lg font-bold tracking-tight text-[#0F3D2E] whitespace-nowrap shrink-0 sm:text-xl"
        >
          {propertyName}
        </a>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav className="hidden items-center gap-6 text-sm font-medium text-[#52615A] md:flex">
          <a
            href="#units"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E]"
          >
            Units
          </a>
          <a
            href="#amenities"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E]"
          >
            Amenities
          </a>
          <a
            href="#location"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E]"
          >
            Location
          </a>
          <a
            href="#lookup"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E]"
          >
            My Booking
          </a>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0F3D2E]"
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onBookNow}
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#C69C3A] px-4 py-2 text-xs font-semibold text-[#0A291F] transition-colors hover:bg-[#AE8629] hover:text-white whitespace-nowrap shrink-0 sm:text-sm"
          >
            Book Now
          </button>
          <button
            type="button"
            aria-label="Toggle menu"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#0F3D2E] hover:bg-[#F4F7F5] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#DDE3DF] bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col space-y-1 text-sm font-medium text-[#18241E]">
            <a
              href="#units"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-[#F4F7F5]"
            >
              Units & Rates
            </a>
            <a
              href="#amenities"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-[#F4F7F5]"
            >
              Amenities
            </a>
            <a
              href="#location"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-[#F4F7F5]"
            >
              Location & Contact
            </a>
            <a
              href="#lookup"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-[#F4F7F5]"
            >
              My Booking
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAdmin();
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-[#0F3D2E] hover:bg-[#F4F7F5]"
            >
              Admin Console
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
