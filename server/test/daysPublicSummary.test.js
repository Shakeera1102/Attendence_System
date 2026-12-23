const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Student = require('../models/Student');
const dayRoutes = require('../routes/days');

test('GET /api/days/public-summary returns live aggregate counts without auth or PII', async (t) => {
  const originalAggregate = Student.aggregate;
  Student.aggregate = async (pipeline) => {
    const groupId = pipeline?.[0]?.$group?._id;
    if (groupId === '$batchId') {
      return [
        { _id: 1, count: 116 },
        { _id: 2, count: 58 },
        { _id: 3, count: 100 },
      ];
    }
    if (groupId === '$section') {
      return [
        { _id: 'II-1', count: 28 },
        { _id: 'II-2', count: 19 },
      ];
    }
    return [];
  };

  const app = express();
  app.use('/api/days', dayRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  t.after(async () => {
    Student.aggregate = originalAggregate;
    await new Promise((resolve) => server.close(resolve));
  });

  const { port } = server.address();
  const res = await fetch(`http://127.0.0.1:${port}/api/days/public-summary`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.totalStudents, 274);
  assert.equal(body.totalSections, 18);
  assert.deepEqual(
    body.batches.map((b) => ({ id: b.batchId, count: b.studentCount })),
    [
      { id: 1, count: 116 },
      { id: 2, count: 58 },
      { id: 3, count: 100 },
    ]
  );

  const byDay = new Map(body.days.map((d) => [d.dayKey, d]));
  assert.equal(byDay.get('monday').totalStudents, 174);
  assert.equal(byDay.get('thursday').totalStudents, 216);
  assert.equal(byDay.get('saturday').totalStudents, 158);
  // Ensure no student-level arrays or room maps are exposed publicly
  assert.equal('students' in byDay.get('monday'), false);
  assert.equal('rooms' in byDay.get('monday'), false);
  assert.equal('sectionCounts' in byDay.get('monday'), false);
});
