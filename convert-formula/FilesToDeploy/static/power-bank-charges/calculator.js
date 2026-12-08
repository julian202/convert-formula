'use strict';

// A single decimal comma or point is accepted; grouping separators are not.
function readDecimal(text) {
  const value = text.trim();
  if (!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) return NaN;
  return Number(value.replace(',', '.'));
}

function energyWh(amount, unit, volts) {
  return unit === 'mah' ? (amount / 1000) * volts : amount;
}

function estimateCharges(bankWh, phoneWh, efficiency) {
  const usableWh = bankWh * (efficiency / 100);
  let equivalent = usableWh / phoneWh;
  if (!(usableWh > 0) || !(equivalent > 0) || !Number.isFinite(bankWh) ||
      !Number.isFinite(phoneWh) || !Number.isSafeInteger(Math.floor(equivalent))) return null;
  // Avoid reporting 0 full charges when floating-point error alone produces 0.9999999999999999.
  const nearest = Math.round(equivalent);
  if (nearest > 0 && Math.abs(equivalent - nearest) <= 4 * Number.EPSILON) equivalent = nearest;
  const full = Math.floor(equivalent);
  const remainder = (equivalent - full) * 100;
  return { equivalent, full, remainder, usableWh };
}

function mountCalculator(document) {
  const form = document.getElementById('power-bank-calculator');
  const get = id => document.getElementById(id);
  const result = get('power-bank-result');
  const error = get('power-bank-error');
  const locale = document.documentElement.lang;
  const detailFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const countFormat = new Intl.NumberFormat(locale);
  const percentFormat = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const scientificFormat = new Intl.NumberFormat(locale, { notation: 'scientific', maximumFractionDigits: 2 });
  const detail = n => (n < .01 ? scientificFormat : detailFormat).format(n);
  const sides = ['bank', 'phone'].map(id => ({
    unit: get(id + '-unit'), amount: get(id + '-amount'), suffix: get(id + '-suffix'),
    volts: get(id + '-volts'), voltsField: get(id + '-volts-field'),
  }));
  const efficiencyField = get('efficiency');
  const activeFields = sides.flatMap(s => [s.amount, s.volts]).concat(efficiencyField);
  function clearFeedback() {
    result.replaceChildren();
    error.textContent = '';
    activeFields.forEach(field => field.removeAttribute('aria-invalid'));
  }
  function applyUnit(side) {
    const isMah = side.unit.value === 'mah';
    side.voltsField.hidden = !isMah;
    side.volts.disabled = !isMah;
    side.suffix.textContent = isMah ? 'mAh' : 'Wh';
  }
  for (const side of sides) {
    applyUnit(side);
    side.unit.addEventListener('change', () => {
      side.amount.value = ''; // Do not silently reinterpret a value entered in the other unit.
      applyUnit(side);
      clearFeedback();
    });
  }
  form.addEventListener('input', e => {
    if (activeFields.includes(e.target)) clearFeedback();
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    clearFeedback();
    function invalid(field, message) {
      error.textContent = message;
      if (field) {
        field.setAttribute('aria-invalid', 'true');
        field.focus();
      }
    }
    const energies = [];
    for (const side of sides) {
      const amount = readDecimal(side.amount.value);
      if (!Number.isFinite(amount) || amount <= 0) return invalid(side.amount, form.dataset.capacityError);
      const volts = side.volts.disabled ? 1 : readDecimal(side.volts.value);
      if (!Number.isFinite(volts) || volts <= 0) return invalid(side.volts, form.dataset.voltageError);
      energies.push(energyWh(amount, side.unit.value, volts));
    }
    const efficiency = readDecimal(efficiencyField.value);
    if (!Number.isFinite(efficiency) || efficiency <= 0 || efficiency > 100) {
      return invalid(efficiencyField, form.dataset.efficiencyError);
    }
    const [bankWh, phoneWh] = energies;
    const estimate = estimateCharges(bankWh, phoneWh, efficiency);
    if (!estimate) return invalid(null, form.dataset.rangeError);

    const p = estimate.remainder;
    const additional = p > 0 && p < 1 ? '< ' + percentFormat.format(.01) :
      percentFormat.format(Math.min(99, Math.round(p)) / 100);
    const rows = [
      [form.dataset.fullLabel, countFormat.format(estimate.full)],
      [form.dataset.additionalLabel, additional],
      [form.dataset.equivalentLabel, detail(estimate.equivalent)],
      [form.dataset.usableLabel, detail(estimate.usableWh) + ' Wh'],
      [form.dataset.phoneLabel, detail(phoneWh) + ' Wh'],
    ];
    const dl = document.createElement('dl');
    rows.forEach(([label, value]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value;
      dl.append(dt, dd);
    });
    result.append(dl);
  });
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { readDecimal, energyWh, estimateCharges, mountCalculator };
} else {
  mountCalculator(document);
}
