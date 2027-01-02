import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  ClipboardList,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareQuote,
  Receipt,
  Settings,
  X,
} from 'lucide-react';
import type {
  BookingRecord,
  DashboardSummary,
  GuestReview,
  PropertySettings,
  StaffRole,
  Unit,
} from '../types';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase';
import { formatKes, formatPhoneDisplay, formatShortDate, formatTime12h } from '../lib/format';
import { AdminBookings } from './admin/AdminBookings';
import { AdminCalendar } from './admin/AdminCalendar';
import { AdminUnits } from './admin/AdminUnits';
import { AdminReviews } from './admin/AdminReviews';
import { AdminRecords } from './admin/AdminRecords';
import { AdminAuditLog } from './admin/AdminAuditLog';
import { AdminSettings } from './admin/AdminSettings';

type AdminTab = 'dashboard' | 'bookings' | 'calendar' | 'units' | 'reviews' | 'records' | 'audit' | 'settings';

interface AdminAppProps {
  onBackToGuest: () => void;
  onOpenReceipt: (booking: BookingRecord) => void;
  onPublicDataChanged: () => Promise<void>;
}

interface StaffMe {
  id: number;
  email: string;
  displayName: string;
  role: StaffRole;
}

export function AdminApp({
  onBackToGuest,
  onOpenReceipt,
  onPublicDataChanged,
}: AdminAppProps) {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [staff, setStaff] = useState<StaffMe | null>(null);
  const [authError, setAuthError] = useState('');
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [mobileMenu, setMobileMenu] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [reviews, setReviews] = useState<GuestReview[]>([]);
  const [settings, setSettings] = useState<PropertySettings | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [newPendingPulse, setNewPendingPulse] = useState(false);
  const [badgeArrivalKey, setBadgeArrivalKey] = useState(0);
  const prevPendingCountRef = useRef<number | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
      if (!u) {
        setStaff(null);
      }
    });
    return () => unsub();
  }, []);

  const loadAllAdminData = async () => {
    setLoadingData(true);
    setAuthError('');
    try {
      const meRes = await authFetch('/api/admin/me');
      const meData = await meRes.json();
      if (!meRes.ok) {
        throw new Error(meData.error || 'Access denied.');
      }
      setStaff(meData.staff as StaffMe);

      const [dashRes, bkRes, unRes, revRes, setRes] = await Promise.all([
        authFetch('/api/admin/dashboard'),
        authFetch('/api/admin/bookings'),
        authFetch('/api/admin/units'),
        authFetch('/api/admin/reviews'),
        authFetch('/api/admin/settings'),
      ]);

      const [dashJson, bkJson, unJson, revJson, setJson] = await Promise.all([
        dashRes.json(),
        bkRes.json(),
        unRes.json(),
        revRes.json(),
        setRes.json(),
      ]);

      setDashboard(dashJson as DashboardSummary);
      setBookings(bkJson.bookings ?? []);
      setUnits(unJson.units ?? []);
      setReviews(revJson.reviews ?? []);
      setSettings(setJson.settings as PropertySettings);
      await onPublicDataChanged();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to load admin console.');
      setStaff(null);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (fbUser) {
      void loadAllAdminData();
    }
  }, [fbUser]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch {
      setAuthError('Sign-in was cancelled or blocked. Please allow popups and try again.');
    }
  };

  const pendingReviewsCount = reviews.filter((r) => !r.isApproved).length;

  useEffect(() => {
    if (!staff) {
      prevPendingCountRef.current = null;
      setNewPendingPulse(false);
      return;
    }

    const prev = prevPendingCountRef.current;
    if (prev !== null && pendingReviewsCount > prev) {
      setNewPendingPulse(true);
      setBadgeArrivalKey((k) => k + 1);
    } else if (pendingReviewsCount === 0) {
      setNewPendingPulse(false);
    }
    prevPendingCountRef.current = pendingReviewsCount;
  }, [pendingReviewsCount, staff]);

  useEffect(() => {
    if (!staff) return;
    const interval = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await authFetch('/api/admin/reviews');
        if (!res.ok) return;
        const json = await res.json();
        if (Array.isArray(json.reviews)) {
          setReviews(json.reviews as GuestReview[]);
        }
      } catch {
        // Keep current reviews state if background check fails
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [staff]);

  const handleSelectTab = (nextTab: AdminTab) => {
    setTab(nextTab);
    if (nextTab === 'reviews') {
      setNewPendingPulse(false);
    }
  };

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'bookings', label: 'Bookings', icon: ClipboardList },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    { id: 'units', label: 'Units & Rates', icon: Building2 },
    { id: 'reviews', label: 'Reviews', icon: MessageSquareQuote, badge: pendingReviewsCount },
    { id: 'records', label: 'Payments & Guests', icon: Receipt },
    { id: 'audit', label: 'Audit Log', icon: History },
    { id: 'settings', label: 'Settings & Staff', icon: Settings },
  ];

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8F6] text-sm text-[#52615A]">
        Loading...
      </div>
    );
  }

  if (!fbUser || !staff) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0F3D2E] p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#E5C773]/30 bg-white p-8 shadow-2xl">
          <button
            type="button"
            onClick={onBackToGuest}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52615A] hover:text-[#0F3D2E]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to guest site</span>
          </button>
          <h1 className="mt-5 font-display text-2xl font-bold text-[#0F3D2E]">
            Sondip Air BnB
          </h1>
          <p className="mt-1 text-sm text-[#52615A]">
            Staff Console — Owner & Caretaker sign-in
          </p>

          {authError && (
            <div className="mt-4 rounded-lg bg-[#FEE2E2] p-3 text-xs text-[#991B1B]">
              {authError}
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={loadingData}
              className="inline-flex min-h-[46px] w-full items-center justify-center rounded-lg bg-[#0F3D2E] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#164E3B] disabled:opacity-50"
            >
              {loadingData ? 'Verifying access...' : 'Sign in with Google'}
            </button>
            {fbUser && (
              <button
                type="button"
                onClick={() => void logOut()}
                className="inline-flex min-h-[40px] w-full items-center justify-center rounded-lg border border-[#DDE3DF] text-xs font-medium text-[#52615A] hover:bg-[#F4F7F5]"
              >
                Sign out ({fbUser.email})
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F7F8F6]">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col justify-between bg-[#0F3D2E] p-5 text-white lg:flex">
        <div>
          <div className="border-b border-white/15 pb-4">
            <div className="font-display text-xl font-bold text-white">Sondip Air BnB</div>
            <div className="mt-0.5 text-xs text-[#E5C773] capitalize">
              {staff.role} console
            </div>
          </div>

          <nav className="mt-5 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#C69C3A] text-[#0A291F]'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      key={item.id === 'reviews' ? badgeArrivalKey : undefined}
                      className={`relative ml-auto inline-flex items-center justify-center ${
                        item.id === 'reviews' && newPendingPulse ? 'animate-badge-arrival' : ''
                      }`}
                    >
                      {item.id === 'reviews' && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-0 rounded-full ${
                            active ? 'bg-[#0F3D2E]/55' : 'bg-[#E5C773]/75'
                          } ${
                            newPendingPulse ? 'animate-badge-halo' : 'opacity-0'
                          }`}
                        />
                      )}
                      <span
                        className={`relative rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                          active ? 'bg-[#0F3D2E] text-[#E5C773]' : 'bg-[#C69C3A] text-[#0A291F]'
                        } ${
                          item.id === 'reviews' && newPendingPulse ? 'animate-badge-soft-pulse' : ''
                        }`}
                      >
                        {item.badge}
                      </span>
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-white/15 pt-4 text-xs">
          <div className="truncate font-medium text-white">{staff.displayName}</div>
          <div className="truncate text-white/65">{staff.email}</div>
          <button
            type="button"
            onClick={onBackToGuest}
            className="mt-2 flex min-h-[38px] w-full items-center gap-2 rounded-lg border border-white/20 px-3 text-white/85 hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>View Guest Site</span>
          </button>
          <button
            type="button"
            onClick={() => void logOut()}
            className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-3 text-white/75 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#DDE3DF] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#0F3D2E] hover:bg-[#F4F7F5] lg:hidden"
              aria-label="Toggle admin menu"
            >
              {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="text-xs text-[#52615A]">
              <span>Admin</span>
              <span className="mx-1.5">/</span>
              <span className="font-semibold text-[#0F3D2E]">
                {navItems.find((n) => n.id === tab)?.label}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToGuest}
            className="text-xs font-medium text-[#0F3D2E] hover:underline whitespace-nowrap"
          >
            Guest Site
          </button>
        </header>

        {mobileMenu && (
          <div className="border-b border-[#DDE3DF] bg-[#0F3D2E] p-3 text-white lg:hidden">
            <div className="grid grid-cols-2 gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleSelectTab(item.id);
                      setMobileMenu(false);
                    }}
                    className={`flex min-h-[42px] items-center gap-2 rounded-lg px-3 text-xs font-medium ${
                      tab === item.id ? 'bg-[#C69C3A] text-[#0A291F]' : 'text-white/85 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        key={item.id === 'reviews' ? badgeArrivalKey : undefined}
                        className={`relative ml-auto inline-flex items-center justify-center ${
                          item.id === 'reviews' && newPendingPulse ? 'animate-badge-arrival' : ''
                        }`}
                      >
                        {item.id === 'reviews' && (
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-0 rounded-full ${
                              tab === item.id ? 'bg-[#0F3D2E]/55' : 'bg-[#E5C773]/75'
                            } ${
                              newPendingPulse ? 'animate-badge-halo' : 'opacity-0'
                            }`}
                          />
                        )}
                        <span
                          className={`relative rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                            tab === item.id ? 'bg-[#0F3D2E] text-[#E5C773]' : 'bg-[#C69C3A] text-[#0A291F]'
                          } ${
                            item.id === 'reviews' && newPendingPulse ? 'animate-badge-soft-pulse' : ''
                          }`}
                        >
                          {item.badge}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => void logOut()}
              className="mt-2 flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-white/20 text-xs text-white/85"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out ({staff.role})</span>
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          {tab === 'dashboard' && dashboard && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#0F3D2E]">
                  Today at Sondip Air BnB
                </h2>
                <p className="text-xs text-[#52615A] tabular-nums">{dashboard.todayDate}</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div
                  tabIndex={0}
                  className="group/occ relative rounded-xl border border-[#DDE3DF] bg-white p-5 transition-colors hover:border-[#0F3D2E]/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F3D2E]/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-[#52615A]">Occupancy Today</p>
                    {dashboard.activeStaysCount > 0 && (
                      <span
                        aria-label={`${dashboard.activeStaysCount} active ${dashboard.activeStaysCount === 1 ? 'stay' : 'stays'} in house`}
                        className="relative inline-flex h-2.5 w-2.5 items-center justify-center rounded-full"
                      >
                        <span className="animate-soft-pulse absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#0F3D2E] tabular-nums">
                    {dashboard.occupancyRatePct}%
                  </p>
                  <p className="mt-1 text-xs text-[#52615A] tabular-nums">
                    {dashboard.activeStaysCount} of {dashboard.totalUnitsCount} units occupied
                  </p>

                  <div
                    role="tooltip"
                    className="pointer-events-none invisible absolute left-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] origin-top-left scale-95 rounded-xl border border-white/15 bg-[#0F3D2E] p-3.5 text-xs text-white opacity-0 shadow-xl transition-all duration-150 group-hover/occ:visible group-hover/occ:scale-100 group-hover/occ:opacity-100 group-focus-within/occ:visible group-focus-within/occ:scale-100 group-focus-within/occ:opacity-100"
                  >
                    <div className="flex items-center justify-between border-b border-white/15 pb-2">
                      <span className="font-semibold text-[#E5C773]">Room Breakdown</span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {dashboard.occupancyRatePct}% occupied
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-[#E5C773] transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, dashboard.occupancyRatePct))}%` }}
                      />
                    </div>
                    <ul className="mt-2.5 space-y-2">
                      {units
                        .filter((u) => u.isActive)
                        .map((unit) => {
                          const activeStay = bookings.find(
                            (b) =>
                              b.unitId === unit.id &&
                              (b.status === 'confirmed' || b.status === 'checked_in') &&
                              b.checkIn <= dashboard.todayDate &&
                              b.checkOut > dashboard.todayDate,
                          );
                          return (
                            <li key={unit.id} className="flex items-start justify-between gap-2 text-[11px]">
                              <div className="flex min-w-0 items-start gap-2">
                                <span
                                  className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                                    activeStay ? 'bg-emerald-400' : 'bg-white/35'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-white">{unit.name}</p>
                                  <p className="truncate text-white/75">
                                    {activeStay
                                      ? `${activeStay.guestName} · out ${formatShortDate(activeStay.checkOut)}`
                                      : `Available · ${formatKes(unit.baseRateKes)}/night`}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  activeStay
                                    ? 'bg-emerald-500/20 text-emerald-200'
                                    : 'bg-white/10 text-white/80'
                                }`}
                              >
                                {activeStay ? (activeStay.status === 'checked_in' ? 'In house' : 'Booked') : 'Free'}
                              </span>
                            </li>
                          );
                        })}
                      {units.filter((u) => u.isActive).length === 0 && (
                        <li className="text-[11px] text-white/75">No active units configured.</li>
                      )}
                    </ul>
                  </div>
                </div>
                <div className="rounded-xl border border-[#DDE3DF] bg-white p-5">
                  <p className="text-xs text-[#52615A]">Monthly Income (Verified)</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#0F3D2E] tabular-nums">
                    {formatKes(dashboard.monthlyIncomeKes)}
                  </p>
                  <p className="mt-1 text-xs text-[#52615A] tabular-nums">
                    Unpaid active: {formatKes(dashboard.pendingBalanceKes)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#DDE3DF] bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-[#52615A]">Check-ins / Check-outs</p>
                    {dashboard.checkInsToday.length > 0 && (
                      <div className="group/tip relative inline-flex">
                        <button
                          type="button"
                          aria-label={`${dashboard.checkInsToday.length} ${dashboard.checkInsToday.length === 1 ? 'check-in' : 'check-ins'} active today`}
                          className="relative inline-flex h-2.5 w-2.5 cursor-default items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F3D2E]/40"
                        >
                          <span className="animate-soft-pulse absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
                        </button>
                        <div
                          role="tooltip"
                          className="pointer-events-none invisible absolute right-0 top-full z-20 mt-2 w-56 origin-top-right scale-95 rounded-lg border border-[#DDE3DF] bg-[#0F3D2E] px-3 py-2 text-[11px] leading-snug text-white opacity-0 shadow-lg transition-all duration-150 group-hover/tip:visible group-hover/tip:scale-100 group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:scale-100 group-focus-within/tip:opacity-100"
                        >
                          <p className="font-semibold text-[#E5C773]">
                            {dashboard.checkInsToday.length} {dashboard.checkInsToday.length === 1 ? 'Arrival' : 'Arrivals'} Today
                          </p>
                          <p className="mt-0.5 text-white/90">
                            {dashboard.checkInsToday.filter((b) => b.status === 'checked_in').length} checked in ·{' '}
                            {dashboard.checkInsToday.filter((b) => b.status !== 'checked_in').length} awaiting arrival
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#0F3D2E] tabular-nums">
                    {dashboard.checkInsToday.length} / {dashboard.checkOutsToday.length}
                  </p>
                  <p className="mt-1 text-xs text-[#52615A]">Arrivals & departures today</p>
                </div>
                <div className="rounded-xl border border-[#DDE3DF] bg-white p-5">
                  <p className="text-xs text-[#52615A]">Attention Needed</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#8D6B1D] tabular-nums">
                    {dashboard.pendingCancellationsCount + pendingReviewsCount}
                  </p>
                  <p className="mt-1 text-xs text-[#52615A] tabular-nums">
                    {dashboard.pendingCancellationsCount} cancel ·{' '}
                    <button
                      type="button"
                      onClick={() => handleSelectTab('reviews')}
                      className="font-medium text-[#0F3D2E] underline-offset-2 hover:underline"
                    >
                      {pendingReviewsCount} {pendingReviewsCount === 1 ? 'review' : 'reviews'}
                    </button>
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-[#DDE3DF] bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#0F3D2E]">Today’s Check-ins</h3>
                    {dashboard.checkInsToday.length > 0 && (
                      <div className="group/tip relative inline-flex items-center gap-1.5">
                        <span className="inline-flex cursor-default items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">
                          <span className="relative inline-flex h-2 w-2 items-center justify-center">
                            <span className="animate-soft-pulse absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-600" />
                          </span>
                          <span className="tabular-nums">{dashboard.checkInsToday.length} active</span>
                        </span>
                        <div
                          role="tooltip"
                          className="pointer-events-none invisible absolute right-0 top-full z-20 mt-2 w-56 origin-top-right scale-95 rounded-lg border border-[#DDE3DF] bg-[#0F3D2E] px-3 py-2 text-[11px] leading-snug text-white opacity-0 shadow-lg transition-all duration-150 group-hover/tip:visible group-hover/tip:scale-100 group-hover/tip:opacity-100"
                        >
                          <p className="font-semibold text-[#E5C773]">Live Check-in Status</p>
                          <p className="mt-0.5 text-white/90">
                            Green dot indicates checked-in guests. Gold dot indicates confirmed arrivals awaiting check-in.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                  {dashboard.checkInsToday.length === 0 ? (
                    <p className="mt-3 text-xs text-[#52615A]">No guest arrivals scheduled today.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-[#DDE3DF]">
                      {dashboard.checkInsToday.map((b) => {
                        const isCheckedIn = b.status === 'checked_in';
                        return (
                          <div
                            key={b.id}
                            className="flex items-center justify-between gap-2 py-2.5 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div className="group/tip relative inline-flex shrink-0">
                                <button
                                  type="button"
                                  aria-label={
                                    isCheckedIn
                                      ? `${b.guestName} is checked in`
                                      : `${b.guestName} expected at ${formatTime12h(b.customCheckInTime)}`
                                  }
                                  className="relative inline-flex h-4 w-4 cursor-default items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F3D2E]/40"
                                >
                                  <span
                                    className={`animate-soft-pulse absolute inline-flex h-2.5 w-2.5 rounded-full ${
                                      isCheckedIn ? 'bg-emerald-500' : 'bg-[#C69C3A]'
                                    }`}
                                  />
                                  <span
                                    className={`relative inline-flex h-2 w-2 rounded-full ${
                                      isCheckedIn ? 'bg-emerald-600' : 'bg-[#AE8629]'
                                    }`}
                                  />
                                </button>
                                <div
                                  role="tooltip"
                                  className="pointer-events-none invisible absolute bottom-full left-0 z-20 mb-2 w-60 origin-bottom-left scale-95 rounded-lg border border-white/15 bg-[#0F3D2E] p-3 text-[11px] leading-snug text-white opacity-0 shadow-xl transition-all duration-150 group-hover/tip:visible group-hover/tip:scale-100 group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:scale-100 group-focus-within/tip:opacity-100"
                                >
                                  <p className="font-semibold text-[#E5C773]">
                                    {isCheckedIn ? 'Checked In' : 'Expected Arrival'}
                                  </p>
                                  <p className="mt-1 font-medium text-white">
                                    {b.guestName} · {b.unitName}
                                  </p>
                                  <p className="mt-0.5 text-white/80 tabular-nums">
                                    {formatTime12h(b.customCheckInTime)} · {b.nights}{' '}
                                    {b.nights === 1 ? 'night' : 'nights'} (out {formatShortDate(b.checkOut)})
                                  </p>
                                  <p className="mt-0.5 text-white/80 tabular-nums">
                                    {b.guestCount} {b.guestCount === 1 ? 'guest' : 'guests'} ·{' '}
                                    {formatPhoneDisplay(b.guestPhone)}
                                  </p>
                                  <p className="mt-1 border-t border-white/15 pt-1 text-white/90 tabular-nums">
                                    {b.paymentStatus === 'paid'
                                      ? `Paid (${formatKes(b.totalAmountKes)})`
                                      : `Balance on arrival: ${formatKes(b.totalAmountKes)}`}
                                  </p>
                                </div>
                              </div>
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-[#18241E]">
                                  {b.guestName}
                                </div>
                                <div className="truncate text-[#52615A]">
                                  {b.unitName} · {b.reference}
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 text-right font-mono font-medium text-[#0F3D2E] tabular-nums">
                              {formatTime12h(b.customCheckInTime)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[#DDE3DF] bg-white p-5">
                  <h3 className="text-sm font-semibold text-[#0F3D2E]">Today’s Check-outs</h3>
                  {dashboard.checkOutsToday.length === 0 ? (
                    <p className="mt-3 text-xs text-[#52615A]">No check-outs scheduled today.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-[#DDE3DF]">
                      {dashboard.checkOutsToday.map((b) => (
                        <div key={b.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                          <div>
                            <div className="font-semibold text-[#18241E]">{b.guestName}</div>
                            <div className="text-[#52615A]">
                              {b.unitName} · {b.reference}
                            </div>
                          </div>
                          <div className="text-right font-mono font-medium text-[#8D6B1D] tabular-nums">
                            {formatTime12h(b.customCheckOutTime)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'bookings' && settings && (
            <AdminBookings
              bookings={bookings}
              units={units}
              settings={settings}
              onRefresh={loadAllAdminData}
              onOpenReceipt={onOpenReceipt}
            />
          )}

          {tab === 'calendar' && <AdminCalendar onRefreshDashboard={loadAllAdminData} />}

          {tab === 'units' && (
            <AdminUnits units={units} role={staff.role} onRefresh={loadAllAdminData} />
          )}

          {tab === 'reviews' && (
            <AdminReviews
              reviews={reviews}
              onReviewsChange={setReviews}
              onRefresh={loadAllAdminData}
            />
          )}

          {tab === 'records' && <AdminRecords />}

          {tab === 'audit' && <AdminAuditLog />}

          {tab === 'settings' && settings && (
            <AdminSettings
              settings={settings}
              role={staff.role}
              integrations={{
                smsConfigured: dashboard?.smsConfigured ?? false,
                emailConfigured: dashboard?.emailConfigured ?? false,
                mpesaConfigured: dashboard?.mpesaConfigured ?? false,
                mpesaEnv: dashboard?.mpesaEnv ?? 'sandbox',
              }}
              onRefresh={loadAllAdminData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
