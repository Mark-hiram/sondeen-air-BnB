import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  X,
} from 'lucide-react';
import type {
  BookingRecord,
  DashboardSummary,
  PropertySettings,
  StaffRole,
  Unit,
} from '../types';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase';
import { formatKes, formatTime12h } from '../lib/format';
import { AdminBookings } from './admin/AdminBookings';
import { AdminCalendar } from './admin/AdminCalendar';
import { AdminUnits } from './admin/AdminUnits';
import { AdminRecords } from './admin/AdminRecords';
import { AdminSettings } from './admin/AdminSettings';

type AdminTab = 'dashboard' | 'bookings' | 'calendar' | 'units' | 'records' | 'settings';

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
  const [settings, setSettings] = useState<PropertySettings | null>(null);
  const [loadingData, setLoadingData] = useState(false);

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

      const [dashRes, bkRes, unRes, setRes] = await Promise.all([
        authFetch('/api/admin/dashboard'),
        authFetch('/api/admin/bookings'),
        authFetch('/api/admin/units'),
        authFetch('/api/admin/settings'),
      ]);

      const [dashJson, bkJson, unJson, setJson] = await Promise.all([
        dashRes.json(),
        bkRes.json(),
        unRes.json(),
        setRes.json(),
      ]);

      setDashboard(dashJson as DashboardSummary);
      setBookings(bkJson.bookings ?? []);
      setUnits(unJson.units ?? []);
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

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'bookings', label: 'Bookings', icon: ClipboardList },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    { id: 'units', label: 'Units & Rates', icon: Building2 },
    { id: 'records', label: 'Payments & Guests', icon: Receipt },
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
            Sondeep Air BnB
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
            <div className="font-display text-xl font-bold text-white">Sondeep Air BnB</div>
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
                  onClick={() => setTab(item.id)}
                  className={`flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#C69C3A] text-[#0A291F]'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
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
                      setTab(item.id);
                      setMobileMenu(false);
                    }}
                    className={`flex min-h-[42px] items-center gap-2 rounded-lg px-3 text-xs font-medium ${
                      tab === item.id ? 'bg-[#C69C3A] text-[#0A291F]' : 'text-white/85 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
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
                  Today at Sondeep Air BnB
                </h2>
                <p className="text-xs text-[#52615A] tabular-nums">{dashboard.todayDate}</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-[#DDE3DF] bg-white p-5">
                  <p className="text-xs text-[#52615A]">Occupancy Today</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#0F3D2E] tabular-nums">
                    {dashboard.occupancyRatePct}%
                  </p>
                  <p className="mt-1 text-xs text-[#52615A] tabular-nums">
                    {dashboard.activeStaysCount} of {dashboard.totalUnitsCount} units occupied
                  </p>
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
                  <p className="text-xs text-[#52615A]">Check-ins / Check-outs</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#0F3D2E] tabular-nums">
                    {dashboard.checkInsToday.length} / {dashboard.checkOutsToday.length}
                  </p>
                  <p className="mt-1 text-xs text-[#52615A]">Arrivals & departures today</p>
                </div>
                <div className="rounded-xl border border-[#DDE3DF] bg-white p-5">
                  <p className="text-xs text-[#52615A]">Attention Needed</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#8D6B1D] tabular-nums">
                    {dashboard.pendingCancellationsCount}
                  </p>
                  <p className="mt-1 text-xs text-[#52615A] tabular-nums">
                    Cancellation requests awaiting review
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-[#DDE3DF] bg-white p-5">
                  <h3 className="text-sm font-semibold text-[#0F3D2E]">Today’s Check-ins</h3>
                  {dashboard.checkInsToday.length === 0 ? (
                    <p className="mt-3 text-xs text-[#52615A]">No guest arrivals scheduled today.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-[#DDE3DF]">
                      {dashboard.checkInsToday.map((b) => (
                        <div key={b.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                          <div>
                            <div className="font-semibold text-[#18241E]">{b.guestName}</div>
                            <div className="text-[#52615A]">
                              {b.unitName} · {b.reference}
                            </div>
                          </div>
                          <div className="text-right font-mono font-medium text-[#0F3D2E] tabular-nums">
                            {formatTime12h(b.customCheckInTime)}
                          </div>
                        </div>
                      ))}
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

          {tab === 'records' && <AdminRecords />}

          {tab === 'settings' && settings && (
            <AdminSettings
              settings={settings}
              role={staff.role}
              integrations={{
                smsConfigured: dashboard?.smsConfigured ?? false,
                emailConfigured: dashboard?.emailConfigured ?? false,
              }}
              onRefresh={loadAllAdminData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
