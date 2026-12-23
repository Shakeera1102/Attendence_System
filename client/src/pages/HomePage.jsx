import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Phone,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

const DAY_STYLES = {
  monday: {
    accent: 'from-[#EFF6FF] to-white border-[#BFDBFE]',
    pill: 'bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]',
  },
  thursday: {
    accent: 'from-[#E0E7FF]/75 to-white border-[#C7D2FE]',
    pill: 'bg-[#E0E7FF] text-[#3730A3] border-[#C7D2FE]',
  },
  saturday: {
    accent: 'from-[#E0F2FE]/80 to-white border-[#BAE6FD]',
    pill: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
  },
};

const CAPABILITIES = [
  {
    icon: Smartphone,
    title: 'Mobile-First Roll Call',
    desc: 'Feels like a native app on phones with stacked student cards, large touch targets, and a sticky submit bar.',
    bg: 'bg-[#DBEAFE] text-[#1D4ED8]',
  },
  {
    icon: Users,
    title: 'Centralized Student Roster',
    desc: 'Add students once on the Dashboard and they automatically sync to their assigned weekly club days.',
    bg: 'bg-[#D1FAE5] text-[#065F46]',
  },
  {
    icon: BarChart3,
    title: 'Date-Range Analytics',
    desc: 'Filter attendance percentages across any custom Start Date to End Date by Day or Batch.',
    bg: 'bg-[#E0E7FF] text-[#3730A3]',
  },
  {
    icon: FileSpreadsheet,
    title: 'Instant Excel & PDF Exports',
    desc: 'Download clean 4-column reports (Reg No, Name, Batch Name, Attendance %) in one tap.',
    bg: 'bg-[#E0F2FE] text-[#0369A1]',
  },
];

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadLiveSummary() {
      setLoadingSummary(true);
      setSummaryError(false);
      try {
        const res = await api.get('/days/public-summary');
        if (active) {
          setSummary(res.data);
        }
      } catch {
        if (active) {
          setSummaryError(true);
        }
      } finally {
        if (active) {
          setLoadingSummary(false);
        }
      }
    }

    loadLiveSummary();
    return () => {
      active = false;
    };
  }, []);

  const scheduleCards = (summary?.days || []).map((d) => ({
    dayKey: d.dayKey,
    day: d.dayLabel,
    batches: d.batchLabel,
    total: d.totalStudents,
    time: d.time,
    accent: DAY_STYLES[d.dayKey]?.accent || DAY_STYLES.monday.accent,
    pill: DAY_STYLES[d.dayKey]?.pill || DAY_STYLES.monday.pill,
    groups: (d.batches || []).map((b) => ({
      name: b.batchName,
      count: b.studentCount,
      sections: (b.sections || []).join(', '),
    })),
  }));

  const batchStats = summary?.batches || [];
  const totalStudentsLabel =
    summary !== null ? summary.totalStudents : loadingSummary ? '…' : '—';
  const totalSectionsLabel =
    summary !== null ? summary.totalSections : loadingSummary ? '…' : '—';
  const sessionWindowLabel = scheduleCards[0]?.time || '03:00 PM – 03:45 PM';

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* Powerful Split Hero Section */}
        <section className="mx-auto max-w-7xl px-4 pt-10 pb-12 sm:px-6 sm:pt-14 lg:px-8 lg:pt-16">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            {/* Left Column: Headline & Primary CTA */}
            <div className="lg:col-span-7 text-center lg:text-left">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#BFDBFE] bg-white px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-[#2563EB] shadow-sm">
                <Sparkles className="h-3.5 w-3.5" />
                Vignan University • II Year B.Tech (Sem-II)
              </div>

              <h1 className="text-4xl font-extrabold tracking-tight text-[#1E293B] sm:text-5xl lg:text-[54px] lg:leading-[1.1]">
                Smart Attendance for{' '}
                <span className="bg-gradient-to-r from-[#2563EB] via-[#3B82F6] to-[#4F46E5] bg-clip-text text-transparent">
                  Vignan Coding Club
                </span>
              </h1>

              <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#64748B] sm:text-lg lg:mx-0">
                Built for speed and accuracy across all{' '}
                <strong>{totalStudentsLabel} students</strong> and{' '}
                <strong>{totalSectionsLabel} sections</strong>. Record Monday, Thursday, and
                Saturday sessions from any phone or laptop, manage rosters in MongoDB Atlas, and
                export clean 4-column Excel &amp; PDF reports effortlessly.
              </p>

              <div className="mt-8 flex flex-col items-center justify-center gap-3.5 sm:flex-row lg:justify-start">
                <Link
                  to={isAuthenticated ? '/dashboard' : '/login'}
                  className="btn-primary min-h-[48px] px-8 py-3.5 text-base w-full sm:w-auto"
                >
                  {isAuthenticated ? 'Open Dashboard' : 'Login to Portal'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#schedule"
                  className="btn-secondary min-h-[48px] px-7 py-3.5 text-base w-full sm:w-auto"
                >
                  View Weekly Schedule
                </a>
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-xs font-semibold text-[#475569] lg:justify-start">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#059669]" />
                  JWT Secured Coordinator Access
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#2563EB]" />
                  Real-Time MongoDB Atlas Sync
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-[#4F46E5]" />
                  4-Column Excel &amp; PDF Reports
                </span>
              </div>
            </div>

            {/* Right Column: Live Cohort Snapshot Panel */}
            <div className="lg:col-span-5">
              <div className="club-card overflow-hidden border-[#BFDBFE] shadow-hover">
                <div className="bg-gradient-to-r from-[#2563EB] to-[#3B82F6] px-6 py-4 text-white flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-blue-100">
                      Session Window
                    </p>
                    <p className="text-lg font-extrabold">{sessionWindowLabel}</p>
                  </div>
                  <span className="rounded-xl bg-white/20 px-3 py-1.5 text-xs font-bold backdrop-blur-sm">
                    {summary !== null
                      ? `${summary.totalStudents} Total Students`
                      : loadingSummary
                      ? 'Loading...'
                      : 'Unavailable'}
                  </span>
                </div>

                <div className="p-5 sm:p-6 space-y-3 bg-white">
                  {loadingSummary ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-sm font-semibold text-[#64748B]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                      Loading live counts...
                    </div>
                  ) : summaryError ? (
                    <div className="rounded-xl border border-[#E0ECFF] bg-[#F8FBFF] px-4 py-8 text-center text-sm font-medium text-[#64748B]">
                      Live cohort counts are currently unavailable.
                    </div>
                  ) : (
                    <>
                      {scheduleCards.map((item) => (
                        <div
                          key={item.dayKey}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#E0ECFF] bg-[#F8FBFF] px-4 py-3"
                        >
                          <div>
                            <p className="text-sm font-extrabold text-[#1E293B]">{item.day}</p>
                            <p className="text-xs font-semibold text-[#2563EB]">{item.batches}</p>
                          </div>
                          <span className="rounded-full border border-[#DBEAFE] bg-white px-3 py-1 text-xs font-extrabold text-[#1D4ED8] shadow-sm">
                            {item.total} Students
                          </span>
                        </div>
                      ))}

                      <div className="pt-2 grid grid-cols-3 gap-2 text-center">
                        {batchStats.map((b) => (
                          <div
                            key={b.batchId}
                            className="rounded-xl border border-[#E0ECFF] bg-[#EFF6FF] py-2.5 px-2"
                          >
                            <p className="text-lg font-extrabold text-[#1D4ED8]">
                              {b.studentCount}
                            </p>
                            <p className="text-[11px] font-bold text-[#64748B]">{b.batchName}</p>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 4 Capability Cards */}
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map((c) => {
              const Icon = c.icon;
              return (
                <div
                  key={c.title}
                  className="club-card p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-hover"
                >
                  <span className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl ${c.bg}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="text-base font-bold text-[#1E293B]">{c.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#64748B]">{c.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Strict Day-to-Batch Schedule Cards */}
        <section id="schedule" className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
          <div className="mb-8 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-1 text-xs font-bold text-[#1D4ED8]">
              <CalendarClock className="h-3.5 w-3.5" />
              Official Weekly Batch Mapping
            </span>
            <h2 className="mt-3 text-2xl font-extrabold text-[#1E293B] sm:text-3xl">
              Three Scheduled Days, Seamlessly Organized
            </h2>
          </div>

          {loadingSummary ? (
            <div className="club-card flex items-center justify-center gap-2 py-12 text-sm font-semibold text-[#64748B]">
              <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
              Loading weekly schedule...
            </div>
          ) : summaryError ? (
            <div className="club-card px-6 py-10 text-center text-sm font-medium text-[#64748B]">
              Unable to load live weekly schedule counts right now.
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-3">
              {scheduleCards.map((card) => (
                <div
                  key={card.dayKey}
                  className={`rounded-2xl border bg-gradient-to-br p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-hover ${card.accent}`}
                >
                  <div className="flex items-start justify-between gap-2 mb-4">
                    <div>
                      <span
                        className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${card.pill}`}
                      >
                        {card.batches}
                      </span>
                      <h3 className="mt-2.5 text-2xl font-extrabold text-[#1E293B]">{card.day}</h3>
                    </div>
                    <div className="rounded-xl border border-[#DBEAFE] bg-white px-3 py-1.5 text-center">
                      <p className="text-lg font-extrabold leading-none text-[#1E293B]">{card.total}</p>
                      <p className="mt-0.5 text-[10px] font-bold uppercase text-[#64748B]">Students</p>
                    </div>
                  </div>

                  <p className="mb-4 flex items-center gap-1.5 text-xs font-semibold text-[#475569]">
                    <CalendarClock className="h-3.5 w-3.5 text-[#2563EB]" />
                    {card.time}
                  </p>

                  <div className="space-y-2.5">
                    {card.groups.map((g) => (
                      <div
                        key={g.name}
                        className="rounded-xl border border-[#E0ECFF] bg-white/90 px-3.5 py-2.5"
                      >
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="inline-flex items-center gap-1 text-[#1D4ED8]">
                            <Layers className="h-3.5 w-3.5" />
                            {g.name}
                          </span>
                          <span className="text-[#64748B]">{g.count} Students</span>
                        </div>
                        <p className="mt-1 text-xs font-semibold text-[#334155]">
                          Sections: {g.sections}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Clean Footer with Contact Details */}
      <footer className="border-t border-[#E0ECFF] bg-white/95 py-7">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="text-center sm:text-left">
            <p className="text-sm font-bold text-[#1E293B]">
              Vignan Coding Club Attendance System
            </p>
            <p className="mt-0.5 text-xs text-[#64748B]">
              © {new Date().getFullYear()} Vignan Foundation for Science, Technology & Research. All rights reserved.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-4 py-2 text-xs font-bold text-[#1E293B]">
              <User className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Name: Shaik Ajmal</span>
            </div>
            <a
              href="tel:7330606073"
              className="inline-flex items-center gap-2 rounded-full border border-[#BFDBFE] bg-white px-4 py-2 text-xs font-bold text-[#1D4ED8] shadow-sm transition hover:bg-[#EFF6FF]"
            >
              <Phone className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>7330606073</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
