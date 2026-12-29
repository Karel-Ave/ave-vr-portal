'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {repairDecemberBb,planRecovery}=require('../bb-december-2026-repair');
const clone=value=>JSON.parse(JSON.stringify(value));
function fixture(){
 const source=Array.from({length:31},(_,i)=>i+1).filter(d=>d!==6).map(day=>({date:'2026-12-'+String(day).padStart(2,'0'),userId:day===26||day===31?88:109}));source.push({date:'2027-01-01',userId:109});
 const wrong=[19,26,31].map(day=>({date:'2026-12-'+day,userId:88}));wrong.push({date:'2027-01-01',userId:88});
 const current=wrong.filter(s=>s.date.startsWith('2026')).map(s=>({date:s.date,user_id:s.userId})),january=[{date:'2027-01-01',user_id:109}];
 const events=[{id:172,year:2026,month:12,action:'vr_sync',details:{shifts:source,removed:[]}},{id:176,year:2026,month:12,action:'publish',details:{shifts:wrong}}];
 const month={published:{staffIds:[88,109],cells:{'88-19':'W','88-26':'W','88-31':'W','88-32':'W','109-6':'x'},funds:{hpp:'157.5'},notes:{88:'Keep PR'},adjustments:{88:[{val:2,note:'Keep'}]}},requirements:{published:true,cells:{'88-19':'W'}},published_revision:87,revision:8};
 return {source,wrong,current,january,events,month};
}
test('targeted December recovery restores only verified W, preserves settings and the current January 1 assignment',()=>{
 const f=fixture(),before=clone(f),plan=planRecovery(f.month,f.events,f.current,f.january);
 assert.equal(plan.shifts.length,30);assert.equal(plan.published.cells['109-19'],'W');assert.equal(plan.published.cells['88-19'],undefined);
 assert.equal(plan.published.cells['109-32'],'W');assert.equal(plan.published.cells['88-32'],undefined);assert.equal(plan.published.cells['109-6'],'x');
 assert.deepEqual(plan.published.funds,f.month.published.funds);assert.deepEqual(plan.published.notes,f.month.published.notes);assert.deepEqual(plan.published.adjustments,f.month.published.adjustments);assert.deepEqual(f,before);
});
test('recovery refuses changed data, later edits, incomplete history and collisions with saved absences',()=>{
 for(const change of [f=>f.events.push({id:178}),f=>f.current.push({date:'2026-12-06',user_id:109}),f=>f.current[0].user_id=109,f=>f.events.shift(),f=>f.events[0].details.shifts.splice(0,1),f=>f.month.published.cells['109-19']='z',f=>f.events[0].action='create']){
  const f=fixture();change(f);
  assert.equal(planRecovery(f.month,f.events,f.current,f.january),null);
 }
});
test('transactional recovery is idempotent and rolls every update back on failure, without changing January or archived requirements',async()=>{
 const initial=fixture();let state={...clone(initial),marker:false,log:[],otherMonth:{cells:{'109-1':'W'},funds:{hpp:'150'}}},backup,fail=false;
 const db={release(){},connect:async()=>db,async query(sql,args=[]){
  if(sql==='BEGIN'){backup=clone(state);return {rows:[]};}if(sql==='COMMIT')return {rows:[]};if(sql==='ROLLBACK'){state=backup;return {rows:[]};}
  if(sql.includes('pg_advisory_xact_lock'))return {rows:[]};
  if(sql.startsWith('SELECT key FROM settings'))return {rows:state.marker?[{key:args[0]}]:[]};
  if(sql.includes('FROM bb_audit'))return {rows:clone(state.events)};
  if(sql.startsWith('SELECT * FROM bb_months'))return {rows:[clone(state.month)]};
  if(sql.startsWith('SELECT day::text'))return {rows:clone(sql.includes('BETWEEN')?state.current:state.january)};
  if(sql.startsWith('INSERT INTO bb_assignments')){const old=state.current.find(s=>s.date===args[0]);if(old)old.user_id=args[1];else state.current.push({date:args[0],user_id:args[1]});return {rows:[]};}
  if(sql.startsWith('UPDATE bb_months')){state.month.published=JSON.parse(args[0]);state.month.published_revision++;state.month.revision++;return {rows:[]};}
  if(sql.startsWith('INSERT INTO bb_audit')){if(fail)throw Error('simulated failure');state.log.push(JSON.parse(args[0]));return {rows:[]};}
  if(sql.startsWith('INSERT INTO settings')){state.marker=true;return {rows:[]};}
  throw Error('Unexpected SQL '+sql);
 }};
 const before=clone(state);fail=true;await assert.rejects(()=>repairDecemberBb(db),/simulated failure/);assert.deepEqual(state,before);
 fail=false;assert.equal((await repairDecemberBb(db)).applied,true);assert.equal(state.current.length,30);assert.deepEqual(state.january,before.january);assert.deepEqual(state.otherMonth,before.otherMonth);assert.deepEqual(state.month.requirements,before.month.requirements);
 const applied=clone(state);assert.equal((await repairDecemberBb(db)).reason,'already_applied');assert.deepEqual(state,applied);
 assert.deepEqual(state.log[0].previousPublished,before.month.published);
});
