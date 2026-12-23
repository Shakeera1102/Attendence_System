const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const AttendanceRecord = require('../models/AttendanceRecord');
const Student = require('../models/Student');
const attendanceRoutes = require('../routes/attendance');
const { DAY_ALLOCATIONS, getRoomMapForDay } = require('../data/dayAllocations');
const { getISTWeekdayInfo, validateDayAccess } = require('../utils/timezone');

// Fixed timestamps in Asia/Kolkata (UTC+05:30)
const MONDAY_IST = new Date('2026-12-21T09:30:00+05:30'); // Monday 2026-12-21
const THURSDAY_IST = new Date('2026-12-24T09:30:00+05:30'); // Thursday 2026-12-24
const TUESDAY_IST = new Date('2026-12-22T09:30:00+05:30'); // Tuesday 2026-12-22

function queryResult(value) {
  return {
    select() { return this; },
    sort() { return this; },
    limit() { return this; },
    lean() { return Promise.resolve(value); },
  };
}

function matchesDoc(doc, filter) {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, cond] of Object.entries(filter)) {
    if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
      if ('$ne' in cond && doc[key] === cond.$ne) return false;
      if ('$gte' in cond && !(doc[key] >= cond.$gte)) return false;
      if ('$lte' in cond && !(doc[key] <= cond.$lte)) return false;
      if ('$in' in cond && !cond.$in.includes(doc[key])) return false;
    } else if (doc[key] !== cond) {
      return false;
    }
  }
  return true;
}

