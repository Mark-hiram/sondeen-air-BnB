import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Users } from 'lucide-react';
import type { DateRangeItem, Unit } from '../types';
import { formatKes, getTodayIsoLocal, addDaysIso } from '../lib/format';
import { SafeImage } from './SafeImage';
import { AvailabilityCalendar } from './AvailabilityCalendar';

interface UnitShowcaseProps {
  units: Unit[];
  onBookUnit: (unitId: number) => void;
}

export function UnitShowcase({ units, onBookUnit }: UnitShowcaseProps) {
  const [photoIdxByUnit, setPhotoIdxByUnit] = useState<Record<number, number>>({});
  const [openCalendarUnitId, setOpenCalendarUnitId] = useState<number | null>(null);
  const [calendarData, setCalendarData] = useState<Record<number, DateRangeItem[]>>({});
  const [calendarLoading, setCalendarLoading] = useState<number | null>(null);

  const toggleCalendar = async (unitId: number) => {
    if (openCalendarUnitId === unitId) {
      setOpenCalendarUnitId(null);
      return;
    }
    setOpenCalendarUnitId(unitId);
    setCalendarLoading(unitId);
    try {
      const from = getTodayIsoLocal();
      const to = addDaysIso(from, 150);
      const res = await fetch(
        `/api/public/availability?unitId=${unitId}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      );
      if (res.ok) {
        const data = (await res.json()) as { unavailable: DateRangeItem[] };
        setCalendarData((prev) => ({ ...prev, [unitId]: data.unavailable ?? [] }));
      }
    } finally {
      setCalendarLoading(null);
    }
  };

  const stepPhoto = (unit: Unit, delta: number) => {
    const count = unit.photos.length;
    if (count <= 1) return;
    setPhotoIdxByUnit((prev) => {
      const curr = prev[unit.id] ?? 0;
      const next = (curr + delta + count) % count;
      return { ...prev, [unit.id]: next };
    });
  };

  return (
    <section id="units" className="bg-white py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[#8D6B1D]">Our Stays</p>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0F3D2E] md:text-4xl">
            Clean, private spaces ready for your stay
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#52615A]">
            No deposit required — reserve online now and pay comfortably on arrival. Check-out day is always open for incoming guests.
          </p>
        </div>

        <div className="mt-12 space-y-12">
          {units.map((unit, idx) => {
            const activePhotoIdx = photoIdxByUnit[unit.id] ?? 0;
            const activePhoto = unit.photos[activePhotoIdx] ?? unit.photos[0];
            const isReversed = idx % 2 === 1;
            const showWeekend = unit.weekendRateKes !== unit.baseRateKes;

            return (
              <article
                key={unit.id}
                className="overflow-hidden rounded-2xl border border-[#DDE3DF] bg-white"
              >
                <div className="grid lg:grid-cols-12 lg:items-stretch">
                  <div
                    className={`relative min-h-[260px] lg:col-span-6 ${
                      isReversed ? 'lg:order-2' : ''
                    }`}
                  >
                    <SafeImage
                      src={activePhoto?.url || ''}
                      alt={activePhoto?.caption || unit.name}
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      className="h-64 w-full object-cover sm:h-80 lg:h-full"
                    />
                    {unit.photos.length > 1 && (
                      <div className="absolute inset-x-3 bottom-3 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => stepPhoto(unit, -1)}
                          aria-label="Previous photo"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/75"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white backdrop-blur-xs tabular-nums">
                          {activePhotoIdx + 1} / {unit.photos.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => stepPhoto(unit, 1)}
                          aria-label="Next photo"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/75"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    className={`flex flex-col justify-between p-6 sm:p-8 lg:col-span-6 ${
                      isReversed ? 'lg:order-1' : ''
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#52615A]">
                        <span>
                          {unit.bedrooms === 0 ? 'Studio' : `${unit.bedrooms} ${unit.bedrooms === 1 ? 'Bedroom' : 'Bedrooms'}`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {unit.bathrooms} {unit.bathrooms === 1 ? 'Bath' : 'Baths'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          Up to {unit.maxGuests} guests
                        </span>
                      </div>

                      <h3 className="mt-2 font-display text-2xl font-semibold text-[#0F3D2E] sm:text-3xl">
                        {unit.name}
                      </h3>

                      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="font-mono text-2xl font-semibold text-[#0F3D2E] tabular-nums">
                          {formatKes(unit.baseRateKes)}
                        </span>
                        <span className="text-sm text-[#52615A]">per night</span>
                        {showWeekend && (
                          <span className="text-xs text-[#8D6B1D] tabular-nums">
                            · Weekend {formatKes(unit.weekendRateKes)}/night
                          </span>
                        )}
                      </div>

                      <p className="mt-4 text-sm leading-relaxed text-[#52615A]">
                        {unit.description || unit.summary}
                      </p>

                      {unit.amenities.length > 0 && (
                        <div className="mt-5 border-t border-[#DDE3DF] pt-4">
                          <p className="text-xs font-semibold text-[#18241E]">Included</p>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#52615A]">
                            {unit.amenities.join(' · ')}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                      <button
                        type="button"
                        onClick={() => onBookUnit(unit.id)}
                        className="inline-flex min-h-[46px] flex-1 items-center justify-center rounded-lg bg-[#0F3D2E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#164E3B] whitespace-nowrap"
                      >
                        Book {unit.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleCalendar(unit.id)}
                        className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#DDE3DF] bg-white px-4 py-2.5 text-sm font-medium text-[#0F3D2E] transition-colors hover:bg-[#F4F7F5] whitespace-nowrap"
                      >
                        <CalendarDays className="h-4 w-4 shrink-0" />
                        <span>{openCalendarUnitId === unit.id ? 'Hide Calendar' : 'Availability'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {openCalendarUnitId === unit.id && (
                  <div className="border-t border-[#DDE3DF] bg-[#F7F8F6] p-4 sm:p-6">
                    <div className="mx-auto max-w-md">
                      {calendarLoading === unit.id ? (
                        <div className="h-72 animate-pulse rounded-xl bg-[#E8F0EC]" />
                      ) : (
                        <AvailabilityCalendar unavailable={calendarData[unit.id] ?? []} compact />
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
