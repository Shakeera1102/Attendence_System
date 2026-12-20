import { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = 'success', duration = 3500) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      if (duration > 0) {
        setTimeout(() => removeToast(id), duration);
      }
    },
    [removeToast]
  );

  const styles = {
    success: {
      wrapper: 'border-[#A7F3D0] bg-white text-[#065F46]',
      iconBg: 'bg-[#D1FAE5] text-[#065F46]',
      Icon: CheckCircle2,
    },
    error: {
      wrapper: 'border-[#FECACA] bg-white text-[#991B1B]',
      iconBg: 'bg-[#FEE2E2] text-[#991B1B]',
      Icon: AlertCircle,
    },
    info: {
      wrapper: 'border-[#BFDBFE] bg-white text-[#1D4ED8]',
      iconBg: 'bg-[#DBEAFE] text-[#2563EB]',
      Icon: Info,
    },
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-20 sm:bottom-5 right-4 sm:right-5 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100%-2rem)] sm:w-full"
      >
        {toasts.map((toast) => {
          const cfg = styles[toast.type] || styles.info;
          const Icon = cfg.Icon;
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto animate-slide-up flex items-center gap-3 rounded-2xl border px-4 py-3 shadow-card ${cfg.wrapper}`}
            >
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${cfg.iconBg}`}>
                <Icon className="h-4 w-4" />
              </span>
              <p className="flex-1 text-sm font-medium leading-snug">{toast.message}</p>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                className="rounded-lg p-1 text-[#94A3B8] transition hover:bg-[#EFF6FF] hover:text-[#1E293B]"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
