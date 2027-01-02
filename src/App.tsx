import { useEffect, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Clock,
  MessageCircle,
  Phone,
  ShieldCheck,
  Tv,
  Wifi,
} from 'lucide-react';
import type { BookingRecord, PropertySettings, Unit } from './types';
import { formatKes, formatTime12h, toTelHref, toWhatsAppHref } from './lib/format';
import { GuestHeader } from './components/GuestHeader';
import { SafeImage } from './components/SafeImage';
import { UnitShowcase } from './components/UnitShowcase';
import { LocationMap } from './components/LocationMap';
import { LookupSection } from './components/LookupSection';
import { BookingModal } from './components/BookingModal';
import { ReceiptModal } from './components/ReceiptModal';
import { AdminApp } from './components/AdminApp';
import { Reveal } from './components/Reveal';
import { PhotoGallery } from './components/PhotoGallery';
import { GuestReviews } from './components/GuestReviews';
import { FaqSection } from './components/FaqSection';
import { SeasonalBanner } from './components/SeasonalBanner';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const HERO_IMG = '/src/assets/images/sondeep_hero_1798559011467.jpg';
const COURTYARD_IMG = '/src/assets/images/nyeri_garden_courtyard_1798559010954.jpg';
const MT_KENYA_BG = '/src/assets/images/mount_kenya_snow_peaks_1798561556177.jpg';

const FALLBACK_SETTINGS: PropertySettings = {
  id: 1,
  propertyName: 'Sondip Air BnB',
  tagline: 'Your comfortable home away from home.',
  locationLabel: 'Kimathi, Nyeri, Kenya — Near the Seminary',
  primaryPhone: '0727 774 419',
  secondaryPhone: '0115 868 897',
  defaultCheckInTime: '14:00',
  defaultCheckOutTime: '10:00',
  freeCancellationHours: 24,
  weekendDays: [5, 6],
  mapLat: -0.4083,
  mapLng: 36.9176,
  directionsNote:
    'Located in Kimathi, Nyeri, near the Seminary. Quiet gated compound with on-site parking. Call or WhatsApp upon arrival for swift check-in.',
};

