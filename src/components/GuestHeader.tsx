import { useEffect, useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface GuestHeaderProps {
  propertyName: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onBookNow: () => void;
  onOpenAdmin: () => void;
}

const NAV_LINKS = [
  { href: '#units', id: 'units', label: 'Units', mobileLabel: 'Units & Rates' },
  { href: '#amenities', id: 'amenities', label: 'Amenities', mobileLabel: 'Amenities' },
  { href: '#location', id: 'location', label: 'Location', mobileLabel: 'Location & Contact' },
  { href: '#lookup', id: 'lookup', label: 'My Booking', mobileLabel: 'My Booking' },
] as const;

export function GuestHeader({
  propertyName,
  isDark,
  onToggleTheme,
  onBookNow,
  onOpenAdmin,
}: GuestHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeSection, setActiveSection] = useState<string>('');

  useEffect(() => {
    let ticking = false;

    const updateScrollState = () => {
      const y = window.scrollY;
      setScrolled(y > 18);

      const docHeight =
        document.documentElement.scrollHeight - document.documentElement.clientHeight;
      setScrollProgress(docHeight > 0 ? Math.min(1, Math.max(0, y / docHeight)) : 0);

      // Scroll-spy for active navigation underline
      const anchorOffset = 140;
      let current = '';
      for (const link of NAV_LINKS) {
        const el = document.getElementById(link.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= anchorOffset && rect.bottom > anchorOffset) {
          current = link.id;
          break;
        }
      }
      if (!current && y > 100) {
        for (let i = NAV_LINKS.length - 1; i >= 0; i -= 1) {
          const el = document.getElementById(NAV_LINKS[i].id);
          if (el && el.getBoundingClientRect().top <= anchorOffset) {
            current = NAV_LINKS[i].id;
            break;
          }
        }
      }
      setActiveSection(current);
      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateScrollState);
      }
    };

    updateScrollState();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <header
      className={`animate-nav-drop header-glass-base sticky top-0 z-40 ${
        scrolled
          ? 'header-glass-scrolled border-b border-[#0F3D2E]/15 bg-white/88 dark:border-[#C69C3A]/25 dark:bg-[#06130E]/86'
          : 'border-b border-[#DDE3DF]/60 bg-white/75 dark:border-[#1E3A30]/55 dark:bg-[#081410]/70'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-6 sm:px-6 lg:gap-8 lg:px-8">
        {/* Zone 1: Single text element wordmark with soft golden ambient glow on scroll */}
        <a
          href="#top"
          className={`group relative inline-block font-display text-base font-bold tracking-tight whitespace-nowrap shrink-0 transition-[color,transform,text-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-px sm:text-xl ${
            scrolled
              ? 'brand-gold-text-glow text-[#0F3D2E] dark:text-[#F0D68A]'
              : 'text-[#0F3D2E] dark:text-[#E5C773]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`brand-gold-halo absolute -inset-x-3 -inset-y-1.5 -z-10 rounded-full ${
              scrolled ? 'brand-gold-halo-active' : ''
            }`}
          />
          <span className="relative z-10">{propertyName}</span>
          <span
            aria-hidden="true"
            className="relative z-10 block h-[2px] w-full origin-left scale-x-0 bg-gradient-to-r from-[#C69C3A] to-[#E5C773] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100"
          />
        </a>

        {/* Zone 2: 5 concise single-line text nav links with scroll-spy sweeping underlines */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 text-sm font-medium text-[#52615A] dark:text-[#A7B8B0] md:flex"
        >
          {NAV_LINKS.map((link) => {
            const isActive = activeSection === link.id;
            return (
              <a
                key={link.id}
                href={link.href}
                aria-current={isActive ? 'true' : undefined}
                className={`group relative py-1 whitespace-nowrap shrink-0 transition-colors duration-200 ${
                  isActive
                    ? 'text-[#0F3D2E] dark:text-[#E5C773]'
                    : 'hover:text-[#0F3D2E] dark:hover:text-[#E5C773]'
                }`}
              >
                <span>{link.label}</span>
                <span
                  aria-hidden="true"
                  className={`absolute bottom-0 left-0 h-[2px] w-full origin-left bg-[#C69C3A] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] dark:bg-[#E5C773] ${
                    isActive ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                  }`}
                />
              </a>
            );
          })}
          <button
            type="button"
            onClick={onOpenAdmin}
            className="group relative py-1 whitespace-nowrap shrink-0 transition-colors duration-200 hover:text-[#0F3D2E] dark:hover:text-[#E5C773]"
          >
            <span>Admin</span>
            <span
              aria-hidden="true"
              className="absolute bottom-0 left-0 h-[2px] w-full origin-left scale-x-0 bg-[#C69C3A] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 dark:bg-[#E5C773]"
            />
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
            className="relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border border-[#DDE3DF] bg-[#F4F7F5] p-0.5 transition-colors duration-200 hover:border-[#C69C3A]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C69C3A] dark:border-[#24463A] dark:bg-[#10261F] dark:hover:border-[#E5C773]/60"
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
              className={`absolute left-0.5 top-0.5 flex h-[26px] w-[26px] items-center justify-center rounded-full bg-white shadow-xs transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] dark:bg-[#C69C3A] ${
                isDark ? 'translate-x-6 rotate-180' : 'translate-x-0 rotate-0'
              }`}
            >
              {isDark ? (
                <Moon className="h-3.5 w-3.5 -rotate-180 text-[#0A291F] transition-transform duration-300" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-[#AE8629] transition-transform duration-300" />
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={onBookNow}
            className="btn-sheen inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#C69C3A] px-3 py-2 text-xs font-semibold text-[#0A291F] shadow-sm transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:bg-[#AE8629] hover:text-white hover:shadow-[0_8px_20px_-6px_rgba(198,156,58,0.65)] active:translate-y-0 active:scale-[0.97] whitespace-nowrap shrink-0 sm:px-4 sm:text-sm"
          >
            Book Now
          </button>

          <button
            type="button"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#0F3D2E] transition-all duration-200 hover:bg-[#F4F7F5] active:scale-95 dark:text-[#E5C773] dark:hover:bg-[#10261F] md:hidden"
          >
            <span
              className={`inline-flex transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mobileOpen ? 'rotate-90 scale-105' : 'rotate-0 scale-100'
              }`}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </span>
          </button>
        </div>
      </div>

      {/* Scroll progress accent bar along bottom border (GPU scaleX only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-gradient-to-r from-[#0F3D2E] via-[#C69C3A] to-[#E5C773] dark:from-[#C69C3A] dark:via-[#E5C773] dark:to-[#F9F2DF]"
        style={{
          transform: `scaleX(${scrollProgress})`,
          opacity: scrolled ? 1 : 0,
          transition: 'opacity 250ms ease-out',
        }}
      />

      {/* Animated mobile drawer */}
      {mobileOpen && (
        <div className="border-t border-[#DDE3DF] bg-white/98 px-4 py-3 shadow-lg backdrop-blur-md dark:border-[#1E3A30] dark:bg-[#0D1E18]/98 md:hidden">
          <div className="flex flex-col space-y-1 text-sm font-medium text-[#18241E] dark:text-[#E8F0EC]">
            {NAV_LINKS.map((link, idx) => {
              const isActive = activeSection === link.id;
              return (
                <a
                  key={link.id}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  style={{ animationDelay: `${idx * 45}ms` }}
                  className={`animate-drawer-item flex min-h-[44px] items-center justify-between rounded-lg px-3 transition-colors ${
                    isActive
                      ? 'bg-[#E8F0EC] text-[#0F3D2E] dark:bg-[#133529] dark:text-[#E5C773]'
                      : 'hover:bg-[#F4F7F5] dark:hover:bg-[#132E24]'
                  }`}
                >
                  <span>{link.mobileLabel}</span>
                </a>
              );
            })}
            <button
              type="button"
              style={{ animationDelay: `${NAV_LINKS.length * 45}ms` }}
              onClick={() => {
                setMobileOpen(false);
                onOpenAdmin();
              }}
              className="animate-drawer-item flex min-h-[44px] items-center rounded-lg px-3 text-left text-[#0F3D2E] transition-colors hover:bg-[#F4F7F5] dark:text-[#E5C773] dark:hover:bg-[#132E24]"
            >
              Admin Console
            </button>
            <div className="pt-1">
              <PWAInstallButton variant="drawer" onActionComplete={() => setMobileOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
