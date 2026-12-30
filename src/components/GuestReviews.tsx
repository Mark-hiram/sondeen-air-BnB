import { type FormEvent, useEffect, useState } from 'react';
import { MessageSquarePlus, Quote, Star, X } from 'lucide-react';
import type { GuestReview, ReviewsSummary, Unit } from '../types';
import { Reveal } from './Reveal';

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Fair',
  3: 'Good',
  4: 'Very good',
  5: 'Excellent',
};

interface GuestReviewsProps {
  units: Unit[];
}

export function GuestReviews({ units }: GuestReviewsProps) {
  const [reviews, setReviews] = useState<GuestReview[]>([]);
  const [averageRating, setAverageRating] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [selectedRating, setSelectedRating] = useState<'all' | 5 | 4>('all');
  const [guestName, setGuestName] = useState('');
  const [unitName, setUnitName] = useState(units[0]?.name ?? 'Bedsitter');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [stayLabel, setStayLabel] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (units.length > 0 && !units.some((u) => u.name === unitName)) {
      setUnitName(units[0].name);
    }
  }, [units, unitName]);

  const fetchReviews = async () => {
    try {
      const res = await fetch('/api/public/reviews');
      if (!res.ok) throw new Error('Unable to load reviews.');
      const data = (await res.json()) as ReviewsSummary;
      setReviews(data.reviews ?? []);
      setAverageRating(Number(data.averageRating ?? 0));
      setTotalCount(Number(data.totalCount ?? 0));
      setLoadError('');
    } catch {
      setLoadError('Guest reviews are temporarily unavailable. Please try refreshing.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchReviews();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSuccessMessage('');

    if (guestName.trim().length < 2) {
      setFormError('Please enter your name.');
      return;
    }
    if (comment.trim().length < 10) {
      setFormError('Please write at least 10 characters about your stay.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestName: guestName.trim(),
          unitName,
          rating,
          stayLabel: stayLabel.trim() || undefined,
          comment: comment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not submit your review. Please try again.');
        return;
      }

      setGuestName('');
      setRating(5);
      setStayLabel('');
      setComment('');
      setFormOpen(false);
      setSelectedRating('all');
      setSuccessMessage(
        data.message ||
          'Thank you! Your review has been submitted and will appear once approved by our team.',
      );
    } catch {
      setFormError('Network error while submitting your review. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const unitOptions =
    units.length > 0 ? units.map((u) => u.name) : ['Bedsitter', 'Two-bedroom'];
  const activeStarValue = hoverRating || rating;

  const fiveStarCount = reviews.filter((r) => r.rating === 5).length;
  const fourStarCount = reviews.filter((r) => r.rating === 4).length;
  const filteredReviews =
    selectedRating === 'all' ? reviews : reviews.filter((r) => r.rating === selectedRating);

  const filterOptions: Array<{ value: 'all' | 5 | 4; label: string; count: number }> = [
    { value: 'all', label: 'All', count: reviews.length },
    { value: 5, label: '5 Star', count: fiveStarCount },
    { value: 4, label: '4 Star', count: fourStarCount },
  ];

  return (
    <section
      id="reviews"
      className="relative overflow-hidden bg-transparent py-16 transition-colors duration-200 md:py-24"
    >
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#F4F8F5]/66 via-[#EDF3EE]/46 to-[#F4F8F5]/72 dark:from-[#06130E]/74 dark:via-[#081A13]/54 dark:to-[#06130E]/76"
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <Reveal className="flex flex-col gap-6 border-b border-[#0F3D2E]/15 pb-8 dark:border-white/15 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#9A7421] dark:text-[#E5C773]">
              Guest Stories
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0F3D2E] dark:text-[#E8F0EC] md:text-4xl">
              Warm hospitality, remembered
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#52615A] dark:text-[#A7B8B0]">
              Honest impressions from guests who stayed with us in Kimathi, Nyeri.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {totalCount > 0 && (
              <div className="flex items-center gap-3 rounded-xl border border-[#DDE3DF] bg-[#F7F8F6] px-4 py-2.5 dark:border-[#1E3A30] dark:bg-[#0D1E18]">
                <span className="font-mono text-2xl font-bold text-[#0F3D2E] tabular-nums dark:text-[#E5C773]">
                  {averageRating.toFixed(1)}
                </span>
                <div>
                  <div className="flex items-center gap-0.5" aria-label={`Rated ${averageRating.toFixed(1)} out of 5`}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`h-3.5 w-3.5 ${
                          star <= Math.round(averageRating)
                            ? 'fill-[#C69C3A] text-[#C69C3A] dark:fill-[#E5C773] dark:text-[#E5C773]'
                            : 'text-[#C8D1CC] dark:text-[#2D4A3F]'
                        }`}
                        strokeWidth={1.6}
                      />
                    ))}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#52615A] dark:text-[#A7B8B0]">
                    {totalCount} {totalCount === 1 ? 'review' : 'reviews'}
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setFormError('');
                setSuccessMessage('');
                setFormOpen((prev) => !prev);
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#0F3D2E] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#14523E] dark:bg-[#C69C3A] dark:text-[#0A291F] dark:hover:bg-[#D8B55B]"
            >
              {formOpen ? (
                <>
                  <X className="h-4 w-4" />
                  <span>Close Form</span>
                </>
              ) : (
                <>
                  <MessageSquarePlus className="h-4 w-4" />
                  <span>Leave a Review</span>
                </>
              )}
            </button>
          </div>
        </Reveal>

        {successMessage && (
          <div className="animate-rise-in mt-6 rounded-xl border border-[#B7DEC8] bg-[#ECFDF3] px-4 py-3 text-sm font-medium text-[#166534] dark:border-[#245A3D] dark:bg-[#0F2C1E] dark:text-[#86EFAC]">
            {successMessage}
          </div>
        )}

        {loadError && (
          <div className="mt-6 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#5B2222] dark:bg-[#321212] dark:text-[#FCA5A5]">
            {loadError}
          </div>
        )}

        {formOpen && (
          <form
            onSubmit={handleSubmit}
            className="animate-rise-in mt-8 rounded-2xl border border-[#DDE3DF] bg-[#F7F8F6] p-6 dark:border-[#1E3A30] dark:bg-[#0D1E18] sm:p-8"
          >
            <div className="flex flex-col gap-1 border-b border-[#DDE3DF] pb-4 dark:border-[#1E3A30]">
              <h3 className="font-display text-xl font-semibold text-[#0F3D2E] dark:text-[#E8F0EC]">
                Share your stay experience
              </h3>
              <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">
                Reviews are published after quick approval by our team to keep guest feedback authentic.
              </p>
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                  Your rating
                </label>
                <div className="mt-2 flex items-center gap-3">
                  <div
                    className="flex items-center gap-1"
                    role="radiogroup"
                    aria-label="Star rating"
                    onMouseLeave={() => setHoverRating(0)}
                  >
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={rating === value}
                        aria-label={`${value} ${value === 1 ? 'star' : 'stars'}`}
                        onMouseEnter={() => setHoverRating(value)}
                        onClick={() => setRating(value)}
                        className="rounded-md p-1 transition-transform duration-150 hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C69C3A]"
                      >
                        <Star
                          className={`h-7 w-7 transition-colors ${
                            value <= activeStarValue
                              ? 'fill-[#C69C3A] text-[#C69C3A] dark:fill-[#E5C773] dark:text-[#E5C773]'
                              : 'text-[#C2CCC6] dark:text-[#2D4A3F]'
                          }`}
                          strokeWidth={1.6}
                        />
                      </button>
                    ))}
                  </div>
                  <span className="text-xs font-medium text-[#52615A] dark:text-[#A7B8B0]">
                    {RATING_LABELS[activeStarValue]}
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="review-name"
                  className="block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]"
                >
                  Your name
                </label>
                <input
                  id="review-name"
                  type="text"
                  required
                  maxLength={80}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g. Grace Mwangi"
                  className="mt-1.5 w-full rounded-lg border border-[#CFD7D2] bg-white px-3.5 py-2.5 text-sm text-[#18241E] placeholder:text-[#84928B] focus:border-[#0F3D2E] focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/15 dark:border-[#244338] dark:bg-[#081410] dark:text-[#E8F0EC] dark:placeholder:text-[#667D73] dark:focus:border-[#E5C773]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="review-unit"
                    className="block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]"
                  >
                    Suite
                  </label>
                  <select
                    id="review-unit"
                    value={unitName}
                    onChange={(e) => setUnitName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#CFD7D2] bg-white px-3.5 py-2.5 text-sm text-[#18241E] focus:border-[#0F3D2E] focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/15 dark:border-[#244338] dark:bg-[#081410] dark:text-[#E8F0EC] dark:focus:border-[#E5C773]"
                  >
                    {unitOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="review-stay"
                    className="block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]"
                  >
                    Stay month <span className="font-normal text-[#6C7C74]">(optional)</span>
                  </label>
                  <input
                    id="review-stay"
                    type="text"
                    maxLength={40}
                    value={stayLabel}
                    onChange={(e) => setStayLabel(e.target.value)}
                    placeholder="e.g. December 2026"
                    className="mt-1.5 w-full rounded-lg border border-[#CFD7D2] bg-white px-3.5 py-2.5 text-sm text-[#18241E] placeholder:text-[#84928B] focus:border-[#0F3D2E] focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/15 dark:border-[#244338] dark:bg-[#081410] dark:text-[#E8F0EC] dark:placeholder:text-[#667D73] dark:focus:border-[#E5C773]"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="review-comment"
                    className="block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]"
                  >
                    Your review
                  </label>
                  <span className="text-[11px] tabular-nums text-[#6C7C74] dark:text-[#8CA097]">
                    {comment.length}/600
                  </span>
                </div>
                <textarea
                  id="review-comment"
                  required
                  minLength={10}
                  maxLength={600}
                  rows={4}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Tell future guests about cleanliness, comfort, location, or hospitality..."
                  className="mt-1.5 w-full rounded-lg border border-[#CFD7D2] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#18241E] placeholder:text-[#84928B] focus:border-[#0F3D2E] focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/15 dark:border-[#244338] dark:bg-[#081410] dark:text-[#E8F0EC] dark:placeholder:text-[#667D73] dark:focus:border-[#E5C773]"
                />
              </div>
            </div>

            {formError && (
              <p className="mt-4 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                {formError}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-h-[42px] rounded-lg border border-[#CFD7D2] px-4 py-2 text-sm font-medium text-[#3C4B44] transition-colors hover:bg-white dark:border-[#244338] dark:text-[#CBD8D2] dark:hover:bg-[#10261F]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] rounded-lg bg-[#0F3D2E] px-6 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#14523E] disabled:opacity-60 dark:bg-[#C69C3A] dark:text-[#0A291F] dark:hover:bg-[#D8B55B]"
              >
                {submitting ? 'Submitting...' : 'Submit Review'}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-44 animate-pulse rounded-2xl border border-[#DDE3DF] bg-[#F7F8F6] dark:border-[#1E3A30] dark:bg-[#0D1E18]"
              />
            ))}
          </div>
        ) : reviews.length > 0 ? (
          <>
            <div
              className="mt-8 flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Filter reviews by rating"
            >
              {filterOptions.map((opt) => {
                const isActive = selectedRating === opt.value;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setSelectedRating(opt.value)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                      isActive
                        ? 'border-[#0F3D2E] bg-[#0F3D2E] text-white dark:border-[#C69C3A] dark:bg-[#C69C3A] dark:text-[#0A291F]'
                        : 'border-[#CFD7D2] bg-white text-[#2F3E37] hover:border-[#0F3D2E]/50 hover:bg-[#F7F8F6] dark:border-[#244338] dark:bg-[#0D1E18] dark:text-[#CBD8D2] dark:hover:border-[#E5C773]/50 dark:hover:bg-[#10261F]'
                    }`}
                  >
                    {opt.value !== 'all' && (
                      <Star
                        className={`h-3.5 w-3.5 ${
                          isActive
                            ? 'fill-[#E5C773] text-[#E5C773] dark:fill-[#0A291F] dark:text-[#0A291F]'
                            : 'fill-[#C69C3A] text-[#C69C3A] dark:fill-[#E5C773] dark:text-[#E5C773]'
                        }`}
                        strokeWidth={1.6}
                      />
                    )}
                    <span>{opt.label}</span>
                    <span
                      className={`tabular-nums ${
                        isActive
                          ? 'text-white/80 dark:text-[#0A291F]/80'
                          : 'text-[#6C7C74] dark:text-[#8CA097]'
                      }`}
                    >
                      ({opt.count})
                    </span>
                  </button>
                );
              })}
            </div>

            {filteredReviews.length > 0 ? (
              <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {filteredReviews.map((review, idx) => (
                  <Reveal key={`${selectedRating}-${review.id}`} delayMs={Math.min(idx, 5) * 70}>
                    <article className="flex h-full flex-col justify-between rounded-2xl border border-white/70 bg-white/90 p-6 shadow-md backdrop-blur-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C69C3A]/60 hover:shadow-lg dark:border-[#24463A]/85 dark:bg-[#0C1D17]/88 dark:hover:border-[#E5C773]/50">
                      <div>
                        <div className="flex items-center justify-between">
                          <div
                            className="flex items-center gap-0.5"
                            aria-label={`${review.rating} out of 5 stars`}
                          >
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`h-4 w-4 ${
                                  star <= review.rating
                                    ? 'fill-[#C69C3A] text-[#C69C3A] dark:fill-[#E5C773] dark:text-[#E5C773]'
                                    : 'text-[#CFD7D2] dark:text-[#2D4A3F]'
                                }`}
                                strokeWidth={1.6}
                              />
                            ))}
                          </div>
                          <Quote
                            className="h-5 w-5 text-[#C69C3A]/45 dark:text-[#E5C773]/40"
                            strokeWidth={1.6}
                          />
                        </div>
                        <p className="mt-4 text-sm leading-relaxed text-[#2F3E37] dark:text-[#CBD8D2]">
                          “{review.comment}”
                        </p>
                      </div>

                      <div className="mt-6 border-t border-[#E5EAE7] pt-4 dark:border-[#1E3A30]">
                        <p className="text-sm font-semibold text-[#0F3D2E] dark:text-[#E8F0EC]">
                          {review.guestName}
                        </p>
                        <p className="mt-0.5 text-xs text-[#52615A] dark:text-[#A7B8B0]">
                          {review.unitName}
                          {review.stayLabel ? ` · ${review.stayLabel}` : ''}
                        </p>
                      </div>
                    </article>
                  </Reveal>
                ))}
              </div>
            ) : (
              <div className="animate-rise-in mt-6 rounded-2xl border border-dashed border-[#CFD7D2] bg-[#F7F8F6] px-6 py-10 text-center dark:border-[#244338] dark:bg-[#0D1E18]">
                <p className="text-sm font-medium text-[#0F3D2E] dark:text-[#E8F0EC]">
                  No {selectedRating}-star reviews yet.
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedRating('all')}
                  className="mt-3 text-xs font-semibold text-[#9A7421] underline underline-offset-2 transition-colors hover:text-[#0F3D2E] dark:text-[#E5C773] dark:hover:text-white"
                >
                  Show all reviews
                </button>
              </div>
            )}
          </>
        ) : (
          !formOpen && (
            <Reveal className="mt-10 rounded-2xl border border-white/75 bg-white/86 px-6 py-12 text-center shadow-sm backdrop-blur-xs dark:border-[#24463A]/80 dark:bg-[#0C1D17]/85">
              <div className="mx-auto flex items-center justify-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className="h-5 w-5 text-[#C69C3A]/70 dark:text-[#E5C773]/70"
                    strokeWidth={1.6}
                  />
                ))}
              </div>
              <h3 className="mt-4 font-display text-xl font-semibold text-[#0F3D2E] dark:text-[#E8F0EC]">
                No guest reviews yet
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#52615A] dark:text-[#A7B8B0]">
                Have you recently stayed at Sondeep Air BnB? Share a quick note and star rating to help fellow travelers visiting Nyeri.
              </p>
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className="mt-5 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#0F3D2E] px-5 py-2 text-sm font-semibold text-[#0F3D2E] transition-colors hover:bg-[#0F3D2E] hover:text-white dark:border-[#E5C773] dark:text-[#E5C773] dark:hover:bg-[#E5C773] dark:hover:text-[#081410]"
              >
                <MessageSquarePlus className="h-4 w-4" />
                <span>Write the first review</span>
              </button>
            </Reveal>
          )
        )}
      </div>
    </section>
  );
}