export default function App() {
  const [view, setView] = useState<'guest' | 'admin'>('guest');
  const [settings, setSettings] = useState<PropertySettings>(FALLBACK_SETTINGS);
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [bookingModalUnitId, setBookingModalUnitId] = useState<number | null>(null);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [receiptBooking, setReceiptBooking] = useState<BookingRecord | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [mpesaConfigured, setMpesaConfigured] = useState(false);
  const [mpesaEnv, setMpesaEnv] = useState<'sandbox' | 'production'>('sandbox');
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('sondeep-theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const shouldApplyDark = view === 'guest' && isDark;
    document.documentElement.classList.toggle('dark', shouldApplyDark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', shouldApplyDark ? '#081410' : '#0F3D2E');
    }
    try {
      window.localStorage.setItem('sondeep-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage access errors
    }
  }, [isDark, view]);

  const loadProperty = async () => {
    try {
      const res = await fetch('/api/public/property');
      if (!res.ok) throw new Error('Could not load property data.');
      const data = await res.json();
      setSettings(data.settings ?? FALLBACK_SETTINGS);
      setUnits(data.units ?? []);
      setMpesaConfigured(Boolean(data.mpesaConfigured));
      setMpesaEnv(data.mpesaEnv === 'production' ? 'production' : 'sandbox');
      setLoadError('');
    } catch {
      setLoadError('Unable to load live availability right now. Please refresh or call us directly.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProperty();
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const openBooking = (unitId?: number) => {
    setBookingModalUnitId(unitId ?? units[0]?.id ?? null);
    setBookingModalOpen(true);
  };

  const quotaBanner = mapsQuotaExceeded && (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  );

  if (view === 'admin') {
    return (
      <>
        {quotaBanner}
        <AdminApp
          onBackToGuest={() => setView('guest')}
          onOpenReceipt={(b) => setReceiptBooking(b)}
          onPublicDataChanged={loadProperty}
        />
        {receiptBooking && (
          <ReceiptModal
            booking={receiptBooking}
            settings={settings}
            onClose={() => setReceiptBooking(null)}
          />
        )}
        <OfflineIndicator />
      </>
    );
  }

  const lowestRate =
    units.length > 0 ? Math.min(...units.map((u) => u.baseRateKes)) : 2000;
  const highestRate =
    units.length > 0 ? Math.max(...units.map((u) => u.baseRateKes)) : 6000;

  return (
    <div id="top" className="relative min-h-screen bg-[#0C261D] text-[#18241E] transition-colors duration-200 dark:bg-[#071611] dark:text-[#E8F0EC]">
      {/* Fixed ambient animated Mount Kenya background (stays stationary while content scrolls) */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none" aria-hidden="true">
        <img
          src={MT_KENYA_BG}
          alt=""
          loading="eager"
          className="animate-mountain-drift h-full w-full object-cover object-[center_28%]"
        />
      </div>

      {quotaBanner}
      <GuestHeader
        propertyName={settings.propertyName}
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        onBookNow={() => openBooking()}
        onOpenAdmin={() => setView('admin')}
      />

      {loadError && (
        <div className="relative z-10 bg-[#FEE2E2] px-4 py-2.5 text-center text-xs text-[#991B1B] dark:bg-[#3B1515] dark:text-[#FCA5A5]">
          {loadError}
        </div>
      )}

      <main className="relative z-10">
      <SeasonalBanner
        settings={settings}
        lowestNightlyRate={lowestRate}
        onBookNow={() => openBooking()}
      />
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[#0F3D2E] dark:bg-[#050E0B]">
        <div className="absolute inset-0">
          <SafeImage
            src={HERO_IMG}
            alt="Sondip Air BnB residence in Kimathi, Nyeri"
            loading="eager"
            className="animate-hero-settle h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#092119]/92 via-[#0F3D2E]/65 to-[#092119]/40 dark:from-[#040C09]/95 dark:via-[#081C15]/70 dark:to-[#040C09]/45" />
        </div>

        <div className="relative mx-auto flex min-h-[520px] max-w-6xl flex-col items-center justify-center px-4 py-16 text-center sm:px-6 md:min-h-[600px] md:py-24 lg:px-8">
          <div className="mx-auto flex max-w-2xl flex-col items-center">
            <p className="animate-rise-in animate-delay-100 text-xs font-semibold tracking-wider text-[#E5C773]">
              Kimathi, Nyeri · Near the Seminary
            </p>
            <h1 className="animate-rise-in animate-delay-200 mt-3 font-display text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl md:text-6xl">
              {settings.tagline}
            </h1>
            <p className="animate-rise-in animate-delay-320 mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-white/90 sm:text-base">
              Clean, quiet furnished stays in the heart of Nyeri. Request online to hold your dates for 2 hours while we confirm your booking or verify payment.
            </p>

            <div className="animate-rise-in animate-delay-440 mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => openBooking()}
                className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-[#C69C3A] px-7 py-3 text-sm font-semibold text-[#0A291F] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#D8B55B] hover:shadow-lg whitespace-nowrap"
              >
                Check Dates & Book
              </button>
              <div className="flex gap-2.5">
                <a
                  href={toTelHref(settings.primaryPhone)}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg border border-white/35 bg-white/10 px-4 py-3 text-sm font-medium text-white backdrop-blur-xs transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/20 whitespace-nowrap sm:flex-none"
                >
                  <Phone className="h-4 w-4 shrink-0" />
                  <span className="tabular-nums">{settings.primaryPhone}</span>
                </a>
                <a
                  href={toWhatsAppHref(
                    settings.primaryPhone,
                    'Hello Sondip Air BnB, I would like to book a stay.',
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-white/35 bg-white/10 px-4 py-3 text-sm font-medium text-white backdrop-blur-xs transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/20 whitespace-nowrap"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-width 4-column key facts strip */}
      <section className="border-b border-[#DDE3DF] bg-[#F7F8F6] transition-colors duration-200 dark:border-[#1E3A30] dark:bg-[#0D1E18]">
        <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-y divide-[#DDE3DF] dark:divide-[#1E3A30] sm:divide-y-0 lg:grid-cols-4">
          <Reveal delayMs={40} className="px-5 py-5">
            <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">Nightly Rates</p>
            <p className="mt-1 font-mono text-base font-semibold text-[#0F3D2E] tabular-nums dark:text-[#E5C773] sm:text-lg">
              {formatKes(lowestRate)} – {formatKes(highestRate)}
            </p>
          </Reveal>
          <Reveal delayMs={110} className="px-5 py-5">
            <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">Reservation Hold</p>
            <p className="mt-1 text-base font-semibold text-[#0F3D2E] dark:text-[#E8F0EC] sm:text-lg">
              {mpesaConfigured ? '2-hr hold / M-Pesa' : '2-hour hold'}
            </p>
          </Reveal>
          <Reveal delayMs={180} className="px-5 py-5">
            <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">Cancellation</p>
            <p className="mt-1 text-base font-semibold text-[#0F3D2E] dark:text-[#E8F0EC] sm:text-lg">
              Free ({settings.freeCancellationHours}h notice)
            </p>
          </Reveal>
          <Reveal delayMs={250} className="px-5 py-5">
            <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">Check-in / Check-out</p>
            <p className="mt-1 text-base font-semibold text-[#0F3D2E] dark:text-[#E8F0EC] sm:text-lg">
              {formatTime12h(settings.defaultCheckInTime)} / {formatTime12h(settings.defaultCheckOutTime)}
            </p>
          </Reveal>
        </div>
      </section>

      {/* Units & Availability */}
      {loading ? (
        <section className="bg-[#0C261D]/45 px-4 py-16 backdrop-blur-xs sm:px-6 lg:px-8">
          <div className="mx-auto h-72 max-w-6xl animate-pulse rounded-2xl bg-white/20 dark:bg-[#10261F]/60" />
        </section>
      ) : (
        <UnitShowcase units={units} onBookUnit={(unitId) => openBooking(unitId)} />
      )}

      {/* Amenities & Grounds */}
      <section id="amenities" className="border-y border-[#DDE3DF] bg-[#0F3D2E] py-16 text-white dark:border-[#1E3A30] dark:bg-[#0B281E] md:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-stretch">
            <Reveal className="lg:col-span-6">
              <div className="group h-full overflow-hidden rounded-2xl">
                <SafeImage
                  src={COURTYARD_IMG}
                  alt="Peaceful garden courtyard at Sondip Air BnB Nyeri"
                  className="h-72 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] lg:h-full"
                />
              </div>
            </Reveal>
            <Reveal delayMs={120} className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-semibold tracking-wider text-[#E5C773]">
                Comfort & Security
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white md:text-4xl">
                Thoughtful essentials for restful Nyeri stays
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-white/80">
                Whether you are visiting family, attending graduation at Dedan Kimathi University, stopping by the Seminary, or working remotely, everything is kept spotless and reliable.
              </p>

              <div className="mt-8 grid gap-5 sm:grid-cols-2">
                {[
                  {
                    icon: Wifi,
                    title: 'Reliable Wi-Fi',
                    desc: 'Stay connected for work calls, streaming, and travel plans.',
                  },
                  {
                    icon: Car,
                    title: 'Gated Parking',
                    desc: 'Safe compound parking inside a calm residential neighborhood.',
                  },
                  {
                    icon: Clock,
                    title: 'Flexible Timing',
                    desc: 'Standard schedule with host-adjustable check-in and check-out.',
                  },
                  {
                    icon: ShieldCheck,
                    title: 'Direct Local Care',
                    desc: 'On-call assistance via call or WhatsApp throughout your stay.',
                  },
                  {
                    icon: Tv,
                    title: 'Relaxing Interiors',
                    desc: 'Smart TV, crisp cotton bedding, and hot showers ready daily.',
                  },
                  {
                    icon: CheckCircle2,
                    title: 'Instant Reference',
                    desc: 'Guaranteed non-overlapping dates with a 2-hour reservation hold.',
                  },
                ].map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <Reveal key={item.title} delayMs={140 + idx * 55} className="flex items-start gap-3">
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#E5C773]" strokeWidth={1.7} />
                      <div>
                        <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-white/75">{item.desc}</p>
                      </div>
                    </Reveal>
                  );
                })}
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Photo Gallery & Lightbox */}
      <PhotoGallery units={units} />

      {/* Guest Reviews & Ratings */}
      <GuestReviews units={units} />

      {/* Frequently Asked Questions */}
      <FaqSection settings={settings} />

      {/* Location & Contact Map */}
      <LocationMap settings={settings} />

      {/* Booking Lookup & Cancellation Request */}
      <LookupSection
        settings={settings}
        mpesaConfigured={mpesaConfigured}
        mpesaEnv={mpesaEnv}
        onOpenReceipt={(b) => setReceiptBooking(b)}
      />
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 bg-[#092119] py-12 text-white dark:border-t dark:border-[#1E3A30] dark:bg-[#050E0B]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 border-b border-white/10 pb-8 md:grid-cols-3">
            <div>
              <div className="font-display text-2xl font-bold text-white">
                {settings.propertyName}
              </div>
              <p className="mt-2 text-xs text-white/75">{settings.tagline}</p>
              <p className="mt-1 text-xs text-white/60">{settings.locationLabel}</p>
              <PWAInstallButton variant="footer" />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-[#E5C773]">Quick Links</p>
              <div className="mt-3 flex flex-col gap-2 text-white/80">
                <a href="#units" className="hover:text-white">
                  Units & Rates
                </a>
                <a href="#amenities" className="hover:text-white">
                  Amenities
                </a>
                <a href="#gallery" className="hover:text-white">
                  Photo Gallery
                </a>
                <a href="#reviews" className="hover:text-white">
                  Guest Reviews
                </a>
                <a href="#faq" className="hover:text-white">
                  FAQ
                </a>
                <a href="#location" className="hover:text-white">
                  Location Map
                </a>
                <a href="#lookup" className="hover:text-white">
                  My Booking / Cancel
                </a>
                <button
                  type="button"
                  onClick={() => setView('admin')}
                  className="text-left hover:text-white"
                >
                  Staff Admin Login
                </button>
              </div>
            </div>
            <div className="text-xs">
              <p className="font-semibold text-[#E5C773]">Call or WhatsApp</p>
              <div className="mt-3 space-y-2 tabular-nums text-white/85">
                <a href={toTelHref(settings.primaryPhone)} className="block hover:text-white">
                  {settings.primaryPhone}
                </a>
                <a href={toTelHref(settings.secondaryPhone)} className="block hover:text-white">
                  {settings.secondaryPhone}
                </a>
                <a
                  href={toWhatsAppHref(
                    settings.secondaryPhone,
                    'Hello Sondip Air BnB, I would like to ask about room availability.',
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 pt-1 text-[#E5C773] hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Chat on WhatsApp</span>
                </a>
              </div>
            </div>
          </div>
          <p className="mt-6 text-xs text-white/50">
            © {new Date().getFullYear()} {settings.propertyName}. Kimathi, Nyeri, Kenya.
          </p>
        </div>
      </footer>

      {bookingModalOpen && units.length > 0 && (
        <BookingModal
          units={units}
          settings={settings}
          initialUnitId={bookingModalUnitId ?? undefined}
          mpesaConfigured={mpesaConfigured}
          mpesaEnv={mpesaEnv}
          onClose={() => setBookingModalOpen(false)}
          onOpenReceipt={(b) => setReceiptBooking(b)}
        />
      )}

      {receiptBooking && (
        <ReceiptModal
          booking={receiptBooking}
          settings={settings}
          onClose={() => setReceiptBooking(null)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
