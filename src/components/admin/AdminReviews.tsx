import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  EyeOff,
  Loader2,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import type { GuestReview } from '../../types';
import { authFetch } from '../../lib/firebase';
import { formatDateTimeEat } from '../../lib/format';

interface AdminReviewsProps {
  reviews: GuestReview[];
  onReviewsChange: (next: GuestReview[]) => void;
  onRefresh: () => Promise<void>;
}

type StatusFilter = 'all' | 'pending' | 'published';
type RatingFilter = 'all' | '5' | '4' | 'low';

export function AdminReviews({
  reviews,
  onReviewsChange,
  onRefresh,
}: AdminReviewsProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [bulkAction, setBulkAction] = useState<'approve' | 'hide' | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const selectAllRef = useRef<HTMLInputElement>(null);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setError('');
    window.setTimeout(() => setNotice(''), 3500);
  };

  const pendingCount = useMemo(
    () => reviews.filter((r) => !r.isApproved).length,
    [reviews],
  );
  const publishedReviews = useMemo(
    () => reviews.filter((r) => Boolean(r.isApproved)),
    [reviews],
  );
  const avgPublishedRating = useMemo(() => {
    if (publishedReviews.length === 0) return 0;
    const total = publishedReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0);
    return total / publishedReviews.length;
  }, [publishedReviews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (statusFilter === 'pending' && r.isApproved) return false;
      if (statusFilter === 'published' && !r.isApproved) return false;

      if (ratingFilter === '5' && r.rating !== 5) return false;
      if (ratingFilter === '4' && r.rating !== 4) return false;
      if (ratingFilter === 'low' && r.rating > 3) return false;

      if (q) {
        const hay = `${r.guestName} ${r.unitName} ${r.stayLabel ?? ''} ${r.comment}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reviews, statusFilter, ratingFilter, search]);

  useEffect(() => {
    const validIds = new Set(reviews.map((r) => r.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<number>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [reviews]);

  const filteredIds = useMemo(() => filtered.map((r) => r.id), [filtered]);
  const selectedFilteredCount = useMemo(
    () => filteredIds.reduce((count, id) => (selectedIds.has(id) ? count + 1 : count), 0),
    [filteredIds, selectedIds],
  );
  const allFilteredSelected =
    filteredIds.length > 0 && selectedFilteredCount === filteredIds.length;
  const someFilteredSelected =
    selectedFilteredCount > 0 && selectedFilteredCount < filteredIds.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const id of filteredIds) next.delete(id);
      } else {
        for (const id of filteredIds) next.add(id);
      }
      return next;
    });
  };

  const handleBulkModeration = async (nextApproved: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    setBulkAction(nextApproved ? 'approve' : 'hide');
    setError('');
    try {
      const res = await authFetch('/api/admin/reviews/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids, isApproved: nextApproved }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update selected reviews.');

      const updatedList = Array.isArray(data.reviews) ? (data.reviews as GuestReview[]) : [];
      const updatedMap = new Map(updatedList.map((r) => [r.id, r]));
      onReviewsChange(
        reviews.map((r) => {
          const hit = updatedMap.get(r.id);
          if (hit) return hit;
          return selectedIds.has(r.id) ? { ...r, isApproved: nextApproved } : r;
        }),
      );
      const count = Number(data.updatedCount ?? ids.length);
      setSelectedIds(new Set());
      flashNotice(
        nextApproved
          ? `Approved ${count} ${count === 1 ? 'review' : 'reviews'} — now visible on the guest site.`
          : `Hidden ${count} ${count === 1 ? 'review' : 'reviews'} from the public site.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update selected reviews.');
    } finally {
      setBulkAction(null);
    }
  };

  const handleToggleApproval = async (review: GuestReview, nextApproved: boolean) => {
    setBusyId(review.id);
    setError('');
    try {
      const res = await authFetch(`/api/admin/reviews/${review.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isApproved: nextApproved }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update review.');

      const updated = (data.review as GuestReview) ?? { ...review, isApproved: nextApproved };
      onReviewsChange(reviews.map((r) => (r.id === review.id ? updated : r)));
      flashNotice(
        nextApproved
          ? `Approved review from ${review.guestName} — now visible on the guest site.`
          : `Hidden review from ${review.guestName} from the public site.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update review.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (review: GuestReview) => {
    setBusyId(review.id);
    setError('');
    try {
      const res = await authFetch(`/api/admin/reviews/${review.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not delete review.');
      }
      onReviewsChange(reviews.filter((r) => r.id !== review.id));
      setConfirmDeleteId(null);
      flashNotice(`Deleted review from ${review.guestName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete review.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setError('');
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0F3D2E]">
            Guest Review Moderation
          </h2>
          <p className="text-xs text-[#52615A]">
            New reviews stay hidden until approved here. Hide or delete spam anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DDE3DF] bg-white px-3.5 text-xs font-medium text-[#0F3D2E] transition-colors hover:bg-[#F4F7F5] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary metrics */}
      <div className="grid gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setStatusFilter('pending')}
          className={`rounded-xl border bg-white p-4 text-left transition-colors ${
            pendingCount > 0
              ? 'border-[#C69C3A]/60 hover:border-[#C69C3A]'
              : 'border-[#DDE3DF] hover:border-[#0F3D2E]/40'
          }`}
        >
          <p className="text-xs text-[#52615A]">Pending Approval</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#8D6B1D] tabular-nums">
            {pendingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-[#52615A]">
            {pendingCount === 0
              ? 'All incoming reviews reviewed'
              : 'Hidden until you approve them'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('published')}
          className="rounded-xl border border-[#DDE3DF] bg-white p-4 text-left transition-colors hover:border-[#0F3D2E]/40"
        >
          <p className="text-xs text-[#52615A]">Published Publicly</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F3D2E] tabular-nums">
            {publishedReviews.length}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#52615A] tabular-nums">
            {publishedReviews.length > 0 ? (
              <>
                <Star className="h-3 w-3 fill-[#C69C3A] text-[#C69C3A]" />
                <span>{avgPublishedRating.toFixed(1)} average rating</span>
              </>
            ) : (
              <span>None published yet</span>
            )}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className="rounded-xl border border-[#DDE3DF] bg-white p-4 text-left transition-colors hover:border-[#0F3D2E]/40"
        >
          <p className="text-xs text-[#52615A]">Total Submissions</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#18241E] tabular-nums">
            {reviews.length}
          </p>
          <p className="mt-0.5 text-[11px] text-[#52615A]">All guest reviews on file</p>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52615A]"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search guest name, unit, stay month, or comment..."
            className="h-10 w-full rounded-lg border border-[#DDE3DF] bg-white pl-9 pr-3 text-sm focus:border-[#0F3D2E] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#F4F7F5] p-1">
            {(
              [
                { id: 'all', label: `All (${reviews.length})` },
                { id: 'pending', label: `Pending (${pendingCount})` },
                { id: 'published', label: `Published (${publishedReviews.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-white text-[#0F3D2E] shadow-xs'
                    : 'text-[#52615A] hover:text-[#0F3D2E]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by star rating"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value as RatingFilter)}
            className="h-10 rounded-lg border border-[#DDE3DF] bg-white px-3 text-xs font-medium text-[#18241E] focus:border-[#0F3D2E] focus:outline-none"
          >
            <option value="all">All ratings</option>
            <option value="5">5 stars</option>
            <option value="4">4 stars</option>
            <option value="low">3 stars &amp; below</option>
          </select>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#B7DEC8] bg-[#E8F0EC] px-4 py-2.5 text-xs font-medium text-[#0F3D2E]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Review Moderation Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DDE3DF] bg-white px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#0F3D2E]">
            {reviews.length === 0
              ? 'No guest reviews submitted yet.'
              : 'No reviews match your current filters.'}
          </p>
          <p className="mt-1 text-xs text-[#52615A]">
            {reviews.length === 0
              ? 'Incoming reviews from the guest site will appear here for your approval.'
              : 'Try clearing the search box or switching status filters.'}
          </p>
          {reviews.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setRatingFilter('all');
                setSearch('');
              }}
              className="mt-4 inline-flex min-h-[36px] items-center rounded-lg border border-[#DDE3DF] px-3.5 text-xs font-medium text-[#0F3D2E] hover:bg-[#F4F7F5]"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Bulk select bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDE3DF] bg-[#F7F8F6] px-4 py-2.5">
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[#0F3D2E] select-none">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAllFiltered}
                  disabled={bulkAction !== null}
                  className="h-4 w-4 rounded border-[#B7C3BC] accent-[#0F3D2E] focus:ring-2 focus:ring-[#0F3D2E]/30 disabled:opacity-50"
                />
                <span>
                  {selectedIds.size > 0
                    ? `${selectedIds.size} selected`
                    : `Select all (${filtered.length})`}
                </span>
              </label>

              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  disabled={bulkAction !== null}
                  className="text-xs font-medium text-[#52615A] underline-offset-2 hover:text-[#0F3D2E] hover:underline disabled:opacity-50"
                >
                  Clear
                </button>
              )}
            </div>

            {selectedIds.size > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={bulkAction !== null}
                  onClick={() => void handleBulkModeration(true)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#164E3B] disabled:opacity-50"
                >
                  {bulkAction === 'approve' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>Approve Selected ({selectedIds.size})</span>
                </button>

                <button
                  type="button"
                  disabled={bulkAction !== null}
                  onClick={() => void handleBulkModeration(false)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#DDE3DF] bg-white px-3 text-xs font-semibold text-[#18241E] transition-colors hover:bg-[#F4F7F5] disabled:opacity-50"
                >
                  {bulkAction === 'hide' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                  <span>Hide Selected ({selectedIds.size})</span>
                </button>
              </div>
            )}
          </div>

          {filtered.map((review) => {
            const isBusy = busyId === review.id || (bulkAction !== null && selectedIds.has(review.id));
            const isSelected = selectedIds.has(review.id);
            const confirmingDelete = confirmDeleteId === review.id;
            return (
              <article
                key={review.id}
                className={`rounded-xl border bg-white p-5 transition-colors ${
                  isSelected
                    ? 'border-[#0F3D2E]/70 ring-2 ring-[#0F3D2E]/15'
                    : review.isApproved
                      ? 'border-[#DDE3DF]'
                      : 'border-[#C69C3A]/60 bg-[#FFFCF5]'
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Select review by ${review.guestName}`}
                      checked={isSelected}
                      onChange={() => toggleSelectOne(review.id)}
                      disabled={bulkAction !== null}
                      className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-[#B7C3BC] accent-[#0F3D2E] focus:ring-2 focus:ring-[#0F3D2E]/30 disabled:opacity-50"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          review.isApproved
                            ? 'bg-[#E8F0EC] text-[#0F3D2E]'
                            : 'bg-[#F9F2DF] text-[#8D6B1D]'
                        }`}
                      >
                        {review.isApproved ? 'Published' : 'Pending approval'}
                      </span>

                      <div
                        className="inline-flex items-center gap-0.5"
                        aria-label={`${review.rating} out of 5 stars`}
                      >
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`h-3.5 w-3.5 ${
                              star <= review.rating
                                ? 'fill-[#C69C3A] text-[#C69C3A]'
                                : 'text-[#CFD7D2]'
                            }`}
                          />
                        ))}
                      </div>

                      <span className="text-[11px] text-[#52615A] tabular-nums">
                        {formatDateTimeEat(review.createdAt)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <h3 className="text-sm font-semibold text-[#18241E]">
                        {review.guestName}
                      </h3>
                      <span className="text-xs text-[#52615A]">
                        {review.unitName}
                        {review.stayLabel ? ` · ${review.stayLabel}` : ''}
                      </span>
                    </div>

                      <p className="mt-2.5 text-sm leading-relaxed text-[#2F3E37]">
                        “{review.comment}”
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end">
                    {review.isApproved ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleApproval(review, false)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DDE3DF] bg-white px-3.5 text-xs font-semibold text-[#18241E] transition-colors hover:bg-[#F4F7F5] disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        <span>Hide</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleApproval(review, true)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#164E3B] disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        <span>Approve &amp; Publish</span>
                      </button>
                    )}

                    {confirmingDelete ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(review)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#991B1B] px-3 text-xs font-semibold text-white hover:bg-[#7F1D1D] disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span>Confirm Delete</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="inline-flex min-h-[38px] items-center rounded-lg border border-[#DDE3DF] bg-white px-3 text-xs font-medium text-[#52615A] hover:bg-[#F4F7F5]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(review.id)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DDE3DF] bg-white px-3 text-xs font-medium text-[#991B1B] transition-colors hover:border-[#FECACA] hover:bg-[#FEE2E2] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
