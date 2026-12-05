'use strict';
(() => {
  const messages = {
    "en": {
      "blankCapacity": "Enter the battery capacity.",
      "blankEnergy": "Enter the energy in watt-hours.",
      "badAmount": "Enter a number of 0 or more.",
      "blankVoltage": "Enter the rated battery voltage.",
      "badVoltage": "Enter a battery voltage greater than 0.",
      "range": "The result is outside the supported range."
    },
    "es": {
      "blankCapacity": "Introduce la capacidad de la batería.",
      "blankEnergy": "Introduce la energía en vatios-hora.",
      "badAmount": "Introduce un número mayor o igual que 0.",
      "blankVoltage": "Introduce la tensión nominal de la batería.",
      "badVoltage": "Introduce una tensión de batería mayor que 0.",
      "range": "El resultado está fuera del intervalo admitido."
    },
    "de": {
      "blankCapacity": "Gib die Akkukapazität ein.",
      "blankEnergy": "Gib die Energie in Wattstunden ein.",
      "badAmount": "Gib eine Zahl größer oder gleich 0 ein.",
      "blankVoltage": "Gib die Nennspannung des Akkus ein.",
      "badVoltage": "Gib eine Akkuspannung größer als 0 ein.",
      "range": "Das Ergebnis liegt außerhalb des unterstützten Wertebereichs."
    }
  };
  const locales = {en: 'en-US', es: 'es-ES', de: 'de-DE'};
  const lang = document.documentElement.lang.toLowerCase().split('-')[0];
  const text = messages[lang] || messages.en;
  const normal = new Intl.NumberFormat(locales[lang] || locales.en, {
    maximumSignificantDigits: 12, useGrouping: false,
  });
  const scientific = new Intl.NumberFormat(locales[lang] || locales.en, {
    maximumSignificantDigits: 12, notation: 'scientific', useGrouping: false,
  });
  const decimal = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i;

  function fieldValue(field, error, requiredMessage, invalidMessage, positive) {
    const raw = field.value.trim();
    const value = Number(raw.replace(',', '.'));
    if (!raw || !decimal.test(raw) || !Number.isFinite(value) || value < 0 || (positive && value === 0)) {
      error.textContent = raw ? invalidMessage : requiredMessage;
      field.setAttribute('aria-invalid', 'true');
      return null;
    }
    error.textContent = '';
    field.removeAttribute('aria-invalid');
    return value === 0 ? 0 : value;
  }

  for (const form of document.querySelectorAll('[data-battery-direction]')) {
    const reverse = form.dataset.batteryDirection === 'wh-to-mah';
    const amount = form.querySelector('[data-amount]');
    const voltage = form.querySelector('[data-voltage]');
    const amountError = form.querySelector('[data-amount-error]');
    const voltageError = form.querySelector('[data-voltage-error]');
    const rangeError = form.querySelector('[data-range-error]');
    const result = form.querySelector('[data-result]');
    form.addEventListener('submit', event => {
      event.preventDefault();
      result.textContent = '';
      rangeError.textContent = '';
      const a = fieldValue(amount, amountError,
        reverse ? text.blankEnergy : text.blankCapacity, text.badAmount, false);
      const v = fieldValue(voltage, voltageError, text.blankVoltage, text.badVoltage, true);
      if (a === null || v === null) {
        (a === null ? amount : voltage).focus();
        return;
      }
      let converted;
      if (reverse) {
        const scaled = a * 1000;
        converted = Number.isFinite(scaled) ? scaled / v : (a / v) * 1000;
      } else {
        const product = a * v;
        converted = Number.isFinite(product) ? product / 1000 : (a / 1000) * v;
      }
      if (!Number.isFinite(converted) || (a > 0 && converted === 0)) {
        rangeError.textContent = text.range;
        return;
      }
      const formatter = converted >= 1e12 || (converted > 0 && converted < 1e-6) ? scientific : normal;
      result.textContent = formatter.format(converted) + '\u00a0' + (reverse ? 'mAh' : 'Wh');
    });
    for (const [field, error] of [[amount, amountError], [voltage, voltageError]]) {
      field.addEventListener('input', () => {
        field.removeAttribute('aria-invalid');
        error.textContent = '';
        rangeError.textContent = '';
        result.textContent = '';
      });
    }
  }
})();
