'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const site = path.resolve(__dirname, '../convert-formula/FilesToDeploy');
const route = '/battery-runtime';
const expectedPage = 'static/battery-runtime/index.htm';
const routes = require(path.join(site, 'page-routes.json'));
const { handleRequest } = require(path.join(site, 'server.cjs'));
assert.equal(routes[route], expectedPage);
for (const alias of [route + '/', route + '/index.htm', route + '/index.html', '/' + expectedPage]) {
  let ended = false;
  handleRequest({ method: 'GET', url: alias + '?from=test' }, {
    writeHead(status, headers) {
      assert.equal(status, 301);
      assert.equal(headers.Location, route + '?from=test');
    },
    end() { ended = true; },
  });
  assert.equal(ended, true);
}
const html = fs.readFileSync(path.join(site, expectedPage), 'utf8');
const javascript = expectedPage.replace('index.htm', 'calculator.js');
const styles = expectedPage.replace('index.htm', 'calculator.css');
assert.ok(html.includes('src="/' + javascript + '"'));
assert.ok(html.includes('href="/' + styles + '"'));
assert.ok(fs.statSync(path.join(site, styles)).isFile());
assert.ok(html.includes('rel="canonical" href="https://convert-formula.com' + route + '"'));
assert.ok(fs.readFileSync(path.join(site, 'index.htm'), 'utf8').includes('href="' + route + '"'));
assert.ok(fs.readFileSync(path.join(site, 'sitemap.xml'), 'utf8').includes('<loc>https://convert-formula.com' + route + '</loc>'));
const elements = new Map();
let focused;
for (const match of html.matchAll(/<[\w-]+[^<>]* id="([^"]+)"[^<>]*>/g)) {
  const id = match[1];
  assert.equal(elements.has(id), false, 'Duplicate element: ' + id);
  elements.set(id, {
    value: '', textContent: '', listeners: {}, attributes: new Map(),
    addEventListener(event, fn) { this.listeners[event] = fn; },
    setAttribute(key, value) { this.attributes.set(key, value); },
    removeAttribute(key) { this.attributes.delete(key); },
    focus() { focused = id; },
  });
}

const field = id => {
  assert.ok(elements.has(id), 'Missing element: ' + id);
  return elements.get(id);
};
field('mode').value = 'runtime';
field('unit').value = 'wh';
const form = field('battery-calculator');
vm.runInNewContext(fs.readFileSync(path.join(site, javascript), 'utf8'), {
  document: { getElementById: field },
}, { timeout: 1000 });

function fill(values) {
  for (const [id, value] of Object.entries(values)) field(id).value = value;
  form.listeners.change();
}
function calculate() {
  let prevented = false;
  form.listeners.submit({ preventDefault() { prevented = true; } });
  assert.ok(prevented);
}
function expectResult(text) {
  calculate();
  assert.equal(field('error').textContent, '');
  assert.equal(field('result').textContent, text);
}
function expectError(id, text) {
  calculate();
  assert.equal(field('result').textContent, '');
  assert.match(field('error').textContent, text);
  assert.equal(field(id).attributes.get('aria-invalid'), 'true');
  assert.equal(field(id).attributes.get('aria-errormessage'), 'error');
  assert.equal(focused, id);
}

assert.equal(field('size-fields').hidden, true);
assert.equal(field('size-fields').disabled, true);
assert.match(field('assumptions').textContent, /100%; inverter efficiency 100%/);
expectError('watts', /average load/);
fill({ watts: '120' });
expectError('wh', /capacity in watt-hours/);
fill({ wh: '1200' });
expectResult('Estimated runtime: 10 h (about 10 hours)');
fill({ wh: '1', watts: '10' });
expectResult('Estimated runtime: 0.1 h (about 6 minutes)');
fill({ wh: '0,5', watts: '.25' });
expectResult('Estimated runtime: 2 h (about 2 hours)');
fill({ wh: '1e3' });
expectError('wh', /capacity in watt-hours/);
fill({ unit: 'ah', ah: '100', volts: '0', watts: '120', usable: '80', efficiency: '90' });
assert.equal(field('wh-field').hidden, true);
assert.equal(field('wh').disabled, true);
assert.equal(field('volts-field').hidden, false);
expectError('volts', /rated battery voltage/);
fill({ volts: '12' });
expectResult('Estimated runtime: 7.2 h (about 7 hours 12 minutes)');
assert.match(field('assumptions').textContent, /80%; inverter efficiency 90%/);
field('watts').value = '240';
form.listeners.input();
assert.equal(field('result').textContent, '');
expectResult('Estimated runtime: 3.6 h (about 3 hours 36 minutes)');
fill({ mode: 'size', watts: '120', hours: '7,2', 'size-volts': '12' });
assert.equal(field('runtime-fields').disabled, true);
assert.equal(field('size-fields').hidden, false);
assert.equal(field('size-fields').disabled, false);
expectResult('Estimated rated capacity needed: 1,200 Wh (100 Ah at 12 V)');
fill({ 'size-volts': '' });
expectResult('Estimated rated capacity needed: 1,200 Wh');
fill({ 'size-volts': '-12' });
expectError('size-volts', /rated battery voltage/);
fill({ 'size-volts': '', hours: '0' });
expectError('hours', /target runtime/);
for (const invalid of ['0', '101', '-1', '10%', '1,2.3']) {
  fill({ efficiency: invalid, hours: '1' });
  expectError('efficiency', /at most 100%/);
  assert.equal(field('loss-settings').open, true);
}
fill({ efficiency: '', usable: '', hours: '2' });
assert.equal(field('efficiency').attributes.has('aria-invalid'), false);
expectResult('Estimated rated capacity needed: 240 Wh');
fill({ watts: '9'.repeat(308), hours: '20' });
calculate();
assert.match(field('error').textContent, /outside the calculator’s range/);
assert.equal(field('result').textContent, '');
console.log('Battery runtime, sizing, validation, and canonical redirects passed.');