async function setupStatefulTestServer(t, roster, initialDocs = []) {
  const originalStudentFind = Student.find;
  const originalAttendanceFindOne = AttendanceRecord.findOne;
  const originalAttendanceFindOneAndUpdate = AttendanceRecord.findOneAndUpdate;
  const originalAttendanceFind = AttendanceRecord.find;
  const originalJwtSecret = process.env.JWT_SECRET;

  const docs = initialDocs.map((d) => structuredClone(d));
  let idCounter = docs.length + 1;
  process.env.JWT_SECRET = 'attendance-upgrade-test-secret';

  Student.find = (filter = {}) => {
    const filtered = roster.filter((st) => {
      if (filter.batchId?.$in && !filter.batchId.$in.includes(st.batchId)) return false;
      if (typeof filter.batchId === 'number' && st.batchId !== filter.batchId) return false;
      if (filter.section?.$in && !filter.section.$in.includes(st.section)) return false;
      if (typeof filter.section === 'string' && st.section !== filter.section) return false;
      return true;
    });
    return queryResult(filtered);
  };

  AttendanceRecord.findOne = (filter) => {
    const found = docs.find((d) => matchesDoc(d, filter)) || null;
    return queryResult(found ? structuredClone(found) : null);
  };

  AttendanceRecord.find = (filter) => {
    const found = docs.filter((d) => matchesDoc(d, filter)).map((d) => structuredClone(d));
    return queryResult(found);
  };

  AttendanceRecord.findOneAndUpdate = (filter, update, options = {}) => {
    let idx = docs.findIndex((d) => matchesDoc(d, filter));
    if (idx === -1) {
      if (!options.upsert) {
        return { lean: () => Promise.resolve(null) };
      }
      const created = {
        _id: `doc-${idCounter++}`,
        ...(filter.dayKey ? { dayKey: filter.dayKey } : {}),
        ...(filter.batchId ? { batchId: filter.batchId } : {}),
        ...(filter.date ? { date: filter.date } : {}),
        ...(update.$set || {}),
        updatedAt: new Date().toISOString(),
      };
      docs.push(created);
      return { lean: () => Promise.resolve(structuredClone(created)) };
    }

    const updated = {
      ...docs[idx],
      ...(update.$set || {}),
      updatedAt: new Date().toISOString(),
    };
    docs[idx] = updated;
    return { lean: () => Promise.resolve(structuredClone(updated)) };
  };

  const app = express();
  app.use(express.json());
  app.use('/api/attendance', attendanceRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    Student.find = originalStudentFind;
    AttendanceRecord.findOne = originalAttendanceFindOne;
    AttendanceRecord.findOneAndUpdate = originalAttendanceFindOneAndUpdate;
    AttendanceRecord.find = originalAttendanceFind;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  const address = server.address();
  const token = jwt.sign({ userId: 'coord-1' }, process.env.JWT_SECRET);
  return {
    baseUrl: `http://127.0.0.1:${address.port}/api/attendance`,
    token,
    docs,
  };
}

const SAMPLE_ROSTER = [
  { _id: 'st-1', batchId: 1, section: 'II-1', regNo: '231FA04001', name: 'Asha' },
  { _id: 'st-2', batchId: 1, section: 'II-1', regNo: '231FA04002', name: 'Bala' },
  { _id: 'st-3', batchId: 1, section: 'II-8', regNo: '231FA04003', name: 'Chitra' },
  { _id: 'st-4', batchId: 2, section: 'II-3', regNo: '231FA04004', name: 'Deepak' },
];

function makeRecord(st, status, clientUpdatedAt = 1000) {
  return {
    studentId: st._id,
    regNo: st.regNo,
    name: st.name,
    section: st.section,
    batchId: st.batchId,
    batchName: `Batch ${st.batchId}`,
    status,
    clientUpdatedAt,
  };
}

test('room allocations match the updated schedule (Room 312)', () => {
  const monMap = getRoomMapForDay('monday');
  assert.equal(monMap.get('II-1'), 'Room 301');
  assert.equal(monMap.get('II-6'), 'Room 312');
  assert.equal(monMap.get('II-8'), 'Room 312');
  assert.equal(monMap.get('II-17'), 'Room 312');
  assert.equal(monMap.get('II-3'), 'Room 305');
  assert.equal(DAY_ALLOCATIONS.monday.rooms.flatMap((r) => r.sections).length, 12);

  const thuMap = getRoomMapForDay('thursday');
  assert.equal(thuMap.get('II-1'), 'Room 301');
  assert.equal(thuMap.get('II-5'), 'Room 304');
  assert.equal(thuMap.get('II-8'), 'Room 312');
  assert.equal(thuMap.get('II-12'), 'Room 306');
  assert.equal(DAY_ALLOCATIONS.thursday.rooms.flatMap((r) => r.sections).length, 13);

  const satMap = getRoomMapForDay('saturday');
  assert.equal(satMap.get('II-6'), 'Room 301');
  assert.equal(satMap.get('II-5'), 'Room 312');
  assert.equal(satMap.get('II-18'), 'Room 305');
  assert.equal(DAY_ALLOCATIONS.saturday.rooms.flatMap((r) => r.sections).length, 11);
});

test('weekday validation enforces matching date weekday for any past or current date', () => {
  const thuInfo = getISTWeekdayInfo(THURSDAY_IST);
  assert.equal(thuInfo.dayKey, 'thursday');
  assert.equal(thuInfo.date, '2026-12-24');
  assert.equal(thuInfo.isScheduledDay, true);

  // Any Thursday date works on Thursday (including previous Thursday)
  assert.equal(validateDayAccess('thursday', '2026-12-24', THURSDAY_IST).allowed, true);
  assert.equal(validateDayAccess('thursday', '2026-12-17', TUESDAY_IST).allowed, true);

  // Previous Monday works on Monday even when today is Tuesday
  assert.equal(validateDayAccess('monday', '2026-12-14', TUESDAY_IST).allowed, true);
  assert.equal(validateDayAccess('monday', '2026-12-21', TUESDAY_IST).allowed, true);

  // Mismatched weekday is strictly rejected with clear message
  const satOnThu = validateDayAccess('saturday', '2026-12-24', THURSDAY_IST);
  assert.equal(satOnThu.allowed, false);
  assert.equal(
    satOnThu.message,
    'Selected date (24-12-2026) is Thursday. Please take attendance using the Thursday Attendance Dashboard.'
  );

  const monOnTue = validateDayAccess('monday', '2026-12-22', TUESDAY_IST);
  assert.equal(monOnTue.allowed, false);
  assert.equal(monOnTue.code, 'WRONG_WEEKDAY');
  assert.match(monOnTue.message, /Selected date \(22-12-2026\) is Tuesday/i);
});

test('backend rejects draft, confirm, and submit requests on mismatched date weekday', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: THURSDAY_IST.getTime() });
  const { baseUrl, token, docs } = await setupStatefulTestServer(t, SAMPLE_ROSTER);

  const draftRes = await fetch(`${baseUrl}/saturday/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-24', // Thursday date sent to Saturday dashboard
      updates: [makeRecord(SAMPLE_ROSTER[3], 'Present')],
    }),
  });
  assert.equal(draftRes.status, 403);
  const draftBody = await draftRes.json();
  assert.equal(
    draftBody.message,
    'Selected date (24-12-2026) is Thursday. Please take attendance using the Thursday Attendance Dashboard.'
  );

  const submitRes = await fetch(`${baseUrl}/monday`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-24',
      records: SAMPLE_ROSTER.map((st) => makeRecord(st, 'Present')),
    }),
  });
  assert.equal(submitRes.status, 403);
  assert.equal(docs.length, 0);
});

test('draft persistence merges updates safely and ignores stale timestamps', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: MONDAY_IST.getTime() });
  const { baseUrl, token } = await setupStatefulTestServer(t, SAMPLE_ROSTER);

  // Initial draft save
  const r1 = await fetch(`${baseUrl}/monday/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      topic: 'Recursion',
      updates: [makeRecord(SAMPLE_ROSTER[0], 'Present', 2000)],
    }),
  });
  assert.equal(r1.status, 200);
  const b1 = await r1.json();
  assert.equal(b1.status, 'draft');
  assert.equal(b1.appliedCount, 1);
  assert.equal(b1.records[0].status, 'Present');
  assert.equal(b1.records[0].room, 'Room 301');

  // Stale update must NOT overwrite newer timestamp
  const r2 = await fetch(`${baseUrl}/monday/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      updates: [makeRecord(SAMPLE_ROSTER[0], 'Absent', 1000)],
    }),
  });
  assert.equal(r2.status, 200);
  const b2 = await r2.json();
  assert.equal(b2.ignoredStaleCount, 1);
  assert.equal(b2.records.find((r) => r.studentId === 'st-1').status, 'Present');

  // Newer update DOES overwrite
  const r3 = await fetch(`${baseUrl}/monday/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      updates: [
        makeRecord(SAMPLE_ROSTER[0], 'Absent', 3000),
        makeRecord(SAMPLE_ROSTER[2], 'Present', 3001),
      ],
    }),
  });
  assert.equal(r3.status, 200);
  const b3 = await r3.json();
  assert.equal(b3.records.find((r) => r.studentId === 'st-1').status, 'Absent');
  assert.equal(b3.records.find((r) => r.studentId === 'st-3').room, 'Room 312');

  // Report excludes draft documents
  const reportRes = await fetch(
    `${baseUrl}/report?startDate=2026-12-21&endDate=2026-12-21&day=monday`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const reportBody = await reportRes.json();
  assert.equal(reportBody.sessionsMatched, 0);
});

