'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./bb.test');
const clone=value=>JSON.parse(JSON.stringify(value));
test('a manually published standalone month cannot reappear as current requests or be overwritten by its old unmarked requirements',async()=>{
 const f=fixture();await f.create();const r=await f.call('/api/bb/month',{month:12,year:2026},99,'GET');
 assert.equal((await f.call('/api/bb/schedule',{month:12,year:2026,revision:r.publishedRevision,data:{staffIds:[1,2],cells:{'1-1':'W','2-2':'W'}}})).ok,true);
 const before=clone(f.state);assert.equal(before.months['2026-12'].requirements.published,undefined);
 const current=await f.call('/api/bb/current',{},99,'GET');assert.equal(current.period,null);assert.deepEqual(current.suggestedPeriod,{year:2027,month:1});
 const read=await f.call('/api/bb/month',{month:12,year:2026},99,'GET');assert.equal(read.requestsPublished,true);
 assert.equal((await f.publish()).status,409);assert.deepEqual(f.state,before);
});
test('republishing old requests cannot erase later manual BB assignments or their monthly settings',async()=>{
 const f=fixture();await f.create();await f.save({staffIds:[1,2],cells:{'1-19':'W'},funds:{hpp:'157.5'},notes:{1:'Keep PR'}});await f.publish();
 const r=await f.call('/api/bb/month',{month:12,year:2026},99,'GET');
 const cells={...r.published.cells,'2-1':'W','2-2':'W','2-31':'W'};
 assert.equal((await f.call('/api/bb/schedule',{month:12,year:2026,revision:r.publishedRevision,data:{...r.published,cells,adjustments:{1:[{val:2,note:'Keep adjustment'}]}}})).ok,true);
 const before=clone(f.state),result=await f.publish();assert.equal(result.status,409);assert.match(result.msg,/už byly publikovány/);assert.deepEqual(f.state,before);
 const edit=f.state.audit.filter(a=>a[3]==='published_edit').at(-1);const detail=JSON.parse(edit[4]);assert.deepEqual(detail.published.cells,cells);assert.deepEqual(detail.previousPublished.cells,r.published.cells);
});
test('January publication and January edits preserve all December days, settings and history; only shared January 1 can change',async()=>{
 const f=fixture();await f.create();await f.save({staffIds:[1,2],cells:{'1-1':'W','2-15':'W','1-31':'W','2-32':'W'},notes:{1:'December PR'},funds:{hpp:'157.5'}});await f.publish();
 const december=clone(f.state.months['2026-12']);
 assert.equal((await f.call('/api/bb/create',{month:1,year:2027})).ok,true);let jan=f.state.months['2027-1'];
 assert.equal((await f.call('/api/bb/requests',{month:1,year:2027,revision:jan.revision,data:{...jan.requirements,cells:{'2-1':'W','1-2':'W','2-31':'W'}}})).ok,true);
 jan=f.state.months['2027-1'];assert.equal((await f.call('/api/bb/publish',{month:1,year:2027,revision:jan.revision,publishedRevision:jan.published_revision})).ok,true);
 let read=await f.call('/api/bb/month',{month:1,year:2027},99,'GET');assert.equal((await f.call('/api/bb/schedule',{month:1,year:2027,revision:read.publishedRevision,data:{...read.published,cells:{...read.published.cells,'1-5':'W'}}})).ok,true);
 assert.deepEqual(f.state.months['2026-12'].published,december.published);assert.deepEqual(f.state.months['2026-12'].requirements,december.requirements);
 const shifts=Object.entries(f.state.assignments).filter(([date])=>date.startsWith('2026-12')).map(([date,s])=>[date,s.userId]).sort((a,b)=>a[0].localeCompare(b[0]));assert.deepEqual(shifts,[['2026-12-01',1],['2026-12-15',2],['2026-12-31',1]]);
 read=await f.call('/api/bb/month',{month:12,year:2026},99,'GET');assert.equal(read.shifts.length,4);assert.equal(read.shifts.find(s=>s.date==='2027-01-01').userId,2);
});
test('published BB periods are read-only, newest first and protected by schedule permissions',async()=>{
 const f=fixture();await f.create();await f.publish();await f.call('/api/bb/create',{month:1,year:2027});let jan=f.state.months['2027-1'];await f.call('/api/bb/publish',{month:1,year:2027,revision:jan.revision,publishedRevision:jan.published_revision});
 await f.call('/api/bb/create',{month:2,year:2027});const before=clone(f.state),result=await f.call('/api/bb/periods',{},99,'GET');assert.deepEqual(result.periods,[{year:2027,month:1},{year:2026,month:12}]);assert.deepEqual(f.state,before);
 assert.equal((await f.call('/api/bb/periods',{},null,'GET')).status,401);assert.equal((await f.call('/api/bb/periods',{},1,'GET',{overrides:{bb:{buttons:{schedule_view:false}}}})).status,403);
});
