import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogOut, Sparkles, UserCircle2 } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { useAuth } from '../context/AuthContext';

export default function Navbar({
  showBack = false,
  backTo = '/dashboard',
  backLabel = 'Back',
}) {
  const { user, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const handleBack = () => {
    // React Router tracks in-app history index in window.history.state.idx
    const hasInAppHistory =
      typeof window !== 'undefined' &&
      typeof window.history.state?.idx === 'number' &&
      window.history.state.idx > 0;

    if (hasInAppHistory) {
      navigate(-1);
    } else {
      navigate(backTo);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E0ECFF] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {showBack && (
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 sm:px-3 text-xs sm:text-sm font-semibold text-[#1D4ED8] transition hover:bg-[#DBEAFE] shrink-0 active:scale-[0.98]"
              aria-label={backLabel}
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="hidden md:inline">{backLabel}</span>
              <span className="md:hidden">Back</span>
            </button>
          )}

          <Link
            to={isAuthenticated ? '/dashboard' : '/'}
            className="flex items-center gap-2 sm:gap-3 min-w-0"
          >
            <BrandLogo />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs sm:text-base font-extrabold tracking-tight text-[#1E293B]">
                Vignan Coding Club
              </p>
              <p className="truncate text-[10px] sm:text-xs font-semibold text-[#2563EB]">
                Attendance System
              </p>
            </div>
          </Link>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAuthenticated ? (
            <>
              <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-3 py-1.5">
                <UserCircle2 className="h-4 w-4 text-[#2563EB] shrink-0" />
                <span className="text-xs font-semibold text-[#1E40AF] max-w-[160px] lg:max-w-[200px] truncate">
                  {user?.email}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-2.5 sm:px-3.5 text-xs sm:text-sm font-semibold text-[#991B1B] transition hover:bg-[#FEE2E2] active:scale-[0.98]"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className="hidden xs:inline sm:inline">Logout</span>
              </button>
            </>
          ) : (
            <Link to="/login" className="btn-primary h-9 px-3.5 sm:px-4 text-xs sm:text-sm">
              <Sparkles className="h-4 w-4" />
              Login
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
