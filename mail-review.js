/* Mail review UI: authenticated native state only, no browser persistence of mail summaries. */
(function mountMailReview(){
 'use strict';
 const core=window.FocusGrowthMailCore, home=document.getElementById('fg-mail-home'), page=document.getElementById('mail');
 if(!core||!home||!page)return;
 let snapshot=null,notice='等待本机邮件服务连接。',busy=false,search='',filter='active',lowOpen=false,revisionEpoch=0;
 const names={pending:'待处理',processing:'处理中',waiting:'等待回复',done:'已处理',ignored:'已忽略'};
 const states={idle:'空闲',queued:'已排队',running:'审核中',failed:'上次审核失败',offline:'离线'};
 function node(tag,content,cls){const el=document.createElement(tag);if(cls)el.className=cls;if(content!==undefined)el.textContent=content;return el;}
 function add(parent,tag,content,cls){const el=node(tag,content,cls);parent.append(el);return el;}
 function button(parent,label,handler,cls='small'){const b=add(parent,'button',label,cls);b.type='button';b.disabled=busy;b.addEventListener('click',handler);return b;}
 function dateLabel(value){if(!value)return '尚无';try{return new Intl.DateTimeFormat('zh-CN',{timeZone:snapshot.timeZone,dateStyle:'medium',timeStyle:'short'}).format(new Date(value));}catch{return '尚无';}}
 function request(action,body){if(typeof window.fgMailRequest!=='function')throw Error('mail_service_unavailable');return window.fgMailRequest(action,body);}
 async function refresh(){if(busy)return;busy=true;const epoch=++revisionEpoch;draw();try{const r=await request('state');if(epoch!==revisionEpoch)return;snapshot=core.snapshot(r);notice='';}catch{snapshot=null;notice='邮件服务未连接、未授权或尚未升级。未读取邮件。';}finally{busy=false;draw();}}
 async function mutate(action,body){if(busy)return;busy=true;++revisionEpoch;draw();try{const reply=await request(action,body);snapshot=core.snapshot(reply);notice=action==='review'?'审核请求已提交；实际结果以服务状态为准。':'更新成功。';}catch{snapshot=null;notice='操作未确认成功，请刷新状态后重试。';}finally{busy=false;draw();}}
 function active(r){return !['done','ignored'].includes(r.status);}
 function sorted(rows){return [...rows].sort((a,b)=>a.priority-b.priority||b.receivedAt.localeCompare(a.receivedAt));}
 function renderHeader(target,compact){
  const row=add(target,'div',undefined,'panelhead');
  add(row,'h2',compact?'今日重要邮件':'邮件管理');
  const actions=add(row,'div',undefined,'headrow');
  button(actions,'刷新状态',refresh);
  const run=button(actions,'立即审核邮件',()=>mutate('review',{requestId:crypto.randomUUID()}),'primary small');
  run.disabled=busy||!snapshot||['queued','running','offline'].includes(snapshot.runState);
  if(compact)button(actions,'查看全部',()=>{document.querySelector('[data-page="mail"]')?.click();});
  if(notice)add(target,'p',notice,'muted');
  if(snapshot){add(target,'p',`${states[snapshot.runState]} · 最近成功：${dateLabel(snapshot.lastSuccess)} · 下次审核：${dateLabel(snapshot.nextRun)} (${snapshot.timeZone})`,'muted');}
 }
 function mailCard(parent,r,compact){
  const card=add(parent,'article',undefined,'fg-mail-card');
  const head=add(card,'div',undefined,'headrow');
  add(head,'strong',r.subject||'无主题');add(head,'span',`P${r.priority} · ${names[r.status]}`,'pill');
  add(card,'p',`${r.sender||'发件人未记录'} · ${dateLabel(r.receivedAt)}`,'muted');
  if(r.summary)add(card,'p',r.summary);
  const bar=add(card,'div',undefined,'headrow');
  const link=add(bar,'a','查看原邮件');link.href=core.gmailLink(r);link.target='_blank';link.rel='noopener noreferrer';
  if(!compact){
   const tasks=r.taskIds.map(tid=>{try{return db.tasks.find(t=>t.id===tid);}catch{return null;}}).filter(Boolean);
   if(tasks.length)add(card,'p','关联任务：'+tasks.map(t=>t.name+(t.done?'（完成）':'')).join('、'),'muted');
   if(r.event){
    const preview=core.eventPreview(r,snapshot.timeZone,typeof db!=='undefined'?db.plans:[]);
    if(r.event.status!=='confirmed')add(card,'p',r.event.status==='cancelled'?'会议已取消，需核对现有计划。':'会议时间待确认。','muted');
    else if(preview?.requiresReview)add(card,'p','跨日或夏令时特殊情况，需核对排程。','muted');
    else if(preview){
     const fmt=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
     const p=preview.plan;
     const actual=typeof db!=='undefined'&&db.plans.some(x=>x.id===p.id&&x.date===p.date&&x.start===p.start&&x.duration===p.duration);
     add(card,'p',`${p.date} ${fmt(p.start)}–${fmt(p.start+p.duration)} · ${actual?'已加入规划':'待本机服务写入规划'}${preview.conflictIds.length?' · 时间冲突 '+preview.conflictIds.length+' 项':''}`,preview.conflictIds.length?'fg-mail-conflict':'muted');
     if(actual)button(bar,'查看时间规划',()=>{document.querySelector('[data-page="work"]')?.click();if(typeof setDay==='function')setDay(p.date);});
    }
   }
   const status=add(bar,'select');status.setAttribute('aria-label','处理状态');status.disabled=busy;
   for(const [key,label] of Object.entries(names)){const o=add(status,'option',label);o.value=key;o.selected=key===r.status;}
   status.onchange=()=>mutate('feedback',{recordId:r.id,revision:snapshot.revision,status:status.value});
   const level=add(bar,'select');level.setAttribute('aria-label','纠正优先级');level.disabled=busy;
   for(let p=0;p<=4;p++){const o=add(level,'option','P'+p);o.value=String(p);o.selected=p===r.priority;}
   level.onchange=()=>mutate('feedback',{recordId:r.id,revision:snapshot.revision,priority:Number(level.value)});
  }
 }
 function draw(){
  home.replaceChildren();page.replaceChildren();
  renderHeader(home,true);renderHeader(page,false);
  if(!snapshot)return;
  const rows=sorted(snapshot.records);
  const important=rows.filter(r=>r.priority<4&&active(r));
  add(home,'p',`待处理 ${important.filter(r=>r.status==='pending').length} · 处理中 ${important.filter(r=>r.status==='processing').length} · 等待回复 ${important.filter(r=>r.status==='waiting').length}`,'muted');
  important.slice(0,3).forEach(r=>mailCard(home,r,true));
  if(!important.length)add(home,'p','没有待处理的重要记录。','muted');
  const form=add(page,'div',undefined,'headrow');
  const input=add(form,'input');input.placeholder='搜索标题、发件人或摘要';input.value=search;input.setAttribute('aria-label','搜索邮件');
  const list=add(page,'div');const low=add(page,'details');low.open=lowOpen;low.ontoggle=()=>{lowOpen=low.open;};const title=add(low,'summary','低优先级邮件');const lowList=add(low,'div');
  const select=add(form,'select');select.setAttribute('aria-label','筛选邮件');
  for(const [key,label] of [['active','待处理及处理中'],['all','全部'],['done','已处理'],['ignored','已忽略']]){const o=add(select,'option',label);o.value=key;o.selected=key===filter;}
  function renderList(){list.replaceChildren();lowList.replaceChildren();const q=search.trim().toLowerCase();const matches=rows.filter(r=>(filter==='all'||(filter==='active'?active(r):r.status===filter))&&(!q||[r.subject,r.sender,r.summary].some(s=>s.toLowerCase().includes(q))));matches.filter(r=>r.priority<4).forEach(r=>mailCard(list,r,false));const lowRows=matches.filter(r=>r.priority===4);title.textContent=`低优先级邮件（${lowRows.length}）`;lowRows.forEach(r=>mailCard(lowList,r,false));if(!matches.length)add(list,'p','没有符合筛选条件的记录。','muted');}
  input.oninput=()=>{search=input.value;renderList();};select.onchange=()=>{filter=select.value;renderList();};renderList();
 }
 draw();
 window.FocusGrowthMailReview=Object.freeze({refresh});
 document.querySelector('[data-page="mail"]')?.addEventListener('click',()=>{if(!snapshot&&!busy)refresh();});
})();
