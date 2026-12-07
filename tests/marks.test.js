const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { computeGrade, subjectGrade, parseMarks, entryStudentIds, validateMarkEntries } = require('../utils/marks');

const SUBJECTS = [
  { id: 11, max_marks: '100.00', subject_name: 'Math' },
  { id: 12, max_marks: '50.00', subject_name: 'English' },
];

test('computeGrade keeps the existing grade bands', () => {
  assert.equal(computeGrade(null), null);
  assert.equal(computeGrade(95), 'A+');
  assert.equal(computeGrade(90), 'A+');
  assert.equal(computeGrade(80), 'A');
  assert.equal(computeGrade(70), 'B');
  assert.equal(computeGrade(60), 'C');
  assert.equal(computeGrade(50), 'D');
  assert.equal(computeGrade(40), 'E');
  assert.equal(computeGrade(39.99), 'F');
});

test('subjectGrade gives no grade for marks that were never entered', () => {
  assert.equal(subjectGrade(null, '100.00'), null);
  assert.equal(subjectGrade(undefined, 100), null);
  assert.equal(subjectGrade('', 100), null);
  assert.equal(subjectGrade('45.00', '50.00'), 'A+');
  assert.equal(subjectGrade(0, 100), 'F');
  assert.equal(subjectGrade(30, 0), null);
});

test('parseMarks accepts blanks and plain decimals only', () => {
  assert.deepEqual(parseMarks(''), { value: null });
  assert.deepEqual(parseMarks('  '), { value: null });
  assert.deepEqual(parseMarks(null), { value: null });
  assert.deepEqual(parseMarks('72.5'), { value: 72.5 });
  assert.deepEqual(parseMarks(' 8 '), { value: 8 });
  assert.deepEqual(parseMarks(40), { value: 40 });
  assert.deepEqual(parseMarks('abc'), { invalid: true });
  assert.deepEqual(parseMarks('1e5'), { invalid: true });
  assert.deepEqual(parseMarks(Infinity), { invalid: true });
  assert.deepEqual(parseMarks({}), { invalid: true });
});

test('validateMarkEntries normalizes valid entries', () => {
  const { rows, errors } = validateMarkEntries([
    { studentId: '5', examSubjectId: '11', marks: '88', comment: '  Great work ' },
    { studentId: 5, examSubjectId: 12, marks: '', comment: '' },
  ], SUBJECTS);

  assert.deepEqual(errors, []);
  assert.deepEqual(rows, [
    { studentId: 5, examSubjectId: 11, marks: 88, comment: 'Great work' },
    { studentId: 5, examSubjectId: 12, marks: null, comment: null },
  ]);
});

test('validateMarkEntries skips entries without ids, like before', () => {
  const { rows, errors } = validateMarkEntries([{ studentId: '', examSubjectId: '11', marks: '5' }, { examSubjectId: 11 }], SUBJECTS);
  assert.deepEqual(rows, []);
  assert.deepEqual(errors, []);
});

test('validateMarkEntries rejects marks above the subject maximum or below zero', () => {
  const { rows, errors } = validateMarkEntries([
    { studentId: 1, examSubjectId: 12, marks: '51' },
    { studentId: 1, examSubjectId: 11, marks: '-3' },
    { studentId: 1, examSubjectId: 11, marks: '100' },
  ], SUBJECTS);

  assert.equal(rows.length, 1);
  assert.deepEqual(errors.map(e => [e.index, e.message]), [
    [0, 'Marks for English cannot be more than 50'],
    [1, 'Marks for Math cannot be negative'],
  ]);
});

test('validateMarkEntries rejects non-numeric marks, foreign subjects and bad ids', () => {
  const { errors } = validateMarkEntries([
    { studentId: 1, examSubjectId: 11, marks: 'ninety' },
    { studentId: 1, examSubjectId: 99, marks: '10' },
    { studentId: 'x1', examSubjectId: 11, marks: '10' },
    null,
    { studentId: 1, examSubjectId: 11, marks: '10', comment: 'x'.repeat(256) },
  ], SUBJECTS);

  assert.deepEqual(errors.map(e => e.message), [
    'Marks for Math must be a number',
    'Subject does not belong to this exam',
    'studentId and examSubjectId must be positive integers',
    'Entry must be an object',
    'Comment must be at most 255 characters',
  ]);
});

test('validateMarkEntries names the student when names are provided', () => {
  const { errors } = validateMarkEntries(
    [{ studentId: '6', examSubjectId: '11', marks: '101' }],
    SUBJECTS,
    new Map([[6, 'Liam Smith']])
  );
  assert.equal(errors[0].message, 'Marks for Math (Liam Smith) cannot be more than 100');
});

