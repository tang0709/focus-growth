'use strict';
const core=require('../mail-review-core'),gmail=require('./gmail-source');
const {analysis,requireThat:guard}=require('./validation');
const {schedule}=require('./scheduler');
const {parseCalendar,dateTime,hash}=require('./calendar');
const {screening}=require('./privacy');
const clone=x=>structuredClone(x);
const canonical=x=>JSON.stringify(x,function(k,v){return v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v;});
const header=(m,key)=>(m.payload?.headers||[]).find(h=>h.name?.toLowerCase()===key)?.value||'';
const officialOpportunity=/scholarship|stipend|fellowship|confirmation of candidature|research workshop|research training|doctoral training|mentoring program|hdr orientation|奖学金|博士培训|博士培养/i;
function routineSubscription(m){
 const subject=header(m,'subject'),sender=header(m,'from');
 if(officialOpportunity.test(subject)||/security alert|安全提醒|account security|invoice|payment due|admission|visa|录取|签证/i.test(subject))return false;
 if(/scholaralerts-noreply@google\.com/i.test(sender))return true;
 return (m.payload?.headers||[]).some(h=>/^(list-id|list-unsubscribe)$/i.test(h.name||''));
}
const text=(s,n)=>String(s||'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').slice(0,n);
const decode=(s,max=65536)=>{guard(typeof s==='string'&&s.length<=max*2&&/^[A-Za-z0-9_=-]*$/.test(s),'mime_encoding_or_size');const b=Buffer.from(s,'base64url');guard(b.length<=max,'mime_size');return b.toString('utf8');};
async function transient(m,source){
 const bodies=[],html=[],calendars=[];let count=0,truncated=false;
 const limited=(data,max)=>{if(data.length>Math.floor(max/3)*4){truncated=true;data=data.slice(0,Math.floor(max/3)*4);}return decode(data,max);};
 async function walk(p,depth){guard(++count<=100&&depth<=12,'mime_structure_limit');if(!p)return;
  if(p.mimeType==='text/plain'&&p.body?.data)bodies.push(limited(p.body.data,24000));
  if(p.mimeType==='text/html'&&p.body?.data)html.push(limited(p.body.data,48000).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g,x=>({'&nbsp;':' ','&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"}[x])).replace(/\s+/g,' '));
  if(p.mimeType==='text/calendar'){if(p.body?.size>65536){calendars.push('OVERSIZE_CALENDAR_REQUIRES_REVIEW');return;}let data=p.body?.data;if(!data&&p.body?.attachmentId)data=(await source.getAttachment(m.id,p.body.attachmentId)).data;if(data)calendars.push(decode(data));}
  for(const child of p.parts||[])await walk(child,depth+1);
 }await walk(m.payload,0);const raw=bodies.join('\n')||html.join('\n')||m.snippet||'';return {body:text(raw,12000),calendars,truncated:truncated||raw.length>12000};
}
function empty(zone){return {version:1,checkpoint:null,scan:null,dailyKey:null,privacy:{excludedSchool:0,excludedSensitive:0},feedback:{},details:{},summary:{version:1,revision:0,runState:'idle',lastSuccess:null,nextRun:null,timeZone:zone,records:[]}};}
async function review({source,analyze,previous,workspace,now,timeZone,trigger='manual',requestId,answers={},gapRecoveryApproved=false,manual=null}){
 guard(['manual','daily','retry'].includes(trigger)&&typeof requestId==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(requestId),'review_request_invalid');
 guard(workspace&&Array.isArray(workspace.tasks)&&Array.isArray(workspace.plans)&&Array.isArray(workspace.projects),'workspace_required');
 const state=clone(previous||empty(timeZone)),due=manual?{due:false,nextRun:null,dailyKey:null}:schedule(now,timeZone,state.dailyKey);core.snapshot(state.summary);
 if(manual){guard(['prepare','apply'].includes(manual.mode)&&trigger==='manual','manual_mode_invalid');if(manual.mode==='apply'){guard(manual.scan&&Array.isArray(manual.scan.ids),'manual_scan_missing');if(!state.scan){state.privacy={excludedSchool:0,excludedSensitive:0};state.scan=clone(manual.scan);}else guard(canonical(state.scan)===canonical(manual.scan),'manual_scan_changed');}}
 if(trigger==='daily'&&!due.due&&!state.scan)return {skipped:true};
 if(!state.scan){state.privacy={excludedSchool:0,excludedSensitive:0};const collected=await source.collect(state.checkpoint,now,{primaryOnly:Boolean(manual)});guard(!collected.requiresGapReview||gapRecoveryApproved===true,'gmail_gap_review_required');const ids=new Set(collected.candidateIds);for(const r of state.summary.records)if(['pending','processing','waiting'].includes(r.status))ids.add(r.messageId);
  if(source.getThread){const threads=new Set(state.summary.records.filter(r=>['pending','processing','waiting'].includes(r.status)).map(r=>state.details[r.id]?.threadId).filter(Boolean));for(const tid of threads){const thread=await source.getThread(tid);for(const m of thread.messages||[])ids.add(m.id);}}
  guard(ids.size<=5000,'review_scan_limit_no_commit');const ordered=manual&&source.filterPrimary?await source.filterPrimary([...ids]):[...ids];state.scan={ids:ordered,position:0,historyId:collected.proposedHistoryId,startedAt:now,dailyKey:due.due?due.dailyKey:null};
 }
 const scan=state.scan;guard(Array.isArray(scan.ids)&&Number.isSafeInteger(scan.position)&&scan.position>=0&&scan.position<=scan.ids.length,'review_invalid_scan');
 const batch=scan.ids.slice(scan.position,scan.position+20);const messages=[],mailMetadata=new Map(),calendars=new Map(),calendarReviews=new Set();
 for(const id of batch){let meta;try{meta=await source.getMessage(id,'metadata');}catch(e){if(e.status===404)continue;throw e;}
  const kind=gmail.classifyMessage(meta);if(kind==='exclude'||kind==='sent_evidence'||manual&&!gmail.primaryCandidate(meta))continue;
  let screen=screening(header(meta,'subject'),header(meta,'from'),meta.payload?.headers||[],'',Boolean(manual));if(screen){state.privacy[screen==='school'?'excludedSchool':'excludedSensitive']++;continue;}
  const full=await source.getMessage(id,'full');guard(full.id===id,'gmail_message_identity');if(manual&&!gmail.primaryCandidate(full))continue;const temp=await transient(full,source);const subject=text(header(full,'subject'),240),sender=text(header(full,'from'),200),receivedAt=new Date(+full.internalDate).toISOString();
  screen=screening(subject,sender,full.payload?.headers||[],temp.body,Boolean(manual));if(screen){state.privacy[screen==='school'?'excludedSchool':'excludedSensitive']++;continue;}
  if(temp.truncated)calendarReviews.add(id);
  mailMetadata.set(id,{subject,sender,receivedAt,threadId:full.threadId||id});
  if(temp.calendars.length===1){try{calendars.set(id,parseCalendar(temp.calendars[0]));}catch{calendarReviews.add(id);}}else if(temp.calendars.length>1)calendarReviews.add(id);
  messages.push({messageId:id,subject,sender,receivedAt,body:temp.body,truncated:temp.truncated,calendar:calendars.get(id)?.event||null,...(manual?{routineSubscription:routineSubscription(full)}:{})});
 }
 const confirmedDeadlines=Object.assign({},...Object.values(state.details).map(d=>d.confirmedDeadlines||{}));
 const context={nowUtc:now,timeZone,projects:workspace.projects.map(p=>({id:p.id,name:p.name,deadline:p.deadline})),tasks:workspace.tasks.map(t=>({id:t.id,name:t.name,projectId:t.projectId,done:t.done,deadlineUtc:confirmedDeadlines[t.id]||null})),feedback:state.feedback,answers};
 // Manual mode never calls a model. The browser receives only identifiers and bounded context.
 if(manual){
  const {nowUtc,...stableContext}=context;
  const fingerprint=hash(canonical({scan,revision:state.summary.revision,messages,metadata:[...mailMetadata],stableContext}));
  if(manual.mode==='prepare')return {requestId,scan:clone(scan),fingerprint,revision:state.summary.revision,request:{requestId,timeZone,context:{...context,pending:state.summary.records.filter(r=>['pending','processing','waiting'].includes(r.status)).map(r=>({messageId:r.messageId,status:r.status,priority:r.priority,taskIds:r.taskIds}))},messages:messages.map(({messageId,subject,sender,receivedAt,calendar,truncated,routineSubscription})=>({messageId,threadId:mailMetadata.get(messageId).threadId,subject,sender,receivedAt,calendar,truncated,routineSubscription})),batch:{start:scan.position,total:scan.ids.length,candidates:batch.length,eligible:messages.length}}};
  guard(manual.fingerprint===fingerprint,'manual_request_stale');
 }
 const items=manual?analysis(manual.analysis,messages.map(m=>m.messageId),workspace.tasks.map(t=>t.id),workspace.projects.map(p=>p.id)):messages.length?analysis(await analyze({messages,context}),messages.map(m=>m.messageId),workspace.tasks.map(t=>t.id),workspace.projects.map(p=>p.id)):[];
 const byMessage=new Map(state.summary.records.map(r=>[r.messageId,r])),newTasks=[],newPlans=[],changes=[];
 const working=clone(workspace),eventVersions=new Map();for(const r of state.summary.records)if(r.event){const sequence=state.details[r.id]?.eventSequence||0,old=eventVersions.get(r.event.id);if(!old||sequence>=old.sequence)eventVersions.set(r.event.id,{event:r.event,sequence});}
 for(const item of items){const meta=mailMetadata.get(item.messageId),old=byMessage.get(item.messageId),msg=messages.find(m=>m.messageId===item.messageId);
  guard(msg.body.trim().length<80||![item.summary,item.reason,item.replyDraft||''].some(s=>s.includes(msg.body.trim())),'analysis_full_body_reproduction');
  const protectedCategory=!msg.routineSubscription&&/supervisor|thesis|manuscript|submission|admission|visa|导师|论文|投稿|博士|签证|材料提交/i.test(msg.subject+' '+msg.body);
  const feedback=state.feedback[old?.id],prior=Object.values(state.feedback).filter(f=>f.senderKey===hash(meta.sender)&&Number.isInteger(f.priority));
  const learned=prior.length>=3?Math.round(prior.reduce((n,f)=>n+f.priority,0)/prior.length):item.priority;
  let priority=Number.isInteger(feedback?.priority)?feedback.priority:prior.length>=3?Math.round((item.priority*2+learned)/3):item.priority;if(protectedCategory)priority=Math.min(priority,1);if(manual&&msg.routineSubscription&&priority>0&&!Number.isInteger(feedback?.priority))priority=Math.min(4,priority+1);
  const r={id:old?.id||'mail-'+hash(item.messageId),messageId:item.messageId,subject:meta.subject,sender:meta.sender,summary:item.summary,receivedAt:meta.receivedAt,priority,status:old?.status||(manual&&priority===4&&item.statusRecommendation==='ignored'&&!protectedCategory&&!item.tasks.length&&!item.scheduleEligible&&item.replyMode==='none'?'ignored':'pending'),taskIds:[...(old?.taskIds||[])],event:old?.event||null};
  const detail={threadId:meta.threadId,reason:item.reason,replyMode:item.replyMode,replyDraft:item.replyDraft,questions:item.questions,schoolReply:/rmit\.edu\.au/i.test(msg.sender+' '+msg.body),protectedCategory,senderKey:hash(meta.sender),confirmedDeadlines:clone(state.details[old?.id]?.confirmedDeadlines||{}),proposals:[],conflictIds:[],suggestions:[],needsReview:calendarReviews.has(item.messageId)};
  // AI cannot complete an item merely because it was read or because it recommends completion.
  if(r.taskIds.length&&r.taskIds.every(id=>working.tasks.find(t=>t.id===id)?.done)&&item.replyMode==='none'&&!detail.schoolReply&&r.status!=='ignored')r.status='done';
  const cal=calendars.get(item.messageId);if(cal){const latest=eventVersions.get(cal.event.id);
   if(!latest||cal.sequence>=latest.sequence){r.event={...cal.event,autoSchedule:item.scheduleEligible&&priority<=2&&!detail.needsReview};detail.eventSequence=cal.sequence;eventVersions.set(r.event.id,{event:r.event,sequence:cal.sequence});}
   else {r.event=latest.event;detail.eventSequence=latest.sequence;}
  }
  if(!cal&&item.meeting){const m=item.meeting;detail.location=m.location;detail.meetingUrl=m.url;try{guard(m.startLocal&&m.endLocal&&m.timeZone,'meeting_time_review');const key=hash(meta.sender+'|'+meta.subject.replace(/^(?:(?:re|fw|fwd):\s*)+/gi,'').trim().toLowerCase());r.event={id:key,startUtc:dateTime(m.startLocal.replace(/[-:]/g,''),m.timeZone),endUtc:dateTime(m.endLocal.replace(/[-:]/g,''),m.timeZone),timeZone:m.timeZone,status:m.status,autoSchedule:item.scheduleEligible&&priority<=2};}catch{detail.needsReview=true;detail.suggestions.push('会议时间或原始时区不明确，需要确认。');}}
  for(let i=0;i<item.tasks.length;i++){const t=item.tasks[i];if(t.existingTaskId){if(!r.taskIds.includes(t.existingTaskId))r.taskIds.push(t.existingTaskId);if(confirmedDeadlines[t.existingTaskId])detail.confirmedDeadlines[t.existingTaskId]=confirmedDeadlines[t.existingTaskId];detail.proposals.push({...t,requiresConfirmation:t.deadlineUtc!==null&&confirmedDeadlines[t.existingTaskId]!==t.deadlineUtc});continue;}
   if(old?.taskIds.length){detail.proposals.push({...t,requiresConfirmation:true});continue;}
   if(['flexible','deadline'].includes(t.kind)&&t.autoCreate&&priority<=2&&!detail.needsReview&&t.estimateMinutes!==null){const id='mail-task-'+hash(item.messageId+'|'+t.title.trim().toLowerCase());if(!working.tasks.some(x=>x.id===id)){const task={id,name:t.title,projectId:t.projectId,parentId:null,date:'',goal:'normal',category:'邮件待办',priority:'P'+priority,estimate:t.estimateMinutes,done:false,actual:null};working.tasks.push(task);newTasks.push(task);}if(!r.taskIds.includes(id))r.taskIds.push(id);if(t.deadlineUtc){detail.proposals.push({...t,existingTaskId:id,requiresConfirmation:false});detail.confirmedDeadlines[id]=t.deadlineUtc;}}
   else detail.proposals.push({...t,requiresConfirmation:true});
  }
  const patch=core.planPatch(r,timeZone,working,now);if(patch.kind==='add'){newTasks.push(...patch.upsert.tasks);newPlans.push(...patch.upsert.plans);working.tasks.push(...patch.upsert.tasks);working.plans.push(...patch.upsert.plans);if(!r.taskIds.includes(patch.upsert.tasks[0].id))r.taskIds.push(patch.upsert.tasks[0].id);}else if(patch.kind==='review'){detail.needsReview=true;detail.suggestions.push('会议改期、取消或人工修改需要确认；保留原排程。');}else if(patch.kind==='unchanged'&&r.event){const taskId='mail-task-'+r.event.id;if(working.tasks.some(t=>t.id===taskId)&&!r.taskIds.includes(taskId))r.taskIds.push(taskId);}
  detail.conflictIds=patch.conflictIds||[];if(detail.conflictIds.length)detail.suggestions.push('会议与现有安排并列保留；请移动可灵活安排的任务。');
  byMessage.set(r.messageId,core.record(r));state.details[r.id]=detail;changes.push(r.id);
 }
 for(const r of byMessage.values()){const latest=r.event&&eventVersions.get(r.event.id);if(latest&&JSON.stringify(r.event)!==JSON.stringify(latest.event)){r.event=latest.event;const d=state.details[r.id];if(d){d.eventSequence=latest.sequence;d.needsReview=true;d.suggestions.push('同一会议有较新改期或取消信息，请核对原规划；不会自动移动或删除。');}}}
 const records=core.prune([...byMessage.values()],now);const kept=new Set(records.map(r=>r.id));for(const id of Object.keys(state.details))if(!kept.has(id))delete state.details[id];
 scan.position+=batch.length;const finished=scan.position===scan.ids.length;
 state.summary=core.snapshot({...state.summary,records,revision:state.summary.revision+1,runState:manual||finished?'idle':'queued',lastSuccess:finished?now:state.summary.lastSuccess,nextRun:due.nextRun,timeZone});
 if(finished){state.checkpoint={historyId:scan.historyId,lastSuccess:scan.startedAt};if(scan.dailyKey)state.dailyKey=scan.dailyKey;state.scan=null;}
 // One durable envelope: the host must persist it and its task outbox atomically before acknowledging.
 return {skipped:false,requestId,state,additions:{tasks:newTasks,plans:newPlans},changedIds:changes};
}
module.exports={review,empty};
