const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const BATCH_SECTIONS = {
  1: ['II-1', 'II-2', 'II-4', 'II-8', 'II-14', 'II-15', 'II-17'],
  2: ['II-3', 'II-6', 'II-7', 'II-11', 'II-18'],
  3: ['II-5', 'II-9', 'II-10', 'II-12', 'II-13', 'II-16'],
};

export const BATCH_DAYS_LABEL = {
  1: 'Appears in Monday & Thursday',
  2: 'Appears in Monday & Saturday',
  3: 'Appears in Thursday & Saturday',
};

export const SECTION_TO_BATCH = {
  'II-1': 1,
  'II-2': 1,
  'II-4': 1,
  'II-8': 1,
  'II-14': 1,
  'II-15': 1,
  'II-17': 1,
  'II-3': 2,
  'II-6': 2,
  'II-7': 2,
  'II-11': 2,
  'II-18': 2,
  'II-5': 3,
  'II-9': 3,
  'II-10': 3,
  'II-12': 3,
  'II-13': 3,
  'II-16': 3,
};

export function getBatchNameForSection(section) {
  const id = SECTION_TO_BATCH[String(section || '').trim()];
  return id ? `Batch ${id}` : 'Unassigned';
}

export function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDayFromDateString(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAYS[dt.getUTCDay()] || '';
}

export function formatDisplayDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const DAY_THEMES = {
  monday: {
    headerBg: 'bg-gradient-to-br from-[#EFF6FF] via-[#F4F8FF] to-white',
    badgeBg: 'bg-[#DBEAFE] text-[#1D4ED8] border-[#BFDBFE]',
    sectionHeaderBg: 'bg-[#EFF6FF] border-[#DBEAFE]',
    sectionBadge: 'bg-white text-[#1D4ED8] border-[#BFDBFE]',
    accentText: 'text-[#2563EB]',
    chipBg: 'bg-[#EFF6FF] text-[#1E40AF] border-[#DBEAFE] hover:bg-[#DBEAFE]',
    dotColor: 'bg-[#2563EB]',
  },
  thursday: {
    headerBg: 'bg-gradient-to-br from-[#E0E7FF] via-[#EFF6FF] to-white',
    badgeBg: 'bg-[#E0E7FF] text-[#3730A3] border-[#C7D2FE]',
    sectionHeaderBg: 'bg-[#E0E7FF]/75 border-[#C7D2FE]',
    sectionBadge: 'bg-white text-[#3730A3] border-[#C7D2FE]',
    accentText: 'text-[#4F46E5]',
    chipBg: 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE] hover:bg-[#E0E7FF]',
    dotColor: 'bg-[#4F46E5]',
  },
  saturday: {
    headerBg: 'bg-gradient-to-br from-[#E0F2FE] via-[#EFF6FF] to-white',
    badgeBg: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
    sectionHeaderBg: 'bg-[#E0F2FE]/80 border-[#BAE6FD]',
    sectionBadge: 'bg-white text-[#0369A1] border-[#BAE6FD]',
    accentText: 'text-[#0284C7]',
    chipBg: 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD] hover:bg-[#E0F2FE]',
    dotColor: 'bg-[#0284C7]',
  },
};
