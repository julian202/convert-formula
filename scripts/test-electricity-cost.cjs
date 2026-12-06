'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../convert-formula/FilesToDeploy');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const route = '/electricity-cost';
const base = 'static/electricity-cost/';
const html = read(base + 'index.htm');
assert.ok(html.includes('rel="canonical" href="https://convert-formula.com/electricity-cost"'));
assert.ok(read('sitemap.xml').includes('<loc>https://convert-formula.com/electricity-cost</loc>'));
for (const page of ['index.htm', 'static/w-wh/index.htm']) {
  assert.ok(read(page).includes('href="/electricity-cost"'), page);
}
const { handleRequest } = require(path.join(root, 'server.cjs'));
handleRequest({ method: 'GET', url: route + '/?test=1' }, {
  writeHead(status, headers) { assert.equal(status, 301); assert.equal(headers.Location, route + '?test=1'); },
  end() {},
});

const elements = Object.fromEntries(Array.from(html.matchAll(/\bid="([^"]+)"/g), ([, id]) => [id, {
  value: '', textContent: '', listeners: {}, attrs: new Map(),
  addEventListener(name, fn) { this.listeners[name] = fn; },
  setAttribute(k, v) { this.attrs.set(k, v); },
  removeAttribute(k) { this.attrs.delete(k); },
  focus() { focus = id; },
}]));
let focus;
assert.match(html, /<option value="USD" selected>/);
assert.equal([...html.matchAll(/<option value="[A-Z]{3}"/g)].length, 15);
const get = id => { assert.ok(elements[id], id); return elements[id]; };
vm.runInNewContext(read(base + 'calculator.js'), { document: { getElementById: get } }, { timeout: 1000 });
const form = get('cost-calculator');
const periods = ['day', 'month', 'year'];
function fill(values) {
  ['watts', 'hours', 'rate'].forEach((id, i) => { get(id).value = values[i]; });
  form.listeners.input();
  assert.ok(get('cost-results').hidden);
  assert.equal(get('month-cost').textContent, '');
}
function submit() {
  let prevented = false;
  form.listeners.submit({ preventDefault() { prevented = true; } });
  assert.ok(prevented);
}

for (const [input, expected] of [
  [['1500','2','0.16'], ['3 kWh','$0.48','90 kWh','$14.40','1,095 kWh','$175.20']],
  [['100','2,5','0,20'], ['0.25 kWh','$0.05','7.5 kWh','$1.50','91.25 kWh','$18.25']],
  [['100','0','0.20'], ['0 kWh','$0.00','0 kWh','$0.00','0 kWh','$0.00']],
  [['0','24','0.20'], ['0 kWh','$0.00','0 kWh','$0.00','0 kWh','$0.00']],
  [['1000','24','0'], ['24 kWh','$0.00','720 kWh','$0.00','8,760 kWh','$0.00']],
  [['1','1','0.1'], ['0.001 kWh','< $0.01','0.03 kWh','< $0.01','0.365 kWh','$0.04']],
]) {
  fill(input); submit();
  assert.equal(get('cost-error').textContent, '');
  assert.equal(get('cost-results').hidden, false);
  assert.deepEqual(periods.flatMap(p => [get(p + '-energy').textContent, get(p + '-cost').textContent]), expected);
}
for (const [input, id, pattern] of [
  [['','2','0.16'], 'watts', /average power/],
  [['-1','2','0.16'], 'watts', /average power/],
  [['1500','24.1','0.16'], 'hours', /from 0 to 24/],
  [['1500','2','$0.16'], 'rate', /price per kWh/],
]) {
  fill(input); submit();
  assert.equal(get('cost-results').hidden, true);
  assert.equal(focus, id);
  assert.equal(get(id).attrs.get('aria-invalid'), 'true');
  assert.match(get('cost-error').textContent, pattern);
}
for (const [code, rate, expected] of [
  ['EUR', '0.25', '€0.50'],
  ['GBP', '0.30', '£0.60'],
  ['JPY', '31', '¥62'],
  ['JPY', '0.1', '< ¥1'],
]) {
  fill(['1000', '2', rate]);
  get('currency').value = code;
  get('currency').listeners.change();
  assert.equal(get('rate').value, rate);
  assert.equal(get('rate-currency').textContent, code);
  assert.equal(get('result-currency').textContent, code);
  assert.ok(get('cost-results').hidden);
  submit();
  assert.equal(get('day-cost').textContent, expected);
  assert.equal(get('day-energy').textContent, '2 kWh');
}
get('currency').value = 'USD';
get('currency').listeners.change();
assert.ok(get('cost-results').hidden);
console.log('Electricity cost periods, currencies, validation, links, and redirect passed.');
