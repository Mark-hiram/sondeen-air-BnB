import { useEffect, useState } from 'react';
import { ImagePlus, Plus, Star, Trash2, X } from 'lucide-react';
import type { SeasonalRate, StaffRole, Unit } from '../../types';
import { authFetch } from '../../lib/firebase';
import { addDaysIso, formatKes, formatShortDate, getTodayIsoLocal } from '../../lib/format';
import { SafeImage } from '../SafeImage';

interface AdminUnitsProps {
  units: Unit[];
  role: StaffRole;
  onRefresh: () => Promise<void>;
}

export function AdminUnits({ units, role, onRefresh }: AdminUnitsProps) {
  const isOwner = role === 'owner';
  const [rates, setRates] = useState<SeasonalRate[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Unit form modal
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [showNewUnit, setShowNewUnit] = useState(false);
  const [formName, setFormName] = useState('');
  const [formSummary, setFormSummary] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formMaxGuests, setFormMaxGuests] = useState(2);
  const [formBedrooms, setFormBedrooms] = useState(1);
  const [formBathrooms, setFormBathrooms] = useState(1);
  const [formBaseRate, setFormBaseRate] = useState(2000);
  const [formWeekendRate, setFormWeekendRate] = useState(2000);
  const [formAmenities, setFormAmenities] = useState('High-speed Wi-Fi, Hot shower, Secure parking');
  const [formActive, setFormActive] = useState(true);

  // Holiday rate form
  const today = getTodayIsoLocal();
  const [srUnitId, setSrUnitId] = useState<string>('all');
  const [srLabel, setSrLabel] = useState('');
  const [srStart, setSrStart] = useState(today);
  const [srEnd, setSrEnd] = useState(addDaysIso(today, 3));
  const [srRate, setSrRate] = useState(3500);

  const loadSeasonalRates = async () => {
    const res = await authFetch('/api/admin/seasonal-rates');
    if (res.ok) {
      const data = (await res.json()) as { seasonalRates: SeasonalRate[] };
      setRates(data.seasonalRates ?? []);
    }
  };

  useEffect(() => {
    void loadSeasonalRates();
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    setError('');
    window.setTimeout(() => setNotice(''), 3500);
  };

  const openUnitEditor = (u: Unit | null) => {
    setEditingUnit(u);
    if (u) {
      setShowNewUnit(false);
      setFormName(u.name);
      setFormSummary(u.summary);
      setFormDesc(u.description);
      setFormMaxGuests(u.maxGuests);
      setFormBedrooms(u.bedrooms);
      setFormBathrooms(u.bathrooms);
      setFormBaseRate(u.baseRateKes);
      setFormWeekendRate(u.weekendRateKes);
      setFormAmenities(u.amenities.join(', '));
      setFormActive(u.isActive);
    } else {
      setShowNewUnit(true);
      setFormName('');
      setFormSummary('');
      setFormDesc('');
      setFormMaxGuests(2);
      setFormBedrooms(1);
      setFormBathrooms(1);
      setFormBaseRate(2500);
      setFormWeekendRate(2500);
      setFormAmenities('High-speed Wi-Fi, Hot shower, Secure parking');
      setFormActive(true);
    }
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const payload = {
      name: formName.trim(),
      summary: formSummary.trim(),
      description: formDesc.trim(),
      maxGuests: formMaxGuests,
      bedrooms: formBedrooms,
      bathrooms: formBathrooms,
      baseRateKes: formBaseRate,
      weekendRateKes: formWeekendRate,
      amenities: formAmenities
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      isActive: formActive,
    };

    try {
      const res = editingUnit
        ? await authFetch(`/api/admin/units/${editingUnit.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await authFetch('/api/admin/units', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save unit.');
      setEditingUnit(null);
      setShowNewUnit(false);
      flash(editingUnit ? 'Unit updated.' : 'New unit created.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save unit.');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = (unitId: number, file: File | undefined) => {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError('Image must be smaller than 3 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        const res = await authFetch(`/api/admin/units/${unitId}/photos`, {
          method: 'POST',
          body: JSON.stringify({ dataUrl, caption: file.name.replace(/\.[^.]+$/, ''), isCover: false }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Upload failed.');
        flash('Photo uploaded.');
        await onRefresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Photo upload failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSetCover = async (photoId: number) => {
    const res = await authFetch(`/api/admin/photos/${photoId}/cover`, { method: 'PATCH' });
    if (res.ok) {
      flash('Cover photo updated.');
      await onRefresh();
    }
  };

  const handleDeletePhoto = async (photoId: number) => {
    const res = await authFetch(`/api/admin/photos/${photoId}`, { method: 'DELETE' });
    if (res.ok) {
      flash('Photo removed.');
      await onRefresh();
    }
  };

  const handleAddSeasonalRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await authFetch('/api/admin/seasonal-rates', {
        method: 'POST',
        body: JSON.stringify({
          unitId: srUnitId === 'all' ? null : Number(srUnitId),
          label: srLabel.trim(),
          startDate: srStart,
          endDate: srEnd,
          nightlyRateKes: srRate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add seasonal price.');
      setSrLabel('');
      flash('Holiday / seasonal price saved.');
      await loadSeasonalRates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save seasonal price.');
    }
  };

  const handleDeleteSeasonalRate = async (id: number) => {
    const res = await authFetch(`/api/admin/seasonal-rates/${id}`, { method: 'DELETE' });
    if (res.ok) {
      flash('Seasonal rate removed.');
      await loadSeasonalRates();
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0F3D2E]">
            Units, Photos & Rates
          </h2>
          <p className="text-xs text-[#52615A]">
            Add units, upload photos, and edit weekday, weekend, or holiday prices.
          </p>
        </div>
        {isOwner && (
          <button
            type="button"
            onClick={() => openUnitEditor(null)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-4 text-xs font-semibold text-white hover:bg-[#164E3B]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Unit</span>
          </button>
        )}
      </div>

      {notice && <div className="rounded-lg bg-[#E8F0EC] px-4 py-2.5 text-xs text-[#0F3D2E]">{notice}</div>}
      {error && <div className="rounded-lg bg-[#FEE2E2] px-4 py-2.5 text-xs text-[#991B1B]">{error}</div>}

      <div className="grid gap-6 md:grid-cols-2">
        {units.map((u) => (
          <div key={u.id} className="overflow-hidden rounded-xl border border-[#DDE3DF] bg-white">
            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#0F3D2E]">{u.name}</h3>
                  <p className="mt-0.5 text-xs text-[#52615A]">
                    {u.isActive ? 'Visible to guests' : 'Hidden'} · Max {u.maxGuests} guests ·{' '}
                    {u.bedrooms} bed / {u.bathrooms} bath
                  </p>
                </div>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => openUnitEditor(u)}
                    className="rounded-lg border border-[#DDE3DF] px-3 py-1.5 text-xs font-medium text-[#0F3D2E] hover:bg-[#F4F7F5]"
                  >
                    Edit
                  </button>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-4 border-y border-[#DDE3DF] py-3 text-xs">
                <div>
                  <span className="text-[#52615A]">Base Rate</span>
                  <p className="font-mono text-base font-semibold text-[#0F3D2E] tabular-nums">
                    {formatKes(u.baseRateKes)}
                  </p>
                </div>
                <div>
                  <span className="text-[#52615A]">Weekend Rate</span>
                  <p className="font-mono text-base font-semibold text-[#8D6B1D] tabular-nums">
                    {formatKes(u.weekendRateKes)}
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#18241E]">
                    Photos ({u.photos.length})
                  </span>
                  {isOwner && (
                    <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#0F3D2E] hover:underline">
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => handlePhotoUpload(u.id, e.target.files?.[0])}
                      />
                    </label>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {u.photos.map((p) => (
                    <div key={p.id} className="group relative overflow-hidden rounded-lg border border-[#DDE3DF]">
                      <SafeImage src={p.url} alt={p.caption} className="h-20 w-full object-cover" />
                      {p.isCover && (
                        <span className="absolute left-1 top-1 rounded bg-[#0F3D2E]/90 px-1.5 py-0.5 text-[9px] font-semibold text-[#E5C773]">
                          Cover
                        </span>
                      )}
                      {isOwner && (
                        <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1 bg-black/50 p-1 opacity-0 transition-opacity group-hover:opacity-100">
                          {!p.isCover && (
                            <button
                              type="button"
                              onClick={() => void handleSetCover(p.id)}
                              title="Set as cover"
                              className="rounded bg-white/90 p-1 text-[#0F3D2E]"
                            >
                              <Star className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeletePhoto(p.id)}
                            title="Delete photo"
                            className="rounded bg-white/90 p-1 text-[#991B1B]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Weekend / Holiday Seasonal Rates */}
      <div className="rounded-xl border border-[#DDE3DF] bg-white p-6">
        <h3 className="font-display text-xl font-semibold text-[#0F3D2E]">
          Holiday & Peak-Season Rates
        </h3>
        <p className="mt-1 text-xs text-[#52615A]">
          Override nightly prices for Christmas, Easter, graduation weekends, or special events.
        </p>

        {isOwner && (
          <form onSubmit={handleAddSeasonalRate} className="mt-4 grid gap-3 sm:grid-cols-5">
            <select
              value={srUnitId}
              onChange={(e) => setSrUnitId(e.target.value)}
              className="h-10 rounded-lg border border-[#DDE3DF] bg-white px-3 text-xs"
            >
              <option value="all">All Units</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <input
              required
              value={srLabel}
              onChange={(e) => setSrLabel(e.target.value)}
              placeholder="e.g. Easter Weekend"
              className="h-10 rounded-lg border border-[#DDE3DF] px-3 text-xs"
            />
            <input
              type="date"
              required
              value={srStart}
              onChange={(e) => setSrStart(e.target.value)}
              className="h-10 rounded-lg border border-[#DDE3DF] px-3 text-xs tabular-nums"
            />
            <input
              type="date"
              required
              value={srEnd}
              onChange={(e) => setSrEnd(e.target.value)}
              className="h-10 rounded-lg border border-[#DDE3DF] px-3 text-xs tabular-nums"
            />
            <div className="flex gap-2">
              <input
                type="number"
                required
                min={500}
                value={srRate}
                onChange={(e) => setSrRate(Number(e.target.value))}
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 font-mono text-xs tabular-nums"
              />
              <button
                type="submit"
                className="h-10 shrink-0 rounded-lg bg-[#0F3D2E] px-4 text-xs font-semibold text-white hover:bg-[#164E3B]"
              >
                Add
              </button>
            </div>
          </form>
        )}

        <div className="mt-4 divide-y divide-[#DDE3DF] text-xs">
          {rates.length === 0 ? (
            <p className="py-3 text-[#52615A]">No holiday overrides configured yet.</p>
          ) : (
            rates.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <span className="font-semibold text-[#18241E]">{r.label}</span>
                  <span className="ml-2 text-[#52615A]">
                    · {r.unitName || 'All units'} · {formatShortDate(r.startDate)} →{' '}
                    {formatShortDate(r.endDate)}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold text-[#0F3D2E] tabular-nums">
                    {formatKes(r.nightlyRateKes)}/night
                  </span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteSeasonalRate(r.id)}
                      className="rounded p-1 text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Add / Edit Unit Modal */}
      {(editingUnit || showNewUnit) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveUnit}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DDE3DF] bg-white p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-[#0F3D2E]">
                {editingUnit ? `Edit ${editingUnit.name}` : 'Add New Unit'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingUnit(null);
                  setShowNewUnit(false);
                }}
                className="p-1 text-[#52615A]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Unit Name</label>
                <input
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Base Rate (KES/night)</label>
                <input
                  type="number"
                  required
                  min={500}
                  value={formBaseRate}
                  onChange={(e) => setFormBaseRate(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Weekend Rate (KES/night)</label>
                <input
                  type="number"
                  required
                  min={500}
                  value={formWeekendRate}
                  onChange={(e) => setFormWeekendRate(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Max Guests</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={formMaxGuests}
                  onChange={(e) => setFormMaxGuests(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Beds</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={formBedrooms}
                    onChange={(e) => setFormBedrooms(Number(e.target.value))}
                    className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Baths</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={formBathrooms}
                    onChange={(e) => setFormBathrooms(Number(e.target.value))}
                    className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Short Summary</label>
                <input
                  value={formSummary}
                  onChange={(e) => setFormSummary(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Full Description</label>
                <textarea
                  rows={3}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full rounded-lg border border-[#DDE3DF] p-2.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">
                  Amenities (comma-separated)
                </label>
                <input
                  value={formAmenities}
                  onChange={(e) => setFormAmenities(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-[#18241E]">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="h-4 w-4 accent-[#0F3D2E]"
                />
                Visible on public booking site
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingUnit(null);
                  setShowNewUnit(false);
                }}
                className="h-10 rounded-lg border border-[#DDE3DF] px-4 text-xs font-medium text-[#52615A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 rounded-lg bg-[#0F3D2E] px-5 text-xs font-semibold text-white hover:bg-[#164E3B]"
              >
                {saving ? 'Saving...' : 'Save Unit'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
