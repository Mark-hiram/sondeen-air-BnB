import { useEffect, useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import type { PropertySettings, StaffRole, StaffUser } from '../../types';
import { authFetch } from '../../lib/firebase';

interface AdminSettingsProps {
  settings: PropertySettings;
  role: StaffRole;
  integrations: {
    smsConfigured: boolean;
    emailConfigured: boolean;
    mpesaConfigured?: boolean;
    mpesaEnv?: 'sandbox' | 'production';
  };
  onRefresh: () => Promise<void>;
}

export function AdminSettings({ settings, role, integrations, onRefresh }: AdminSettingsProps) {
  const isOwner = role === 'owner';
  const [form, setForm] = useState(settings);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<StaffRole>('caretaker');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const loadStaff = async () => {
    if (!isOwner) return;
    const res = await authFetch('/api/admin/staff');
    if (res.ok) {
      const data = (await res.json()) as { staff: StaffUser[] };
      setStaff(data.staff ?? []);
    }
  };

  useEffect(() => {
    void loadStaff();
  }, [isOwner]);

  const flash = (msg: string) => {
    setNotice(msg);
    setError('');
    window.setTimeout(() => setNotice(''), 3500);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          propertyName: form.propertyName,
          tagline: form.tagline,
          locationLabel: form.locationLabel,
          primaryPhone: form.primaryPhone,
          secondaryPhone: form.secondaryPhone,
          defaultCheckInTime: form.defaultCheckInTime,
          defaultCheckOutTime: form.defaultCheckOutTime,
          freeCancellationHours: Number(form.freeCancellationHours),
          mapLat: Number(form.mapLat),
          mapLng: Number(form.mapLng),
          directionsNote: form.directionsNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update settings.');
      flash('Property settings saved.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await authFetch('/api/admin/staff', {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail.trim(),
          displayName: inviteName.trim(),
          role: inviteRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not invite staff.');
      setInviteEmail('');
      setInviteName('');
      flash('Staff member invited.');
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite staff.');
    }
  };

  const handleRoleToggle = async (m: StaffUser) => {
    const nextRole: StaffRole = m.role === 'owner' ? 'caretaker' : 'owner';
    const res = await authFetch(`/api/admin/staff/${m.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: nextRole }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not change role.');
      return;
    }
    await loadStaff();
  };

  const handleDeleteStaff = async (m: StaffUser) => {
    const res = await authFetch(`/api/admin/staff/${m.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not remove staff member.');
      return;
    }
    await loadStaff();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#0F3D2E]">
          Property Settings & Staff
        </h2>
        <p className="text-xs text-[#52615A]">
          Manage default check-in/out times, cancellation policy window, contact numbers, and owner/caretaker access.
        </p>
      </div>

      {notice && <div className="rounded-lg bg-[#E8F0EC] px-4 py-2.5 text-xs text-[#0F3D2E]">{notice}</div>}
      {error && <div className="rounded-lg bg-[#FEE2E2] px-4 py-2.5 text-xs text-[#991B1B]">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSaveSettings}
          className="rounded-xl border border-[#DDE3DF] bg-white p-6 lg:col-span-7"
        >
          <h3 className="text-sm font-semibold text-[#0F3D2E]">Default Policies & Contacts</h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Property Name</label>
              <input
                disabled={!isOwner}
                value={form.propertyName}
                onChange={(e) => setForm({ ...form, propertyName: e.target.value })}
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm disabled:bg-[#F7F8F6]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Free Cancellation (Hours)</label>
              <input
                type="number"
                disabled={!isOwner}
                min={0}
                max={336}
                value={form.freeCancellationHours}
                onChange={(e) =>
                  setForm({ ...form, freeCancellationHours: Number(e.target.value) })
                }
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums disabled:bg-[#F7F8F6]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Default Check-in Time</label>
              <input
                type="time"
                disabled={!isOwner}
                value={form.defaultCheckInTime}
                onChange={(e) => setForm({ ...form, defaultCheckInTime: e.target.value })}
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums disabled:bg-[#F7F8F6]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Default Check-out Time</label>
              <input
                type="time"
                disabled={!isOwner}
                value={form.defaultCheckOutTime}
                onChange={(e) => setForm({ ...form, defaultCheckOutTime: e.target.value })}
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums disabled:bg-[#F7F8F6]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Primary Phone / WhatsApp</label>
              <input
                disabled={!isOwner}
                value={form.primaryPhone}
                onChange={(e) => setForm({ ...form, primaryPhone: e.target.value })}
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums disabled:bg-[#F7F8F6]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Secondary Phone / WhatsApp</label>
              <input
                disabled={!isOwner}
                value={form.secondaryPhone}
                onChange={(e) => setForm({ ...form, secondaryPhone: e.target.value })}
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums disabled:bg-[#F7F8F6]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Map Latitude</label>
              <input
                type="number"
                step="0.0001"
                disabled={!isOwner}
                value={form.mapLat}
                onChange={(e) => setForm({ ...form, mapLat: Number(e.target.value) })}
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 font-mono text-xs tabular-nums disabled:bg-[#F7F8F6]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Map Longitude</label>
              <input
                type="number"
                step="0.0001"
                disabled={!isOwner}
                value={form.mapLng}
                onChange={(e) => setForm({ ...form, mapLng: Number(e.target.value) })}
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 font-mono text-xs tabular-nums disabled:bg-[#F7F8F6]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Directions Note</label>
              <textarea
                rows={2}
                disabled={!isOwner}
                value={form.directionsNote}
                onChange={(e) => setForm({ ...form, directionsNote: e.target.value })}
                className="w-full rounded-lg border border-[#DDE3DF] p-2.5 text-sm disabled:bg-[#F7F8F6]"
              />
            </div>
          </div>
          {isOwner && (
            <button
              type="submit"
              disabled={saving}
              className="mt-4 h-10 rounded-lg bg-[#0F3D2E] px-5 text-xs font-semibold text-white hover:bg-[#164E3B] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          )}
        </form>

        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-[#DDE3DF] bg-white p-6">
            <h3 className="text-sm font-semibold text-[#0F3D2E]">External Connections</h3>
            <p className="mt-1 text-xs text-[#52615A]">
              Configure keys as server environment variables when ready to go live.
            </p>
            <div className="mt-4 divide-y divide-[#DDE3DF] text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span>SMS (Africa’s Talking)</span>
                <span
                  className={
                    integrations.smsConfigured ? 'font-semibold text-[#0F3D2E]' : 'text-[#8D6B1D]'
                  }
                >
                  {integrations.smsConfigured ? 'Connected' : 'Awaiting env keys'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span>Email (SMTP)</span>
                <span
                  className={
                    integrations.emailConfigured
                      ? 'font-semibold text-[#0F3D2E]'
                      : 'text-[#8D6B1D]'
                  }
                >
                  {integrations.emailConfigured ? 'Connected' : 'Awaiting env keys'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span>M-Pesa Daraja ({integrations.mpesaEnv ?? 'sandbox'})</span>
                <span
                  className={
                    integrations.mpesaConfigured
                      ? 'font-semibold text-[#0F3D2E]'
                      : 'text-[#8D6B1D]'
                  }
                >
                  {integrations.mpesaConfigured ? 'Connected' : 'Awaiting env keys'}
                </span>
              </div>
            </div>
          </div>

          {isOwner && (
            <div className="rounded-xl border border-[#DDE3DF] bg-white p-6">
              <h3 className="text-sm font-semibold text-[#0F3D2E]">Staff Accounts</h3>
              <form onSubmit={handleInviteStaff} className="mt-3 space-y-2.5">
                <input
                  required
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Google email address"
                  className="h-9 w-full rounded-lg border border-[#DDE3DF] px-3 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Display name"
                    className="h-9 flex-1 rounded-lg border border-[#DDE3DF] px-3 text-xs"
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as StaffRole)}
                    className="h-9 rounded-lg border border-[#DDE3DF] bg-white px-2 text-xs"
                  >
                    <option value="caretaker">Caretaker</option>
                    <option value="owner">Owner</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F3D2E] text-xs font-semibold text-white hover:bg-[#164E3B]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Invite Staff</span>
                </button>
              </form>

              <div className="mt-4 divide-y divide-[#DDE3DF] text-xs">
                {staff.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#18241E]">{m.displayName}</div>
                      <div className="truncate text-[11px] text-[#52615A]">{m.email}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleRoleToggle(m)}
                        className="rounded border border-[#DDE3DF] px-2 py-1 text-[11px] font-medium capitalize text-[#0F3D2E] hover:bg-[#F4F7F5]"
                      >
                        {m.role}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteStaff(m)}
                        className="rounded p-1 text-[#991B1B] hover:bg-[#FEE2E2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
