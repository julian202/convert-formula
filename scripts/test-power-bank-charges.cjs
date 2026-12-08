'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const site = path.resolve(__dirname, '../convert-formula/FilesToDeploy');
const { handleRequest } = require(path.join(site, 'server.cjs'));
const { readDecimal, energyWh, estimateCharges, mountCalculator } = require(
  path.join(site, 'static/power-bank-charges/calculator.js'));
const origin = 'https://convert-formula.com';
const base = '/power-bank-charges';
const routes = { en: base, es: base + '/es', de: base + '/de', 'x-default': base };
const sitemap = fs.readFileSync(path.join(site, 'sitemap.xml'), 'utf8');
const homepage = fs.readFileSync(path.join(site, 'index.htm'), 'utf8');
assert.ok(homepage.includes('href="' + base + '"'));

function simulatePage(lang, page) {
  const make = () => ({
    children: [], attributes: {}, listeners: {}, value: '', textContent: '',
    append(...children) { this.children.push(...children); },
    replaceChildren() { this.children = []; },
    addEventListener(k, f) { this.listeners[k] = f; },
    setAttribute(k, v) { this.attributes[k] = v; },
    removeAttribute(k) { delete this.attributes[k]; },
    focus() { this.focused = true; },
  });
  const elements = Object.fromEntries([...page.matchAll(/ id="([^"]+)"/g)].map(([, k]) => [k, make()]));
  const form = elements['power-bank-calculator'];
  form.dataset = Object.fromEntries([...page.matchAll(/ data-([a-z-]+)="([^"]+)"/g)].map(([, k, v]) =>
    [k.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), v]));
  const result = elements['power-bank-result'];
  const error = elements['power-bank-error'];
  for (const side of ['bank', 'phone']) elements[side + '-unit'].value = 'wh';
  elements.efficiency.value = '70';
  mountCalculator({ documentElement: { lang }, getElementById: id => elements[id], createElement: make });
  const submit = () => {
    let prevented = false;
    form.listeners.submit({ preventDefault() { prevented = true; } });
    assert.ok(prevented);
  };
  const current = () => result.children[0].children.filter((_, i) => i % 2).map(e => e.textContent);
  const set = (key, value) => { elements[key].value = value; };
  assert.equal(elements['bank-volts-field'].hidden, true);
  assert.equal(elements['bank-volts'].disabled, true);
  submit();
  assert.equal(error.textContent, form.dataset.capacityError);
  assert.equal(elements['bank-amount'].attributes['aria-invalid'], 'true');
  set('bank-unit', 'mah');
  elements['bank-unit'].listeners.change();
  assert.equal(elements['bank-volts-field'].hidden, false);
  assert.equal(elements['bank-volts'].disabled, false);
  set('bank-amount', '10000');
  submit();
  assert.equal(error.textContent, form.dataset.voltageError);
  set('bank-volts', '3,7');
  set('phone-unit', 'mah');
  elements['phone-unit'].listeners.change();
  set('phone-amount', '5000');
  set('phone-volts', '3.85');
  submit();
  assert.equal(error.textContent, '');
  const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 });
  const detail = new Intl.NumberFormat(lang);
  assert.deepEqual(current(), ['1', percent.format(.35), detail.format(1.35), detail.format(25.9) + ' Wh', detail.format(19.25) + ' Wh']);
  set('bank-unit', 'wh');
  elements['bank-unit'].listeners.change();
  assert.equal(elements['bank-amount'].value, '');
  assert.equal(result.children.length, 0);
  set('phone-unit', 'wh');
  elements['phone-unit'].listeners.change();
  set('bank-amount', '10');
  set('phone-amount', '20');
  submit();
  assert.deepEqual(current().slice(0, 3), ['0', percent.format(.35), detail.format(.35)]);
  set('efficiency', '101');
  submit();
  assert.equal(result.children.length, 0);
  assert.equal(error.textContent, form.dataset.efficiencyError);
  assert.equal(elements.efficiency.attributes['aria-invalid'], 'true');
  set('efficiency', '100');
  set('bank-amount', '20');
  submit();
  assert.deepEqual(current().slice(0, 3), ['1', percent.format(0), '1']);
  set('bank-amount', '19.999');
  submit();
  assert.deepEqual(current().slice(0, 2), ['0', percent.format(.99)]);
  form.listeners.input({ target: elements['bank-amount'] });
  assert.equal(result.children.length, 0);
}

for (const lang of ['en', 'es', 'de']) {
  const route = routes[lang];
  const suffix = lang === 'en' ? '' : '_' + lang;
  const converter = '/mah-wh' + (lang === 'en' ? '' : '/' + lang);
  const page = fs.readFileSync(path.join(site, 'static/power-bank-charges/index' + suffix + '.htm'), 'utf8');
  assert.ok(page.includes('<html lang="' + lang + '">'));
  assert.ok(page.includes('<link rel="canonical" href="' + origin + route + '">'));
  assert.ok(page.includes("gtag('config', 'G-H2GV6PCN36');"));
  assert.ok(page.includes('href="' + converter + '"'));
  assert.ok(page.includes('href="' + route + '" lang="' + lang + '" hreflang="' + lang + '" aria-current="page"'));
  const converterHtml = fs.readFileSync(path.join(site, 'static/mah-wh/index' + suffix + '.htm'), 'utf8');
  assert.ok(converterHtml.includes('href="' + route + '"'));
  const sitemapEntry = sitemap.split('</url>').find(entry => entry.includes('<loc>' + origin + route + '</loc>'));
  assert.ok(sitemapEntry, route);
  for (const [alt, target] of Object.entries(routes)) {
    const link = 'rel="alternate" hreflang="' + alt + '" href="' + origin + target + '"';
    assert.ok(page.includes(link), link);
    assert.ok(sitemapEntry.includes(link), link);
  }
  simulatePage(lang, page);
  let ended = false;
  handleRequest({ method: 'GET', url: route + '/?from=test' }, {
    writeHead(status, headers) {
      assert.equal(status, 301);
      assert.equal(headers.Location, route + '?from=test');
    },
    end() { ended = true; },
  });
  assert.ok(ended, route);
}
assert.equal(readDecimal(' 3,85 '), 3.85);
assert.equal(readDecimal('.5'), .5);
for (const value of ['', '0x10', '1,000.5', '1 000', '1e3', '-5', 'Infinity']) assert.ok(Number.isNaN(readDecimal(value)), value);
assert.equal(energyWh(10000, 'mah', 3.7), 37);
assert.equal(energyWh(37, 'wh', 0), 37);
assert.equal(estimateCharges(10, 7, 70).full, 1);
assert.equal(estimateCharges(Infinity, 20, 70), null);
console.log('Power bank charge calculator passed in English, Spanish, and German.');
