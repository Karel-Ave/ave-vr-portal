const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const helpers=require('../public/requirements-vacations');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const html=fs.readFileSync(require.resolve('../views/dovolene.html'),'utf8');
const scheduleHtml=fs.readFileSync(require.resolve('../views/raspis-test.html'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
function load(c,start,end){
  const index=source.indexOf(start);
  vm.runInContext(source.slice(index,source.indexOf(end,index+start.length)),c);
}

test('deactivation projects only the selected person out of current and editable month cells, preserving other staff and history',async()=>{
  const live=[
    {userId:1,login:'COOK',name:'Cook',type:'Denní',activeFrom:{year:2026,month:1},activeUntil:{year:2026,month:10}},
    {userId:2,login:'OTHER',name:'Other',type:'Denní'}
  ];
  const c=vm.createContext({
    loadRtPortalReceptionists:async()=>live,
    findVacationStaffIndex:helpers.findStaffIndex,
    rtDedupeStaffRows:()=>false,normalizeRtStaffSettings:x=>x,rtReqLimit:(x,f)=>x??f,
    rtHotelSkillModes:x=>x||{},rtNormalizeStaffName:x=>String(x||'').toLowerCase()
  });
  load(c,'function rtStaffMonthValue(','function rtNormalizeStaffName(');
  load(c,'function rtIsStaffActiveForMonth(','function rtReqLimit(');
  load(c,'async function augmentRtDataWithActiveReceptionists(','async function augmentRtDataWithSpecialStaff(');
  const original={month:12,year:2026,staff:[{...live[0]},{...live[1]}],
    schedule:{'0_0':'M','1_0':'A'},requirements:{'0_2':'x','1_2':'I'},
    monthlyData:{'2026-12':{schedule:{'0_0':'M','1_0':'A'}},'2026-10':{schedule:{'0_0':'M','1_0':'C'}}},
    extras:{0:[{val:2}],1:[{val:3}]},reqNotes:{OTHER:{note:'PR'}},fondHpp:'157,5'};
  const copy=clone(original);
  await c.augmentRtDataWithActiveReceptionists(copy,{});
  assert.equal(copy.staff[0].inactive,true);
  assert.deepEqual(copy.schedule,{'1_0':'A'});
  assert.deepEqual(copy.requirements,{'1_2':'I'});
  assert.deepEqual(copy.monthlyData['2026-12'].schedule,{'1_0':'A'});
  assert.deepEqual(copy.monthlyData['2026-10'],original.monthlyData['2026-10']);
  assert.deepEqual(copy.extras,original.extras);
  assert.deepEqual(copy.reqNotes,original.reqNotes);
  assert.equal(copy.fondHpp,original.fondHpp);
  const october={...clone(original),month:10};
  await c.augmentRtDataWithActiveReceptionists(october,{});
  assert.equal(october.staff[0].inactive,false);
  assert.deepEqual(october.schedule,original.schedule);
  live[0].activeUntil={year:2026,month:12};
  const boundary={...clone(original),schedule:{'0_0':'M','0_62':'I','1_62':'A'}};
  await c.augmentRtDataWithActiveReceptionists(boundary,{});
  assert.deepEqual(boundary.schedule,{'0_0':'M','1_62':'A'});
});

test('a legacy manual balance belongs to its original year and future years have separate storage',async()=>{
  const c=vm.createContext({});
  load(c,'async function vacationBalanceStorage(','async function vacationEnsureBalance(');
  const db={query:async()=>({rows:[{base_from_year:2026}]})};
  assert.equal(await c.vacationBalanceStorage(db,'CAD',2026),'vacation_balance_settings');
  assert.equal(await c.vacationBalanceStorage(db,'CAD',2027),'vacation_year_balances');
  assert.equal(await c.vacationBalanceStorage(db,'CAD',2028),'vacation_year_balances');
});

test('refreshing an open request editor hides a deactivated row by identity while retaining pending edits of other people',()=>{
  const state={month:12,year:2026,staff:[{userId:1},{userId:2}],schedule:{'0_0':'M','1_0':'I'},reqNotes:{OTHER:{note:'Pending PR'}},extras:{1:[{val:2}]}};
  const snapshot=clone(state);
  const c=vm.createContext({state,reqEditSnapshot:snapshot,staffMonthValue:value=>value});
  const start=scheduleHtml.indexOf('function refreshRequirementActivationFrom(');
  vm.runInContext(scheduleHtml.slice(start,scheduleHtml.indexOf('async function refreshAutomaticRequirementVacations(',start)),c);
  assert.equal(c.refreshRequirementActivationFrom({staff:[{userId:2,inactive:false},{userId:1,inactive:true,activeUntil:{month:11,year:2026}}]}),true);
  assert.deepEqual(state.schedule,{'1_0':'I'});
  assert.deepEqual(snapshot.schedule,{'1_0':'I'});
  assert.deepEqual(state.reqNotes,{OTHER:{note:'Pending PR'}});
  assert.deepEqual(state.extras,{1:[{val:2}]});
});

test('requests and archive retain all years while approved selection obeys the selected period',()=>{
  const c=vm.createContext({$:id=>({value:id==='flt-year'?'2026':'all'})});
  const line=html.split(/\r?\n/).find(s=>s.startsWith('function selectedVacationPeriod('));
  vm.runInContext(line,c);
  assert.equal(c.selectedVacationPeriod({year:2026,month:12}),true);
  assert.equal(c.selectedVacationPeriod({year:2027,month:1}),false);
  const start=html.indexOf('async function loadAll('),end=html.indexOf('\n',start);
  const calls=[];
  const context=vm.createContext({
    vacationLoadVersion:0,$:id=>({value:id==='flt-year'?'2026':'all'}),setMsg(){},
    URLSearchParams,api:async url=>{calls.push(url);throw Error('stop after requests');}
  });
  vm.runInContext(html.slice(start,end),context);
  return context.loadAll().then(()=>{
    assert(calls.includes('/api/vacations?status=all'));
    assert(calls.some(url=>url.includes('/api/vacations/balances?year=2026')));
  });
});

test('VR can assign only Reception, PB6 and BB, while Admin keeps every group',()=>{
  const c=vm.createContext({});
  load(c,'const protectedUserGroups', "app.post('/api/users'");
  for(const role of ['recepční','pb6','bagazista'])assert.equal(c.canManageUserGroup({role:'vedoucí'},role),true);
  for(const role of ['admin','vedoucí','hotely','widget'])assert.equal(c.canManageUserGroup({role:'vedoucí'},role),false);
  assert.equal(c.canManageUserGroup({role:'admin'},'vedoucí'),true);
});

test('inactive BB disappear from saved requests, publication and shift coverage without changing stored data on reads',async()=>{
  const {fixture}=require('./bb.test');
  const f=fixture();
  await f.create();
  const month=f.state.months['2026-12'];
  month.requirements.cells={'1-1':'W','2-2':'W'};
  assert.equal((await f.publish()).ok,true);
  const original=JSON.stringify(f.state);
  const settings=JSON.parse(f.users[0].perm_overrides);
  settings.raspis_staff.activeUntil={year:2026,month:11};
  f.users[0].perm_overrides=JSON.stringify(settings);
  const result=await f.call('/api/bb/month',{month:12,year:2026},99,'GET');
  assert(!result.staff.some(s=>s.userId===1));
  assert(!result.shifts.some(s=>s.userId===1));
  assert(!result.published.staffIds.includes(1));
  assert.equal(result.published.cells['2-2'],'W');
  assert.equal(JSON.stringify(f.state),original);
});
