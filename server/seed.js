require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Batch = require('./models/Batch');
const Student = require('./models/Student');
const { BATCHES, STUDENTS } = require('./data/seedData');

async function seed() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('❌ MONGO_URI is missing. Please configure server/.env from .env.example first.');
    process.exit(1);
  }

  const adminEmail = (process.env.ADMIN_EMAIL || 'coordinator@vignan.ac.in').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'Vignan@2026';
  const adminName = (process.env.ADMIN_NAME || 'Vignan Coding Club Coordinator').trim();
  const shouldResetStudents = process.argv.includes('--reset');

  try {
    await mongoose.connect(mongoUri);
    console.log('✅ Connected to MongoDB Atlas');

    // 1. Seed initial admin/coordinator user
    const passwordHash = await bcrypt.hash(adminPassword, 10);
    await User.findOneAndUpdate(
      { email: adminEmail },
      {
        $set: {
          name: adminName,
          email: adminEmail,
          passwordHash,
          role: 'admin',
        },
      },
      { upsert: true, new: true }
    );
    console.log(`👤 Admin/Coordinator account ready: ${adminEmail}`);

    // 2. Seed the 3 batches
    for (const batch of BATCHES) {
      await Batch.findOneAndUpdate(
        { batchId: batch.batchId },
        { $set: batch },
        { upsert: true, new: true }
      );
    }
    console.log(`📚 Seeded ${BATCHES.length} batches (Batch 1, Batch 2, Batch 3)`);

    // 3. Seed exact students from the PDF sheets
    if (shouldResetStudents) {
      const removed = await Student.deleteMany({});
      console.log(`🧹 Reset mode: cleared ${removed.deletedCount} existing student documents`);
    }

    const perSectionCounters = new Map();
    const ops = STUDENTS.map((s) => {
      const key = `${s.batchId}:${s.section}`;
      const nextOrder = (perSectionCounters.get(key) || 0) + 1;
      perSectionCounters.set(key, nextOrder);

      return {
        updateOne: {
          filter: { batchId: s.batchId, section: s.section, regNo: s.regNo.toUpperCase() },
          update: {
            $setOnInsert: {
              batchId: s.batchId,
              section: s.section,
              regNo: s.regNo.toUpperCase(),
              name: s.name || '',
              order: nextOrder,
            },
          },
          upsert: true,
        },
      };
    });

    const bulkRes = await Student.bulkWrite(ops, { ordered: false });
    const countsByBatch = await Student.aggregate([
      { $group: { _id: '$batchId', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);

    console.log(
      `🎓 Students synced — inserted: ${bulkRes.upsertedCount || 0}, already existed: ${
        bulkRes.matchedCount || 0
      }`
    );
    for (const c of countsByBatch) {
      console.log(`   Batch ${c._id}: ${c.count} students`);
    }

    console.log('✨ Seed complete!');
  } catch (err) {
    console.error('❌ Seed failed:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seed();
