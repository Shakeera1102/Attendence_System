import { useState, useEffect } from 'react';
import { CheckCircle2, Loader2, LockOpen } from 'lucide-react';
import Modal from './Modal';

export default function SectionConfirmModal({
  action, // { mode: 'confirm'|'reopen', section, batchName, room, total, present, absent }
  onClose,
  onConfirm,
  busy = false,
}) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (action) setReason('');
  }, [action]);

  if (!action) return null;

  const isReopen = action.mode === 'reopen';

  return (
    <Modal
      isOpen={Boolean(action)}
      onClose={busy ? undefined : onClose}
      title={
        isReopen
          ? `Reopen Section ${action.section}?`
          : `Confirm Section ${action.section} Attendance?`
      }
      subtitle={
        isReopen
          ? 'This will unlock the section for edits and record an audit log entry. Existing marks will be preserved.'
          : `${action.batchName}${action.room ? ` • ${action.room}` : ''} • Finalizing this section does not submit the entire day yet.`
      }
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] p-2.5">
            <p className="text-[11px] font-bold uppercase text-[#1D4ED8]">Total</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#1E293B]">{action.total}</p>
          </div>
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-2.5">
            <p className="text-[11px] font-bold uppercase text-[#065F46]">Present</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#065F46]">{action.present}</p>
          </div>
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-2.5">
            <p className="text-[11px] font-bold uppercase text-[#991B1B]">Absent</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#991B1B]">{action.absent}</p>
          </div>
        </div>

        {isReopen ? (
          <div>
            <label
              htmlFor="reopen-reason"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
            >
              Reason for Reopening <span className="font-normal text-[#94A3B8]">(Optional)</span>
            </label>
            <input
              id="reopen-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Late student arrived / marking correction"
              className="input-light min-h-[42px]"
              maxLength={300}
            />
          </div>
        ) : (
          <p className="text-xs text-[#64748B] leading-relaxed">
            Once confirmed, <strong>Section {action.section}</strong> will be locked as Completed
            and saved in the database. You can still reopen it before final submission if a
            correction is needed.
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end pt-1">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary min-h-[42px]">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(isReopen ? reason.trim() : undefined)}
            className={
              isReopen
                ? 'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#F59E0B] bg-[#FEF3C7] px-4 py-2 text-sm font-bold text-[#92400E] transition hover:bg-[#FDE68A] disabled:opacity-60'
                : 'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#059669] bg-[#059669] px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-[#047857] disabled:opacity-60'
            }
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isReopen ? (
              <LockOpen className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {busy
              ? isReopen
                ? 'Reopening...'
                : 'Confirming...'
              : isReopen
              ? 'Yes, Reopen Section'
              : 'Confirm Section Attendance'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
