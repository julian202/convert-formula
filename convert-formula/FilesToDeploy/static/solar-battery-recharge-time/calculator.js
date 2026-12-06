'use strict';

(() => {
  const get = id => document.getElementById(id);
  const form = get('solar-calculator');
  const unit = get('unit');
  const error = get('solar-error');
  const result = get('solar-result');
  const normal = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 });
  const scientific = new Intl.NumberFormat('en-US', { notation: 'scientific', maximumSignificantDigits: 6 });
  const format = value => (value >= 1e9 || (value > 0 && value < .001) ? scientific : normal).format(value);
  let invalid;

  function fail(id, message) {
    invalid = get(id);
    throw new RangeError(message);
  }
  function read(id, name, min, max = Infinity, minExclusive = false) {
    const raw = get(id).value.trim();
    const value = /^(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+)$/.test(raw) ? Number(raw.replace(',', '.')) : NaN;
    if (!Number.isFinite(value) || value < min || (minExclusive && value === min) || value > max) {
      const range = max === Infinity ? 'greater than ' + min
        : minExclusive ? 'greater than ' + min + ' and at most ' + max : 'from ' + min + ' to ' + max;
      fail(id, 'Enter ' + name + ' ' + range + '.');
    }
    return value;
  }
  function clear() {
    if (invalid) {
      invalid.removeAttribute('aria-invalid');
      invalid.removeAttribute('aria-errormessage');
      invalid = undefined;
    }
    error.textContent = '';
    result.textContent = '';
  }
  function syncUnit() {
    const ampHours = unit.value === 'ah';
    get('capacity-unit').textContent = ampHours ? 'Ah' : 'Wh';
    get('volts-field').hidden = !ampHours;
    get('volts').disabled = !ampHours;
  }

  form.addEventListener('input', clear);
  unit.addEventListener('change', () => { clear(); syncUnit(); });
  syncUnit();
  form.addEventListener('submit', event => {
    event.preventDefault();
    clear();
    try {
      const capacity = read('capacity', 'rated battery capacity', 0, Infinity, true);
      const wh = unit.value === 'ah' ? capacity * read('volts', 'nominal battery voltage', 0, Infinity, true) : capacity;
      const start = read('start', 'starting charge', 0, 100);
      const target = read('target', 'target charge', 0, 100);
      if (target < start) fail('target', 'Target charge must be at least the starting charge.');
      if (target === start) {
        result.textContent = 'Estimated recharge time: 0 days. The battery is already at the target charge.';
        return;
      }
      const watts = read('watts', 'total panel watts', 0, Infinity, true);
      const sun = read('sun', 'daily peak sun hours', 0, 24);
      const efficiency = read('efficiency', 'charging efficiency', 0, 100, true);
      if (sun === 0) {
        result.textContent = 'No recharge is possible at 0 peak sun hours per day.';
        return;
      }
      const needed = wh * ((target - start) / 100);
      const daily = watts * (efficiency / 100) * sun;
      const days = needed / daily;
      if (![needed, daily, days].every(value => Number.isFinite(value) && value > 0)) {
        throw new RangeError('The estimate is outside the calculator’s range. Check your input values and units.');
      }
      const displayed = format(days);
      result.textContent = [
        'Estimated recharge time: ' + displayed + (displayed === '1' ? ' day' : ' days'),
        'Energy to add: ' + format(needed) + ' Wh',
        'Energy stored per day: ' + format(daily) + ' Wh',
      ].join('\n');
    } catch (exception) {
      if (!(exception instanceof RangeError)) throw exception;
      error.textContent = exception.message;
      if (invalid) {
        invalid.setAttribute('aria-invalid', 'true');
        invalid.setAttribute('aria-errormessage', 'solar-error');
        invalid.focus();
      }
    }
  });
})();
