import { useState, useRef } from 'react';
import { UploadCloud, FileSpreadsheet, Loader2 } from 'lucide-react';
import Modal from './Modal';
import api from '../services/api';

export default function ImportModal({ isOpen, onClose, batch, onImported }) {
  const [file, setFile] = useState(null);
  const [defaultSection, setDefaultSection] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  const handleClose = () => {
    setFile(null);
    setError('');
    setUploading(false);
    onClose();
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a CSV or Excel (.xlsx/.xls) file.');
      return;
    }

    setError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (defaultSection) {
        formData.append('section', defaultSection);
      }

      const res = await api.post(`/batches/${batch.batchId}/import`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      onImported?.(res.data);
      handleClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to import student file.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={`Import Students — ${batch?.name || ''}`}
      subtitle="Bulk upload students via CSV or Excel (.xlsx / .xls). Columns: regNo, name, and optional section."
    >
      <form onSubmit={handleUpload} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-medium text-[#991B1B]">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#64748B]">
            Default Section (if missing in file)
          </label>
          <select
            value={defaultSection || batch?.sections?.[0] || ''}
            onChange={(e) => setDefaultSection(e.target.value)}
            className="input-light"
          >
            {(batch?.sections || []).map((sec) => (
              <option key={sec} value={sec}>
                Section {sec}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#BFDBFE] bg-[#F4F8FF] px-6 py-8 text-center transition hover:bg-[#EFF6FF]"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) {
                setFile(selected);
                setError('');
              }
            }}
          />
          {file ? (
            <>
              <span className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D1FAE5] text-[#065F46]">
                <FileSpreadsheet className="h-6 w-6" />
              </span>
              <p className="text-sm font-bold text-[#1E293B]">{file.name}</p>
              <p className="mt-1 text-xs text-[#64748B]">
                {(file.size / 1024).toFixed(1)} KB • Click to replace
              </p>
            </>
          ) : (
            <>
              <span className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DBEAFE] text-[#2563EB]">
                <UploadCloud className="h-6 w-6" />
              </span>
              <p className="text-sm font-semibold text-[#1E293B]">
                Click to select a CSV or Excel file
              </p>
              <p className="mt-1 text-xs text-[#94A3B8]">Maximum size: 5 MB</p>
            </>
          )}
        </button>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button type="button" onClick={handleClose} className="btn-secondary" disabled={uploading}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={uploading || !file}>
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UploadCloud className="h-4 w-4" />
            )}
            {uploading ? 'Importing...' : 'Upload & Import'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
