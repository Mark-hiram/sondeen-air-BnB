import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import type { Unit } from '../types';
import { SafeImage } from './SafeImage';
import { Reveal } from './Reveal';

type GalleryCategory = 'all' | 'grounds' | 'interiors';

interface GalleryItem {
  id: string;
  src: string;
  title: string;
  caption: string;
  category: Exclude<GalleryCategory, 'all'>;
  featured?: boolean;
}

const CURATED_PHOTOS: GalleryItem[] = [
  {
    id: 'courtyard-exterior',
    src: '/src/assets/images/sondeep_hero_1798559011467.jpg',
    title: 'Sondeep Residence',
    caption: 'Peaceful gated exterior in Kimathi, Nyeri, just moments from the Seminary.',
    category: 'grounds',
    featured: true,
  },
  {
    id: 'garden-courtyard',
    src: '/src/assets/images/nyeri_garden_courtyard_1798559010954.jpg',
    title: 'Garden Courtyard',
    caption: 'Lush green courtyard and fresh Nyeri morning air outside your door.',
    category: 'grounds',
  },
  {
    id: 'garden-veranda',
    src: '/src/assets/images/garden_seating_veranda_1798561494975.jpg',
    title: 'Garden Veranda',
    caption: 'Sunlit shaded veranda seating overlooking flowering shrubs and lawn.',
    category: 'grounds',
  },
  {
    id: 'two-bedroom-living',
    src: '/src/assets/images/two_bedroom_living_1798559009872.jpg',
    title: 'Two-Bedroom Lounge',
    caption: 'Bright, spacious living area tailored for family stays and small groups.',
    category: 'interiors',
  },
  {
    id: 'bedsitter-interior',
    src: '/src/assets/images/bedsitter_suite_1798559009847.jpg',
    title: 'Bedsitter Suite',
    caption: 'Warm, quiet private studio with crisp bedding and thoughtful essentials.',
    category: 'interiors',
  },
  {
    id: 'two-bedroom-master',
    src: '/src/assets/images/two_bedroom_master_1798559010440.jpg',
    title: 'Master Bedroom',
    caption: 'Restful bedroom designed for cool Nyeri nights and unhurried mornings.',
    category: 'interiors',
  },
  {
    id: 'kitchenette-nook',
    src: '/src/assets/images/modern_kitchenette_interior_1798561495316.jpg',
    title: 'Kitchenette & Dining',
    caption: 'Spotless modern kitchenette and sunlit dining corner overlooking the garden.',
    category: 'interiors',
  },
];

const CATEGORY_TABS: Array<{ value: GalleryCategory; label: string }> = [
  { value: 'all', label: 'All Photos' },
  { value: 'grounds', label: 'Courtyard & Garden' },
  { value: 'interiors', label: 'Interiors' },
];

interface PhotoGalleryProps {
  units: Unit[];
}