test('entryStudentIds collects unique positive integer ids only', () => {
  assert.deepEqual(entryStudentIds([
    { studentId: '5' }, { studentId: 5 }, { studentId: '6' }, { studentId: 'x' }, { studentId: -1 }, null, {},
  ]), [5, 6]);
  assert.deepEqual(entryStudentIds(undefined), []);
});

// ---- saveMarks controller, with the database layer stubbed -----------------

// CI runs `npm test` without installing dependencies, so the database layer
// (pg) and the PDF helper (pdfkit) are both replaced with stubs here.
function loadControllerWithDb(fakeDb) {
  const dbPath = path.join(__dirname, '..', 'config', 'db.js');
  const pdfPath = path.join(__dirname, '..', 'utils', 'pdf.js');
  const ctrlPath = path.join(__dirname, '..', 'controllers', 'resultController.js');
  delete require.cache[ctrlPath];
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };
  require.cache[pdfPath] = { id: pdfPath, filename: pdfPath, loaded: true, exports: {} };
  try {
    return require(ctrlPath);
  } finally {
    delete require.cache[dbPath];
    delete require.cache[pdfPath];
    delete require.cache[ctrlPath];
  }
}

function createFakeDb({ students = [5, 6] } = {}) {
  const writes = [];
  const log = { committed: false, rolledBack: false, released: false };
  const db = {
    async query(sql, params) {
      if (/FROM exams WHERE id = \?/.test(sql)) return [[{ id: Number(params[0]) }]];
      if (/FROM exam_subjects es/.test(sql)) return [SUBJECTS];
      if (/FROM students WHERE school_id = \? AND id = ANY/.test(sql)) {
        return [params[1].filter(id => students.includes(id)).map(id => ({ id, first_name: `First${id}`, last_name: `Last${id}` }))];
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
    async getConnection() {
      return {
        async query(sql, params) { writes.push({ sql, params }); return [[]]; },
        async beginTransaction() {},
        async commit() { log.committed = true; },
        async rollback() { log.rolledBack = true; },
        release() { log.released = true; },
      };
    },
  };
  return { db, writes, log };
}

function createResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function request(entries) {
  return { params: { examId: '7' }, body: { entries }, schoolId: 3, user: { id: 42 } };
}

test('saveMarks rejects the whole submission when any mark is out of range', async () => {
  const { db, writes } = createFakeDb();
  const { saveMarks } = loadControllerWithDb(db);
  const res = createResponse();

  await saveMarks(request([
    { studentId: '5', examSubjectId: '11', marks: '80' },
    { studentId: '6', examSubjectId: '12', marks: '75' },
  ]), res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, 'Marks for English (First6 Last6) cannot be more than 50');
  assert.equal(res.body.errors.length, 1);
  assert.equal(writes.length, 0, 'nothing may be written when validation fails');
});

test('saveMarks summarizes multiple validation problems', async () => {
  const { db } = createFakeDb();
  const { saveMarks } = loadControllerWithDb(db);
  const res = createResponse();

  await saveMarks(request([
    { studentId: '5', examSubjectId: '11', marks: 'abc' },
    { studentId: '6', examSubjectId: '99', marks: '1' },
  ]), res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, 'Marks for Math (First5 Last5) must be a number (and 1 more)');
});

test('saveMarks saves valid marks in one transaction and skips other schools\' students', async () => {
  const { db, writes, log } = createFakeDb({ students: [5] });
  const { saveMarks } = loadControllerWithDb(db);
  const res = createResponse();

  await saveMarks(request([
    { studentId: '5', examSubjectId: '11', marks: '80', comment: ' Good ' },
    { studentId: '5', examSubjectId: '12', marks: '' },
    { studentId: '6', examSubjectId: '11', marks: '70' },
  ]), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true, saved: 2 });
  assert.deepEqual(writes.map(w => w.params), [
    [3, '7', 5, 11, 80, 'Good', 42],
    [3, '7', 5, 12, null, null, 42],
  ]);
  assert.equal(log.committed, true);
  assert.equal(log.rolledBack, false);
  assert.equal(log.released, true);
});

test('saveMarks with nothing to save does not open a transaction', async () => {
  const { db, writes } = createFakeDb();
  let opened = false;
  db.getConnection = async () => { opened = true; throw new Error('should not connect'); };
  const { saveMarks } = loadControllerWithDb(db);
  const res = createResponse();

  await saveMarks(request([]), res);

  assert.deepEqual(res.body, { ok: true, saved: 0 });
  assert.equal(opened, false);
  assert.equal(writes.length, 0);
});

test('saveMarks still requires an entries array', async () => {
  const { db } = createFakeDb();
  const { saveMarks } = loadControllerWithDb(db);
  const res = createResponse();

  await saveMarks({ params: { examId: '7' }, body: {}, schoolId: 3, user: { id: 42 } }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, 'entries[] is required');
});
