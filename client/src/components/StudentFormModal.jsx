import { useState, useEffect } from 'react';
import { UserPlus, PencilLine, Loader2, CalendarCheck2 } from 'lucide-react';
import Modal from './Modal';
import { BATCH_DAYS_LABEL, BATCH_SECTIONS } from '../utils/dateUtils';

export default function StudentFormModal({
  isOpen,
  onClose,
  mode = 'add', // 'add' | 'edit'
  initialStudent = null,
  lockedBatchId = null,
  lockedSection = null,
  roomLabel = '',
  onSubmit,
  submitting = false,
}) {
  const isSectionLocked = mode === 'add' && Boolean(lockedSection && lockedBatchId);
  const [regNo, setRegNo] = useState('');
  const [name, setName] = useState('');
  const [batchId, setBatchId] = useState(1);
  const [section, setSection] = useState(BATCH_SECTIONS[1][0]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit' && initialStudent) {
      const bId = Number(initialStudent.batchId) || 1;
      setRegNo(initialStudent.regNo || '');
      setName(initialStudent.name || '');
      setBatchId(bId);
      setSection(initialStudent.section || BATCH_SECTIONS[bId][0]);
    } else if (isSectionLocked) {
      setRegNo('');
      setName('');
      setBatchId(Number(lockedBatchId));
      setSection(lockedSection);
    } else {
      setRegNo('');
      setName('');
      setBatchId(1);
      setSection(BATCH_SECTIONS[1][0]);
    }
    setError('');
  }, [isOpen, mode, initialStudent, isSectionLocked, lockedBatchId, lockedSection]);

  const handleBatchChange = (nextBatchId) => {
    const id = Number(nextBatchId);
    setBatchId(id);
    const secs = BATCH_SECTIONS[id] || [];
    setSection(secs[0] || '');
  };

  const filteredSections = BATCH_SECTIONS[batchId] || [];

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanReg = regNo.trim().toUpperCase();
    if (!cleanReg) {
      setError('Registration Number is required.');
      return;
    }
    if (![1, 2, 3].includes(Number(batchId))) {
      setError('Please select a Batch.');
      return;
    }

    setError('');
    try {
      await onSubmit({
        regNo: cleanReg,
        name: name.trim(),
        batchId: Number(batchId),
        section: section || filteredSections[0],
      });
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not save student.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        mode === 'add'
          ? isSectionLocked
            ? `Add Student to Section ${lockedSection}`
            : 'Add Student'
          : 'Edit Student Details'
      }
      subtitle={
        mode === 'add'
          ? isSectionLocked
            ? `Student will be added permanently to Section ${lockedSection} (Batch ${lockedBatchId}${roomLabel ? `, ${roomLabel}` : ''}).`
            : 'Add a new student to MongoDB Atlas. They will automatically appear in their scheduled days.'
          : 'Update Registration Number or Student Name in MongoDB Atlas.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-medium text-[#991B1B]">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#64748B]">
            Registration Number <span className="text-[#2563EB]">*</span>
          </label>
          <input
            type="text"
            value={regNo}
            onChange={(e) => setRegNo(e.target.value.toUpperCase())}
            placeholder="e.g., 251FA04001"
            className="input-light font-mono font-semibold tracking-wide min-h-[44px]"
            autoFocus
            required
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#64748B]">
            Student Name <span className="text-[#94A3B8] font-normal">(Optional)</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter full student name"
            className="input-light min-h-[44px]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#64748B]">
              Batch <span className="text-[#2563EB]">*</span>
            </label>
            <select
              value={batchId}
              onChange={(e) => handleBatchChange(e.target.value)}
              className="input-light font-semibold min-h-[44px] disabled:bg-[#F1F5F9] disabled:text-[#475569] disabled:cursor-not-allowed"
              disabled={mode === 'edit' || isSectionLocked}
              required
            >
              <option value={1}>Batch 1</option>
              <option value={2}>Batch 2</option>
              <option value={3}>Batch 3</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#64748B]">
              Section <span className="text-[#2563EB]">*</span>
            </label>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="input-light font-semibold min-h-[44px] disabled:bg-[#F1F5F9] disabled:text-[#475569] disabled:cursor-not-allowed"
              disabled={mode === 'edit' || isSectionLocked}
            >
              {filteredSections.map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isSectionLocked && roomLabel && (
          <div className="flex items-center justify-between rounded-xl border border-[#E0ECFF] bg-[#F8FBFF] px-3.5 py-2.5 text-xs">
            <span className="font-bold uppercase tracking-wide text-[#64748B]">Assigned Room</span>
            <span className="font-bold text-[#1D4ED8]">{roomLabel}</span>
          </div>
        )}

        {mode === 'add' && (
          <div className="flex items-center gap-2 rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-3.5 py-2.5 text-xs font-semibold text-[#1D4ED8]">
            <CalendarCheck2 className="h-4 w-4 shrink-0" />
            <span>{BATCH_DAYS_LABEL[batchId]}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-[44px]"
            disabled={submitting}
          >
            Cancel
          </button>
          <button type="submit" className="btn-primary min-h-[44px]" disabled={submitting}>
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === 'add' ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <PencilLine className="h-4 w-4" />
            )}
            {submitting ? 'Saving...' : mode === 'add' ? 'Add Student' : 'Save Changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
