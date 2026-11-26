const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const server = fs.readFileSync(require.resolve('../server.js'), 'utf8');
const view = fs.readFileSync(require.resolve('../views/dovolene.html'), 'utf8');

function load(context, start, end) {
  const from = server.indexOf(start);
  vm.runInContext(server.slice(from, server.indexOf(end, from + start.length)), context);
}

test('vacation detail counts dated duplicates once and lists undated leave separately', () => {
  const context = vm.createContext({});
  for (const name of ['compactDayRanges', 'formatDays', 'dayCountText', 'approvedMonthText']) {
    const code = name === 'approvedMonthText'
      ? view.slice(view.indexOf('function approvedMonthText('),view.indexOf('\nfunction openBalanceDetail('))
      : view.split(/\r?\n/).find(line => line.startsWith('function ' + name + '('));
    vm.runInContext(code, context);
  }
  const days = [3,5,6,9,10,11,12,13].map(day => '2026-11-' + String(day).padStart(2,'0'));
  const duplicated = [{days},{days}];
  assert.equal(context.approvedMonthText(duplicated,11,2026), '3.11., 5.-6.11., 9.-13.11. (8 dní)');
  assert.match(context.approvedMonthText([...duplicated,{days:[],days_count:5}],11,2026), /\(8 dní\) \+ 5 dní bez data/);
});

test('replacing a schedule vacation date releases approval before checking capacity and stays idempotent', async () => {
  const staff = {login:'FORT',name:'Test FORT',contract:'HPP',type:'Noční'};
  const key = day => 'schedule:RT:12/2026:FORT:2026-12-' + day;
  const imported = new Set([21,23,29,31].map(key));
  const approved = new Set([21,23,29,31]);
  const log = [];
  const context = vm.createContext({
    rtIsReceptionistType:()=>true,
    vacationContractPeriodsMap:async()=>new Map(),
    vacationHasBalanceContract:()=>true,
    vacationEnsureBalance:async()=>({base_days:12.5,base_hours:93.75}),
    vacationEffectiveDayHoursForMonth:()=>7.5,
    vacationValidRequestMovementCondition:()=> 'TRUE',
    vacationBalanceRows:async()=>{
      log.push('balance');
      const days = new Set([...approved,...[...imported].map(k=>Number(k.slice(-2)))]);
      return {balances:[{staff_login:'FORT',remaining_days:4.5-days.size,remaining_hours:(4.5-days.size)*7.5}]};
    },
    vacationSyncRemovedScheduleZRequests:async(db,m,y,dates)=>{
      log.push('remove-approved');
      for (const item of dates) approved.delete(Number(item.date.slice(-2)));
      return {removed:dates.length,adjusted:0,deleted:0};
    }
  });
  load(context,'function vacationScheduleKey(','function vacationRequestSourceKey(');
  load(context,'function vacationParseScheduleKey(','async function vacationSyncRemovedScheduleZRequests(');
  const db = {async query(sql,p) {
    if(sql.includes('SELECT source_key FROM vacation_movements')) return {rows:[...imported].map(source_key=>({source_key}))};
    if(sql.includes('DELETE FROM vacation_movements')) {p[0].forEach(k=>imported.delete(k));return {rowCount:p[0].length};}
    if(sql.includes('SELECT 1'))return {rows:approved.has(p[3])?[{}]:[]};
    if(sql.includes('INSERT INTO vacation_movements')) {imported.add(p[6]);return {rows:[{id:1}]};}
    throw Error(sql);
  }};
  const data={staff:[staff],schedule:Object.fromEntries([21,23,29,30].flatMap(day=>[
    ['0_'+((day-1)*2),'z'],['0_'+((day-1)*2+1),'z']
  ]))};
  const sync=await context.vacationSyncScheduleZMovements(db,'RT:12/2026',12,2026,data,{});
  assert.equal(sync.conflicts.length,0);
  assert.equal(sync.found,4);
  assert.equal(log[0],'remove-approved');
  assert.equal(log[1],'balance');
  assert.equal((await context.vacationBalanceRows()).balances[0].remaining_days,0.5);
  const second=await context.vacationSyncScheduleZMovements(db,'RT:12/2026',12,2026,data,{});
  assert.equal(second.inserted,0);
  assert.equal(second.removed,0);
  assert.equal(second.conflicts.length,0);
});
