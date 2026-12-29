'use strict';
// Targeted recovery of the verified accidental re-publication (audit 176).
// Historical W assignments come from the last correct audit, never from guesses.
const KEY='migration_bb_restore_december_2026_audit_172_v1';
const parse=value=>typeof value==='string'?JSON.parse(value):value;
const copy=value=>JSON.parse(JSON.stringify(value));
const normalized=shifts=>(shifts||[]).map(s=>[String(s.date),Number(s.userId??s.user_id)]).sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]);
const equal=(a,b)=>JSON.stringify(normalized(a))===JSON.stringify(normalized(b));
function planRecovery(month,events,current,january){
 const source=events.find(e=>Number(e.id)===172),bad=events.find(e=>Number(e.id)===176);
 if(!source||!bad||!month?.published)return null;
 if(events.some(e=>Number(e.id)>176))return null;
 if(source.year!==2026||source.month!==12||source.action!=='vr_sync'||bad.year!==2026||bad.month!==12||bad.action!=='publish')return null;
 const original=parse(source.details),erroneous=parse(bad.details),pub=copy(parse(month.published));
 if((original.removed||[]).length||!Array.isArray(original.shifts)||!Array.isArray(erroneous.shifts))return null;
 const restored=original.shifts.filter(s=>/^2026-12-\d{2}$/.test(s.date));
 const wrong=erroneous.shifts.filter(s=>/^2026-12-\d{2}$/.test(s.date));
 if(restored.length!==30||new Set(restored.map(s=>s.date)).size!==30||wrong.length!==3)return null;
 if(!equal(current,wrong))return null;
 const publishedShifts=Object.entries(pub.cells||{}).filter(([,v])=>v==='W').map(([key])=>{const [uid,day]=key.split('-').map(Number);return {date:day===32?'2027-01-01':'2026-12-'+String(day).padStart(2,'0'),userId:uid};});
 if(!equal(publishedShifts,erroneous.shifts))return null;
 const cells={...pub.cells};for(const [key,value]of Object.entries(cells))if(value==='W')delete cells[key];
 for(const shift of [...restored,...january]){
  const day=shift.date==='2027-01-01'?32:Number(shift.date.slice(8)),uid=Number(shift.userId??shift.user_id),key=uid+'-'+day;
  if(cells[key]&&cells[key]!=='W')return null;
  if(!Number.isInteger(uid)||!pub.staffIds?.map(Number).includes(uid))return null;
  cells[key]='W';
 }
 return {published:{...pub,cells},shifts:restored.map(s=>({date:s.date,userId:Number(s.userId)}))};
}
async function repairDecemberBb(pool){
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  await db.query('SELECT pg_advisory_xact_lock($1,$2)',[7319,2026*12+12]);
  await db.query('SELECT pg_advisory_xact_lock($1,$2)',[7319,2027*12+1]);
  if((await db.query('SELECT key FROM settings WHERE key=$1',[KEY])).rows.length){await db.query('COMMIT');return {applied:false,reason:'already_applied'};}
  const events=(await db.query("SELECT id,year,month,action,details,created_at FROM bb_audit WHERE year=2026 AND month=12 AND id>=172 ORDER BY id")).rows;
  const month=(await db.query('SELECT * FROM bb_months WHERE year=2026 AND month=12 FOR UPDATE')).rows[0];
  const current=(await db.query("SELECT day::text AS date,user_id FROM bb_assignments WHERE day BETWEEN '2026-12-01'::date AND '2026-12-31'::date ORDER BY day FOR UPDATE")).rows;
  const january=(await db.query("SELECT day::text AS date,user_id FROM bb_assignments WHERE day='2027-01-01'::date FOR SHARE")).rows;
  const plan=planRecovery(month,events,current,january);
  if(!plan){await db.query('COMMIT');return {applied:false,reason:'history_or_current_data_differ'};}
  const previousPublished=copy(parse(month.published));
  for(const shift of plan.shifts)await db.query(`INSERT INTO bb_assignments(day,user_id,updated_by) VALUES($1,$2,NULL)
    ON CONFLICT(day) DO UPDATE SET user_id=EXCLUDED.user_id,version=nextval('bb_assignments_version_seq'),updated_by=NULL,updated_at=NOW()
    WHERE bb_assignments.user_id<>EXCLUDED.user_id`,[shift.date,shift.userId]);
  await db.query('UPDATE bb_months SET published=$1,published_revision=published_revision+1,revision=revision+1,updated_at=NOW() WHERE year=2026 AND month=12',[JSON.stringify(plan.published)]);
  await db.query("INSERT INTO bb_audit(year,month,user_id,action,details) VALUES(2026,12,NULL,'repair_republication',$1)",[JSON.stringify({sourceAuditId:172,replacedAuditId:176,previousPublished,previousShifts:current,published:plan.published,shifts:plan.shifts})]);
  await db.query("INSERT INTO settings(key,value) VALUES($1,'done')",[KEY]);
  await db.query('COMMIT');return {applied:true,shifts:plan.shifts.length};
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
module.exports={repairDecemberBb,planRecovery,KEY};
