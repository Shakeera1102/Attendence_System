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

export const APP_TIMEZONE = 'Asia/Kolkata';
export const SCHEDULED_DAY_KEYS = ['monday', 'thursday', 'saturday'];

function getISTParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return map;
}

export function getISTDateString(date = new Date()) {
  const parts = getISTParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function getISTWeekdayInfo(date = new Date()) {
  const parts = getISTParts(date);
  const dayLabel = parts.weekday;
  const dayKey = String(dayLabel || '').toLowerCase();
  return {
    timezone: APP_TIMEZONE,
    date: `${parts.year}-${parts.month}-${parts.day}`,
    dayLabel,
    dayKey,
    isScheduledDay: SCHEDULED_DAY_KEYS.includes(dayKey),
  };
}

export function getTodayDateString() {
  return getISTDateString();
}

export function formatDDMMYYYY(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y}`;
}

export function getDateWeekdayInfo(dateStr) {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''));
  if (!valid) return null;
  const dayLabel = getDayFromDateString(dateStr);
  if (!dayLabel) return null;
  const dayKey = dayLabel.toLowerCase();
  return {
    date: dateStr,
    dayLabel,
    dayKey,
    isScheduledDay: SCHEDULED_DAY_KEYS.includes(dayKey),
  };
}

/**
 * Returns the most recent date (including `refDateStr`) matching `targetDayKey`
 * (e.g. monday, thursday, saturday).
 */
export function getMostRecentDateForDay(targetDayKey, refDateStr = getISTDateString()) {
  const targetIdx = WEEKDAYS.findIndex(
    (w) => w.toLowerCase() === String(targetDayKey || '').trim().toLowerCase()
  );
  if (targetIdx === -1 || !/^\d{4}-\d{2}-\d{2}$/.test(refDateStr)) return refDateStr;
  const [y, m, d] = refDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const diff = (dt.getUTCDay() - targetIdx + 7) % 7;
  dt.setUTCDate(dt.getUTCDate() - diff);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getDayAccessWarningMessage(targetDayKey, selectedInfo) {
  const info = selectedInfo || getISTWeekdayInfo();
  const target = String(targetDayKey || '').trim().toLowerCase();
  const targetLabel = target ? target.charAt(0).toUpperCase() + target.slice(1) : 'Selected';
  const formatted = formatDDMMYYYY(info.date);
  if (info.isScheduledDay) {
    return `Selected date (${formatted}) is ${info.dayLabel}. Please take attendance using the ${info.dayLabel} Attendance Dashboard.`;
  }
  return `Selected date (${formatted}) is ${info.dayLabel}. ${targetLabel} attendance can only be taken for ${targetLabel} dates (Scheduled days: Monday, Thursday, and Saturday).`;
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
