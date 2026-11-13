const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const source = readFileSync(resolve(__dirname, '../public/website/app.js'), 'utf8');

function assertLabelledControl(id) {
  assert.match(source, new RegExp(`<label for="${id}">`), `missing label for ${id}`);
  assert.match(source, new RegExp(`<(?:input|select) id="${id}"`), `missing control ${id}`);
}

test('admission fields have explicit labels', () => {
  [
    'apply-student-name',
    'apply-date-of-birth',
    'apply-gender',
    'apply-class',
    'apply-parent-name',
    'apply-phone',
    'apply-email',
    'apply-address',
  ].forEach(assertLabelledControl);
});

test('contact fields expose mobile keyboard and autofill hints', () => {
  assert.match(source, /id="apply-phone"[^>]+type="tel"[^>]+inputmode="tel"[^>]+autocomplete="tel"/);
  assert.match(source, /id="apply-email"[^>]+type="email"[^>]+autocomplete="email"/);
  assert.match(source, /id="apply-address"[^>]+autocomplete="street-address"/);
});

test('submission state is announced and duplicate submits are prevented', () => {
  assert.match(source, /id="apply-status" role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(source, /form\.setAttribute\('aria-busy', 'true'\)/);
  assert.match(source, /submitButton\.disabled = true/);
  assert.match(source, /status\.setAttribute\('role', 'alert'\)/);
  assert.match(source, /finally \{[\s\S]*?form\.setAttribute\('aria-busy', 'false'\)[\s\S]*?submitButton\.disabled = false/);
});

test('server messages are rendered as text rather than HTML', () => {
  assert.match(source, /status\.textContent = err\.message/);
  assert.doesNotMatch(source, /apply-status['"]\)\.innerHTML/);
});
