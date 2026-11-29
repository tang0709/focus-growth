/* Mail review UI: authenticated native state only, no browser persistence of mail summaries. */
(function mountMailReview(){
 'use strict';
 const core=window.FocusGrowthMailCore, home=document.getElementById('fg-mail-home'), page=document.getElementById('mail');
 if(!core||!home||!page)return;
 let snapshot=null,notice='等待本机邮件服务连接。',busy=false,search='',filter='active',priorityFilter='all',lowOpen=false,revisionEpoch=0;
 const draftEdits=new Map(),answerEdits=new Map();
 const names={pending:'待处理',processing:'处理中',waiting:'等待回复',done:'已处理',ignored:'已忽略'};
 const states={idle:'空闲',queued:'已排队',running:'审核中',failed:'上次审核失败',offline:'离线'};
 function errorLabel(code){const labels={gmail_gap_review_required:'Gmail 增量记录已过期，请确认补查后继续。',codex_failed_or_quota:'AI 服务暂不可用或额度不足，待办保留并稍后重试。',codex_timeout_no_commit:'AI 分析超时，本批次未应用，将稍后重试。',mail_private_conflict_review_required:'私有邮件文件已被其他操作修改，已停止写入，需要核对差异。',oauth_refresh_revoked_or_expired:'Gmail 授权已失效，需要在本机重新授权。',mail_live_access_not_approved:'本机尚未授权真实邮件处理。',mail_task_commit_pending:'任务变更正在等待同步确认。',mail_task_remote_unavailable:'暂时无法读取私有任务数据，等待网络恢复。'};return labels[code]||(/^analysis_/.test(code)?'AI 返回内容未通过校验，本批次未应用，将稍后重试。':'本机或私有存储暂不可用，未确认的变更和游标保留。');}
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
  add(row,'h2',compact?'今日重要邮件':'邮件管理');if(new URLSearchParams(location.search).get('mailSynthetic')==='1')add(target,'p','虚构邮件验收：不读取 Gmail，不写入正式任务仓库。','notice');
  const actions=add(row,'div',undefined,'headrow');
  button(actions,'刷新状态',refresh);
  const run=button(actions,'立即审核邮件',()=>mutate('review',{requestId:crypto.randomUUID()}),'primary small');
  run.disabled=busy||!snapshot||['queued','running','offline'].includes(snapshot.runState);
  if(compact)button(actions,'查看全部',()=>{document.querySelector('[data-page="mail"]')?.click();});
  if(notice)add(target,'p',notice,'muted');
  if(snapshot){add(target,'p',`${states[snapshot.runState]} · 最近成功：${dateLabel(snapshot.lastSuccess)} · 下次审核：${dateLabel(snapshot.nextRun)} (${snapshot.timeZone})`,'muted');}
  if(snapshot?.privacy&&(snapshot.privacy.excludedSchool||snapshot.privacy.excludedSensitive))add(target,'p',`已排除学校邮件 ${snapshot.privacy.excludedSchool} 封、敏感邮件 ${snapshot.privacy.excludedSensitive} 封；这些邮件未交给 AI、未生成云端摘要，请在原邮箱手动查看。`,'fg-mail-conflict');
  if(snapshot?.error==='gmail_gap_review_required')button(target,'确认补查上次成功前一天至今的邮件',()=>mutate('recoverGap',{revision:snapshot.revision,acknowledge:true}));
  if(snapshot?.error)add(target,'p','审核尚未完成：'+errorLabel(snapshot.error),'fg-mail-conflict');
  if(snapshot&&!compact){const settings=snapshot.settings||{timeZone:'',paused:true};const zone=add(target,'input');zone.placeholder='时区：留空跟随电脑，例如 Asia/Shanghai';zone.value=settings.timeZone;zone.setAttribute('aria-label','邮件审核时区');const saveSettings=paused=>{try{if(zone.value)new Intl.DateTimeFormat('en',{timeZone:zone.value});mutate('settings',{timeZone:zone.value,paused});}catch{notice='请输入有效的 IANA 时区。';draw();}};button(target,'保存时区',()=>saveSettings(settings.paused));button(target,settings.paused?'启用每日审核':'暂停每日审核',()=>saveSettings(!settings.paused));add(target,'p','邮箱权限：仅查看 Gmail；标签、标记和归档扩展尚未开放。','muted');}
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
   const detail=snapshot.details?.[r.id];
   if(detail){for(const [tid,stamp] of Object.entries(detail.confirmedDeadlines||{})){const task=typeof db!=='undefined'?db.tasks.find(t=>t.id===tid):null;add(card,'p','已确认截止：'+(task?.name||'关联任务')+' · '+dateLabel(stamp),'muted');}if(detail.location)add(card,'p','地点：'+detail.location,'muted');if(detail.meetingUrl){const meeting=add(card,'a','会议链接');meeting.href=detail.meetingUrl;meeting.target='_blank';meeting.rel='noopener noreferrer';}if(detail.reason)add(card,'p','判断依据：'+detail.reason,'muted');if(detail.schoolReply)add(card,'p','学校邮件请通过原学校邮箱回复；系统不能观察学校发件箱，请手动确认处理状态。','muted');if(detail.needsReview)add(card,'p','此事项需要确认；现有任务和排程已保留。','fg-mail-conflict');for(const suggestion of detail.suggestions)add(card,'p',suggestion,'fg-mail-conflict');for(const [proposalIndex,t] of detail.proposals.entries()){add(card,'p',`${t.title}${t.deadlineUtc?' · 截止：'+dateLabel(t.deadlineUtc):''}${t.requiresConfirmation?' · 需确认建议':''}`,'muted');if(!t.existingTaskId&&typeof db!=='undefined'){const select=add(card,'select');select.setAttribute('aria-label','关联已有任务');for(const task of db.tasks){const option=add(select,'option',task.name);option.value=task.id;}button(card,'关联选中任务',()=>{if(select.value)mutate('link',{recordId:r.id,revision:snapshot.revision,proposalIndex,taskId:select.value});});}if(t.deadlineUtc&&t.existingTaskId){const input=add(card,'input');input.type='datetime-local';const date=new Date(t.deadlineUtc);input.value=new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,16);input.setAttribute('aria-label','任务截止时间，按本机时区输入');button(card,t.requiresConfirmation?'确认截止时间（本机时区）':'保存截止调整（本机时区）',()=>{if(!input.value)return;mutate('deadline',{recordId:r.id,revision:snapshot.revision,proposalIndex,deadlineUtc:new Date(input.value).toISOString()});});}}if(detail.questions.length){add(card,'p','回复前需要确认：');const inputs=detail.questions.map(q=>{add(card,'p',q);const input=add(card,'textarea');input.rows=2;input.maxLength=500;input.setAttribute('aria-label',q);const index=detail.questions.indexOf(q);input.value=answerEdits.get(r.id)?.[index]||'';input.oninput=()=>{const values=answerEdits.get(r.id)||[];values[index]=input.value;answerEdits.set(r.id,values);};return input;});button(card,'根据回答生成草稿',()=>mutate('answers',{recordId:r.id,revision:snapshot.revision,answers:inputs.map(x=>x.value)}));}if(detail.replyDraft){const draft=add(card,'textarea');draft.value=draftEdits.get(r.id)??detail.replyDraft;draft.oninput=()=>draftEdits.set(r.id,draft.value);draft.rows=5;draft.setAttribute('aria-label','可编辑回复草稿');button(card,'复制草稿',async()=>{try{await navigator.clipboard.writeText(draft.value);notice='草稿已复制，尚未发送。';}catch{notice='请选中文本后手动复制。';} });}}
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
  const rows=sorted(snapshot.records).filter(r=>r.priority!==4||Date.parse(r.receivedAt)>=Date.now()-7*86400000);
  const important=rows.filter(r=>r.priority<4&&active(r));
  add(home,'p',`待处理 ${important.filter(r=>r.status==='pending').length} · 处理中 ${important.filter(r=>r.status==='processing').length} · 等待回复 ${important.filter(r=>r.status==='waiting').length}`,'muted');
  important.slice(0,3).forEach(r=>mailCard(home,r,true));
  if(!important.length)add(home,'p','没有待处理的重要记录。','muted');
  const form=add(page,'div',undefined,'headrow');
  const input=add(form,'input');input.placeholder='搜索标题、发件人或摘要';input.value=search;input.setAttribute('aria-label','搜索邮件');
  const list=add(page,'div');const low=add(page,'details');low.open=lowOpen;low.ontoggle=()=>{lowOpen=low.open;};const title=add(low,'summary','低优先级邮件');const lowList=add(low,'div');
  const select=add(form,'select');select.setAttribute('aria-label','筛选邮件');
  const level=add(form,'select');level.setAttribute('aria-label','重要性筛选');for(const key of ['all','0','1','2','3','4']){const o=add(level,'option',key==='all'?'所有重要性':'P'+key);o.value=key;o.selected=key===priorityFilter;}level.onchange=()=>{priorityFilter=level.value;renderList();};
  for(const [key,label] of [['active','待处理及处理中'],['all','全部'],['done','已处理'],['ignored','已忽略']]){const o=add(select,'option',label);o.value=key;o.selected=key===filter;}
  function renderList(){list.replaceChildren();lowList.replaceChildren();const q=search.trim().toLowerCase();const matches=rows.filter(r=>(priorityFilter==='all'||r.priority===Number(priorityFilter))&&(filter==='all'||(filter==='active'?active(r):r.status===filter))&&(!q||[r.subject,r.sender,r.summary,dateLabel(r.receivedAt)].some(s=>s.toLowerCase().includes(q))));matches.filter(r=>r.priority<4).forEach(r=>mailCard(list,r,false));const lowRows=matches.filter(r=>r.priority===4);title.textContent=`低优先级邮件（${lowRows.length}）`;lowRows.forEach(r=>mailCard(lowList,r,false));if(!matches.length)add(list,'p','没有符合筛选条件的记录。','muted');}
  input.oninput=()=>{search=input.value;renderList();};select.onchange=()=>{filter=select.value;renderList();};renderList();
 }
 draw();
 window.FocusGrowthMailReview=Object.freeze({refresh});
 window.addEventListener('fg-task-edit',event=>{const r=snapshot?.records.find(r=>r.taskIds.includes(event.detail?.id)),target=document.querySelector('#modalRoot .modal');if(!r||!target)return;const box=add(target,'div',undefined,'notice');add(box,'p','此任务关联邮件：'+r.subject);button(box,'查看邮件、截止时间及处理状态',()=>{if(typeof closeModal==='function')closeModal();search=r.subject;filter='all';priorityFilter='all';document.querySelector('[data-page="mail"]')?.click();draw();});});
 document.querySelector('[data-page="mail"]')?.addEventListener('click',()=>{if(!snapshot&&!busy)refresh();});
 setInterval(()=>{if(!document.hidden&&!busy&&!document.activeElement?.closest('#mail input,#mail textarea,#mail select,#modalRoot'))refresh();},15000); // Status only, never a mailbox review.
 window.addEventListener('focus',()=>{if(!busy)refresh();});
})();
