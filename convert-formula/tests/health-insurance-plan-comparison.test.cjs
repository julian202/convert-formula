const test = require('node:test');
const assert = require('node:assert/strict');
const {cost, compare, validate} = require(process.env.PLAN_CALCULATOR_PATH || '../FilesToDeploy/static/health-insurance-plan-comparison/calculator.js');
const a = {premium:250, deductible:3000, coinsurance:20, maximum:7000};
const b = {premium:400, deductible:1000, coinsurance:10, maximum:4000};
const near = (x,y) => assert.ok(Math.abs(x-y)<0.00001, `${x} != ${y}`);
test('worked example includes premiums and medical costs', () => {
  assert.deepEqual(cost(a,10000),{premium:3000,deductible:3000,coinsurance:1400,medical:4400,total:7400});
  assert.equal(cost(b,10000).total,6700);
});
test('zero expenses, deductible boundary, and maximum', () => {
  assert.equal(cost(a,0).total,3000);
  assert.equal(cost(a,500).total,3500);
  assert.equal(cost(a,3000).total,6000);
  assert.equal(cost(a,23000).medical,7000);
  assert.equal(cost(a,1000000).total,10000);
});
test('0% and 100% coinsurance, zero deductible and zero maximum', () => {
  assert.equal(cost({...a,coinsurance:0},100000).medical,3000);
  assert.equal(cost({...a,coinsurance:100},10000).medical,7000);
  assert.equal(cost({...a,deductible:0},1000).medical,200);
  assert.equal(cost({...a,deductible:0,maximum:0},10000).total,3000);
});
test('reject invalid plan fields and spending', () => {
  for(const value of [NaN,Infinity,-1]) assert.throws(()=>validate({...a,premium:value}));
  assert.throws(()=>validate({...a,coinsurance:101}));
  assert.throws(()=>validate({...a,maximum:2000}));
  assert.throws(()=>cost(a,-1)); assert.throws(()=>cost(a,NaN));
});
test('default plans switch at $3,000', () => {
  const result=compare(a,b);
  assert.deepEqual(result.ranges,[{from:0,to:3000,winner:'A'},{from:3000,to:Infinity,winner:'B'}]);
  assert.ok(result.equalPoints.includes(3000));
});
test('find both crossings when the cheaper plan switches twice', () => {
  const x={premium:0,deductible:5000,coinsurance:0,maximum:5000};
  const y={premium:100,deductible:0,coinsurance:10,maximum:10000};
  const {ranges}=compare(x,y);
  assert.deepEqual(ranges.map(r=>r.winner),['A','B','A']);
  near(ranges[0].to,1200/0.9); near(ranges[1].to,38000);
});
test('identical costs, a tie after the cap, and no crossing', () => {
  assert.deepEqual(compare(a,a).ranges,[{from:0,to:Infinity,winner:'tie'}]);
  assert.deepEqual(compare(a,{...a,premium:500}).ranges,[{from:0,to:Infinity,winner:'A'}]);
  const r=compare({...a,deductible:1000},{...a,deductible:2000});
  assert.equal(r.ranges.at(-1).winner,'tie');
  assert.equal(r.ranges.at(-1).to,Infinity);
});
test('equivalent curves with different deductibles are tied', () => {
  const x={premium:0,deductible:0,coinsurance:100,maximum:1000};
  assert.deepEqual(compare(x,{...x,deductible:500}).ranges,[{from:0,to:Infinity,winner:'tie'}]);
});
test('piecewise ranges agree with direct costs across many plans', () => {
  let seed=1481;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const plan=()=>{const d=Math.floor(random()*5000);return {premium:Math.floor(random()*500),deductible:d,coinsurance:Math.floor(random()*101),maximum:d+Math.floor(random()*8000)};};
  for(let i=0;i<200;i++) {
    const x=plan(),y=plan(),result=compare(x,y);
    for(const r of result.ranges) {
      const expense=r.to===Infinity ? r.from+100000 : (r.from+r.to)/2;
      const diff=cost(x,expense).total-cost(y,expense).total;
      assert.equal(r.winner,Math.abs(diff)<1e-7?'tie':diff<0?'A':'B');
    }
    for(const p of result.equalPoints) near(cost(x,p).total,cost(y,p).total);
    for(let j=0;j<20;j++) {
      const expense=random()*100000;
      const r=result.ranges.find(r=>expense>=r.from&&expense<r.to);
      assert.ok(r);
      const diff=cost(x,expense).total-cost(y,expense).total;
      assert.equal(r.winner,Math.abs(diff)<1e-7?'tie':diff<0?'A':'B');
    }
  }
});
