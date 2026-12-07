const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const {
  MAX_AMOUNT,
  parseAmount,
  parseIsoDate,
  validateFeeType,
  validateFeeAssignment,
  validatePayment,
  validateFinanceRecord,
} = require('../utils/fees');

// ---- Pure validation ---------------------------------------------------------

test('parseAmount accepts positive amounts with at most two decimals', () => {
  assert.equal(parseAmount('150'), 150);
  assert.equal(parseAmount(' 99.5 '), 99.5);
  assert.equal(parseAmount('0.01'), 0.01);
  assert.equal(parseAmount(250.75), 250.75);
  assert.equal(parseAmount(String(MAX_AMOUNT)), MAX_AMOUNT);
});

test('parseAmount rejects negative, zero, malformed and oversized amounts', () => {
  for (const bad of ['-50', '0', '0.00', 'abc', '12,50', '1e3', '10.999', '', ' ', '10000000000', -5, 0, NaN, Infinity, 1.005, null, undefined, {}, [100], true]) {
    assert.equal(parseAmount(bad), null, `expected ${JSON.stringify(bad)} to be rejected`);
  }
  assert.equal(parseAmount('0', { allowZero: true }), 0);
});

test('parseIsoDate accepts real calendar dates only', () => {
  assert.equal(parseIsoDate('2026-12-07'), '2026-12-07');
  assert.equal(parseIsoDate(' 2024-02-29 '), '2024-02-29');
  for (const bad of ['2026-02-30', '2025-02-29', '2026-13-01', '2026-00-10', '07/12/2026', '2026-1-5', 'today', '', null, 20261207]) {
    assert.equal(parseIsoDate(bad), null, `expected ${JSON.stringify(bad)} to be rejected`);
  }
});

test('validatePayment normalizes a valid payment', () => {
  const { value, errors } = validatePayment({
    studentId: '12', amount: '120.50', paymentDate: '2026-12-01', method: 'mobile_money', notes: '  term 1  ', studentFeeId: '',
  });
  assert.equal(errors, undefined);
  assert.deepEqual(value, {
    studentId: 12, studentFeeId: null, amount: 120.5, paymentDate: '2026-12-01', method: 'mobile_money', notes: 'term 1',
  });
  assert.equal(validatePayment({ studentId: 1, amount: 5, paymentDate: '2026-12-01' }).value.method, 'cash');
});

test('validatePayment reports every problem instead of letting the database fail', () => {
  assert.deepEqual(validatePayment({ studentId: '12', amount: '', paymentDate: '2026-12-01' }).errors,
    ['studentId, amount and paymentDate are required']);
  const { errors } = validatePayment({
    studentId: '12', amount: '-40', paymentDate: '2026-02-31', method: 'cheque', studentFeeId: 'abc', notes: 'x'.repeat(256),
  });
  assert.deepEqual(errors, [
    'amount must be an amount greater than 0 with at most 2 decimals',
    'paymentDate must be a valid date (YYYY-MM-DD)',
    'method must be one of: cash, card, bank_transfer, mobile_money, other',
    'studentFeeId must be a positive integer',
    'notes must be at most 255 characters',
  ]);
});

test('validateFeeAssignment works for one student or a whole class', () => {
  assert.deepEqual(validateFeeAssignment({ studentId: '4', feeTypeId: '2', amountRequired: '300', academicYear: ' 2026/27 ', dueDate: '2027-01-15' }).value,
    { studentId: 4, feeTypeId: 2, amountRequired: 300, academicYear: '2026/27', dueDate: '2027-01-15' });
  assert.deepEqual(validateFeeAssignment({ classId: '9', feeTypeId: 2, amountRequired: 50, dueDate: '' }, { target: 'classId' }).value,
    { classId: 9, feeTypeId: 2, amountRequired: 50, academicYear: null, dueDate: null });
  assert.deepEqual(validateFeeAssignment({ classId: '9', amountRequired: 50 }, { target: 'classId' }).errors,
    ['classId, feeTypeId and amountRequired are required']);
  assert.deepEqual(validateFeeAssignment({ studentId: 4, feeTypeId: 2, amountRequired: '0', dueDate: '2027-02-30', academicYear: 'y'.repeat(21) }).errors, [
    'amountRequired must be an amount greater than 0 with at most 2 decimals',
    'academicYear must be at most 20 characters',
    'dueDate must be a valid date (YYYY-MM-DD)',
  ]);
});

