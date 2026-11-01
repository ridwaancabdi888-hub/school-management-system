const test = require('node:test');
const assert = require('node:assert/strict');

const { getApiErrorMessage, readApiPayload } = require('../public/js/api');

function response({ contentType = 'application/json', json, text }) {
  return {
    headers: { get: name => name === 'content-type' ? contentType : null },
    json,
    text,
  };
}

test('reads valid JSON API payloads', async () => {
  const data = { students: [{ id: 1, name: 'Amina' }] };
  const payload = await readApiPayload(response({ json: async () => data }));

  assert.deepEqual(payload, { data, valid: true });
});

test('preserves non-JSON response text', async () => {
  const payload = await readApiPayload(response({
    contentType: 'text/csv; charset=utf-8',
    text: async () => 'Name\nAmina',
  }));

  assert.deepEqual(payload, { data: 'Name\nAmina', valid: true });
});

test('marks malformed JSON as invalid without leaking a parser exception', async () => {
  const payload = await readApiPayload(response({
    json: async () => { throw new SyntaxError('Unexpected end of JSON input'); },
  }));

  assert.deepEqual(payload, { data: null, valid: false });
});

test('uses only non-empty string API errors and otherwise falls back safely', () => {
  assert.equal(getApiErrorMessage({ error: ' Student not found ' }), 'Student not found');
  assert.equal(getApiErrorMessage({ error: '   ' }), 'Something went wrong');
  assert.equal(getApiErrorMessage({ error: { detail: 'database failure' } }), 'Something went wrong');
  assert.equal(getApiErrorMessage('upstream failure'), 'Something went wrong');
  assert.equal(getApiErrorMessage(null), 'Something went wrong');
});
