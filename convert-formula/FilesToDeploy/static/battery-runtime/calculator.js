'use strict';

(() => {
  const field = id => document.getElementById(id);
  const form = field('battery-calculator');
  const mode = field('mode');
  const unit = field('unit');
  const result = field('result');
  const error = field('error');
  let invalidInput;

  function setVisible(id, visible) {
    const group = field(id);
    group.hidden = !visible;
    group.disabled = !visible;
  }

  function updateFields() {
    const runtime = mode.value === 'runtime';
    const ampHours = unit.value === 'ah';
    setVisible('runtime-fields', runtime);
    setVisible('size-fields', !runtime);
    for (const [id, visible] of [['wh', !ampHours], ['ah', ampHours], ['volts', ampHours]]) {
      field(id + '-field').hidden = !visible;
      field(id).disabled = !visible;
    }
  }

  // Accept a single decimal point or comma, but not separators, units or exponent text.
  function decimal(raw) {
    return /^(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+)$/.test(raw)
      ? Number(raw.replace(',', '.'))
      : NaN;
  }

  function read(id, name, { max = Infinity, fallback } = {}) {
    const input = field(id);
    const raw = input.value.trim();
    if (!raw && fallback !== undefined) return fallback;
    const value = decimal(raw);
    if (!Number.isFinite(value) || value <= 0 || value > max) {
      invalidInput = input;
      if (id === 'usable' || id === 'efficiency') field('loss-settings').open = true;
      const message = max === 100
        ? 'Enter ' + name + ' greater than 0 and at most 100%, or leave it blank.'
        : 'Enter ' + name + ' as a number greater than 0.';
      throw new RangeError(message);
    }
    return value;
  }

  function updateAssumptions() {
    const percent = id => {
      const raw = field(id).value.trim();
      return raw ? decimal(raw) : 100;
    };
    const displayPercent = value => value > 0 && value <= 100
      ? value.toLocaleString('en', { maximumSignificantDigits: 17 }) + '%'
      : 'not valid';
    const efficiency = percent('efficiency');
    field('assumptions').textContent =
      'Assumptions: usable capacity ' + displayPercent(percent('usable')) +
      '; inverter efficiency ' + displayPercent(efficiency) +
      (efficiency === 100 ? ' (no inverter losses).' : '.');
  }

  function clearFeedback() {
    if (invalidInput) {
      invalidInput.removeAttribute('aria-invalid');
      invalidInput.removeAttribute('aria-errormessage');
      invalidInput = undefined;
    }
    error.textContent = '';
    result.textContent = '';
  }

  const standardNumber = new Intl.NumberFormat('en', { maximumSignificantDigits: 6 });
  const scientificNumber = new Intl.NumberFormat('en', { maximumSignificantDigits: 6, notation: 'scientific' });
  function format(value) {
    return (value >= 1e9 || value < 0.001 ? scientificNumber : standardNumber).format(value);
  }

  function finitePositive(value) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new RangeError('The result is outside the calculator’s range. Check the input values and units.');
    }
    return value;
  }

  function clockTime(hours) {
    const minutes = Math.round(hours * 60);
    if (minutes < 1 || minutes >= 24 * 60) return '';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const clock = [];
    if (h) clock.push(h + (h === 1 ? ' hour' : ' hours'));
    if (m) clock.push(m + (m === 1 ? ' minute' : ' minutes'));
    return ' (about ' + clock.join(' ') + ')';
  }

  form.addEventListener('input', () => {
    clearFeedback();
    updateAssumptions();
  });
  form.addEventListener('change', () => {
    clearFeedback();
    updateFields();
    updateAssumptions();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    clearFeedback();
    try {
      const watts = read('watts', 'the average load in watts');
      const usable = read('usable', 'usable capacity', { max: 100, fallback: 100 }) / 100;
      const efficiency = read('efficiency', 'inverter efficiency', { max: 100, fallback: 100 }) / 100;
      if (mode.value === 'runtime') {
        const wh = unit.value === 'wh'
          ? read('wh', 'the rated capacity in watt-hours')
          : read('ah', 'the rated capacity in amp-hours') * read('volts', 'the rated battery voltage');
        const hours = finitePositive(wh * usable * efficiency / watts);
        result.textContent = 'Estimated runtime: ' + format(hours) + ' h' + clockTime(hours);
      } else {
        const hours = read('hours', 'the target runtime in hours');
        const voltage = read('size-volts', 'the rated battery voltage', { fallback: null });
        const wh = finitePositive(watts * hours / (usable * efficiency));
        const ah = voltage === null ? '' : ' (' + format(finitePositive(wh / voltage)) + ' Ah at ' + format(voltage) + ' V)';
        result.textContent = 'Estimated rated capacity needed: ' + format(wh) + ' Wh' + ah;
      }
    } catch (exception) {
      if (!(exception instanceof RangeError)) throw exception;
      error.textContent = exception.message;
      if (invalidInput) {
        invalidInput.setAttribute('aria-invalid', 'true');
        invalidInput.setAttribute('aria-errormessage', 'error');
        invalidInput.focus();
      }
    }
  });

  updateFields();
  updateAssumptions();
})();
