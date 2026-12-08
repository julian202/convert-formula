'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const site = path.resolve(__dirname, '../convert-formula/FilesToDeploy');
const routes = {
  '/': 'index.htm',
  '/w-wh': 'static/w-wh/index.htm',
  '/about': 'static/about/index.htm',
  '/electricity-cost': 'static/electricity-cost/index.htm',
  '/battery-bank': 'static/battery-bank/index.htm',
  '/battery-runtime': 'static/battery-runtime/index.htm',
  '/solar-battery-recharge-time': 'static/solar-battery-recharge-time/index.htm',
  '/power-bank-charges': 'static/power-bank-charges/index.htm',
  '/power-bank-charges/es': 'static/power-bank-charges/index_es.htm',
  '/power-bank-charges/de': 'static/power-bank-charges/index_de.htm',
  '/battery-charge-time': 'static/battery-charge-time/index.htm',
  '/mah-wh': 'static/mah-wh/index.htm',
  '/mah-wh/es': 'static/mah-wh/index_es.htm',
  '/mah-wh/de': 'static/mah-wh/index_de.htm',
};
const app = fs.readFileSync(path.join(site, 'app.yaml'), 'utf8');
for (const [route, file] of Object.entries(routes)) {
  assert.ok(fs.statSync(path.join(site, file)).isFile(), route);
  assert.ok(app.split(/\n(?=- url:)/).some(block =>
    block.split('\n').includes('- url: ' + route + '$') &&
    block.split('\n').includes('  static_files: ' + file)), 'App Engine mapping: ' + route);
}
const html = fs.readFileSync(path.join(site, routes['/w-wh']), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(match => match[1]).find(code => /\bfunction convert\(/.test(code));
assert.ok(script, 'Missing calculator script');
assert.match(html, /<form id="wh-calculator"/);
assert.match(html, /<button type="submit">Calculate<\/button>/);
for (const route of ['/w-wh', '/battery-bank', '/battery-runtime', '/electricity-cost', '/solar-battery-recharge-time']) {
  const page = fs.readFileSync(path.join(site, routes[route]), 'utf8');
  assert.ok(page.includes('https://www.googletagmanager.com/gtag/js?id=G-H2GV6PCN36'), route);
  assert.ok(page.includes("gtag('config', 'G-H2GV6PCN36');"), route);
}
assert.ok(html.includes("gtag('config', 'G-05ZVFRW7WE');"));
const ids = ['wh-calculator', 'W', 'hours', 'Wh', 'W-error', 'hours-error', 'result-error', 'result-announcement'];
for (const id of ids) assert.ok(html.includes('id="' + id + '"'), 'Missing element: ' + id);
for (const [w, h, result, error] of [
  ['100', '2', '200', ''],
  ['0', '2', '0', ''],
  ['0.1', '0.2', '0.02', ''],
  ['12,5', '0,5', '6,25', ''],
  ['', '2', '', 'Enter power in watts.'],
  ['abc', '2', '', 'Enter a valid power in watts (0 or greater).'],
  ['100', '-2', '', 'Enter a valid duration in hours (0 or greater).'],
  ['1e308', '2', '', 'The result is too large. Try smaller values.'],
]) {
  const fields = Object.fromEntries(ids.map(id => [id, {
    value: '', textContent: '', setAttribute() {}, removeAttribute() {},
    listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; }, focus() {},
  }]));
  fields.W.value = w;
  fields.hours.value = h;
  vm.runInNewContext(script, {
    document: { getElementById: id => fields[id] },
  }, { timeout: 1000 });
  let prevented = false;
  fields['wh-calculator'].listeners.submit({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(fields['result-announcement'].textContent, result ? result + ' watt-hours' : '');
  assert.equal(fields.Wh.value, result, w + ' × ' + h);
  assert.equal(fields['W-error'].textContent + fields['hours-error'].textContent +
    fields['result-error'].textContent, error, 'Inline feedback: ' + w + ' × ' + h);
}
console.log(Object.keys(routes).length + ' deployment routes and eight W to Wh calculator cases passed.');
require('./test-mah-wh.cjs');
require('./test-battery-runtime.cjs');
require('./test-battery-bank.cjs');


const { handleRequest } = require(path.join(site, 'server.cjs'));
for (const alias of ['/mah-wh/sp', '/mah-wh/sp/', '/mah-wh/sp/index.htm', '/mah-wh/sp/index.html']) {
  let ended = false;
  handleRequest({ method: 'GET', url: alias + '?from=legacy' }, {
    writeHead(status, headers) {
      assert.equal(status, 301, alias);
      assert.equal(headers.Location, '/mah-wh/es?from=legacy', alias);
    },
    end() { ended = true; },
  });
  assert.ok(ended, alias);
}
handleRequest({ method: 'GET', url: '/mah-wh/sp/unrelated' }, {
  writeHead(status) { assert.equal(status, 404); },
  end() {},
});
console.log('Legacy Spanish URLs redirect directly to the canonical calculator.');

require('./test-electricity-cost.cjs');
require('./test-solar-recharge.cjs');
require('./test-power-bank-charges.cjs');
