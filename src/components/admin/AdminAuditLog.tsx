import { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  History,
  RefreshCw,
  Search,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import type { AuditLogCategory, StaffAuditLogItem } from '../../types';

interface AuditCounts {
  total: number;
  checkIns: number;
  approvals: number;
  settingsChanges: number;
}

const CATEGORY_TABS: Array<{ id: 'all' | AuditLogCategory; label: string }> = [
  { id: 'all', label: 'All Events' },
  { id: 'check_in', label: 'Check-ins' },
  { id: 'booking', label: 'Bookings' },
  { id: 'payment', label: 'Payments' },
  { id: 'settings', label: 'Settings' },
  { id: 'review', label: 'Reviews' },
  { id: 'staff', label: 'Staff' },
];

const CATEGORY_STYLES: Record<AuditLogCategory, string> = {
  check_in: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
  booking: 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]',
  payment: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  settings: 'bg-[#F3E8FF] text-[#6B21A8] border-[#E9D5FF]',
  review: 'bg-[#E0F2FE] text-[#075985] border-[#BAE6FD]',
  staff: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
};

const ACTION_LABELS: Record<string, string> = {
  check_in_verified: 'Check-in Verified',
  check_out_verified: 'Check-out Verified',
  booking_approved: 'Booking Approved',
  booking_created: 'Walk-in Created',
  booking_cancelled: 'Booking Cancelled',
  booking_updated: 'Booking Updated',
  payment_recorded: 'Payment Recorded',
  settings_updated: 'Settings Changed',
  review_approved: 'Review Approved',
  review_hidden: 'Review Hidden',
  review_deleted: 'Review Deleted',
  reviews_bulk_approved: 'Bulk Approved',
  reviews_bulk_hidden: 'Bulk Hidden',
  staff_invited: 'Staff Invited',
  staff_updated: 'Staff Updated',
  staff_removed: 'Staff Removed',
};

function formatAuditTimestamp(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: iso, time: '' };
  const date = new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
  const time = new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return { date, time: `${time} EAT` };
}

function formatDetailValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function formatFieldLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

