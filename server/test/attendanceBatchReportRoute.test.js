const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const AttendanceRecord = require('../models/AttendanceRecord');
const Student = require('../models/Student');
const attendanceRoutes = require('../routes/attendance');

function queryResult(value) {
  return {
    select() { return this; },
    sort() { return this; },
    lean() { return Promise.resolve(value); },
  };
}

test('batch report route authenticates, filters batches, and returns complete attendance rows', async (t) => {
  const originalStudentFind = Student.find;
  const originalAttendanceFind = AttendanceRecord.find;
  const originalJwtSecret = process.env.JWT_SECRET;
  const roster = [
    { _id: 'student-a', batchId: 1, section: 'II-2', regNo: 'VCC002', name: '' },
    { _id: 'student-b', batchId: 2, section: 'II-1', regNo: 'VCC101', name: 'Student B' },
  ];
  const sessions = [
    {
      batchId: 1,
      date: '2026-12-01',
      updatedAt: '2026-12-20T08:00:00.000Z',
      records: [{ studentId: 'student-a', status: 'Absent' }],
    },
    {
      date: '2026-12-01',
      updatedAt: '2026-12-20T09:00:00.000Z',
      records: [{ studentId: 'student-a', status: 'Present' }],
    },
  ];

  process.env.JWT_SECRET = 'batch-report-test-secret';
  Student.find = (filter) => queryResult(
    roster.filter((student) => !filter.batchId || student.batchId === filter.batchId)
  );
  AttendanceRecord.find = (filter) => queryResult(
    sessions.filter((session) => session.date >= filter.date.$gte && session.date <= filter.date.$lte)
  );

  const app = express();
  app.use('/api/attendance', attendanceRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    Student.find = originalStudentFind;
    AttendanceRecord.find = originalAttendanceFind;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  const address = server.address();
  const token = jwt.sign({ userId: 'test-user' }, process.env.JWT_SECRET);
  const baseUrl = `http://127.0.0.1:${address.port}/api/attendance/batch-report`;
  const params = '?startDate=2026-12-01&endDate=2026-12-20';

  const unauthenticated = await fetch(`${baseUrl}${params}`);
  assert.equal(unauthenticated.status, 401);

  const allBatchesResponse = await fetch(`${baseUrl}${params}&batchId=all`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(allBatchesResponse.status, 200);
  const allBatches = await allBatchesResponse.json();
  assert.equal(allBatches.rows.length, 2);
  assert.deepEqual(allBatches.rows.map((row) => row.registrationNumber), ['VCC002', 'VCC101']);
  assert.equal(allBatches.rows[0].name, '');
  assert.equal(allBatches.rows[0].present, 1);
  assert.equal(allBatches.rows[0].totalSessions, 1);
  assert.equal(allBatches.rows[0].attendancePercentage, 100);
  assert.equal(allBatches.rows[1].attendancePercentage, 0);
  assert.deepEqual(allBatches.summary, { totalStudents: 2, averageAttendancePercentage: 50 });

  const oneBatchResponse = await fetch(`${baseUrl}${params}&batchId=2`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const oneBatch = await oneBatchResponse.json();
  assert.equal(oneBatch.rows.length, 1);
  assert.equal(oneBatch.rows[0].batch, 'Batch 2');

  const invalidDateResponse = await fetch(
    `${baseUrl}?startDate=2026-02-31&endDate=2026-12-20`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(invalidDateResponse.status, 400);

  const futureDateResponse = await fetch(
    `${baseUrl}?startDate=2026-12-01&endDate=2099-12-31`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(futureDateResponse.status, 400);

  const futureReportDateResponse = await fetch(
    `${baseUrl.replace('/batch-report', '/report')}?startDate=2026-12-01&endDate=2099-12-31`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(futureReportDateResponse.status, 400);
});
