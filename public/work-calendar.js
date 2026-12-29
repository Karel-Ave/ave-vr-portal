(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.WorkCalendar=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  // Czech days of rest: https://ppropo.mpsv.cz/zakon_245_2000
  // December 31 is highlighted as an AVE holiday but does not reduce working funds.
  const fixed=[[1,1],[5,1],[5,8],[7,5],[7,6],[9,28],[10,28],[11,17],[12,24],[12,25],[12,26],[12,31]];
  function validate(year,month){
    if(!Number.isInteger(year)||year<1583||year>9999||!Number.isInteger(month)||month<1||month>12)throw new RangeError('Neplatný měsíc nebo rok.');
  }
  function easterSunday(year){
    // Gregorian computus (Meeus/Jones/Butcher); UTC avoids DST/date shifts.
    const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4;
    const f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30;
    const i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
    const n=h+l-7*m+114;
    return new Date(Date.UTC(year,Math.floor(n/31)-1,n%31+1));
  }
  function holidays(year,month){
    year=Number(year);month=Number(month);validate(year,month);
    const days=fixed.filter(([m])=>m===month).map(([,day])=>day);
    const easter=easterSunday(year);
    for(const offset of [-2,1]){
      const date=new Date(easter);date.setUTCDate(date.getUTCDate()+offset);
      if(date.getUTCMonth()+1===month)days.push(date.getUTCDate());
    }
    return [...new Set(days)].sort((a,b)=>a-b);
  }
  function defaults(year,month){
    year=Number(year);month=Number(month);validate(year,month);
    const holidayDays=holidays(year,month),excluded=new Set(holidayDays);
    if(month===12)excluded.delete(31);
    const length=new Date(Date.UTC(year,month,0)).getUTCDate();
    let workingDays=0;
    for(let day=1;day<=length;day++){
      const weekday=new Date(Date.UTC(year,month-1,day)).getUTCDay();
      if(weekday!==0&&weekday!==6&&!excluded.has(day))workingDays++;
    }
    return {workingDays,holidays:holidayDays,funds:{hpp:String(workingDays*7.5),zpp:String(workingDays*4.5),dpc:String(workingDays*4)}};
  }
  return {holidays,defaults};
});
