(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SchedulePeriods=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const instances=new WeakMap();
  let serial=0;
  function currentYear(now=new Date()){
    return Number(new Intl.DateTimeFormat('en',{timeZone:'Europe/Prague',year:'numeric'}).format(now));
  }
  function yearChoices(referenceYear,now=new Date()){
    const base=Math.max(currentYear(now),Number(referenceYear)||0);
    return [base,base+1];
  }
  function periodOf(value){
    let m=String(value).match(/^RT:(\d{2})\/(\d{4})$/);
    if(m)return {month:Number(m[1]),year:Number(m[2])};
    m=String(value).match(/^(\d{4})-(\d{2})$/);
    return m?{year:Number(m[1]),month:Number(m[2])}:null;
  }
  function groups(options,year=currentYear()){
    const entries=options.map(option=>({...option,...periodOf(option.value)}))
      .filter(option=>option.year&&option.month>=1&&option.month<=12)
      .sort((a,b)=>b.year-a.year||b.month-a.month);
    const result=[];
    for(const entry of entries){
      if(entry.year>=year)result.push({type:'month',...entry});
      else{
        let group=result.find(item=>item.type==='year'&&item.year===entry.year);
        if(!group){group={type:'year',year:entry.year,items:[]};result.push(group);}
        group.items.push(entry);
      }
    }
    return result;
  }
  function enhance(select){
    if(!select)return null;
    if(instances.has(select))return instances.get(select);
    const doc=select.ownerDocument,win=doc.defaultView;
    const trigger=doc.createElement('button');trigger.type='button';trigger.id=select.id+'-picker';
    trigger.className='sp-toggle '+select.className;trigger.setAttribute('aria-haspopup','menu');
    trigger.setAttribute('aria-expanded','false');
    trigger.setAttribute('aria-label',select.getAttribute('aria-label')||'Vybrat období rozpisu');
    const label=doc.createElement('span'),chevron=doc.createElement('span');
    chevron.textContent='⌄';chevron.setAttribute('aria-hidden','true');trigger.append(label,chevron);
    const panel=doc.createElement('div');panel.className='sp-panel';panel.hidden=true;panel.id='sp-menu-'+(++serial);
    trigger.setAttribute('aria-controls',panel.id);
    const main=doc.createElement('div');main.className='sp-main';main.setAttribute('role','menu');main.setAttribute('aria-label','Období rozpisu');
    const sub=doc.createElement('div');sub.className='sp-submenu';sub.hidden=true;sub.setAttribute('role','menu');
    panel.append(main,sub);doc.body.append(panel);select.after(trigger);select.classList.add('sp-native');
    let yearButton=null;
    function sync(){
      label.textContent=select.selectedOptions[0]?.textContent||'Žádný publikovaný rozpis';
      trigger.disabled=select.disabled||![...select.options].some(option=>periodOf(option.value));
    }
    function close(focus=false){
      panel.hidden=true;trigger.setAttribute('aria-expanded','false');hideYear();
      if(focus)trigger.focus({preventScroll:true});
    }
    function hideYear(){
      if(yearButton)yearButton.setAttribute('aria-expanded','false');
      yearButton=null;sub.hidden=true;panel.classList.remove('sp-show-year');
    }
    function position(){
      const rect=trigger.getBoundingClientRect(),width=Math.min(248,win.innerWidth-16);
      panel.style.width=width+'px';panel.style.left=Math.max(8,Math.min(rect.left,win.innerWidth-width-8))+'px';
      const maxHeight=Math.max(80,Math.min(520,win.innerHeight-24));
      const top=Math.max(8,Math.min(rect.bottom+4,win.innerHeight-Math.min(main.scrollHeight,maxHeight)-8));
      panel.style.top=top+'px';main.style.maxHeight=Math.min(maxHeight,win.innerHeight-top-8)+'px';
      if(yearButton&&!sub.hidden){
        const mobile=win.innerWidth<=600,pr=panel.getBoundingClientRect(),yr=yearButton.getBoundingClientRect();
        const left=mobile?pr.left:(pr.right+width<=win.innerWidth-8?pr.right-1:Math.max(8,pr.left-width+1));
        sub.style.width=width+'px';sub.style.left=left+'px';
        sub.style.top=(mobile?pr.top:Math.max(8,Math.min(yr.top,win.innerHeight-Math.min(sub.scrollHeight,maxHeight)-8)))+'px';
        sub.style.maxHeight=maxHeight+'px';
      }
    }
    function choose(entry){
      if(select.disabled||trigger.disabled)return;
      select.value=entry.value;select.dispatchEvent(new win.Event('change',{bubbles:true}));
      sync();close(true);
    }
    function monthButton(entry){
      const button=doc.createElement('button');button.type='button';button.className='sp-item';
      button.textContent=entry.label;button.dataset.period=entry.value;
      button.setAttribute('role','menuitemradio');button.setAttribute('aria-checked',String(select.value===entry.value));
      button.addEventListener('click',()=>choose(entry));return button;
    }
    function showYear(group,button,focus=false){
      hideYear();yearButton=button;button.setAttribute('aria-expanded','true');
      sub.replaceChildren();sub.setAttribute('aria-label','Rozpisy '+group.year);
      const back=doc.createElement('button');back.type='button';back.className='sp-year-back';back.textContent='‹ Zpět · '+group.year;
      back.addEventListener('click',()=>{hideYear();button.focus();});sub.append(back);
      group.items.forEach(item=>sub.append(monthButton(item)));
      sub.hidden=false;panel.classList.add('sp-show-year');position();
      if(focus)sub.querySelector('[data-period]')?.focus();
    }
    function open(focus=false,last=false){
      sync();if(trigger.disabled)return;
      hideYear();main.replaceChildren();
      for(const group of groups([...select.options].map(option=>({value:option.value,label:option.textContent})))){
        if(group.type==='month'){
          const button=monthButton(group);button.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')hideYear();});main.append(button);
        }else{
          const button=doc.createElement('button');button.type='button';button.className='sp-item sp-year';button.dataset.year=group.year;
          button.textContent=group.year+' ›';button.setAttribute('role','menuitem');button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');
          if(group.items.some(item=>item.value===select.value))button.classList.add('sp-selected-year');
          button.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')showYear(group,button);});
          button.addEventListener('click',()=>showYear(group,button,true));
          button.addEventListener('keydown',event=>{if(event.key==='ArrowRight'){event.preventDefault();showYear(group,button,true);}});
          main.append(button);
        }
      }
      panel.hidden=false;trigger.setAttribute('aria-expanded','true');position();
      if(focus)(last?main.lastElementChild:main.firstElementChild)?.focus();
    }
    trigger.addEventListener('click',()=>panel.hidden?open():close());
    trigger.addEventListener('keydown',event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();open(true,event.key==='ArrowUp');}});
    panel.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);return;}
      if(event.key==='ArrowLeft'&&!sub.hidden){event.preventDefault();const button=yearButton;hideYear();button?.focus();return;}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      const list=sub.contains(event.target)?sub:main;
      const buttons=[...list.children].filter(button=>button.tagName==='BUTTON'&&win.getComputedStyle(button).display!=='none');
      const index=buttons.indexOf(doc.activeElement),direction=event.key==='ArrowUp'?-1:1;
      const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+direction+buttons.length)%buttons.length;
      event.preventDefault();buttons[next]?.focus();
    });
    doc.addEventListener('pointerdown',event=>{if(!panel.hidden&&!panel.contains(event.target)&&!trigger.contains(event.target))close();});
    doc.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden){event.preventDefault();close(true);}});
    win.addEventListener('resize',()=>{if(!panel.hidden)position();});
    win.addEventListener('scroll',event=>{if(!panel.hidden&&!panel.contains(event.target))close();},true);
    select.addEventListener('change',sync);
    new win.MutationObserver(()=>{sync();if(trigger.disabled)close();}).observe(select,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled']});
    const api={sync,close,trigger};instances.set(select,api);sync();return api;
  }
  function sync(select){return instances.get(select)?.sync();}
  return {currentYear,yearChoices,groups,enhance,sync};
});
