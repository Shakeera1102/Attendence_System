function buildBatchReportRows(roster, sessions) {
  const studentsById = new Map();
  const studentsByRegistration = new Map();
  const reportStudents = roster.map((student) => {
    const reportStudent = {
      studentId: String(student._id),
      registrationNumber: student.regNo,
      name: student.name || '',
      section: student.section,
      batchId: student.batchId,
      batch: `Batch ${student.batchId}`,
      attendanceByDate: new Map(),
    };
    studentsById.set(reportStudent.studentId, reportStudent);
    studentsByRegistration.set(`${student.regNo.toUpperCase()}|${student.section}`, reportStudent);
    return reportStudent;
  });

  for (const session of sessions) {
    const isDayRecord = session.batchId === undefined || session.batchId === null;
    for (const entry of session.records || []) {
      const student = (entry.studentId && studentsById.get(String(entry.studentId))) ||
        studentsByRegistration.get(`${String(entry.regNo || '').toUpperCase()}|${entry.section || ''}`);
      if (!student) continue;

      const previous = student.attendanceByDate.get(session.date);
      const updatedAt = new Date(session.updatedAt || 0).getTime();
      const isNewerRecord = previous && updatedAt >= previous.updatedAt;
      if (!previous || (isDayRecord && !previous.isDayRecord) ||
        (isDayRecord === previous.isDayRecord && isNewerRecord)) {
        student.attendanceByDate.set(session.date, {
          status: entry.status,
          isDayRecord,
          updatedAt,
        });
      }
    }
  }

  return reportStudents
    .map((student) => {
      const statuses = [...student.attendanceByDate.values()];
      const present = statuses.filter((entry) => entry.status === 'Present').length;
      const totalSessions = statuses.length;
      return {
        studentId: student.studentId,
        registrationNumber: student.registrationNumber,
        name: student.name,
        section: student.section,
        batchId: student.batchId,
        batch: student.batch,
        present,
        totalSessions,
        attendancePercentage: totalSessions
          ? Number(((present / totalSessions) * 100).toFixed(2))
          : 0,
      };
    })
    .sort((a, b) =>
      a.batchId - b.batchId ||
      a.section.localeCompare(b.section, undefined, { numeric: true }) ||
      a.registrationNumber.localeCompare(b.registrationNumber)
    )
    .map((student, index) => ({ ...student, serialNumber: index + 1 }));
}

module.exports = { buildBatchReportRows };
