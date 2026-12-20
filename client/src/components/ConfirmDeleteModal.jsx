import { Trash2, Loader2, AlertTriangle } from 'lucide-react';
import Modal from './Modal';

export default function ConfirmDeleteModal({ isOpen, onClose, student, onConfirm, deleting = false }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Remove Student?"
      subtitle="This will permanently remove the student from MongoDB Atlas."
    >
      <div className="mb-5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#991B1B] border border-[#FECACA]">
          <AlertTriangle className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#991B1B] font-mono">{student?.regNo}</p>
          <p className="text-sm text-[#7F1D1D] truncate">
            {student?.name ? student.name : 'Name not provided'} • Section {student?.section}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2.5">
        <button type="button" onClick={onClose} className="btn-secondary" disabled={deleting}>
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={deleting}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FEE2E2] px-4 py-2.5 text-sm font-semibold text-[#991B1B] border border-[#FCA5A5] transition hover:bg-[#FECACA] active:scale-[0.98] disabled:opacity-60"
        >
          {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          {deleting ? 'Removing...' : 'Yes, Remove'}
        </button>
      </div>
    </Modal>
  );
}
