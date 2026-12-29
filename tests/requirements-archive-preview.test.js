'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8'),html=fs.readFileSync(require.resolve('../views/raspis-test.html'),'utf8');
function route(db){let handler,permission;const start=source.indexOf("app.get('/api/rt/requirements/archive/:key',");
 vm.runInNewContext(source.slice(start,source.indexOf("app.post('/api/rt/requirements/import-vacations',",start)),{console,requireLogin(){},requirePermDefault(...args){permission=args;return ()=>{};},getPool:()=>db,app:{get(...args){handler=args.at(-1);}}});return {handler,permission};
}
test('archive preview reads the exact saved snapshot, guarded by archive permission, without augmenting or changing archived data',async()=>{
 const data={month:10,year:2026,staff:[{userId:10,login:'OLD',name:'Původní jméno',type:'Denní'}],schedule:{'0_2':'A'},reqNotes:{OLD:{note:'Historická PR'}},reqMeta:{'0_2':{value:'A',userName:'Původní autor',timestamp:'2026-09-20T08:00:00Z'}},fondHpp:'150'};
 const entry={key:'REQ:10/2026',month:10,year:2026,archived_at:'2026-10-01',data:JSON.stringify(data)},before=JSON.stringify(entry),calls=[];
 const {handler,permission}=route({query:async(sql,args)=>{calls.push({sql,args});return {rows:[entry]};}});let result;
 await handler({params:{key:entry.key}},{json(value){result=value;},status(){return this;}});
 assert.deepEqual(permission,['raspis','req_archive',false]);assert.equal(result.readOnly,true);assert.deepEqual(JSON.parse(JSON.stringify(result.entry.data)),data);assert.equal(JSON.stringify(entry),before);
 assert.equal(calls.length,1);assert(calls[0].sql.startsWith('SELECT'));assert(calls[0].sql.includes('archived_at IS NOT NULL'));assert.deepEqual(Array.from(calls[0].args),[entry.key]);
});
test('archive preview rejects missing or non-archived records',async()=>{
 const {handler}=route({query:async()=>({rows:[]})});let status,result;await handler({params:{key:'current'}},{status(value){status=value;return this;},json(value){result=value;}});assert.equal(status,404);assert.equal(result.ok,false);
});
test('preview blocks cell editing, entering edit mode, saving and background vacation refresh',async()=>{
 const c=vm.createContext({reqPreviewMode:true,reqEditMode:true,currentReqKey:'archive',currentReqEntry:{status:'open'},state:{staff:[{}]},canEditRequirementStaff:()=>true});
 for(const [start,end]of [['function canEditCellInTable(','function parseRequirementXyLocks('],['async function toggleRequirementsEditWindow(','async function '],['async function saveCurrentRequirementData(','function openRequirementsHolidays('],['async function refreshAutomaticRequirementVacations(','async function saveCurrentRequirementData(']]){
  const index=html.indexOf(start),finish=html.indexOf(end,index+start.length);vm.runInContext(html.slice(index,finish),c);
 }
 c.reqVacationRefreshPending=false;c.reqVacationSavePending=false;
 assert.equal(c.canEditCellInTable(0,'pozadavky-tbl'),false);await c.toggleRequirementsEditWindow();await c.saveCurrentRequirementData();await c.refreshAutomaticRequirementVacations();
});
