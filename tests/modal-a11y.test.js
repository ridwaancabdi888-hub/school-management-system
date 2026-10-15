const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const { createDialogController } = require('../public/js/modal-a11y');

const root = resolve(__dirname, '..');

class FakeElement {
  constructor(documentRef) {
    this.documentRef = documentRef;
    this.listeners = new Map();
    this.focusable = [];
    this.parent = null;
    this.attributes = new Map();
  }

  addEventListener(type, listener) { this.listeners.set(type, listener); }
  dispatch(type, event = {}) { this.listeners.get(type)?.({ target: this, ...event }); }
  focus() { this.documentRef.activeElement = this; }
  querySelectorAll() { return this.focusable; }
  getAttribute(name) { return this.attributes.get(name) || null; }
  contains(element) { return element === this || element?.parent === this; }
}

function setup() {
  const documentRef = {
    activeElement: null,
    listeners: new Map(),
    addEventListener(type, listener) { this.listeners.set(type, listener); },
    removeEventListener(type, listener) {
      if (this.listeners.get(type) === listener) this.listeners.delete(type);
    }
  };
  const opener = new FakeElement(documentRef);
  const backdrop = new FakeElement(documentRef);
  const dialog = new FakeElement(documentRef);
  const closeButton = new FakeElement(documentRef);
  const field = new FakeElement(documentRef);
  closeButton.parent = dialog;
  field.parent = dialog;
  dialog.focusable = [closeButton, field];
  opener.focus();
  let removed = 0;
  const controller = createDialogController({
    backdrop,
    dialog,
    closeButton,
    documentRef,
    onClose: () => { removed += 1; }
  });
  return { backdrop, closeButton, controller, dialog, documentRef, field, opener, removed: () => removed };
}

function keydown(documentRef, key, shiftKey = false) {
  let prevented = false;
  documentRef.listeners.get('keydown')?.({
    key,
    shiftKey,
    preventDefault() { prevented = true; }
  });
  return prevented;
}

test('dialog focuses its first interactive control when opened', () => {
  const { closeButton, documentRef } = setup();
  assert.equal(documentRef.activeElement, closeButton);
});

test('Tab and Shift+Tab keep focus inside the dialog', () => {
  const { closeButton, documentRef, field } = setup();
  field.focus();
  assert.equal(keydown(documentRef, 'Tab'), true);
  assert.equal(documentRef.activeElement, closeButton);

  closeButton.focus();
  assert.equal(keydown(documentRef, 'Tab', true), true);
  assert.equal(documentRef.activeElement, field);
});

test('Escape closes once and restores focus to the opener', () => {
  const { controller, documentRef, opener, removed } = setup();
  assert.equal(keydown(documentRef, 'Escape'), true);
  controller.close();

  assert.equal(removed(), 1);
  assert.equal(documentRef.activeElement, opener);
  assert.equal(documentRef.listeners.has('keydown'), false);
});

test('clicking the backdrop closes but clicking the dialog does not', () => {
  const { backdrop, dialog, removed } = setup();
  backdrop.dispatch('click', { target: dialog });
  assert.equal(removed(), 0);
  backdrop.dispatch('click');
  assert.equal(removed(), 1);
});

test('shared modal markup exposes dialog semantics', () => {
  const apiSource = readFileSync(resolve(root, 'public/js/api.js'), 'utf8');
  assert.match(apiSource, /role="dialog"/);
  assert.match(apiSource, /aria-modal="true"/);
  assert.match(apiSource, /aria-labelledby="\$\{titleId\}"/);
});

test('every portal loads the dialog helper before the shared API', () => {
  const portals = ['accountant', 'login', 'parent', 'school-admin', 'student', 'superadmin', 'teacher', 'website'];
  for (const portal of portals) {
    const html = readFileSync(resolve(root, 'public', portal, 'index.html'), 'utf8');
    const helperIndex = html.indexOf('/js/modal-a11y.js');
    const apiIndex = html.indexOf('/js/api.js');
    assert.ok(helperIndex >= 0, `${portal} is missing the dialog helper`);
    assert.ok(helperIndex < apiIndex, `${portal} must load the dialog helper before api.js`);
  }
});
