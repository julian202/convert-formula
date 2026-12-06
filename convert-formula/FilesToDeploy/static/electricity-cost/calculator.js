'use strict';

(() => {
  const get = id => document.getElementById(id);
  const form = get('cost-calculator');
  const error = get('cost-error');
  const results = get('cost-results');
  const status = get('cost-status');
  const periods = [['day', 1], ['month', 30], ['year', 365]];
  const energy = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
  const scientific = new Intl.NumberFormat('en-US', { notation: 'scientific', maximumSignificantDigits: 4 });
  const currency = get('currency');
  let invalid;

  function read(id, label, max = Infinity) {
    const input = get(id);
    const raw = input.value.trim();
    const syntax = /^(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+)$/;
    const value = syntax.test(raw) ? Number(raw.replace(',', '.')) : NaN;
    if (Number.isFinite(value) && value >= 0 && value <= max) return value;
    invalid = input;
    throw new RangeError('Enter ' + label + (max === 24 ? ' from 0 to 24.' : ' as a number 0 or greater.'));
  }
  function clear() {
    if (invalid) {
      invalid.removeAttribute('aria-invalid');
      invalid.removeAttribute('aria-errormessage');
      invalid = undefined;
    }
    error.textContent = '';
    status.textContent = '';
    results.hidden = true;
    for (const [id] of periods) {
      get(id + '-energy').textContent = '';
      get(id + '-cost').textContent = '';
    }
  }
  function formatEnergy(n) {
    return (n > 0 && n < .0001 || n >= 1e9 ? scientific : energy).format(n) + ' kWh';
  }
  function moneyFormatter(code) {
    const options = { style: 'currency', currency: code };
    const normal = new Intl.NumberFormat('en-US', options);
    const large = new Intl.NumberFormat('en-US', { ...options, notation: 'scientific', maximumSignificantDigits: 4 });
    const unit = 10 ** -normal.resolvedOptions().maximumFractionDigits;
    return n => {
      if (n > 0 && n < unit) return '< ' + normal.format(unit);
      return (n >= 1e9 ? large : normal).format(n);
    };
  }
  function syncCurrency() {
    const code = currency.value || 'USD';
    get('rate-currency').textContent = code;
    get('result-currency').textContent = code;
  }

  form.addEventListener('input', clear);
  currency.addEventListener('change', () => {
    clear();
    syncCurrency();
  });
  syncCurrency();
  form.addEventListener('submit', event => {
    event.preventDefault();
    clear();
    try {
      const watts = read('watts', 'average power in watts');
      const hours = read('hours', 'hours per day', 24);
      const rate = read('rate', 'price per kWh');
      const daily = watts / 1000 * hours;
      const formatCost = moneyFormatter(currency.value || 'USD');
      const totals = periods.map(([id, days]) => {
        const kwh = daily * days;
        const cost = kwh * rate;
        if (!Number.isFinite(kwh) || !Number.isFinite(cost)) throw new RangeError('The result is too large. Check your input values.');
        return [id, formatEnergy(kwh), formatCost(cost)];
      });
      for (const [id, kwh, cost] of totals) {
        get(id + '-energy').textContent = kwh;
        get(id + '-cost').textContent = cost;
      }
      results.hidden = false;
      status.textContent = 'Estimated cost: ' + totals.map(([id, , cost]) => (cost.startsWith('<') ? 'less than ' + cost.slice(2) : cost) + ' per ' + id).join(', ') + '.';
    } catch (exception) {
      if (!(exception instanceof RangeError)) throw exception;
      error.textContent = exception.message;
      if (invalid) {
        invalid.setAttribute('aria-invalid', 'true');
        invalid.setAttribute('aria-errormessage', 'cost-error');
        invalid.focus();
      }
    }
  });
})();