test('full lifecycle: section confirm, lock, reopen audit, final submit, and duplicate protection', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: MONDAY_IST.getTime() });
  const { baseUrl, token } = await setupStatefulTestServer(t, SAMPLE_ROSTER);

  // Confirming II-1 with one unmarked student must be rejected
  const incompleteConfirm = await fetch(`${baseUrl}/monday/sections/II-1/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      records: [makeRecord(SAMPLE_ROSTER[0], 'Present', 1000)],
    }),
  });
  assert.equal(incompleteConfirm.status, 400);
  const incompleteBody = await incompleteConfirm.json();
  assert.equal(incompleteBody.code, 'SECTION_INCOMPLETE');
  assert.equal(incompleteBody.unmarkedCount, 1);

  // Confirm complete section II-1
  const confirm1 = await fetch(`${baseUrl}/monday/sections/II-1/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      records: [
        makeRecord(SAMPLE_ROSTER[0], 'Present', 1001),
        makeRecord(SAMPLE_ROSTER[1], 'Absent', 1002),
      ],
    }),
  });
  assert.equal(confirm1.status, 200);
  const confirm1Body = await confirm1.json();
  assert.equal(confirm1Body.confirmation.status, 'confirmed');
  assert.equal(confirm1Body.confirmation.present, 1);
  assert.equal(confirm1Body.confirmation.absent, 1);

  // Draft edit against confirmed section II-1 is blocked (409)
  const lockedEdit = await fetch(`${baseUrl}/monday/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      updates: [makeRecord(SAMPLE_ROSTER[0], 'Absent', 2000)],
    }),
  });
  assert.equal(lockedEdit.status, 409);

  // Final submit rejected while II-8 and II-3 remain pending
  const prematureSubmit = await fetch(`${baseUrl}/monday`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      records: SAMPLE_ROSTER.map((st) => makeRecord(st, 'Present', 2500)),
    }),
  });
  assert.equal(prematureSubmit.status, 400);
  const prematureBody = await prematureSubmit.json();
  assert.equal(prematureBody.code, 'SECTIONS_PENDING');
  assert.deepEqual(prematureBody.pendingSections.sort(), ['II-3', 'II-8']);

  // Reopen II-1 with reason, edit st-1 back to Present, confirm II-1 again
  const reopenRes = await fetch(`${baseUrl}/monday/sections/II-1/reopen`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ date: '2026-12-21', reason: 'Late correction' }),
  });
  assert.equal(reopenRes.status, 200);
  const reopenBody = await reopenRes.json();
  assert.equal(reopenBody.confirmation.status, 'pending');
  assert.equal(reopenBody.confirmation.reopenCount, 1);
  assert.equal(reopenBody.auditLog.some((e) => e.action === 'section_reopened'), true);

  const reconfirm1 = await fetch(`${baseUrl}/monday/sections/II-1/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      records: [
        makeRecord(SAMPLE_ROSTER[0], 'Present', 3001),
        makeRecord(SAMPLE_ROSTER[1], 'Present', 3002),
      ],
    }),
  });
  assert.equal(reconfirm1.status, 200);

  // Confirm remaining sections II-8 and II-3
  const confirm2 = await fetch(`${baseUrl}/monday/sections/II-8/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      records: [makeRecord(SAMPLE_ROSTER[2], 'Absent', 3003)],
    }),
  });
  assert.equal(confirm2.status, 200);

  const confirm3 = await fetch(`${baseUrl}/monday/sections/II-3/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      records: [makeRecord(SAMPLE_ROSTER[3], 'Present', 3004)],
    }),
  });
  assert.equal(confirm3.status, 200);

  // Final submission succeeds with exact deduplicated totals & Room 312
  const finalSubmit = await fetch(`${baseUrl}/monday`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      records: [
        ...SAMPLE_ROSTER.map((st) => makeRecord(st, st._id === 'st-3' ? 'Absent' : 'Present', 4000)),
        makeRecord(SAMPLE_ROSTER[0], 'Present', 4001), // duplicate entry
      ],
    }),
  });
  assert.equal(finalSubmit.status, 200);
  const finalBody = await finalSubmit.json();
  assert.equal(finalBody.attendance.status, 'submitted');
  assert.deepEqual(finalBody.summary, { total: 4, present: 3, absent: 1, unmarked: 0 });
  assert.equal(finalBody.attendance.records.find((r) => r.section === 'II-8').room, 'Room 312');

  // Duplicate final submission is rejected (409)
  const dupSubmit = await fetch(`${baseUrl}/monday`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      records: SAMPLE_ROSTER.map((st) => makeRecord(st, 'Present', 5000)),
    }),
  });
  assert.equal(dupSubmit.status, 409);

  // Report now includes the submitted session
  const reportRes = await fetch(
    `${baseUrl}/report?startDate=2026-12-21&endDate=2026-12-21&day=monday`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const reportBody = await reportRes.json();
  assert.equal(reportBody.sessionsMatched, 1);
  assert.equal(reportBody.totalStudents, 4);
});

