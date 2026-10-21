const test = require('node:test');
const assert = require('node:assert/strict');

const { asyncHandler } = require('../utils/asyncHandler');
const { protectSpreadsheetCell, toCsv, sendCsv } = require('../utils/csv');
const { notFound, errorHandler } = require('../middleware/errorHandler');
const { requireSchoolContext } = require('../middleware/tenant');

function createResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

test('asyncHandler passes request objects to a successful controller', async () => {
  const req = {};
  const res = {};
  let nextCalled = false;
  const wrapped = asyncHandler(async (receivedReq, receivedRes, receivedNext) => {
    assert.equal(receivedReq, req);
    assert.equal(receivedRes, res);
    assert.equal(typeof receivedNext, 'function');
  });

  await wrapped(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
});

test('asyncHandler forwards a rejected promise to next', async () => {
  const expected = new Error('async failure');
  let received;
  const wrapped = asyncHandler(async () => {
    throw expected;
  });

  await wrapped({}, {}, error => {
    received = error;
  });

  assert.equal(received, expected);
});

test('asyncHandler forwards a synchronous exception to next', async () => {
  const expected = new Error('sync failure');
  let received;
  const wrapped = asyncHandler(() => {
    throw expected;
  });

  await wrapped({}, {}, error => {
    received = error;
  });

  assert.equal(received, expected);
});

test('toCsv escapes commas, quotes, newlines, and empty values', () => {
  const columns = [
    { key: 'name', label: 'Student Name' },
    { key: 'notes', label: 'Notes' },
  ];
  const rows = [
    { name: 'Amina', notes: 'Said "hello", then left\nearly' },
    { name: 'Abdi', notes: null },
  ];

  assert.equal(
    toCsv(rows, columns),
    'Student Name,Notes\nAmina,"Said ""hello"", then left\nearly"\nAbdi,'
  );
});

test('protectSpreadsheetCell neutralizes formula-like strings only', () => {
  assert.equal(protectSpreadsheetCell('=2+2'), "'=2+2");
  assert.equal(protectSpreadsheetCell('+252 61 234 5678'), "'+252 61 234 5678");
  assert.equal(protectSpreadsheetCell('  @SUM(A1:A2)'), "'  @SUM(A1:A2)");
  assert.equal(protectSpreadsheetCell('-cmd'), "'-cmd");
  assert.equal(protectSpreadsheetCell('Amina'), 'Amina');
  assert.equal(protectSpreadsheetCell(-25), -25);
  assert.equal(protectSpreadsheetCell(null), null);
});

test('toCsv emits formula-like text safely while preserving numeric values', () => {
  const columns = [
    { key: 'name', label: 'Name' },
    { key: 'phone', label: 'Phone' },
    { key: 'balance', label: 'Balance' },
  ];

  assert.equal(
    toCsv(
      [{ name: '=HYPERLINK("https://example.com")', phone: '+252612345678', balance: -25 }],
      columns
    ),
    'Name,Phone,Balance\n"\'=HYPERLINK(""https://example.com"")",\'+252612345678,-25'
  );
});

test('sendCsv sets download headers and sends the generated CSV', () => {
  const res = createResponse();

  sendCsv(res, 'students.csv', [{ name: 'Amina' }], [{ key: 'name', label: 'Name' }]);

  assert.deepEqual(res.headers, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="students.csv"',
  });
  assert.equal(res.body, 'Name\nAmina');
});

test('requireSchoolContext pins the school id from the authenticated user', () => {
  const req = { user: { schoolId: 'school-42' } };
  let nextCalled = false;

  requireSchoolContext(req, createResponse(), () => {
    nextCalled = true;
  });

  assert.equal(req.schoolId, 'school-42');
  assert.equal(nextCalled, true);
});

test('requireSchoolContext rejects a request without a school id', () => {
  const req = { user: {} };
  const res = createResponse();
  let nextCalled = false;

  requireSchoolContext(req, res, () => {
    nextCalled = true;
  });

  assert.equal(res.statusCode, 403);
  assert.deepEqual(res.body, { error: 'ACCESS DENIED' });
  assert.equal(nextCalled, false);
});

test('notFound returns the standard API response', () => {
  const res = createResponse();

  notFound({}, res);

  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { error: 'Not found' });
});

test('errorHandler respects an explicit status and message', () => {
  const res = createResponse();
  const error = Object.assign(new Error('Invalid request'), { status: 422 });
  const originalConsoleError = console.error;
  console.error = () => {};

  try {
    errorHandler(error, {}, res, () => {});
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(res.statusCode, 422);
  assert.deepEqual(res.body, { error: 'Invalid request' });
});

test('errorHandler falls back to a safe 500 response', () => {
  const res = createResponse();
  const originalConsoleError = console.error;
  console.error = () => {};

  try {
    errorHandler({}, {}, res, () => {});
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: 'Internal server error' });
});
