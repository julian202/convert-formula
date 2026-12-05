'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.resolve(__dirname, '../convert-formula/FilesToDeploy/static/mah-wh');
const script = fs.readFileSync(path.join(dir, 'calculator.js'), 'utf8');
const matrix = {
  en: {page:'index.htm', answer:'3.7', commaAnswer:'1.5', required:'Enter the battery capacity.', voltage:'Enter a battery voltage greater than 0.'},
  es: {page:'index_es.htm', answer:'3,7', commaAnswer:'1,5', required:'Introduce la capacidad de la batería.', voltage:'Introduce una tensión de batería mayor que 0.'},
  de: {page:'index_de.htm', answer:'3,7', commaAnswer:'1,5', required:'Gib die Akkukapazität ein.', voltage:'Gib eine Akkuspannung größer als 0 ein.'},
};

function fixture(direction) {
  const names = ['amount', 'voltage', 'amount-error', 'voltage-error', 'result', 'range-error'];
  const fields = Object.fromEntries(names.map(name => [name, {
    value: '', textContent: '', attrs: {}, events: {}, focused: false,
    addEventListener(key, handler) { this.events[key] = handler; },
    removeAttribute(key) { delete this.attrs[key]; },
    setAttribute(key, value) { this.attrs[key] = value; },
    focus() { this.focused = true; },
  }]));
  const events = {};
  return {
    fields, dataset: {batteryDirection: direction}, events,
    querySelector: selector => fields[selector.slice(6, -1)],
    addEventListener(key, handler) { events[key] = handler; },
    submit(amount, voltage) {
      fields.amount.value = amount;
      fields.voltage.value = voltage;
      let prevented = false;
      events.submit({preventDefault() { prevented = true; }});
      assert.ok(prevented, 'form submit should stay on the page');
      return fields.result.textContent.replace(/\s/g, ' ');
    },
  };
}

for (const [lang, t] of Object.entries(matrix)) {
  const html = fs.readFileSync(path.join(dir, t.page), 'utf8');
  const [forward, reverse] = ['mah-to-wh','wh-to-mah'].map(fixture);
  assert.ok(html.includes('lang="' + lang + '"'));
  assert.equal((html.match(/inputmode="decimal"/g) || []).length, 4);
  assert.ok(html.includes('href="/static/mah-wh/calculator.css"'));
  assert.ok(html.includes('src="/static/mah-wh/calculator.js"'));
  assert.ok(!html.includes('onclick="convert'));
  for (const f of [forward, reverse]) {
    const id = f.dataset.batteryDirection;
    assert.ok(html.includes('data-battery-direction="' + id + '"'));
    for (const field of ['amount', 'voltage', 'result']) {
      assert.ok(html.includes('for="' + id + '-' + field + '"'));
    }
  }
  vm.runInNewContext(script, {
    document: {documentElement: {lang}, querySelectorAll: () => [forward, reverse]},
  }, {timeout: 1000});

  assert.equal(forward.submit('1000', '3.7'), t.answer + ' Wh');
  assert.equal(forward.submit('300,0', '5,0'), t.commaAnswer + ' Wh');
  assert.equal(forward.submit('0', '3.7'), '0 Wh');
  assert.equal(reverse.submit('3,7', '3,7'), '1000 mAh');
  assert.equal(reverse.submit('0', '5'), '0 mAh');
  assert.equal(forward.submit('', '3.7'), '');
  assert.equal(forward.fields['amount-error'].textContent, t.required);
  assert.equal(forward.fields.amount.attrs['aria-invalid'], 'true');
  assert.ok(forward.fields.amount.focused);
  forward.fields.amount.events.input();
  assert.equal(forward.fields.amount.attrs['aria-invalid'], undefined);
  assert.equal(forward.fields['amount-error'].textContent, '');
  for (const f of [forward, reverse]) {
    for (const invalid of ['0', '-1', '0xC', '1.2,3', 'Infinity']) {
      assert.equal(f.submit('37', invalid), '');
      assert.equal(f.fields['voltage-error'].textContent, t.voltage);
    }
    assert.equal(f.submit('letters', '3.7'), '');
    assert.equal(f.fields.amount.attrs['aria-invalid'], 'true');
    assert.equal(f.submit('1e308', '1e308').includes('Infinity'), false);
  }
  assert.equal(reverse.submit('1e308', '1'), '');
  assert.ok(reverse.fields['range-error'].textContent);
  reverse.fields.voltage.events.input();
  assert.equal(reverse.fields['range-error'].textContent, '');
  assert.equal(reverse.fields.result.textContent, '');
}
console.log('English, Spanish, and German mAh ↔ Wh forms passed validation and conversion checks.');