test('validateFeeType trims the name and rejects unknown categories', () => {
  assert.deepEqual(validateFeeType({ name: '  Tuition  ', category: 'tuition' }).value, { name: 'Tuition', category: 'tuition' });
  assert.deepEqual(validateFeeType({ name: 'Bus' }).value, { name: 'Bus', category: 'other' });
  assert.deepEqual(validateFeeType({ name: '   ' }).errors, ['name is required']);
  assert.deepEqual(validateFeeType({ name: 'n'.repeat(81) }).errors, ['name must be at most 80 characters']);
  assert.deepEqual(validateFeeType({ name: 'Books', category: 'books' }).errors,
    ['category must be one of: tuition, registration, transport, exam, other']);
});

test('validateFinanceRecord checks amount, date and text lengths', () => {
  assert.deepEqual(validateFinanceRecord({ type: 'expense', category: ' Rent ', amount: '1200', recordDate: '2026-12-01' }).value,
    { type: 'expense', category: 'Rent', amount: 1200, recordDate: '2026-12-01', notes: null });
  assert.deepEqual(validateFinanceRecord({ type: 'gift', category: 'x', amount: 1, recordDate: '2026-12-01' }).errors,
    ['type, category, amount and recordDate are required']);
  assert.deepEqual(validateFinanceRecord({ type: 'income', category: 'c'.repeat(101), amount: '-1', recordDate: '2026-04-31' }).errors, [
    'category must be at most 100 characters',
    'amount must be an amount greater than 0 with at most 2 decimals',
    'recordDate must be a valid date (YYYY-MM-DD)',
  ]);
});

// ---- Controllers, with the database layer stubbed -------------------------
// CI runs `npm test` without installing dependencies, so config/db (pg) and
// utils/pdf (pdfkit) are replaced before the controllers are loaded.

function loadController(name, fakeDb) {
  const dbPath = path.join(__dirname, '..', 'config', 'db.js');
  const pdfPath = path.join(__dirname, '..', 'utils', 'pdf.js');
  const ctrlPath = path.join(__dirname, '..', 'controllers', `${name}.js`);
  delete require.cache[ctrlPath];
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };
  require.cache[pdfPath] = { id: pdfPath, filename: pdfPath, loaded: true, exports: { renderReceiptPdf() {} } };
  try {
    return require(ctrlPath);
  } finally {
    delete require.cache[dbPath];
    delete require.cache[pdfPath];
    delete require.cache[ctrlPath];
  }
}

