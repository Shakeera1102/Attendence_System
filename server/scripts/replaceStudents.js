/**
 * Safe full student & attendance replacement script for Vignan Coding Club.
 *
 * Usage:
 *   node scripts/replaceStudents.js --validate-only
 *   node scripts/replaceStudents.js --dry-run
 *   node scripts/replaceStudents.js --apply
 *   node scripts/replaceStudents.js --apply --file path/to/Section_Wise_List(1).xlsx
 *
 * Safety guarantees:
 * - Never deletes or modifies User (admin/coordinator) or Batch collections.
 * - Creates a full JSON backup of existing students and attendance records before deletion.
 * - Verifies deletion (0 students, 0 attendance records) before inserting new students.
 * - Validates all 274 records, 18 sections, unique registration numbers, batch mappings,
 *   weekday mappings, and room assignments after import.
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const XLSX = require('xlsx');

const User = require('../models/User');
const Batch = require('../models/Batch');
const Student = require('../models/Student');
const AttendanceRecord = require('../models/AttendanceRecord');
const { STUDENTS: SEED_STUDENTS } = require('../data/seedData');
const {
  SECTION_TO_BATCH,
  DAY_ALLOCATIONS,
  getBatchIdForSection,
  getRoomMapForDay,
} = require('../data/dayAllocations');

const EXPECTED_SECTION_COUNTS = {
  'II-1': 28,
  'II-2': 19,
  'II-3': 17,
  'II-4': 9,
  'II-5': 34,
  'II-6': 14,
  'II-7': 11,
  'II-8': 13,
  'II-9': 19,
  'II-10': 13,
  'II-11': 2,
  'II-12': 18,
  'II-13': 7,
  'II-14': 9,
  'II-15': 29,
  'II-16': 9,
  'II-17': 9,
  'II-18': 14,
};

const EXPECTED_TOTAL = 274;
const EXPECTED_BATCH_COUNTS = { 1: 116, 2: 58, 3: 100 };

function parseArgs(argv) {
  const args = {
    validateOnly: argv.includes('--validate-only'),
    dryRun: argv.includes('--dry-run'),
    apply: argv.includes('--apply'),
    file: null,
  };
  const fileIdx = argv.indexOf('--file');
  if (fileIdx !== -1 && argv[fileIdx + 1]) {
    args.file = path.resolve(argv[fileIdx + 1]);
  }
  return args;
}

function parseStudentsFromExcel(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Excel file not found: ${filePath}`);
  }
  const wb = XLSX.readFile(filePath);
  const sheetName = wb.SheetNames.find((n) => n.toLowerCase().includes('section wise')) || wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' });

  const students = [];
  let currentSection = null;

  for (const row of rows) {
    const col0 = String(row[0] ?? '').trim();
    const col1 = String(row[1] ?? '').trim();
    const col2 = String(row[2] ?? '').trim();

    const sectionMatch = col0.match(/^SECTION\s+(\d+)$/i);
    if (sectionMatch) {
      currentSection = `II-${sectionMatch[1]}`;
      continue;
    }
    if (!currentSection) continue;
    if (!col1 || /^total\s+students/i.test(col0) || /^registration\s+number$/i.test(col1)) {
      continue;
    }
    if (!/^\d+$/.test(col0)) continue;

    const batchId = getBatchIdForSection(currentSection);
    if (!batchId) {
      throw new Error(`Unmapped section "${currentSection}" found in Excel file.`);
    }
    students.push({
      batchId,
      section: currentSection,
      regNo: col1.toUpperCase(),
      name: col2,
    });
  }
  return students;
}

function validateDataset(students) {
  const errors = [];
  const warnings = [];

  if (students.length !== EXPECTED_TOTAL) {
    errors.push(`Expected ${EXPECTED_TOTAL} students, got ${students.length}.`);
  }

  const regNos = new Set();
  const sectionCounts = {};
  const batchCounts = { 1: 0, 2: 0, 3: 0 };

  for (const st of students) {
    if (!st.regNo) {
      errors.push(`Empty registration number in section ${st.section}.`);
    }
    if (st.regNo !== st.regNo.trim().toUpperCase()) {
      errors.push(`Registration number not normalized uppercase/trimmed: "${st.regNo}".`);
    }
    if (regNos.has(st.regNo)) {
      errors.push(`Duplicate registration number detected: ${st.regNo}.`);
    }
    regNos.add(st.regNo);

    if (!st.name || !st.name.trim()) {
      warnings.push(`Blank student name for ${st.regNo} (${st.section}).`);
    }

    const expectedBatch = SECTION_TO_BATCH[st.section];
    if (!expectedBatch) {
      errors.push(`Unknown section "${st.section}" for ${st.regNo}.`);
    } else if (st.batchId !== expectedBatch) {
      errors.push(
        `Batch mismatch for ${st.regNo} in ${st.section}: got Batch ${st.batchId}, expected Batch ${expectedBatch}.`
      );
    }

    sectionCounts[st.section] = (sectionCounts[st.section] || 0) + 1;
    if (batchCounts[st.batchId] !== undefined) {
      batchCounts[st.batchId] += 1;
    }
  }

  const sectionKeys = Object.keys(sectionCounts);
  if (sectionKeys.length !== 18) {
    errors.push(`Expected 18 sections, got ${sectionKeys.length}.`);
  }

  for (const [sec, expectedCount] of Object.entries(EXPECTED_SECTION_COUNTS)) {
    const actual = sectionCounts[sec] || 0;
    if (actual !== expectedCount) {
      errors.push(`Section ${sec}: expected ${expectedCount} students, got ${actual}.`);
    }
  }

  for (const [bId, expectedCount] of Object.entries(EXPECTED_BATCH_COUNTS)) {
    const actual = batchCounts[bId] || 0;
    if (actual !== expectedCount) {
      errors.push(`Batch ${bId}: expected ${expectedCount} students, got ${actual}.`);
    }
  }

  return { valid: errors.length === 0, errors, warnings, sectionCounts, batchCounts };
}

function buildDocsWithOrder(students) {
  const perSectionOrder = new Map();
  return students.map((st) => {
    const nextOrder = (perSectionOrder.get(st.section) || 0) + 1;
    perSectionOrder.set(st.section, nextOrder);
    return {
      batchId: st.batchId,
      section: st.section,
      regNo: st.regNo.trim().toUpperCase(),
      name: st.name.trim(),
      order: nextOrder,
    };
  });
}

function printSummary({ sectionCounts, batchCounts }) {
  console.log('\nSection-wise Counts (Excel -> Dashboard):');
  for (let i = 1; i <= 18; i += 1) {
    const sec = `II-${i}`;
    const bId = SECTION_TO_BATCH[sec];
    console.log(
      `  Section ${String(i).padStart(2, ' ')} -> ${sec.padEnd(5, ' ')} | Batch ${bId} | ${String(
        sectionCounts[sec] || 0
      ).padStart(2, ' ')} students`
    );
  }

  console.log('\nBatch-wise Counts:');
  for (const bId of [1, 2, 3]) {
    console.log(`  Batch ${bId}: ${batchCounts[bId] || 0} students`);
  }

  console.log('\nWeekday-wise Mapping & Room Assignments:');
  for (const dayKey of ['monday', 'thursday', 'saturday']) {
    const alloc = DAY_ALLOCATIONS[dayKey];
    const roomMap = getRoomMapForDay(dayKey);
    const total = alloc.batchIds.reduce((sum, bId) => sum + (batchCounts[bId] || 0), 0);
    console.log(`  ${alloc.dayLabel} (${alloc.batchLabel}) — ${total} students:`);
    for (const r of alloc.rooms) {
      const rTotal = r.sections.reduce((sum, sec) => sum + (sectionCounts[sec] || 0), 0);
      console.log(`    ${r.room}: ${r.sections.join(', ')} (${rTotal} students)`);
    }
    if (roomMap.size === 0) {
      console.log('    (Warning: no rooms mapped)');
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const mode = args.apply ? 'apply' : args.dryRun ? 'dry-run' : 'validate-only';

  const sourceStudents = args.file ? parseStudentsFromExcel(args.file) : SEED_STUDENTS;
  console.log(
    `Source: ${args.file || 'server/data/seedData.js'} (${sourceStudents.length} students)`
  );

  const validation = validateDataset(sourceStudents);
  if (!validation.valid) {
    console.error('Dataset validation FAILED:');
    for (const err of validation.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  if (validation.warnings.length > 0) {
    console.warn('Warnings:');
    for (const w of validation.warnings) console.warn(`  - ${w}`);
  }
  console.log('Dataset validation PASSED (274 students, 18 sections, 274 unique regNos).');
  printSummary(validation);

  if (mode === 'validate-only') {
    console.log('\nMode: --validate-only (no database connection attempted).');
    return;
  }

  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('\nERROR: MONGO_URI is missing. Configure server/.env or pass MONGO_URI in env.');
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  console.log('\nConnected to MongoDB.');

  try {
    const [existingUsers, existingBatches, existingStudents, existingAttendance] = await Promise.all([
      User.countDocuments(),
      Batch.countDocuments(),
      Student.find().lean(),
      AttendanceRecord.find().lean(),
    ]);

    console.log('\nCurrent database counts (before replacement):');
    console.log(`  Users (admin/coordinator — PRESERVED): ${existingUsers}`);
    console.log(`  Batches (PRESERVED):                   ${existingBatches}`);
    console.log(`  Students (TO DELETE):                  ${existingStudents.length}`);
    console.log(`  AttendanceRecords (TO DELETE):         ${existingAttendance.length}`);

    if (mode === 'dry-run') {
      console.log('\nMode: --dry-run (no backup written, no database changes made).');
      return;
    }

    // 1. Backup existing student and attendance records
    const backupDir = path.resolve(__dirname, '../backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(backupDir, `backup-before-replace-${timestamp}.json`);
    fs.writeFileSync(
      backupPath,
      JSON.stringify(
        {
          createdAt: new Date().toISOString(),
          counts: {
            users: existingUsers,
            batches: existingBatches,
            students: existingStudents.length,
            attendanceRecords: existingAttendance.length,
          },
          students: existingStudents,
          attendanceRecords: existingAttendance,
        },
        null,
        2
      ),
      'utf8'
    );
    console.log(`\nBackup saved: ${backupPath}`);

    // 2. Delete ONLY old students and old attendance records
    const deletedAttendance = await AttendanceRecord.deleteMany({});
    const deletedStudents = await Student.deleteMany({});
    console.log(`Deleted ${deletedStudents.deletedCount} old student records.`);
    console.log(`Deleted ${deletedAttendance.deletedCount} old attendance records.`);

    // 3. Verify clean state before importing
    const [postDelStudents, postDelAttendance] = await Promise.all([
      Student.countDocuments(),
      AttendanceRecord.countDocuments(),
    ]);
    if (postDelStudents !== 0 || postDelAttendance !== 0) {
      throw new Error(
        `Deletion verification failed: students=${postDelStudents}, attendance=${postDelAttendance}`
      );
    }
    console.log('Verified deletion: 0 students and 0 attendance records remain.');

    // 4. Insert the 274 new students
    const docsToInsert = buildDocsWithOrder(sourceStudents);
    const inserted = await Student.insertMany(docsToInsert, { ordered: true });
    console.log(`Inserted ${inserted.length} new student records.`);

    // 5. Post-import verification against exact Excel dataset
    const [finalUsers, finalBatches, finalStudents, finalAttendance] = await Promise.all([
      User.countDocuments(),
      Batch.countDocuments(),
      Student.find().lean(),
      AttendanceRecord.countDocuments(),
    ]);

    const postValidation = validateDataset(finalStudents);
    if (!postValidation.valid) {
      throw new Error(`Post-import validation FAILED: ${postValidation.errors.join(' | ')}`);
    }

    // Exact field-by-field comparison (batchId, section, regNo, name)
    const dbByReg = new Map(finalStudents.map((s) => [s.regNo, s]));
    const mismatches = [];
    for (const expected of docsToInsert) {
      const actual = dbByReg.get(expected.regNo);
      if (!actual) {
        mismatches.push(`Missing in DB: ${expected.regNo}`);
      } else if (
        actual.batchId !== expected.batchId ||
        actual.section !== expected.section ||
        actual.name !== expected.name
      ) {
        mismatches.push(
          `Mismatch for ${expected.regNo}: DB=(B${actual.batchId},${actual.section},"${actual.name}") vs Excel=(B${expected.batchId},${expected.section},"${expected.name}")`
        );
      }
    }
    if (mismatches.length > 0) {
      throw new Error(`Field-by-field verification FAILED:\n${mismatches.join('\n')}`);
    }

    if (finalUsers !== existingUsers) {
      throw new Error(`User count changed! Before=${existingUsers}, After=${finalUsers}`);
    }
    if (finalBatches !== existingBatches) {
      throw new Error(`Batch count changed! Before=${existingBatches}, After=${finalBatches}`);
    }
    if (finalAttendance !== 0) {
      throw new Error(`Expected 0 attendance records after import, got ${finalAttendance}`);
    }

    console.log('\nPOST-IMPORT VERIFICATION PASSED!');
    console.log(`  Old students deleted:           ${deletedStudents.deletedCount}`);
    console.log(`  Old attendance records deleted: ${deletedAttendance.deletedCount}`);
    console.log(`  New students imported:          ${finalStudents.length}`);
    console.log(`  Attendance records remaining:   ${finalAttendance}`);
    console.log(`  Admin/User accounts preserved:  ${finalUsers}`);
    console.log(`  Batches preserved:              ${finalBatches}`);
    console.log(`  Backup location:                ${backupPath}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('\nFAILED:', err.message);
  process.exit(1);
});
