'use strict';

(() => {
  const get = id => document.getElementById(id);
  const form = get('bank-calculator');
  const result = get('bank-result');
  const error = get('bank-error');
  const normal = new Intl.NumberFormat('en', { maximumSignificantDigits: 8 });
  const scientific = new Intl.NumberFormat('en', { notation: 'scientific', maximumSignificantDigits: 8 });
  const counts = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
  const format = value => (value >= 1e10 || value < .001 ? scientific : normal).format(value);
  let invalid;

  function read(id, label, whole = false) {
    const input = get(id);
    const raw = input.value.trim();
    const syntax = whole ? /^[0-9]+$/ : /^(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+)$/;
    const value = syntax.test(raw) ? Number(raw.replace(',', '.')) : NaN;
    if (value > 0 && (whole ? Number.isSafeInteger(value) : Number.isFinite(value))) return value;
    invalid = input;
    throw new RangeError('Enter ' + label + (whole ? ' as a positive whole number.' : ' as a number greater than zero.'));
  }

  function clear() {
    if (invalid) {
      invalid.removeAttribute('aria-invalid');
      invalid.removeAttribute('aria-errormessage');
      invalid = undefined;
    }
    result.textContent = '';
    error.textContent = '';
  }

  form.addEventListener('input', clear);
  form.addEventListener('submit', event => {
    event.preventDefault();
    clear();
    try {
      const volts = read('volts', 'the nominal battery voltage');
      const capacity = read('capacity', 'the rated battery capacity');
      const series = read('series', 'the number of batteries in each series string', true);
      const parallel = read('parallel', 'the number of parallel strings', true);
      const total = series * parallel;
      const bankVolts = volts * series;
      const bankAh = capacity * parallel;
      const bankWh = bankVolts * bankAh;
      if (!Number.isSafeInteger(total) || ![bankVolts, bankAh, bankWh].every(v => Number.isFinite(v) && v > 0)) {
        throw new RangeError('The result is outside the calculator’s range. Check the input values and units.');
      }
      result.textContent = [
        'Bank voltage: ' + format(bankVolts) + ' V',
        'Rated capacity: ' + format(bankAh) + ' Ah',
        'Rated energy: ' + format(bankWh) + ' Wh',
        'Total batteries: ' + counts.format(total),
      ].join('\n');
    } catch (exception) {
      if (!(exception instanceof RangeError)) throw exception;
      error.textContent = exception.message;
      if (invalid) {
        invalid.setAttribute('aria-invalid', 'true');
        invalid.setAttribute('aria-errormessage', 'bank-error');
        invalid.focus();
      }
    }
  });
})();
