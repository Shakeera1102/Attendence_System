import { CheckCircle2, Loader2, Send } from 'lucide-react';
import Modal from './Modal';
import { formatDDMMYYYY } from '../utils/dateUtils';

export default function SubmitAttendanceModal({
  isOpen,
  onClose,
  onConfirm,
  submitting = false,
  dayLabel,
  date,
  totalStudents,
  presentCount,
  absentCount,
  confirmedSectionsCount,
  pendingSectionsCount,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={submitting ? undefined : onClose}
      title="Submit Attendance?"
      subtitle={`Are you sure you want to submit attendance for ${dayLabel}, ${formatDDMMYYYY(date)}?`}
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] p-3">
            <p className="text-[11px] font-bold uppercase text-[#1D4ED8]">Total</p>
            <p className="mt-0.5 text-xl font-extrabold text-[#1E293B]">{totalStudents}</p>
          </div>
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3">
            <p className="text-[11px] font-bold uppercase text-[#065F46]">Present</p>
            <p className="mt-0.5 text-xl font-extrabold text-[#065F46]">{presentCount}</p>
          </div>
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3">
            <p className="text-[11px] font-bold uppercase text-[#991B1B]">Absent</p>
            <p className="mt-0.5 text-xl font-extrabold text-[#991B1B]">{absentCount}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-center">
          <div className="rounded-xl border border-[#A7F3D0] bg-white p-3">
            <p className="text-[11px] font-bold uppercase text-[#065F46]">Confirmed Sections</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#065F46]">{confirmedSectionsCount}</p>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <p className="text-[11px] font-bold uppercase text-[#475569]">Pending Sections</p>
            <p className="mt-0.5 text-lg font-extrabold text-[#1E293B]">{pendingSectionsCount}</p>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-xs font-medium text-[#065F46]">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            Once submitted, attendance for <strong>{dayLabel}</strong> ({formatDDMMYYYY(date)}) is
            finalized and saved permanently in reports and history.
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-secondary min-h-[44px]"
          >
            Go Back
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className="btn-primary min-h-[44px]"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {submitting ? 'Submitting...' : 'Yes, Submit Attendance'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