export function PhotoGallery({ units }: PhotoGalleryProps) {
  const [category, setCategory] = useState<GalleryCategory>('all');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const allPhotos = useMemo<GalleryItem[]>(() => {
    const seen = new Set<string>(CURATED_PHOTOS.map((p) => p.src));
    const extras: GalleryItem[] = [];

    for (const unit of units) {
      for (const photo of unit.photos) {
        if (!photo.url || seen.has(photo.url)) continue;
        seen.add(photo.url);
        extras.push({
          id: `unit-${unit.id}-${photo.id}`,
          src: photo.url,
          title: unit.name,
          caption: photo.caption || `${unit.name} interior view at Sondeep Air BnB.`,
          category: 'interiors',
        });
      }
    }

    return [...CURATED_PHOTOS, ...extras];
  }, [units]);

  const visiblePhotos = useMemo(
    () => (category === 'all' ? allPhotos : allPhotos.filter((p) => p.category === category)),
    [allPhotos, category],
  );

  const closeLightbox = () => setActiveIndex(null);

  const stepLightbox = (delta: number) => {
    setActiveIndex((prev) => {
      if (prev === null || visiblePhotos.length === 0) return prev;
      return (prev + delta + visiblePhotos.length) % visiblePhotos.length;
    });
  };

  useEffect(() => {
    if (activeIndex === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowRight') stepLightbox(1);
      if (e.key === 'ArrowLeft') stepLightbox(-1);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeIndex, visiblePhotos.length]);

  const activePhoto = activeIndex !== null ? visiblePhotos[activeIndex] ?? null : null;

  return (
    <section
      id="gallery"
      className="border-b border-[#DDE3DF] bg-[#F7F8F6] py-16 transition-colors duration-200 dark:border-[#1E3A30] dark:bg-[#0D1E18] md:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <Reveal className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#9A7421] dark:text-[#E5C773]">
              Photo Gallery
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0F3D2E] dark:text-[#E8F0EC] md:text-4xl">
              Around the grounds & inside
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#52615A] dark:text-[#A7B8B0]">
              Explore our sunlit garden courtyard, shaded veranda, and calm furnished interiors before you arrive.
            </p>
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filter gallery photos"
          >
            {CATEGORY_TABS.map((tab) => {
              const isActive = category === tab.value;
              const count =
                tab.value === 'all'
                  ? allPhotos.length
                  : allPhotos.filter((p) => p.category === tab.value).length;
              return (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setCategory(tab.value);
                    setActiveIndex(null);
                  }}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                    isActive
                      ? 'border-[#0F3D2E] bg-[#0F3D2E] text-white dark:border-[#C69C3A] dark:bg-[#C69C3A] dark:text-[#0A291F]'
                      : 'border-[#CFD7D2] bg-white text-[#2F3E37] hover:border-[#0F3D2E]/50 hover:bg-[#EEF3EE] dark:border-[#244338] dark:bg-[#081410] dark:text-[#CBD8D2] dark:hover:border-[#E5C773]/50 dark:hover:bg-[#10261F]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`tabular-nums ${
                      isActive
                        ? 'text-white/80 dark:text-[#0A291F]/80'
                        : 'text-[#6C7C74] dark:text-[#8CA097]'
                    }`}
                  >
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </Reveal>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {visiblePhotos.map((photo, idx) => {
            const isHeroTile = category === 'all' && photo.featured;
            return (
              <Reveal
                key={`${category}-${photo.id}`}
                delayMs={Math.min(idx, 6) * 55}
                className={isHeroTile ? 'col-span-2 lg:row-span-2' : ''}
              >
                <button
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`View ${photo.title} photo`}
                  className={`group relative block w-full overflow-hidden rounded-2xl border border-[#DDE3DF] bg-[#E8EFEA] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C69C3A] dark:border-[#1E3A30] dark:bg-[#081410] ${
                    isHeroTile ? 'h-64 sm:h-80 lg:h-full lg:min-h-[380px]' : 'aspect-[4/3]'
                  }`}
                >
                  <SafeImage
                    src={photo.src}
                    alt={`${photo.title} — ${photo.caption}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#081913]/80 via-[#081913]/15 to-transparent opacity-85 transition-opacity duration-300 group-hover:opacity-100" />
                  <div className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur-xs transition-all duration-200 group-hover:opacity-100">
                    <Expand className="h-3.5 w-3.5" />
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4">
                    <p className="text-[11px] font-medium text-[#E5C773]">
                      {photo.category === 'grounds' ? 'Courtyard & Garden' : 'Interior'}
                    </p>
                    <p
                      className={`mt-0.5 font-display font-semibold text-white ${
                        isHeroTile ? 'text-lg sm:text-xl' : 'text-sm sm:text-base'
                      }`}
                    >
                      {photo.title}
                    </p>
                  </div>
                </button>
              </Reveal>
            );
          })}
        </div>
      </div>

      {/* Lightbox Modal */}
      {activePhoto && activeIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activePhoto.title}
          onClick={closeLightbox}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-4 backdrop-blur-xs sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-rise-in relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#081410] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-[#E5C773]">
                  {activePhoto.category === 'grounds' ? 'Courtyard & Garden' : 'Interior View'}
                </p>
                <h3 className="font-display text-lg font-semibold text-white">
                  {activePhoto.title}
                </h3>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-white/70 tabular-nums">
                  {activeIndex + 1} / {visiblePhotos.length}
                </span>
                <button
                  type="button"
                  onClick={closeLightbox}
                  aria-label="Close gallery viewer"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
              <SafeImage
                src={activePhoto.src}
                alt={activePhoto.caption}
                loading="eager"
                className="max-h-[68vh] w-full object-contain"
              />

              {visiblePhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => stepLightbox(-1)}
                    aria-label="Previous photo"
                    className="absolute left-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs transition-colors hover:bg-black/85 sm:left-4"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepLightbox(1)}
                    aria-label="Next photo"
                    className="absolute right-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs transition-colors hover:bg-black/85 sm:right-4"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            <div className="border-t border-white/10 bg-[#0B1C16] px-4 py-3.5 sm:px-6">
              <p className="text-sm leading-relaxed text-white/85">{activePhoto.caption}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
