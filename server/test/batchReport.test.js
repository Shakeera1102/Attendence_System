const test = require('node:test');
const assert = require('node:assert/strict');
const { STUDENTS } = require('../data/seedData');
const { buildBatchReportRows } = require('../utils/batchReport');

test('includes the full roster with zero attendance when no sessions match', () => {
  const roster = STUDENTS.map((student, index) => ({
    ...student,
    _id: `student-${index}`,
    name: student.name || '',
  }));
  const rows = buildBatchReportRows(roster, []);

  assert.equal(rows.length, 408);
  assert.equal(rows.every((row) => row.totalSessions === 0 && row.attendancePercentage === 0), true);
  assert.equal(rows.every((row) => row.name !== null), true);
});

test('deduplicates session dates and lets day-scoped attendance supersede legacy batches', () => {
  const roster = [
    { _id: 'student-a', batchId: 1, section: 'II-2', regNo: 'VCC002', name: null },
  ];
  const rows = buildBatchReportRows(roster, [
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
    {
      batchId: 1,
      date: '2026-12-02',
      records: [{ studentId: 'student-a', status: 'Present' }],
    },
  ]);

  assert.equal(rows[0].totalSessions, 2);
  assert.equal(rows[0].present, 2);
  assert.equal(rows[0].attendancePercentage, 100);
  assert.equal(rows[0].name, '');
});

test('sorts rows by batch, natural section number, then registration number', () => {
  const rows = buildBatchReportRows([
    { _id: 'b', batchId: 1, section: 'II-10', regNo: 'VCC010', name: 'Ten' },
    { _id: 'c', batchId: 2, section: 'II-1', regNo: 'VCC100', name: 'Other batch' },
    { _id: 'a', batchId: 1, section: 'II-2', regNo: 'VCC002', name: 'Two' },
  ], []);

  assert.deepEqual(rows.map((row) => row.registrationNumber), ['VCC002', 'VCC010', 'VCC100']);
  assert.deepEqual(rows.map((row) => row.serialNumber), [1, 2, 3]);
});
