'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../convert-formula/FilesToDeploy');
const page = 'static/battery-bank/index.htm';
const route = '/battery-bank';
const routes = require(path.join(root, 'page-routes.json'));
const { handleRequest } = require(path.join(root, 'server.cjs'));
assert.equal(routes[route], page);
for (const alias of [route + '/', route + '/index.htm', '/' + page]) {
  let ended = false;
  handleRequest({ method: 'GET', url: alias + '?test=1' }, {
    writeHead(status, headers) { assert.equal(status, 301); assert.equal(headers.Location, route + '?test=1'); },
    end() { ended = true; },
  });
  assert.ok(ended);
}
const html = fs.readFileSync(path.join(root, page), 'utf8');
const js = '/static/battery-bank/calculator.js';
assert.ok(html.includes('src="' + js + '"'));
assert.ok(html.includes('rel="canonical" href="https://convert-formula.com' + route + '"'));
assert.ok(fs.readFileSync(path.join(root, 'index.htm'), 'utf8').includes('href="' + route + '"'));
assert.ok(fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8').includes('<loc>https://convert-formula.com' + route + '</loc>'));
const fields = new Map();
let focus;
for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
  assert.ok(!fields.has(id));
  fields.set(id, {
    value: '', textContent: '', listeners: {}, attributes: new Map(),
    addEventListener(type, fn) { this.listeners[type] = fn; },
    setAttribute(key, value) { this.attributes.set(key, value); },
    removeAttribute(key) { this.attributes.delete(key); },
    focus() { focus = id; },
  });
}
const get = id => { assert.ok(fields.has(id), id); return fields.get(id); };
vm.runInNewContext(fs.readFileSync(path.join(root, js.slice(1)), 'utf8'), {
  document: { getElementById: get },
}, { timeout: 1000 });
const form = get('bank-calculator');
const result = get('bank-result');
const error = get('bank-error');
function fill(values) {
  ['volts', 'capacity', 'series', 'parallel'].forEach((id, i) => { get(id).value = values[i]; });
  form.listeners.input();
  assert.equal(result.textContent, '');
  assert.equal(error.textContent, '');
}
function submit() {
  let prevented = false;
  form.listeners.submit({ preventDefault() { prevented = true; } });
  assert.ok(prevented);
}
for (const [values, expected] of [
  [['12', '100', '1', '1'], ['12', '100', '1,200', '1']],
  [['12', '100', '2', '1'], ['24', '100', '2,400', '2']],
  [['12', '100', '1', '3'], ['12', '300', '3,600', '3']],
  [['12', '100', '2', '2'], ['24', '200', '4,800', '4']],
  [['3,7', '2.5', '3', '4'], ['11.1', '10', '111', '12']],
]) {
  fill(values);
  submit();
  const [v, ah, wh, count] = expected;
  assert.equal(result.textContent, 'Bank voltage: ' + v + ' V\nRated capacity: ' + ah + ' Ah\nRated energy: ' + wh + ' Wh\nTotal batteries: ' + count);
}
for (const [values, id] of [
  [['', '100', '2', '1'], 'volts'], [['0', '100', '2', '1'], 'volts'],
  [['12', '5Ah', '2', '1'], 'capacity'], [['12', '-1', '2', '1'], 'capacity'],
  [['12', '100', '1.5', '1'], 'series'], [['12', '100', '9007199254740992', '1'], 'series'],
  [['12', '100', '2', '0'], 'parallel'], [['12', '100', '2', ''], 'parallel'],
]) {
  fill(values);
  submit();
  assert.equal(result.textContent, '');
  assert.match(error.textContent, /Enter /);
  assert.equal(focus, id);
  assert.equal(get(id).attributes.get('aria-invalid'), 'true');
  assert.equal(get(id).attributes.get('aria-errormessage'), 'bank-error');
}
fill(['12', '100', '9007199254740991', '2']);
submit();
assert.match(error.textContent, /outside the calculator’s range/);
assert.equal(result.textContent, '');
assert.equal(get('parallel').attributes.has('aria-invalid'), false);
console.log('Battery bank series, parallel, combined, decimal, validation, and redirect checks passed.');
