const BATCH_SECTIONS = {
  1: ['II-1', 'II-2', 'II-4', 'II-8', 'II-14', 'II-15', 'II-17'],
  2: ['II-3', 'II-6', 'II-7', 'II-11', 'II-18'],
  3: ['II-5', 'II-9', 'II-10', 'II-12', 'II-13', 'II-16'],
};

const SECTION_TO_BATCH = {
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

const BATCH_NAMES = {
  1: 'Batch 1',
  2: 'Batch 2',
  3: 'Batch 3',
};

// Strict Day-to-Batch mapping (03:00 PM - 03:45 PM)
// Monday   = Batch 1 + Batch 2 (12 sections, 245 students)
// Thursday = Batch 1 + Batch 3 (13 sections, 323 students)
// Saturday = Batch 2 + Batch 3 (11 sections, 248 students)
const DAY_ALLOCATIONS = {
  monday: {
    dayKey: 'monday',
    dayLabel: 'Monday',
    batchIds: [1, 2],
    batchLabel: 'Batch 1 + Batch 2',
    time: '03:00 PM – 03:45 PM',
    subtitle: 'II Year B.Tech • Sem-II',
    rooms: [
      { room: 'Room 301', sections: ['II-1', 'II-2', 'II-4'] },
      { room: 'Room 312', sections: ['II-6', 'II-8', 'II-14', 'II-15', 'II-17'] },
      { room: 'Room 305', sections: ['II-3', 'II-7', 'II-11', 'II-18'] },
    ],
  },
  thursday: {
    dayKey: 'thursday',
    dayLabel: 'Thursday',
    batchIds: [1, 3],
    batchLabel: 'Batch 1 + Batch 3',
    time: '03:00 PM – 03:45 PM',
    subtitle: 'II Year B.Tech • Sem-II',
    rooms: [
      { room: 'Room 301', sections: ['II-1', 'II-2', 'II-4'] },
      { room: 'Room 304', sections: ['II-5', 'II-9', 'II-10'] },
      { room: 'Room 312', sections: ['II-8', 'II-14', 'II-15', 'II-17'] },
      { room: 'Room 306', sections: ['II-12', 'II-13', 'II-16'] },
    ],
  },
  saturday: {
    dayKey: 'saturday',
    dayLabel: 'Saturday',
    batchIds: [2, 3],
    batchLabel: 'Batch 2 + Batch 3',
    time: '03:00 PM – 03:45 PM',
    subtitle: 'II Year B.Tech • Sem-II',
    rooms: [
      { room: 'Room 301', sections: ['II-6', 'II-12', 'II-13', 'II-16'] },
      { room: 'Room 312', sections: ['II-5', 'II-9', 'II-10'] },
      { room: 'Room 305', sections: ['II-3', 'II-7', 'II-11', 'II-18'] },
    ],
  },
};

function getBatchIdForSection(section) {
  return SECTION_TO_BATCH[String(section || '').trim()] || null;
}

function getBatchName(batchId, section) {
  const resolvedId = Number(batchId) || getBatchIdForSection(section);
  return BATCH_NAMES[resolvedId] || 'Unassigned';
}

function getDayAllocation(dayKey) {
  const key = String(dayKey || '').trim().toLowerCase();
  return DAY_ALLOCATIONS[key] || null;
}

function getRoomMapForDay(dayKey) {
  const alloc = getDayAllocation(dayKey);
  const map = new Map();
  if (!alloc) return map;
  for (const r of alloc.rooms) {
    for (const sec of r.sections) {
      map.set(sec, r.room);
    }
  }
  return map;
}

function getSectionsForDay(dayKey) {
  const alloc = getDayAllocation(dayKey);
  if (!alloc) return [];
  const roomMap = getRoomMapForDay(dayKey);
  const list = [];
  for (const bId of alloc.batchIds) {
    const secs = BATCH_SECTIONS[bId] || [];
    for (const sec of secs) {
      list.push({
        section: sec,
        batchId: bId,
        batchName: BATCH_NAMES[bId],
        room: roomMap.get(sec) || '',
      });
    }
  }
  return list;
}

module.exports = {
  BATCH_SECTIONS,
  SECTION_TO_BATCH,
  BATCH_NAMES,
  DAY_ALLOCATIONS,
  getBatchIdForSection,
  getBatchName,
  getDayAllocation,
  getRoomMapForDay,
  getSectionsForDay,
};