// A tiny in-memory model of the tables these controllers touch.
// School 1 is "ours"; school 2 is another tenant.
function createFakeDb() {
  const data = {
    students: [
      { id: 10, school_id: 1, class_id: 5, status: 'active' },
      { id: 11, school_id: 1, class_id: 5, status: 'active' },
      { id: 12, school_id: 1, class_id: 5, status: 'inactive' },
      { id: 20, school_id: 2, class_id: 6, status: 'active' },
    ],
    classes: [{ id: 5, school_id: 1 }, { id: 6, school_id: 2 }],
    fee_types: [{ id: 1, school_id: 1 }, { id: 2, school_id: 2 }],
    student_fees: [
      { id: 100, school_id: 1, student_id: 10, fee_type_id: 1, academic_year: null, due_date: null },
      { id: 200, school_id: 2, student_id: 20, fee_type_id: 2, academic_year: null, due_date: null },
    ],
    inserts: [],
    log: { committed: false, rolledBack: false, released: false },
  };
  let nextId = 1000;

  async function query(sql, params) {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s === 'SELECT id FROM students WHERE id = ? AND school_id = ?') {
      return [data.students.filter(r => r.id === Number(params[0]) && r.school_id === params[1])];
    }
    if (s === 'SELECT id FROM classes WHERE id = ? AND school_id = ?') {
      return [data.classes.filter(r => r.id === Number(params[0]) && r.school_id === params[1])];
    }
    if (s === 'SELECT id FROM fee_types WHERE id = ? AND school_id = ?') {
      return [data.fee_types.filter(r => r.id === Number(params[0]) && r.school_id === params[1])];
    }
    if (s === 'SELECT id FROM student_fees WHERE id = ? AND student_id = ? AND school_id = ?') {
      return [data.student_fees.filter(r => r.id === params[0] && r.student_id === params[1] && r.school_id === params[2])];
    }
    if (s.startsWith("SELECT id FROM students WHERE school_id = ? AND class_id = ? AND status = 'active'")) {
      return [data.students.filter(r => r.school_id === params[0] && r.class_id === params[1] && r.status === 'active')];
    }
    if (s.startsWith('SELECT sf.student_id FROM student_fees sf JOIN students st')) {
      const [schoolId, classId, feeTypeId, year, due] = params;
      return [data.student_fees
        .filter(sf => sf.school_id === schoolId && sf.fee_type_id === feeTypeId && sf.academic_year === year && sf.due_date === due)
        .filter(sf => data.students.some(st => st.id === sf.student_id && st.class_id === classId))
        .map(sf => ({ student_id: sf.student_id }))];
    }
    const insert = /^INSERT INTO (\w+)/.exec(s);
    if (insert) {
      const id = nextId++;
      data.inserts.push({ table: insert[1], params });
      if (insert[1] === 'student_fees') {
        const [school_id, student_id, fee_type_id, academic_year, , due_date] = params;
        data.student_fees.push({ id, school_id, student_id, fee_type_id, academic_year, due_date });
      }
      const rows = [];
      rows.insertId = id;
      return [rows];
    }
    throw new Error(`Unexpected query: ${s}`);
  }

  const db = {
    query,
    async getConnection() {
      return {
        query,
        async beginTransaction() {},
        async commit() { data.log.committed = true; },
        async rollback() { data.log.rolledBack = true; },
        release() { data.log.released = true; },
      };
    },
  };
  return { db, data };
}

function createResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function request(body) {
  return { body, schoolId: 1, user: { id: 42 }, query: {}, params: {} };
}

test('recordPayment rejects a negative amount before touching the database', async () => {
  const { db, data } = createFakeDb();
  const { recordPayment } = loadController('paymentController', db);
  const res = createResponse();
  await recordPayment(request({ studentId: '10', amount: '-50', paymentDate: '2026-12-01' }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /amount must be an amount greater than 0/);
  assert.equal(data.inserts.length, 0);
});

test("recordPayment refuses to link a payment to another student's or school's fee", async () => {
  const { db, data } = createFakeDb();
  const { recordPayment } = loadController('paymentController', db);

  for (const studentFeeId of ['200', '999']) {
    const res = createResponse();
    await recordPayment(request({ studentId: '11', amount: '40', paymentDate: '2026-12-01', studentFeeId }), res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, 'studentFeeId does not belong to this student');
  }
  const res = createResponse();
  await recordPayment(request({ studentId: '11', amount: '40', paymentDate: '2026-12-01', studentFeeId: '100' }), res);
  assert.equal(res.statusCode, 400, 'fee 100 belongs to student 10, not 11');
  assert.equal(data.inserts.length, 0);
});

test('recordPayment saves a valid payment with normalized values', async () => {
  const { db, data } = createFakeDb();
  const { recordPayment } = loadController('paymentController', db);
  const res = createResponse();
  await recordPayment(request({ studentId: '10', amount: '75.25', paymentDate: '2026-12-01', studentFeeId: '100', notes: ' first term ' }), res);
  assert.equal(res.statusCode, 201);
  assert.match(res.body.receiptNo, /^RCPT-/);
  assert.equal(data.inserts.length, 1);
  const [schoolId, studentId, studentFeeId, amount, date, method, , recordedBy, notes] = data.inserts[0].params;
  assert.deepEqual([schoolId, studentId, studentFeeId, amount, date, method, recordedBy, notes], [1, 10, 100, 75.25, '2026-12-01', 'cash', 42, 'first term']);
});

test('recordPayment still returns 404 for a student from another school', async () => {
  const { db } = createFakeDb();
  const { recordPayment } = loadController('paymentController', db);
  const res = createResponse();
  await recordPayment(request({ studentId: '20', amount: '10', paymentDate: '2026-12-01' }), res);
  assert.equal(res.statusCode, 404);
});

test("assignStudentFee rejects another school's fee type", async () => {
  const { db, data } = createFakeDb();
  const { assignStudentFee } = loadController('feeController', db);
  const res = createResponse();
  await assignStudentFee(request({ studentId: '10', feeTypeId: '2', amountRequired: '300' }), res);
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.error, 'Fee type not found');
  assert.equal(data.inserts.length, 0);
});