function sanitizeCsvField(raw: string): string {
  const trimmed = raw.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function AdminAuditLog() {
  const [logs, setLogs] = useState<StaffAuditLogItem[]>([]);
  const [counts, setCounts] = useState<AuditCounts>({
    total: 0,
    checkIns: 0,
    approvals: 0,
    settingsChanges: 0,
  });
  const [category, setCategory] = useState<'all' | AuditLogCategory>('all');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('limit', '200');
      if (category !== 'all') params.set('category', category);
      if (query) params.set('q', query);

      const res = await authFetch(`/api/admin/audit-logs?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to load audit log.');
      }
      setLogs(Array.isArray(data.logs) ? (data.logs as StaffAuditLogItem[]) : []);
      if (data.counts) {
        setCounts({
          total: Number(data.counts.total ?? 0),
          checkIns: Number(data.counts.checkIns ?? 0),
          approvals: Number(data.counts.approvals ?? 0),
          settingsChanges: Number(data.counts.settingsChanges ?? 0),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit log.');
    } finally {
      setLoading(false);
    }
  }, [category, query]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleExportCsv = () => {
    const header = [
      'Timestamp (EAT)',
      'Actor Name',
      'Actor Email',
      'Role',
      'Category',
      'Action',
      'Target',
      'Summary',
      'Details',
    ];
    const rows = logs.map((log) => {
      const ts = formatAuditTimestamp(log.createdAt);
      return [
        `${ts.date} ${ts.time}`,
        log.actorName,
        log.actorEmail,
        log.actorRole,
        log.category,
        ACTION_LABELS[log.action] ?? log.action,
        log.targetId ? `${log.targetType}:${log.targetId}` : log.targetType,
        log.summary,
        log.details ? JSON.stringify(log.details) : '',
      ]
        .map((cell) => sanitizeCsvField(String(cell)))
        .join(',');
    });
    const csv = [header.map(sanitizeCsvField).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const today = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sondip-audit-log-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0F3D2E]">Staff Audit Log</h2>
          <p className="mt-1 text-sm text-[#52615A]">
            Chronological record of check-in verifications, booking approvals, payments, reviews, and settings changes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DDE3DF] bg-white px-3 text-xs font-medium text-[#18241E] transition-colors hover:bg-[#F4F7F5] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#164E3B] disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#DDE3DF] bg-white p-4">
          <div className="text-xs font-medium text-[#52615A]">Total Events</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#0F3D2E] tabular-nums">
            {counts.total}
          </div>
        </div>
        <div className="rounded-xl border border-[#DDE3DF] bg-white p-4">
          <div className="text-xs font-medium text-[#52615A]">Check-in / Out Verifications</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#166534] tabular-nums">
            {counts.checkIns}
          </div>
        </div>
        <div className="rounded-xl border border-[#DDE3DF] bg-white p-4">
          <div className="text-xs font-medium text-[#52615A]">Booking Approvals</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#3730A3] tabular-nums">
            {counts.approvals}
          </div>
        </div>
        <div className="rounded-xl border border-[#DDE3DF] bg-white p-4">
          <div className="text-xs font-medium text-[#52615A]">Settings Changes</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#6B21A8] tabular-nums">
            {counts.settingsChanges}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-xl border border-[#DDE3DF] bg-white p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_TABS.map((item) => {
              const active = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#0F3D2E] bg-[#0F3D2E] text-white'
                      : 'border-[#DDE3DF] bg-[#F7F8F6] text-[#52615A] hover:border-[#0F3D2E]/40 hover:text-[#0F3D2E]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#52615A]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search staff, ref, or action..."
              className="min-h-[38px] w-full rounded-lg border border-[#DDE3DF] bg-[#F7F8F6] pl-8 pr-3 text-xs text-[#18241E] outline-none placeholder:text-[#52615A]/70 focus:border-[#0F3D2E] focus:bg-white"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2] p-4 text-xs font-medium text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Event list */}
      <div className="overflow-hidden rounded-xl border border-[#DDE3DF] bg-white">
        {loading && logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#52615A]">Loading audit events...</div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center">
            <History className="mx-auto h-8 w-8 text-[#52615A]/50" />
            <p className="mt-2 text-sm font-medium text-[#18241E]">No audit events recorded yet</p>
            <p className="mt-1 text-xs text-[#52615A]">
              {query || category !== 'all'
                ? 'Try clearing the search or choosing another category.'
                : 'Future check-in verifications, booking approvals, payments, and settings updates will appear here.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#DDE3DF]">
            <div className="hidden grid-cols-[165px_190px_155px_1fr_32px] gap-4 bg-[#F7F8F6] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#52615A] md:grid">
              <div>When (EAT)</div>
              <div>Staff Member</div>
              <div>Action</div>
              <div>Summary</div>
              <div />
            </div>

            {logs.map((log) => {
              const ts = formatAuditTimestamp(log.createdAt);
              const isExpanded = expandedId === log.id;
              const hasDetails = log.details && Object.keys(log.details).length > 0;
              const rawChanges =
                log.details && typeof log.details['changes'] === 'object' && log.details['changes'] !== null
                  ? (log.details['changes'] as Record<string, { from: unknown; to: unknown }>)
                  : null;
              const extraEntries = log.details
                ? Object.entries(log.details).filter(([k]) => k !== 'changes')
                : [];

              return (
                <div key={log.id} className="transition-colors hover:bg-[#F7F8F6]/60">
                  <button
                    type="button"
                    onClick={() => hasDetails && setExpandedId(isExpanded ? null : log.id)}
                    className={`grid w-full grid-cols-1 gap-2 px-4 py-3.5 text-left md:grid-cols-[165px_190px_155px_1fr_32px] md:items-center md:gap-4 ${
                      hasDetails ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <div className="font-mono text-xs tabular-nums">
                      <div className="font-medium text-[#18241E]">{ts.date}</div>
                      <div className="text-[11px] text-[#52615A]">{ts.time}</div>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-[#18241E]">
                          {log.actorName}
                        </span>
                        <span className="shrink-0 rounded border border-[#DDE3DF] bg-[#F7F8F6] px-1.5 py-0.5 text-[10px] font-medium capitalize text-[#52615A]">
                          {log.actorRole}
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-[#52615A]">{log.actorEmail}</div>
                    </div>

                    <div>
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          CATEGORY_STYLES[log.category] ?? 'border-[#DDE3DF] bg-[#F7F8F6] text-[#18241E]'
                        }`}
                      >
                        {ACTION_LABELS[log.action] ?? formatFieldLabel(log.action)}
                      </span>
                    </div>

                    <div className="min-w-0 text-xs text-[#18241E]">
                      <div className="font-medium leading-snug">{log.summary}</div>
                      {log.targetId && (
                        <div className="mt-0.5 font-mono text-[11px] text-[#52615A] tabular-nums">
                          {formatFieldLabel(log.targetType)}: {log.targetId}
                        </div>
                      )}
                    </div>

                    <div className="hidden justify-end md:flex">
                      {hasDetails &&
                        (isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-[#52615A]" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[#52615A]" />
                        ))}
                    </div>
                  </button>

                  {isExpanded && hasDetails && (
                    <div className="border-t border-[#DDE3DF]/70 bg-[#F7F8F6] px-4 py-3">
                      {extraEntries.length > 0 && (
                        <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
                          {extraEntries.map(([key, val]) => (
                            <div key={key}>
                              <span className="text-[#52615A]">{formatFieldLabel(key)}: </span>
                              <span className="font-mono font-medium text-[#18241E]">
                                {formatDetailValue(val)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {rawChanges && Object.keys(rawChanges).length > 0 && (
                        <div className={extraEntries.length > 0 ? 'mt-3 space-y-1.5' : 'space-y-1.5'}>
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#52615A]">
                            Changed Fields
                          </div>
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {Object.entries(rawChanges).map(([field, diff]) => (
                              <div
                                key={field}
                                className="rounded-lg border border-[#DDE3DF] bg-white px-3 py-2 text-xs"
                              >
                                <div className="font-semibold text-[#0F3D2E]">
                                  {formatFieldLabel(field)}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                                  <span className="rounded bg-[#FEE2E2]/70 px-1.5 py-0.5 text-[#991B1B] line-through">
                                    {formatDetailValue(diff?.from)}
                                  </span>
                                  <span className="text-[#52615A]">→</span>
                                  <span className="rounded bg-[#DCFCE7] px-1.5 py-0.5 text-[#166534]">
                                    {formatDetailValue(diff?.to)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
