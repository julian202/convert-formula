'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../convert-formula/FilesToDeploy');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const route = '/solar-battery-recharge-time';
const base = 'static' + route + '/';
const html = read(base + 'index.htm');
assert.ok(html.includes('rel="canonical" href="https://convert-formula.com' + route + '"'));
assert.ok(read('sitemap.xml').includes('<loc>https://convert-formula.com' + route + '</loc>'));
for (const file of ['index.htm', 'static/battery-charge-time/index.htm']) {
  assert.ok(read(file).includes('href="' + route + '"'));
}
const {handleRequest} = require(path.join(root, 'server.cjs'));
handleRequest({method:'GET',url:route+'/?test=1'}, {
  writeHead(status, headers) { assert.equal(status,301); assert.equal(headers.Location,route+'?test=1'); },
  end() {},
});
let focus;
const fields = Object.fromEntries(Array.from(html.matchAll(/\bid="([^"]+)"/g), ([, id]) => [id, {
  value:'',textContent:'',events:{},attrs:new Map(),
  addEventListener(k, f) { this.events[k]=f; },
  setAttribute(k,v) { this.attrs.set(k,v); },
  removeAttribute(k) { this.attrs.delete(k); },
  focus() { focus=id; },
}]));
const get = id => { assert.ok(fields[id], id); return fields[id]; };
get('unit').value='wh';
vm.runInNewContext(read(base+'calculator.js'), {document:{getElementById:get}}, {timeout:1000});
const form = get('solar-calculator'), result = get('solar-result'), error = get('solar-error');
function fill(changes={}) {
  const defaults={unit:'wh',capacity:'1000',volts:'',start:'20',target:'80',watts:'200',sun:'4',efficiency:'75'};
  for (const [id,value] of Object.entries({...defaults,...changes})) get(id).value=value;
  get('unit').events.change();
  assert.equal(result.textContent,'');
}
function run() {
  let prevented=false;
  form.events.submit({preventDefault() { prevented=true; }});
  assert.ok(prevented);
}
for (const [fields, expected, energy, daily] of [
  [{},'1 day','600','600'],
  [{unit:'ah',capacity:'100',volts:'12'}, '1.2 days','720','600'],
  [{capacity:'1000',start:'0',target:'50',sun:'2,5',efficiency:'80'},'1.25 days','500','400'],
  [{capacity:'500',start:'20',target:'80'},'0.5 days','300','600'],
]) {
  fill(fields);run();assert.equal(error.textContent,'');
  assert.equal(result.textContent,'Estimated recharge time: '+expected+'\nEnergy to add: '+energy+' Wh\nEnergy stored per day: '+daily+' Wh');
}
fill({unit:'ah',volts:''});assert.equal(get('volts').disabled,false);run();
assert.match(error.textContent,/voltage/);
fill({target:'10'});assert.equal(get('volts').disabled,true);run();assert.match(error.textContent,/at least the starting/);
fill({target:'20'});run();assert.match(result.textContent,/already at the target/);
fill({sun:'0'});run();assert.match(result.textContent,/No recharge is possible/);
for (const [v,id] of [[{capacity:'0'},'capacity'],[{start:'-1'},'start'],[{target:'101'},'target'],[{watts:'0'},'watts'],[{sun:'25'},'sun'],[{efficiency:'0'},'efficiency'],[{efficiency:'101'},'efficiency']]) {
  fill(v);run();assert.match(error.textContent,/Enter /);
  assert.equal(focus,id);assert.equal(get(id).attrs.get('aria-invalid'),'true');assert.equal(result.textContent,'');
}
form.events.input();assert.equal(error.textContent,'');
console.log('Solar recharge estimates, capacity units, validation, and links passed.');
