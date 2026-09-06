(function (root) {
  'use strict';
  const EPS = 1e-7;
  const LIMIT = 10000000;
  function validate(plan) {
    for (const key of ['premium', 'deductible', 'coinsurance', 'maximum']) {
      if (!Number.isFinite(plan[key]) || plan[key] < 0 || plan[key] > (key === 'coinsurance' ? 100 : LIMIT)) {
        throw new Error(key === 'coinsurance' ? 'Coinsurance must be between 0 and 100%.' : 'Enter amounts from $0 to $10,000,000.');
      }
    }
    if (plan.deductible > plan.maximum) throw new Error('The out-of-pocket maximum must be at least the deductible.');
  }
  function cost(plan, spending) {
    validate(plan);
    if (!Number.isFinite(spending) || spending < 0) throw new Error('Enter a nonnegative expense amount.');
    const premium = plan.premium * 12;
    const deductible = Math.min(spending, plan.deductible);
    const medical = Math.min(plan.maximum, deductible + Math.max(0, spending - plan.deductible) * plan.coinsurance / 100);
    return {premium, deductible, coinsurance: medical - deductible, medical, total: premium + medical};
  }
  function knees(plan) {
    return [plan.deductible, plan.coinsurance > 0 ? plan.deductible + (plan.maximum - plan.deductible) / (plan.coinsurance / 100) : plan.deductible];
  }
  // Costs are linear between deductible and maximum thresholds. Solve each
  // interval exactly so comparisons can include multiple crossings or ties.
  function compare(a, b) {
    validate(a); validate(b);
    const diff = x => cost(a, x).total - cost(b, x).total;
    const base = [...new Set([0, ...knees(a), ...knees(b)])].sort((x, y) => x - y);
    const points = [...base];
    for (let i = 0; i < base.length - 1; i++) {
      const lo = base[i], hi = base[i + 1], dl = diff(lo), dh = diff(hi);
      if ((dl < -EPS && dh > EPS) || (dl > EPS && dh < -EPS)) points.push(lo - dl * (hi - lo) / (dh - dl));
    }
    points.sort((x, y) => x - y);
    const unique = points.filter((x, i) => !i || Math.abs(x - points[i - 1]) > EPS);
    const ranges = [];
    for (let i = 0; i < unique.length; i++) {
      const from = unique[i], to = unique[i + 1] ?? Infinity;
      const delta = diff(to === Infinity ? from + 1 : from + (to - from) / 2);
      const winner = Math.abs(delta) < EPS ? 'tie' : delta < 0 ? 'A' : 'B';
      const prev = ranges[ranges.length - 1];
      if (prev && prev.winner === winner) prev.to = to;
      else ranges.push({from, to, winner});
    }
    return {ranges, equalPoints: unique.filter(x => Math.abs(diff(x)) < EPS)};
  }
  const api = {cost, compare, validate, knees};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PlanComparison = api;
  if (typeof document === 'undefined') return;

  const $ = id => document.getElementById(id);
  const money = n => n.toLocaleString('en-US', {style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2});
  const shortMoney = n => '$' + (n >= 1000000 ? (n / 1000000).toFixed(1) + 'm' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : Math.round(n));
  let current = null;
  function readPlan(prefix) {
    const plan = {};
    for (const key of ['premium', 'deductible', 'coinsurance', 'maximum']) {
      const input = $(prefix + '-' + key);
      if (input.value.trim() === '') throw new Error('Fill in all fields for Plan ' + prefix.toUpperCase() + '.');
      plan[key] = Number(input.value);
    }
    try { validate(plan); } catch (e) { throw new Error('Plan ' + prefix.toUpperCase() + ': ' + e.message); }
    return plan;
  }
  function chart(a, b, spending, limit) {
    const width = 760, height = 320, left = 72, right = 22, top = 20, bottom = 52;
    const maxY = Math.max(cost(a, limit).total, cost(b, limit).total, 100) * 1.08;
    const x = n => left + n / limit * (width - left - right);
    const y = n => height - bottom - n / maxY * (height - top - bottom);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = $('cost-chart');
    svg.replaceChildren();
    function add(tag, attrs, text) {
      const el = document.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
      if (text !== undefined) el.textContent = text;
      svg.appendChild(el); return el;
    }
    add('title', {id:'chart-title'}, 'Annual plan cost versus covered medical expenses');
    add('desc', {id:'chart-desc'}, 'Solid teal: Plan A. Dashed purple: Plan B. Includes premiums. The table and spending ranges below provide the comparison in text.');
    for (let i = 0; i <= 4; i++) {
      const val = maxY * i / 4;
      add('line', {x1:left, x2:width-right, y1:y(val), y2:y(val), stroke:'#dce7e5'});
      add('text', {x:left-10, y:y(val)+4, 'text-anchor':'end', class:'axis'}, shortMoney(val));
      const sx = limit * i / 4;
      add('text', {x:x(sx), y:height-bottom+24, 'text-anchor': i === 4 ? 'end' : i === 0 ? 'start' : 'middle', class:'axis'}, shortMoney(sx));
    }
    add('text', {x:width/2, y:height-5, 'text-anchor':'middle', class:'axis'}, 'Annual covered medical expenses');
    for (const [plan, color, dash] of [[a,'#00796b',''],[b,'#7753b5','8 5']]) {
      const xs = [...new Set([0, limit, ...knees(plan).filter(n => n > 0 && n < limit)])].sort((l,r)=>l-r);
      add('polyline', {points:xs.map(n=>x(n)+','+y(cost(plan,n).total)).join(' '), fill:'none', stroke:color, 'stroke-width':3, 'stroke-dasharray':dash});
      add('circle', {cx:x(spending), cy:y(cost(plan,spending).total), r:5, fill:color, stroke:'#fff', 'stroke-width':2});
    }
    add('line', {x1:x(spending), x2:x(spending), y1:top, y2:height-bottom, stroke:'#526967', 'stroke-dasharray':'3 5'});
  }
  function showComparison(a, b) {
    const {ranges, equalPoints} = compare(a, b);
    const list = $('spending-ranges'); list.replaceChildren();
    ranges.forEach(range => {
      const li = document.createElement('li');
      const interval = range.to === Infinity ? 'Above ' + money(range.from) : money(range.from) + ' to ' + money(range.to);
      li.textContent = (ranges.length === 1 ? 'Across all expense levels' : interval) + ': ' + (range.winner === 'tie' ? 'the plans cost the same.' : 'Plan ' + range.winner + ' costs less, except at any equal-cost points.');
      list.appendChild(li);
    });
    const isolated = equalPoints.filter(point => !ranges.some(r => r.winner === 'tie' && point >= r.from - EPS && point <= r.to + EPS));
    $('break-even').textContent = isolated.length ? 'Equal-cost points: ' + isolated.map(money).join(', ') + ' in annual covered expenses. Amounts are rounded to the nearest cent.' : ranges.some(r => r.winner === 'tie') ? 'Equal-cost ranges are shown below.' : 'These plans have no equal-cost point under these assumptions.';
  }
  function render(spending) {
    const {a,b,limit} = current;
    const ca = cost(a, spending), cb = cost(b, spending), difference = ca.total - cb.total;
    $('scenario-value').textContent = money(spending);
    $('a-total').textContent = money(ca.total); $('b-total').textContent = money(cb.total);
    $('result-summary').textContent = Math.abs(difference) < 0.005 ? 'Both plans have the same estimated annual cost.' : 'Plan ' + (difference < 0 ? 'A' : 'B') + ' costs ' + money(Math.abs(difference)) + ' less per year at this expense level.';
    for (const [prefix, plan, result] of [['a',a,ca],['b',b,cb]]) {
      for (const key of ['premium','deductible','coinsurance','medical']) $(prefix + '-' + key + '-cost').textContent = money(result[key]);
      $(prefix + '-ceiling').textContent = money(12 * plan.premium + plan.maximum);
    }
    chart(a,b,spending,limit);
  }
  function calculate(event) {
    if (event) event.preventDefault();
    $('error').textContent = '';
    try {
      const a = readPlan('a'), b = readPlan('b');
      if (!$('expenses').value.trim()) throw new Error('Enter your expected annual medical expenses.');
      const spending = Number($('expenses').value);
      if (!Number.isFinite(spending) || spending < 0 || spending > LIMIT) throw new Error('Expected expenses must be between $0 and $10,000,000.');
      const limit = Math.min(LIMIT, Math.max(20000, spending * 1.25, a.deductible * 2, b.deductible * 2));
      current = {a,b,limit};
      $('expense-slider').max = limit; $('expense-slider').value = spending;
      $('slider-max').textContent = money(limit);
      $('results').hidden = false;
      showComparison(a,b); render(spending);
    } catch (e) {
      current = null; $('results').hidden = true; $('error').textContent = e.message;
    }
  }
  $('comparison-form').addEventListener('submit', calculate);
  $('comparison-form').addEventListener('input', () => { $('results').hidden = true; $('error').textContent = ''; current = null; });
  $('expense-slider').addEventListener('input', event => {if (current) render(Number(event.target.value));});
  $('example-button').addEventListener('click', () => { $('comparison-form').reset(); calculate(); });
  calculate();
})(typeof globalThis !== 'undefined' ? globalThis : this);
