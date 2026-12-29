const test=require('node:test');
const assert=require('node:assert/strict');
const calendar=require('../public/work-calendar');

test('all 2027 working months use Czech holidays, company December 31 and the requested hourly rates',()=>{
  const expected=[20,20,21,22,21,22,20,22,21,20,21,22];
  for(let month=1;month<=12;month++){
    const result=calendar.defaults(2027,month),days=expected[month-1];
    assert.equal(result.workingDays,days,'month '+month);
    assert.deepEqual(result.funds,{hpp:String(days*7.5),zpp:String(days*4.5),dpc:String(days*4)});
  }
  assert.deepEqual(calendar.defaults(2027,2),{workingDays:20,holidays:[],funds:{hpp:'150',zpp:'90',dpc:'80'}});
  assert.deepEqual(calendar.defaults(2027,3),{workingDays:21,holidays:[26,29],funds:{hpp:'157.5',zpp:'94.5',dpc:'84'}});
});

test('Easter moves between years and across the March/April boundary',()=>{
  assert.deepEqual(calendar.holidays(2028,3),[]);
  assert.deepEqual(calendar.holidays(2028,4),[14,17]);
  assert.deepEqual(calendar.holidays(2029,3),[30]);
  assert.deepEqual(calendar.holidays(2029,4),[2]);
  assert.deepEqual(calendar.holidays(2038,4),[23,26]);
  assert.deepEqual(calendar.holidays(2000,4),[21,24]);
});

test('leap day is included and holidays on weekends are not deducted twice',()=>{
  assert.equal(calendar.defaults(2028,2).workingDays,21);
  assert.equal(calendar.defaults(2100,2).workingDays,20);
  // Both May 1 and May 8 fall on Saturday in 2027.
  assert.equal(calendar.defaults(2027,5).workingDays,21);
  assert.deepEqual(calendar.holidays(2027,12),[24,25,26,31]);
  assert.equal(calendar.defaults(2027,12).workingDays,22);
  assert.deepEqual(calendar.defaults(2027,12).funds,{hpp:'165',zpp:'99',dpc:'88'});
  // Company December 31 falls on Sunday in 2028.
  assert.equal(calendar.defaults(2028,12).workingDays,19);
});

test('calendar results are independent editable values, with numeric select inputs accepted',()=>{
  const first=calendar.defaults('2027','3');
  first.funds.hpp='999';first.holidays.push(15);
  assert.equal(calendar.defaults(2027,3).funds.hpp,'157.5');
  assert.deepEqual(calendar.holidays(2027,3),[26,29]);
  for(const [year,month] of [[2027,0],[2027,13],[2027,2.5],[NaN,1],[2027.5,1]])assert.throws(()=>calendar.defaults(year,month),RangeError);
});