test('assignStudentFee rejects invalid amounts and due dates', async () => {
  const { db, data } = createFakeDb();
  const { assignStudentFee } = loadController('feeController', db);
  const res = createResponse();
  await assignStudentFee(request({ studentId: '10', feeTypeId: '1', amountRequired: '-300', dueDate: '2026-02-30' }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.errors.length, 2);
  assert.equal(data.inserts.length, 0);
});

test('bulkAssignClassFee only assigns to active students of a class in this school', async () => {
  const { db, data } = createFakeDb();
  const { bulkAssignClassFee } = loadController('feeController', db);

  let res = createResponse();
  await bulkAssignClassFee(request({ classId: '6', feeTypeId: '1', amountRequired: '100' }), res);
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.error, 'Class not found');

  res = createResponse();
  await bulkAssignClassFee(request({ classId: '5', feeTypeId: '2', amountRequired: '100' }), res);
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.error, 'Fee type not found');
  assert.equal(data.inserts.length, 0);
});

test('bulkAssignClassFee skips students who already have the same fee, so a repeat submit does not double-charge', async () => {
  const { db, data } = createFakeDb();
  const { bulkAssignClassFee } = loadController('feeController', db);
  const body = { classId: '5', feeTypeId: '1', amountRequired: '250', academicYear: '2026/27', dueDate: '2027-01-15' };

  let res = createResponse();
  await bulkAssignClassFee(request(body), res);
  assert.deepEqual(res.body, { ok: true, assigned: 2, skipped: 0 });
  assert.deepEqual(data.inserts.map(i => i.params[1]), [10, 11]);
  assert.equal(data.log.committed, true);
  assert.equal(data.log.released, true);

  res = createResponse();
  await bulkAssignClassFee(request(body), res);
  assert.deepEqual(res.body, { ok: true, assigned: 0, skipped: 2 });
  assert.equal(data.inserts.length, 2);

  // A different due date (e.g. next month's tuition) is a new charge.
  res = createResponse();
  await bulkAssignClassFee(request({ ...body, dueDate: '2027-02-15' }), res);
  assert.deepEqual(res.body, { ok: true, assigned: 2, skipped: 0 });
});

test('bulkAssignClassFee treats an existing fee without year/due date as the same fee', async () => {
  const { db } = createFakeDb();
  const { bulkAssignClassFee } = loadController('feeController', db);
  const res = createResponse();
  // Student 10 already has fee type 1 with no academic year and no due date.
  await bulkAssignClassFee(request({ classId: '5', feeTypeId: '1', amountRequired: '80' }), res);
  assert.deepEqual(res.body, { ok: true, assigned: 1, skipped: 1 });
});

test('createFeeType and createRecord reject bad input with 400 instead of a database error', async () => {
  const { db, data } = createFakeDb();
  const { createFeeType } = loadController('feeController', db);
  const { createRecord } = loadController('financeController', db);

  let res = createResponse();
  await createFeeType(request({ name: 'x'.repeat(81) }), res);
  assert.equal(res.statusCode, 400);

  res = createResponse();
  await createRecord(request({ type: 'expense', category: 'Rent', amount: 'abc', recordDate: '2026-12-01' }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(data.inserts.length, 0);

  res = createResponse();
  await createRecord(request({ type: 'expense', category: 'Rent', amount: '1200', recordDate: '2026-12-01' }), res);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(data.inserts[0].params, [1, 'expense', 'Rent', 1200, '2026-12-01', null, 42]);
});
