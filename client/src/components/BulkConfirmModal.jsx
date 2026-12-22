import { AlertTriangle, CheckCheck, RotateCcw, XCircle } from 'lucide-react';
import Modal from './Modal';

export default function BulkConfirmModal({ pendingAction, onClose, onConfirm }) {
  if (!pendingAction) return null;

  const {
    scopeLabel,
    isGlobal,
    targetStatus,
    totalCount,
    overwriteCount,
    presentCount,
    absentCount,
    unmarkedCount,
  } = pendingAction;

  const isReset = targetStatus === 'Unmarked';
  const isPresent = targetStatus === 'Present';

  const title = isReset
    ? `Reset marks for ${scopeLabel}?`
    : `Mark all ${targetStatus} for ${scopeLabel}?`;

  const subtitle = isGlobal
    ? 'This global action updates every student in this attendance session across all sections and batches.'
    : `This action updates only students belonging to ${scopeLabel}.`;

  const alertClasses = isReset
    ? 'border-[#FCD34D] bg-[#FFFBEB] text-[#92400E]'
    : isPresent
    ? 'border-[#6EE7B7] bg-[#ECFDF5] text-[#065F46]'
    : 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]';

  const confirmBtnClasses = isReset
    ? 'inline-flex items-center justify-center gap-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-4 py-2.5 text-sm font-semibold text-[#92400E] transition hover:bg-[#FDE68A] active:scale-[0.98]'
    : isPresent
    ? 'inline-flex items-center justify-center gap-2 rounded-xl border border-[#059669] bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#047857] active:scale-[0.98]'
    : 'inline-flex items-center justify-center gap-2 rounded-xl border border-[#DC2626] bg-[#DC2626] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#B91C1C] active:scale-[0.98]';

  return (
    <Modal isOpen={Boolean(pendingAction)} onClose={onClose} title={title} subtitle={subtitle}>
      <div className="space-y-4">
        <div className={`rounded-xl border p-4 flex items-start gap-3 ${alertClasses}`}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/90 border border-current/15">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <div className="min-w-0 text-sm leading-relaxed">
            {isReset ? (
              <p>
                <strong>{overwriteCount}</strong> existing{' '}
                {overwriteCount === 1 ? 'selection' : 'selections'} will be cleared back to{' '}
                <strong>Unmarked</strong>.
              </p>
            ) : (
              <p>
                <strong>{overwriteCount}</strong> existing{' '}
                {overwriteCount === 1 ? 'selection' : 'selections'} will be overwritten as{' '}
                <strong>{targetStatus}</strong>
                {unmarkedCount > 0 ? (
                  <>
                    , and <strong>{unmarkedCount}</strong> unmarked{' '}
                    {unmarkedCount === 1 ? 'student' : 'students'} will be marked{' '}
                    <strong>{targetStatus}</strong>.
                  </>
                ) : (
                  '.'
                )}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-2.5">
            <p className="text-[11px] font-bold uppercase text-[#065F46]">Present</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#065F46]">{presentCount}</p>
          </div>
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-2.5">
            <p className="text-[11px] font-bold uppercase text-[#991B1B]">Absent</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#991B1B]">{absentCount}</p>
          </div>
          <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-2.5">
            <p className="text-[11px] font-bold uppercase text-[#92400E]">Unmarked</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#92400E]">{unmarkedCount}</p>
          </div>
        </div>

        <p className="text-xs text-[#64748B]">
          Affects <strong>{totalCount}</strong> {totalCount === 1 ? 'student' : 'students'}. You can
          still change individual students afterward. Attendance is not saved until you click{' '}
          <strong>Submit Attendance</strong>.
        </p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end pt-1">
          <button type="button" onClick={onClose} className="btn-secondary min-h-[42px]">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={`${confirmBtnClasses} min-h-[42px]`}>
            {isReset ? (
              <RotateCcw className="h-4 w-4" />
            ) : isPresent ? (
              <CheckCheck className="h-4 w-4" />
            ) : (
              <XCircle className="h-4 w-4" />
            )}
            {isReset ? 'Yes, Reset Marks' : `Yes, Mark All ${targetStatus}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
