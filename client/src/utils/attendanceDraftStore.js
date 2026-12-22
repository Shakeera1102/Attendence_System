const STORAGE_PREFIX = 'vcc_attendance_draft_v1';

export function getDraftStorageKey(dayKey, date) {
  return `${STORAGE_PREFIX}:${String(dayKey || '').toLowerCase()}:${String(date || '')}`;
}

export function loadLocalDraft(dayKey, date) {
  if (!dayKey || !date) return null;
  try {
    const raw = window.localStorage.getItem(getDraftStorageKey(dayKey, date));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (
      String(parsed.dayKey || '').toLowerCase() !== String(dayKey).toLowerCase() ||
      parsed.date !== date
    ) {
      return null;
    }
    return {
      dayKey: parsed.dayKey,
      date: parsed.date,
      topic: typeof parsed.topic === 'string' ? parsed.topic : '',
      entries: parsed.entries && typeof parsed.entries === 'object' ? parsed.entries : {},
      updatedAt: Number(parsed.updatedAt || 0),
    };
  } catch {
    return null;
  }
}

export function saveLocalDraft(dayKey, date, draft) {
  if (!dayKey || !date) return;
  try {
    const payload = {
      dayKey: String(dayKey).toLowerCase(),
      date,
      topic: typeof draft.topic === 'string' ? draft.topic : '',
      entries: draft.entries && typeof draft.entries === 'object' ? draft.entries : {},
      updatedAt: Number(draft.updatedAt || Date.now()),
    };
    window.localStorage.setItem(getDraftStorageKey(dayKey, date), JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-browsing failures silently; UI keeps state in memory
  }
}

export function clearLocalDraft(dayKey, date) {
  if (!dayKey || !date) return;
  try {
    window.localStorage.removeItem(getDraftStorageKey(dayKey, date));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Conflict-free merge between locally stored draft entries and server records.
 * Keeps whichever selection has the newer `clientUpdatedAt` timestamp per student
 * so stale server responses can never overwrite newer local selections.
 */
export function mergeDraftEntries(serverRecords = [], localEntries = {}, lockedSections = new Set()) {
  const merged = {};
  const pendingToSync = [];

  for (const rec of serverRecords) {
    if (!rec || !rec.studentId) continue;
    const sid = String(rec.studentId);
    merged[sid] = {
      studentId: sid,
      regNo: String(rec.regNo || '').trim().toUpperCase(),
      name: String(rec.name || '').trim(),
      section: String(rec.section || '').trim(),
      batchId: rec.batchId,
      batchName: rec.batchName || '',
      room: String(rec.room || '').trim(),
      status: rec.status || 'Unmarked',
      clientUpdatedAt: Number(rec.clientUpdatedAt || 0),
      synced: true,
    };
  }

  for (const [sid, local] of Object.entries(localEntries || {})) {
    if (!local || !sid) continue;
    const server = merged[sid];
    const section = String(local.section || server?.section || '').trim();

    // Confirmed sections are authoritative on server
    if (lockedSections.has(section)) continue;

    const localTs = Number(local.clientUpdatedAt || 0);
    const serverTs = Number(server?.clientUpdatedAt || 0);

    if (!server || localTs > serverTs || (localTs === serverTs && local.synced === false && local.status !== server.status)) {
      const entry = {
        ...server,
        ...local,
        studentId: sid,
        section,
        clientUpdatedAt: localTs,
        synced: Boolean(local.synced && server && local.status === server.status),
      };
      merged[sid] = entry;
      if (!entry.synced) {
        pendingToSync.push(entry);
      }
    }
  }

  return { merged, pendingToSync };
}

export function entriesToStatusMap(entries = {}) {
  const map = {};
  for (const [sid, entry] of Object.entries(entries || {})) {
    if (entry && entry.status && entry.status !== 'Unmarked') {
      map[sid] = entry.status;
    }
  }
  return map;
}
