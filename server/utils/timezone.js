const TIMEZONE = 'Asia/Kolkata';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SCHEDULED_DAYS = new Set(['monday', 'thursday', 'saturday']);

function getISTParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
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

function getISTDateString(date = new Date()) {
  const parts = getISTParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function getISTWeekdayInfo(date = new Date()) {
  const parts = getISTParts(date);
  const dayLabel = parts.weekday;
  const dayKey = String(dayLabel || '').toLowerCase();
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  return {
    timezone: TIMEZONE,
    date: dateStr,
    dayLabel,
    dayKey,
    isScheduledDay: SCHEDULED_DAYS.has(dayKey),
  };
}

function getDayFromDateString(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return '';
  }
  return WEEKDAYS[dt.getUTCDay()] || '';
}

function formatDDMMYYYY(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return String(dateStr || '');
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y}`;
}

function capitalizeDay(dayKey) {
  const s = String(dayKey || '').trim().toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

function validateDayAccess(targetDayKey, dateStr, now = new Date()) {
  const ist = getISTWeekdayInfo(now);
  const targetKey = String(targetDayKey || '').trim().toLowerCase();
  const targetLabel = capitalizeDay(targetKey);
  const effectiveDate = String(dateStr || ist.date).trim();

  const dateWeekdayLabel = getDayFromDateString(effectiveDate);
  if (!dateWeekdayLabel) {
    return {
      allowed: false,
      code: 'INVALID_DATE',
      message: 'A valid date (YYYY-MM-DD) is required.',
    };
  }

  const dateWeekdayKey = dateWeekdayLabel.toLowerCase();
  const dateIsScheduledDay = SCHEDULED_DAYS.has(dateWeekdayKey);

  if (dateWeekdayKey !== targetKey) {
    const formattedDate = formatDDMMYYYY(effectiveDate);
    const message = dateIsScheduledDay
      ? `Selected date (${formattedDate}) is ${dateWeekdayLabel}. Please take attendance using the ${dateWeekdayLabel} Attendance Dashboard.`
      : `Selected date (${formattedDate}) is ${dateWeekdayLabel}. ${targetLabel} attendance can only be taken for ${targetLabel} dates (Scheduled days: Monday, Thursday, and Saturday).`;

    return {
      allowed: false,
      code: 'WRONG_WEEKDAY',
      message,
      selectedDate: effectiveDate,
      selectedDayKey: dateWeekdayKey,
      selectedDayLabel: dateWeekdayLabel,
      selectedIsScheduledDay: dateIsScheduledDay,
      currentDayKey: ist.dayKey,
      currentDayLabel: ist.dayLabel,
      currentDate: ist.date,
      currentIsScheduledDay: ist.isScheduledDay,
      targetDayKey: targetKey,
      targetDayLabel: targetLabel,
      timezone: TIMEZONE,
    };
  }

  return {
    allowed: true,
    date: effectiveDate,
    dayKey: dateWeekdayKey,
    dayLabel: dateWeekdayLabel,
    ist,
  };
}

module.exports = {
  TIMEZONE,
  SCHEDULED_DAYS,
  getISTDateString,
  getISTWeekdayInfo,
  getDayFromDateString,
  formatDDMMYYYY,
  validateDayAccess,
};