test('historical records without status field are preserved in reports', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: MONDAY_IST.getTime() });
  const legacyDoc = {
    _id: 'legacy-1',
    dayKey: 'monday',
    date: '2026-12-14',
    day: 'Monday',
    topic: 'Legacy Session',
    records: [
      { studentId: 'st-1', regNo: '231FA04001', section: 'II-1', status: 'Present' },
    ],
    updatedAt: '2026-12-14T10:00:00.000Z',
  };
  const { baseUrl, token } = await setupStatefulTestServer(t, SAMPLE_ROSTER, [legacyDoc]);

  const reportRes = await fetch(
    `${baseUrl}/report?startDate=2026-12-14&endDate=2026-12-14&day=monday`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(reportRes.status, 200);
  const reportBody = await reportRes.json();
  assert.equal(reportBody.sessionsMatched, 1);
  assert.equal(reportBody.rows.find((r) => r.regNo === '231FA04001').percentageValue, 100);

  // Legacy record on previous Monday cannot be overwritten via draft (returns 409)
  const draftRes = await fetch(`${baseUrl}/monday/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-14',
      updates: [makeRecord(SAMPLE_ROSTER[0], 'Absent', 9999)],
    }),
  });
  assert.equal(draftRes.status, 409);
  const draftBody = await draftRes.json();
  assert.equal(draftBody.code, 'SESSION_ALREADY_SUBMITTED');
});

test('overall attendance report starts at 0% and calculates average across finalized sessions up to endDate', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: MONDAY_IST.getTime() });
  const initialDocs = [
    // Legacy batch record on 2026-12-14 (superseded by day-scoped record below)
    {
      _id: 'legacy-batch-1',
      batchId: 1,
      date: '2026-12-14',
      status: 'submitted',
      records: [{ studentId: 'st-1', regNo: '231FA04001', section: 'II-1', status: 'Absent' }],
      updatedAt: '2026-12-14T08:00:00.000Z',
    },
    // Day-scoped record on 2026-12-14: st-1 Present, st-2 Present, st-3 Absent
    {
      _id: 'day-mon-1',
      dayKey: 'monday',
      date: '2026-12-14',
      status: 'submitted',
      records: [
        { studentId: 'st-1', regNo: '231FA04001', section: 'II-1', status: 'Present' },
        { studentId: 'st-2', regNo: '231FA04002', section: 'II-1', status: 'Present' },
        { studentId: 'st-3', regNo: '231FA04003', section: 'II-8', status: 'Absent' },
      ],
      updatedAt: '2026-12-14T10:00:00.000Z',
    },
    // Day-scoped record on 2026-12-21: st-1 Present, st-2 Absent, st-3 Present
    {
      _id: 'day-mon-2',
      dayKey: 'monday',
      date: '2026-12-21',
      status: 'submitted',
      records: [
        { studentId: 'st-1', regNo: '231FA04001', section: 'II-1', status: 'Present' },
        { studentId: 'st-2', regNo: '231FA04002', section: 'II-1', status: 'Absent' },
        { studentId: 'st-3', regNo: '231FA04003', section: 'II-8', status: 'Present' },
      ],
      updatedAt: '2026-12-21T10:00:00.000Z',
    },
    // Unconfirmed draft on 2026-12-21 must be ignored
    {
      _id: 'draft-mon-ignore',
      dayKey: 'thursday',
      date: '2026-12-21',
      status: 'draft',
      records: [
        { studentId: 'st-4', regNo: '231FA04004', section: 'II-3', status: 'Absent' },
      ],
      updatedAt: '2026-12-21T11:00:00.000Z',
    },
  ];
  const { baseUrl, token } = await setupStatefulTestServer(t, SAMPLE_ROSTER, initialDocs);

  // Even when querying startDate=2026-12-21&endDate=2026-12-21, overall includes 2026-12-14 too
  const res = await fetch(
    `${baseUrl}/report?startDate=2026-12-21&endDate=2026-12-21&day=all&batchId=all`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.calculationScope, 'overall_up_to_end_date');
  assert.equal(body.baselineDate, '2026-12-14');

  const byReg = new Map(body.rows.map((r) => [r.regNo, r]));
  // st-1: Present both days (legacy Absent superseded) => 2/2 = 100.00%
  assert.equal(byReg.get('231FA04001').percentageValue, 100);
  assert.equal(byReg.get('231FA04001').attendancePercentage, '100.00%');
  assert.equal(byReg.get('231FA04001').totalSessions, 2);
  assert.equal(byReg.get('231FA04001').absent, 0);

  // st-2: Present then Absent => 1/2 = 50.00%
  assert.equal(byReg.get('231FA04002').percentageValue, 50);
  assert.equal(byReg.get('231FA04002').attendancePercentage, '50.00%');
  assert.equal(byReg.get('231FA04002').present, 1);
  assert.equal(byReg.get('231FA04002').absent, 1);

  // st-3: Absent then Present => 50.00%
  assert.equal(byReg.get('231FA04003').percentageValue, 50);

  // st-4: No finalized sessions (only draft) => starts at 0.00%
  assert.equal(byReg.get('231FA04004').percentageValue, 0);
  assert.equal(byReg.get('231FA04004').attendancePercentage, '0.00%');
  assert.equal(byReg.get('231FA04004').totalSessions, 0);
});

test('attendance percentage averages Present (100%) and Absent (0%) ignoring Unmarked and drafts', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: MONDAY_IST.getTime() });
  const initialDocs = [
    {
      _id: 'sess-1',
      dayKey: 'monday',
      date: '2026-12-07',
      status: 'submitted',
      records: [
        { studentId: 'st-1', regNo: '231FA04001', section: 'II-1', status: 'Present' }, // 100
        { studentId: 'st-2', regNo: '231FA04002', section: 'II-1', status: 'Present' }, // 100
        { studentId: 'st-3', regNo: '231FA04003', section: 'II-8', status: 'Unmarked' }, // ignored
      ],
      updatedAt: '2026-12-07T10:00:00.000Z',
    },
    {
      _id: 'sess-2',
      dayKey: 'monday',
      date: '2026-12-14',
      status: 'submitted',
      records: [
        { studentId: 'st-1', regNo: '231FA04001', section: 'II-1', status: 'Present' }, // 100
        { studentId: 'st-2', regNo: '231FA04002', section: 'II-1', status: 'Absent' },  // 0
      ],
      updatedAt: '2026-12-14T10:00:00.000Z',
    },
    {
      _id: 'sess-3',
      dayKey: 'monday',
      date: '2026-12-21',
      status: 'submitted',
      records: [
        { studentId: 'st-1', regNo: '231FA04001', section: 'II-1', status: 'Absent' },  // 0
        { studentId: 'st-2', regNo: '231FA04002', section: 'II-1', status: 'Present' }, // 100
      ],
      updatedAt: '2026-12-21T10:00:00.000Z',
    },
  ];
  const { baseUrl, token } = await setupStatefulTestServer(t, SAMPLE_ROSTER, initialDocs);

  const res = await fetch(
    `${baseUrl}/report?startDate=2026-12-07&endDate=2026-12-21&day=all&batchId=all`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  const byReg = new Map(body.rows.map((r) => [r.regNo, r]));

  // (100 + 100 + 0) / 3 = 66.67%
  assert.equal(byReg.get('231FA04001').percentageValue, 66.67);
  assert.equal(byReg.get('231FA04001').attendancePercentage, '66.67%');
  assert.equal(byReg.get('231FA04001').totalSessions, 3);

  // (100 + 0 + 100) / 3 = 66.67%
  assert.equal(byReg.get('231FA04002').percentageValue, 66.67);
  assert.equal(byReg.get('231FA04002').attendancePercentage, '66.67%');
  assert.equal(byReg.get('231FA04002').totalSessions, 3);

  // Unmarked only => 0 classes counted => 0.00%
  assert.equal(byReg.get('231FA04003').percentageValue, 0);
  assert.equal(byReg.get('231FA04003').attendancePercentage, '0.00%');
  assert.equal(byReg.get('231FA04003').totalSessions, 0);

  // No records at all => 0.00%
  assert.equal(byReg.get('231FA04004').percentageValue, 0);
  assert.equal(byReg.get('231FA04004').attendancePercentage, '0.00%');
  assert.equal(byReg.get('231FA04004').totalSessions, 0);
});

test('final submit ignores orphaned unmarked entries from deleted or replaced students', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: MONDAY_IST.getTime() });
  const initialDocs = [
    {
      _id: 'draft-with-orphan',
      dayKey: 'monday',
      date: '2026-12-21',
      day: 'Monday',
      status: 'draft',
      records: [
        // Stale student no longer present in SAMPLE_ROSTER with status Unmarked
        {
          studentId: 'old-deleted-student-999',
          regNo: '241FA04999',
          name: 'Old Student',
          section: 'II-1',
          batchId: 1,
          status: 'Unmarked',
          clientUpdatedAt: 1000,
        },
        // Current roster students all marked Present
        ...SAMPLE_ROSTER.map((st) => makeRecord(st, 'Present', 2000)),
      ],
      sectionConfirmations: [
        { section: 'II-1', batchId: 1, status: 'confirmed', total: 2, present: 2, absent: 0 },
        { section: 'II-8', batchId: 1, status: 'confirmed', total: 1, present: 1, absent: 0 },
        { section: 'II-3', batchId: 2, status: 'confirmed', total: 1, present: 1, absent: 0 },
      ],
      auditLog: [],
      updatedAt: '2026-12-21T10:00:00.000Z',
    },
  ];
  const { baseUrl, token } = await setupStatefulTestServer(t, SAMPLE_ROSTER, initialDocs);

  const submitRes = await fetch(`${baseUrl}/monday`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      date: '2026-12-21',
      day: 'Monday',
      records: SAMPLE_ROSTER.map((st) => makeRecord(st, 'Present', 2000)),
    }),
  });

  assert.equal(submitRes.status, 200);
  const body = await submitRes.json();
  assert.equal(body.attendance.status, 'submitted');
  assert.deepEqual(body.summary, { total: 4, present: 4, absent: 0, unmarked: 0 });
  assert.equal(
    body.attendance.records.some((r) => r.studentId === 'old-deleted-student-999'),
    false
  );
});
