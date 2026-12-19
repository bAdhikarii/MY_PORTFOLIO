#!/usr/bin/env node
// Exercise the mailto contact flow using a small dependency-free DOM mock.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'assets/js/main.js'), 'utf8');

function element(initial = {}) {
  const attributes = new Map(Object.entries(initial.attributes || {}));
  return {
    textContent: initial.textContent || '',
    hidden: Boolean(initial.hidden),
    value: initial.value || '',
    href: initial.href || '',
    action: initial.action || '',
    noValidate: false,
    focused: false,
    listeners: {},
    classList: {
      removed: [],
      remove(name) { this.removed.push(name); },
      add(name) { this.added = name; },
      toggle() {},
    },
    addEventListener(type, callback) { this.listeners[type] = callback; },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null; },
    removeAttribute(name) { attributes.delete(name); },
    focus() { this.focused = true; },
  };
}

function makePage(configEmail) {
  const classes = new Set();
  const html = element();
  html.classList = {
    contains(name) { return classes.has(name); },
    add(name) { classes.add(name); },
    remove(name) { classes.delete(name); },
    toggle(name, force) {
      if (force === undefined) {
        if (classes.has(name)) classes.delete(name);
        else classes.add(name);
      } else if (force) classes.add(name);
      else classes.delete(name);
    },
  };

  const themeButton = element();
  const menuButton = element({ attributes: { 'aria-expanded': 'false' } });
  const menuLink = element();
  const mobileNavigation = element({ hidden: true });
  mobileNavigation.querySelectorAll = () => [menuLink];
  const header = element();
  const themeColor = element();
  const documentListeners = {};
  const windowListeners = {};
  const errors = Object.fromEntries(['name', 'email', 'subject', 'message'].map((name) => [
    name,
    element({ hidden: true }),
  ]));
  const fields = Object.fromEntries(['name', 'email', 'subject', 'message'].map((name) => [
    name,
    element(),
  ]));
  const form = element({ action: 'mailto:badhikari2525@gmail.com' });
  form.elements = fields;
  const notice = element({ hidden: true });

  const document = {
    documentElement: html,
    body: { classList: { add(name) { classes.add(name); } } },
    querySelector(selector) {
      if (selector === '.theme-toggle') return themeButton;
      if (selector === '.menu-toggle') return menuButton;
      if (selector === '.site-header') return header;
      if (selector === 'meta[name="theme-color"]') return themeColor;
      return null;
    },
    querySelectorAll() { return []; },
    getElementById(id) {
      if (id === 'contact-form') return form;
      if (id === 'mobile-navigation') return mobileNavigation;
      if (id === 'form-notice') return notice;
      if (id.endsWith('-error')) return errors[id.slice(0, -6)];
      return null;
    },
    addEventListener(type, callback) { documentListeners[type] = callback; },
  };
  const writes = [];
  const window = {
    SITE_CONFIG: { email: configEmail, linkedin: '', github: '', company: '' },
    location: { href: 'https://badhikari.com.np/contact/' },
    scrollY: 0,
    innerWidth: 1024,
    matchMedia() { return { matches: false }; },
    addEventListener(type, callback) { windowListeners[type] = callback; },
  };
  const localStorage = { setItem(key, value) { writes.push([key, value]); } };
  const context = { document, window, localStorage, URL, Date, String, console };
  vm.runInNewContext(source, context, { filename: 'assets/js/main.js' });

  return { fields, form, errors, notice, window, themeButton, menuButton, menuLink, mobileNavigation, themeColor, classes, writes, documentListeners, windowListeners };
}

function submit(form) {
  let prevented = false;
  form.listeners.submit({ preventDefault() { prevented = true; } });
  return prevented;
}

const page = makePage('  badhikari2525@gmail.com  ');
assert.equal(page.form.noValidate, true, 'custom validation should own form submission');
assert.equal(page.classes.has('js-ready'), true, 'the script should mark progressive enhancement as ready');

page.menuButton.listeners.click();
assert.equal(page.mobileNavigation.hidden, false, 'menu button should open the mobile navigation');
assert.equal(page.menuButton.getAttribute('aria-expanded'), 'true');
assert.equal(page.menuButton.getAttribute('aria-label'), 'Close menu');
page.documentListeners.keydown({ key: 'Escape' });
assert.equal(page.mobileNavigation.hidden, true, 'Escape should close the mobile navigation');
assert.equal(page.menuButton.getAttribute('aria-expanded'), 'false');
assert.equal(page.menuButton.focused, true, 'Escape should restore focus to the menu button');
page.menuButton.listeners.click();
page.menuLink.listeners.click();
assert.equal(page.mobileNavigation.hidden, true, 'following a mobile navigation link should close the menu');

page.themeButton.listeners.click();
assert.equal(page.classes.has('dark'), true, 'theme button should activate dark mode');
assert.equal(page.themeButton.getAttribute('aria-pressed'), 'true');
assert.equal(page.themeColor.content, '#111112');
assert.deepEqual(page.writes.at(-1), ['portfolio-theme', 'dark']);
page.themeButton.listeners.click();
assert.equal(page.classes.has('dark'), false, 'theme button should restore light mode');
assert.equal(page.themeColor.content, '#f6f6f3');
assert.equal(page.form.action, 'mailto:badhikari2525@gmail.com', 'configured email should be normalized');

assert.equal(submit(page.form), true, 'invalid submit should be intercepted');
assert.equal(page.fields.name.getAttribute('aria-invalid'), 'true');
assert.equal(page.fields.email.getAttribute('aria-invalid'), 'true');
assert.equal(page.fields.name.focused, true, 'focus should move to the first invalid field');
assert.match(page.errors.name.textContent, /enter your name/i);
assert.equal(page.window.location.href, 'https://badhikari.com.np/contact/');

page.fields.name.value = 'Bikram';
page.fields.email.value = 'visitor@@example.org';
page.fields.subject.value = 'A product inquiry';
page.fields.message.value = 'I would like to discuss an education tool.';
submit(page.form);
assert.equal(page.fields.email.getAttribute('aria-invalid'), 'true', 'multiple @ characters should be rejected');
assert.match(page.errors.email.textContent, /valid email address/i);
assert.equal(page.fields.email.focused, true, 'focus should move to the next invalid field');

page.fields.name.value = ' Bikram Adhikari ';
page.fields.email.value = 'visitor@example.org';
page.fields.subject.value = 'A product inquiry';
page.fields.message.value = 'I would like to discuss an education tool.';
assert.equal(submit(page.form), true, 'valid submit should be intercepted and converted to mailto');
assert.match(page.window.location.href, /^mailto:badhikari2525@gmail\.com\?subject=/);
assert.match(page.window.location.href, /\&body=/);
assert.match(page.window.location.href, /Name%3A%20Bikram%20Adhikari/);
assert.equal(page.notice.hidden, false, 'user should receive a status message before the mail app opens');
assert.match(page.notice.textContent, /does not submit messages to a server/i);

const unconfigured = makePage('not an email address');
unconfigured.fields.name.value = 'Bikram';
unconfigured.fields.email.value = 'visitor@example.org';
unconfigured.fields.subject.value = 'A question';
unconfigured.fields.message.value = 'A longer message with enough context.';
assert.equal(submit(unconfigured.form), true);
assert.equal(unconfigured.window.location.href, 'https://badhikari.com.np/contact/');
assert.match(unconfigured.notice.textContent, /not configured/i);

console.log('PASS: theme toggle, accessible mobile navigation, contact validation, normalized mailto draft, and missing-email handling');
