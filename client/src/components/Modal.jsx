import { useEffect } from 'react';
import { X } from 'lucide-react';

export default function Modal({ isOpen, onClose, title, subtitle, children, maxWidth = 'max-w-md' }) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      {/* Light frosted ice-blue/white backdrop */}
      <div
        className="absolute inset-0 bg-[#DBEAFE]/55 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div
        className={`relative z-10 w-full ${maxWidth} animate-slide-up rounded-2xl border border-[#DBEAFE] bg-white p-6 shadow-hover`}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 id="modal-title" className="text-lg font-bold text-[#1E293B]">
              {title}
            </h2>
            {subtitle && <p className="mt-1 text-sm text-[#64748B]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E0ECFF] bg-[#F4F8FF] p-1.5 text-[#64748B] transition hover:bg-[#DBEAFE] hover:text-[#1D4ED8]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
