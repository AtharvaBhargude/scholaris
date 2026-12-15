import { useEffect, useState, type FormEvent } from 'react';
import { Flag, Star, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

interface ReportIssueModalProps {
  onClose: () => void;
}

async function readRatingResponse(response: Response): Promise<{ rating?: number | null; message?: string; error?: string }> {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Rating service is unavailable. Restart or redeploy the latest Scholaris server.');
  }
  return response.json();
}

export function ReportIssueModal({ onClose }: ReportIssueModalProps) {
  const [category, setCategory] = useState('bug');
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [hasSavedRating, setHasSavedRating] = useState(false);
  const [ratingNotice, setRatingNotice] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [loadingRating, setLoadingRating] = useState(true);
  const [savingRating, setSavingRating] = useState(false);

  useEffect(() => {
    let active = true;
    authFetch('/api/ratings/me')
      .then(async (response) => {
        const result = await readRatingResponse(response);
        if (!response.ok) throw new Error(result.error || 'Could not load your rating.');
        if (active && typeof result.rating === 'number') {
          setRating(result.rating);
          setHasSavedRating(true);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setRatingError(loadError instanceof Error ? loadError.message : 'Could not load your rating.');
      })
      .finally(() => {
        if (active) setLoadingRating(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function submitRating() {
    if (rating === null) return;
    setSavingRating(true);
    setRatingNotice(null);
    setRatingError(null);
    try {
      const response = await authFetch('/api/ratings', {
        method: 'POST',
        body: JSON.stringify({ rating }),
      });
      const result = await readRatingResponse(response);
      if (!response.ok) throw new Error(result.error || 'Could not save your rating.');
      setHasSavedRating(true);
      setRatingNotice(result.message || 'Thanks for rating Scholaris.');
    } catch (saveError) {
      setRatingError(saveError instanceof Error ? saveError.message : 'Could not save your rating.');
    } finally {
      setSavingRating(false);
    }
  }

  async function submitReport(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setNotice(null);
    setError(null);
    try {
      const response = await authFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ category, message }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not submit report.');
      setMessage('');
      setNotice(result.message || 'Report sent.');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not submit report.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !sending) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-issue-title"
        className="max-h-[calc(100vh-3rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl dark:border-[#1E293B] dark:bg-[#111827]"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-[#2563EB] dark:bg-blue-950/40">
              <Flag className="h-5 w-5" />
            </div>
            <h2 id="report-issue-title" className="font-display text-lg font-semibold">Report an issue</h2>
            <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
              Your report will be sent to the developer. Please keep it between 10 and 2,000 characters.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            aria-label="Close report dialog"
            className="rounded-lg p-2 text-[#475569] hover:bg-[#F1F5F9] disabled:opacity-50 dark:text-[#94A3B8] dark:hover:bg-[#0B1120]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <section className="mt-5 rounded-lg border border-[#E2E8F0] p-4 dark:border-[#1E293B]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold">Rate Scholaris</h3>
              <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                {hasSavedRating ? 'You can update your rating anytime.' : 'How has your experience been?'}
              </p>
            </div>
            <div className="flex items-center gap-1" role="group" aria-label="Rate Scholaris from 1 to 5 stars">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-label={`${value} out of 5 stars`}
                  aria-pressed={rating === value}
                  disabled={loadingRating || savingRating}
                  onClick={() => {
                    setRating(value);
                    setRatingNotice(null);
                    setRatingError(null);
                  }}
                  className="rounded p-1 text-amber-500 hover:bg-amber-50 disabled:opacity-50 dark:hover:bg-amber-950/30"
                >
                  <Star className={`h-5 w-5 ${rating !== null && value <= rating ? 'fill-amber-400' : ''}`} />
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <div aria-live="polite" className="text-xs">
              {ratingNotice && <p role="status" className="text-emerald-700 dark:text-emerald-300">{ratingNotice}</p>}
              {ratingError && <p role="alert" className="text-red-700 dark:text-red-300">{ratingError}</p>}
              {!ratingNotice && !ratingError && rating !== null && <p className="text-[#64748B] dark:text-[#94A3B8]">{rating}/5 selected</p>}
            </div>
            <button
              type="button"
              onClick={() => void submitRating()}
              disabled={rating === null || loadingRating || savingRating}
              className="shrink-0 rounded-lg border border-[#2563EB]/40 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-950/30"
            >
              {savingRating ? 'Saving...' : hasSavedRating ? 'Update rating' : 'Submit rating'}
            </button>
          </div>
        </section>

        <form onSubmit={submitReport} className="mt-5 space-y-4">
          <label className="block text-xs font-medium">
            Report type
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm dark:border-[#1E293B] dark:bg-[#0B1120]"
            >
              <option value="bug">Bug or technical issue</option>
              <option value="account">Account or access issue</option>
              <option value="suggestion">Suggestion</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label className="block text-xs font-medium">
            Description
            <textarea
              required
              minLength={10}
              maxLength={2000}
              rows={5}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Describe the issue or suggestion"
              className="mt-1.5 w-full resize-y rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm dark:border-[#1E293B] dark:bg-[#0B1120]"
            />
            <span className="mt-1 block text-right font-normal text-[#64748B] dark:text-[#94A3B8]" aria-live="polite">
              {message.length}/2,000
            </span>
          </label>

          {notice && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">{notice}</p>}
          {error && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={sending}
              className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-medium hover:bg-[#F8FAFC] disabled:opacity-50 dark:border-[#1E293B] dark:hover:bg-[#0B1120]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || message.trim().length < 10}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {sending ? 'Sending...' : 'Send report'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
