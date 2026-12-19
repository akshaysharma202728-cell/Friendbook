import React, { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { REPORT_REASONS } from '../../lib/constants';
import { submitReport } from '../../lib/socialApi';
import { formatReadableError } from '../../lib/firebase';
import type { UserProfile } from '../../types/social';

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  reporter: UserProfile;
  targetType: 'user' | 'post' | 'comment' | 'group' | 'page' | 'reel';
  targetId: string;
  targetLabel?: string;
  onSuccess?: (msg: string) => void;
}

export function ReportModal({
  open,
  onClose,
  reporter,
  targetType,
  targetId,
  targetLabel,
  onSuccess,
}: ReportModalProps) {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await submitReport({ reporter, targetType, targetId, reason, details });
      setDetails('');
      onSuccess?.('Report submitted for moderation review.');
      onClose();
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md bg-white dark:bg-[#242526] rounded-xl border border-slate-200 dark:border-[#3A3B3C] overflow-hidden animate-pop-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#3A3B3C]">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-[#E11D48]" />
            <h3 className="text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
              Report {targetType}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-[#3A3B3C] text-[#65676B] dark:text-[#B0B3B8]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {targetLabel && (
            <p className="text-sm text-[#65676B] dark:text-[#B0B3B8]">
              Reporting: <span className="font-semibold text-[#050505] dark:text-[#E4E6EB]">{targetLabel}</span>
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8] mb-1.5">
              Select a reason
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#3A3B3C] px-3 py-2.5 text-sm text-[#050505] dark:text-[#E4E6EB] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8] mb-1.5">
              Additional details (optional)
            </label>
            <textarea
              rows={3}
              maxLength={1000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share context so moderators can review faster..."
              className="w-full rounded-lg border border-slate-200 dark:border-[#3A3B3C] bg-[#F0F2F5] dark:bg-[#3A3B3C] px-3 py-2.5 text-sm text-[#050505] dark:text-[#E4E6EB] focus:outline-none focus:ring-2 focus:ring-[#1877F2] resize-none"
            />
          </div>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-[#65676B] dark:text-[#B0B3B8] hover:bg-slate-100 dark:hover:bg-[#3A3B3C]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
