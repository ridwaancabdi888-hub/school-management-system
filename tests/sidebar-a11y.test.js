const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const { createSidebarController } = require('../public/js/sidebar-a11y');

const root = resolve(__dirname, '..');

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(value) { this.values.add(value); }
  remove(value) { this.values.delete(value); }
  contains(value) { return this.values.has(value); }
}

class FakeElement {
  constructor(documentRef) {
    this.documentRef = documentRef;
    this.listeners = new Map();
    this.attributes = new Map();
    this.classList = new FakeClassList();
    this.focusable = [];
    this.parent = null;
  }

  addEventListener(type, listener) { this.listeners.set(type, listener); }
  dispatch(type, event = {}) { this.listeners.get(type)?.({ target: this, ...event }); }
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  querySelectorAll() { return this.focusable; }
  contains(element) { return element === this || element?.parent === this; }
  focus() { this.documentRef.activeElement = this; }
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
  const body = new FakeElement(documentRef);
  const sidebar = new FakeElement(documentRef);
  const backdrop = new FakeElement(documentRef);
  const toggle = new FakeElement(documentRef);
  const main = new FakeElement(documentRef);
  const firstLink = new FakeElement(documentRef);
  const lastLink = new FakeElement(documentRef);
  firstLink.parent = sidebar;
  lastLink.parent = sidebar;
  sidebar.focusable = [firstLink, lastLink];
  const mobileQuery = { matches: true, addEventListener() {} };
  const controller = createSidebarController({
    sidebar, backdrop, toggle, main, documentRef, body, mobileQuery
  });
  return { backdrop, body, controller, documentRef, firstLink, lastLink, main, sidebar, toggle };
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

test('opening the mobile sidebar exposes state and moves focus into navigation', () => {
  const { body, controller, documentRef, firstLink, main, sidebar, toggle } = setup();
  controller.open();

  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(sidebar.classList.contains('open'), true);
  assert.equal(body.classList.contains('sidebar-open'), true);
  assert.equal(main.getAttribute('inert'), '');
  assert.equal(documentRef.activeElement, firstLink);
});

test('Tab and Shift+Tab remain inside an open sidebar', () => {
  const { controller, documentRef, firstLink, lastLink } = setup();
  controller.open();
  lastLink.focus();
  assert.equal(keydown(documentRef, 'Tab'), true);
  assert.equal(documentRef.activeElement, firstLink);

  assert.equal(keydown(documentRef, 'Tab', true), true);
  assert.equal(documentRef.activeElement, lastLink);
});

test('Escape closes the sidebar, clears inert state, and restores toggle focus', () => {
  const { body, controller, documentRef, main, sidebar, toggle } = setup();
  controller.open();
  assert.equal(keydown(documentRef, 'Escape'), true);

  assert.equal(controller.isOpen(), false);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(sidebar.classList.contains('open'), false);
  assert.equal(body.classList.contains('sidebar-open'), false);
  assert.equal(main.getAttribute('inert'), null);
  assert.equal(documentRef.activeElement, toggle);
});

test('clicking the backdrop closes the sidebar', () => {
  const { backdrop, controller } = setup();
  controller.open();
  backdrop.dispatch('click');
  assert.equal(controller.isOpen(), false);
});

test('shared shell markup links the toggle to labelled navigation', () => {
  const source = readFileSync(resolve(root, 'public/js/shell.js'), 'utf8');
  assert.match(source, /id="portal-sidebar" aria-label="Primary navigation"/);
  assert.match(source, /aria-controls="portal-sidebar" aria-expanded="false"/);
  assert.match(source, /shellSidebarController\?\.close\(\{ restoreFocus: false \}\)/);
});

test('every shell portal loads the sidebar helper before shell.js', () => {
  const portals = ['accountant', 'parent', 'school-admin', 'student', 'superadmin', 'teacher'];
  for (const portal of portals) {
    const html = readFileSync(resolve(root, 'public', portal, 'index.html'), 'utf8');
    const helperIndex = html.indexOf('/js/sidebar-a11y.js');
    const shellIndex = html.indexOf('/js/shell.js');
    assert.ok(helperIndex >= 0, `${portal} is missing the sidebar helper`);
    assert.ok(helperIndex < shellIndex, `${portal} must load the sidebar helper before shell.js`);
  }
});
