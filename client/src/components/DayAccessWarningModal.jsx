import { AlertTriangle, ArrowRight, CalendarClock } from 'lucide-react';
import Modal from './Modal';
import { formatDDMMYYYY } from '../utils/dateUtils';

export default function DayAccessWarningModal({
  isOpen,
  onClose,
  warningMessage,
  targetDayLabel,
  selectedDateInfo,
  onGoToCorrectDay,
}) {
  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Wrong Attendance Day"
      subtitle="Each day dashboard accepts only dates that fall on that weekday."
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-4 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#FCD34D] bg-white text-[#B45309]">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#92400E] leading-relaxed">
              {warningMessage}
            </p>
            {targetDayLabel && (
              <p className="mt-1.5 text-xs text-[#B45309]">
                Blocked access to <strong>{targetDayLabel} Attendance</strong> for this date.
                Select a <strong>{targetDayLabel}</strong> date from the top date picker to open it.
              </p>
            )}
          </div>
        </div>

        {selectedDateInfo && (
          <div className="flex items-center justify-between rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8]">
              <CalendarClock className="h-4 w-4" />
              Selected Date
            </span>
            <span className="font-bold text-[#1E293B]">
              {selectedDateInfo.dayLabel}, {formatDDMMYYYY(selectedDateInfo.date)}
            </span>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end pt-1">
          <button type="button" onClick={onClose} className="btn-secondary min-h-[42px]">
            Close
          </button>
          {selectedDateInfo?.isScheduledDay ? (
            <button
              type="button"
              onClick={onGoToCorrectDay}
              className="btn-primary min-h-[42px]"
            >
              Go to {selectedDateInfo.dayLabel} Attendance
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
