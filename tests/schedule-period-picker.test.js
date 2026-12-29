const test=require('node:test');
const assert=require('node:assert/strict');
const picker=require('../public/schedule-period-picker');
const item=(year,month)=>({value:'RT:'+String(month).padStart(2,'0')+'/'+year,label:month+'/'+year});

test('December keeps upcoming January and current-year months directly visible',()=>{
  const result=picker.groups([item(2026,6),item(2025,12),item(2027,1),item(2026,12),item(2025,1)],2026);
  assert.deepEqual(result.map(group=>[group.type,group.year,group.month]),[['month',2027,1],['month',2026,12],['month',2026,6],['year',2025,undefined]]);
  assert.deepEqual(result[3].items.map(entry=>entry.month),[12,1]);
});

test('January collapses the previous year and preserves actual published keys only',()=>{
  const options=Array.from({length:48},(_,index)=>item(2023+Math.floor(index/12),index%12+1));
  options.push(item(2027,1),item(2027,2));
  const result=picker.groups(options,2027);
  assert.equal(result.length,6);
  assert.deepEqual(result.slice(0,2).map(entry=>entry.month),[2,1]);
  assert.deepEqual(result.slice(2).map(entry=>entry.year),[2026,2025,2024,2023]);
  assert(result.slice(2).every(entry=>entry.items.length===12));
  assert.deepEqual(result.flatMap(entry=>entry.items||[entry]).map(entry=>entry.value).sort(),options.map(entry=>entry.value).sort());
});

test('BB keys, labels and incomplete historical years survive grouping',()=>{
  const result=picker.groups([{value:'2027-01',label:'Leden 2027'},{value:'2026-12',label:'Prosinec 2026'},{value:'2026-06',label:'Červen 2026'},{value:'',label:'Žádný rozpis'}],2027);
  assert.equal(result[0].value,'2027-01');
  assert.deepEqual(result[1].items.map(entry=>entry.value),['2026-12','2026-06']);
});

test('creation years follow the suggested year, Prague New Year and future December rollover',()=>{
  assert.deepEqual(picker.yearChoices(2027,new Date('2026-12-29T12:00Z')),[2027,2028]);
  assert.deepEqual(picker.yearChoices(2027,new Date('2027-12-10T12:00Z')),[2027,2028]);
  assert.deepEqual(picker.yearChoices(2028,new Date('2027-12-10T12:00Z')),[2028,2029]);
  assert.deepEqual(picker.yearChoices(2026,new Date('2026-12-31T23:30Z')),[2027,2028]);
});
