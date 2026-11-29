/* Focus Growth mail review: summary-only validation and read-only scheduling preview. */
(function(root){
function createMailCore(){
 'use strict';
 const STATES=['pending','processing','waiting','done','ignored'];
 const ID=/^[A-Za-z0-9_-]{1,120}$/;
 function fail(){throw Error('invalid_mail_projection');}
 function str(x,n,optional=false){if(optional&&x==null)return '';if(typeof x!=='string'||x.length>n||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x))fail();return x;}
 function id(x){if(typeof x!=='string'||!ID.test(x))fail();return x;}
 function time(x){if(typeof x!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(x)||!Number.isFinite(Date.parse(x)))fail();return x;}
 function tz(x){if(typeof x!=='string'||x.length>80)fail();try{new Intl.DateTimeFormat('en',{timeZone:x});return x;}catch{fail();}}
 function priority(x){if(!Number.isInteger(x)||x<0||x>4)fail();return x;}
 function record(r){
  if(!r||typeof r!=='object')fail();
  const o={id:id(r.id),messageId:id(r.messageId),subject:str(r.subject,240),sender:str(r.sender,200,true),summary:str(r.summary,500,true),receivedAt:time(r.receivedAt),priority:priority(r.priority),status:r.status,taskIds:[],event:null};
  if(!STATES.includes(o.status))fail();
  if(!Array.isArray(r.taskIds)||r.taskIds.length>50)fail();o.taskIds=[...new Set(r.taskIds.map(id))];
  if(r.event!=null){const e=r.event;const start=time(e.startUtc),end=time(e.endUtc);if(Date.parse(end)<=Date.parse(start)||(Date.parse(end)-Date.parse(start))>7*86400000||!['confirmed','cancelled','tentative'].includes(e.status))fail();o.event={id:id(e.id),startUtc:start,endUtc:end,timeZone:tz(e.timeZone),status:e.status,autoSchedule:e.autoSchedule===true};}
  return o;
 }
 function details(value,recordIds){const output={};if(value==null)return output;if(typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>5000)fail();for(const [key,d] of Object.entries(value)){if(!recordIds.has(key)||!d||typeof d!=='object')fail();const o={reason:str(d.reason,240),replyMode:d.replyMode,replyDraft:d.replyDraft==null?null:str(d.replyDraft,3000),schoolReply:d.schoolReply===true,needsReview:d.needsReview===true,questions:[],suggestions:[],conflictIds:[],proposals:[]};if(!['none','draft','questions'].includes(o.replyMode))fail();for(const field of ['questions','suggestions','conflictIds']){if(!Array.isArray(d[field])||d[field].length>100)fail();o[field]=d[field].map(x=>str(x,300));}if(!Array.isArray(d.proposals)||d.proposals.length>12)fail();o.proposals=d.proposals.map(t=>({title:str(t.title,120),kind:str(t.kind,20),deadlineUtc:t.deadlineUtc==null?null:time(t.deadlineUtc),existingTaskId:t.existingTaskId==null?null:id(t.existingTaskId),requiresConfirmation:t.requiresConfirmation===true}));if(d.location!=null)o.location=str(d.location,300);if(d.meetingUrl!=null){o.meetingUrl=str(d.meetingUrl,2048);if(new URL(o.meetingUrl).protocol!=="https:")fail();}if(d.confirmedDeadlines){o.confirmedDeadlines={};if(Object.keys(d.confirmedDeadlines).length>50)fail();for(const [tid,stamp] of Object.entries(d.confirmedDeadlines))o.confirmedDeadlines[id(tid)]=time(stamp);}output[key]=o;}return output;}
 function snapshot(s){if(!s||s.version!==1||!Array.isArray(s.records)||s.records.length>5000||!['idle','queued','running','failed','offline'].includes(s.runState))fail();const records=s.records.map(record),ids=new Set(records.map(r=>r.id));if(ids.size!==records.length)fail();const o={version:1,records,runState:s.runState,lastSuccess:s.lastSuccess==null?null:time(s.lastSuccess),nextRun:s.nextRun==null?null:time(s.nextRun),timeZone:tz(s.timeZone),revision:Number.isSafeInteger(s.revision)&&s.revision>=0?s.revision:fail()};if(s.details!=null)o.details=details(s.details,ids);if(s.settings)o.settings={timeZone:s.settings.timeZone?tz(s.settings.timeZone):'',paused:s.settings.paused===true};if(s.privacy){if(!Number.isInteger(s.privacy.excludedSchool)||!Number.isInteger(s.privacy.excludedSensitive))fail();o.privacy={excludedSchool:s.privacy.excludedSchool,excludedSensitive:s.privacy.excludedSensitive};}if(s.error)o.error=str(s.error,150);if(s.manualMode===true){o.manualMode=true;o.manualPending=s.manualPending===true;}return o;}
 function prune(records,now){const cutoff=Date.parse(time(now))-7*86400000;return records.map(record).filter(r=>!(r.priority===4&&r.taskIds.length===0&&!r.event&&Date.parse(r.receivedAt)<cutoff));}
 function gmailLink(r){return 'https://mail.google.com/mail/u/0/#all/'+id(r.messageId);}
 function localParts(utc,zone){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:tz(zone),year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(time(utc)));const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return {date:p.year+'-'+p.month+'-'+p.day,start:Number(p.hour)*60+Number(p.minute)};}
 function eventPreview(r,zone,plans=[]){
  const e=record(r).event;if(!e||e.status!=='confirmed')return null;
  const a=localParts(e.startUtc,zone),b=localParts(e.endUtc,zone),duration=(Date.parse(e.endUtc)-Date.parse(e.startUtc))/60000;
  if(a.date!==b.date||!Number.isInteger(duration)||b.start-a.start!==duration)return {requiresReview:true,reason:'cross_midnight_or_dst',eventId:e.id};
  const planId='mail-plan-'+e.id,taskId='mail-task-'+e.id;
  const conflictIds=plans.filter(p=>p.id!==planId&&p.date===a.date&&a.start<p.start+p.duration&&a.start+duration>p.start).map(p=>p.id);
  return {requiresReview:false,eventId:e.id,task:{id:taskId,name:r.subject,estimate:duration,projectId:null,parentId:null,date:a.date,goal:'normal',category:'邮件会议',priority:'',done:false,actual:null},plan:{id:planId,taskId,date:a.date,start:a.start,duration},conflictIds};
 }
 // Non-mutating proposal. The native service must validate and apply atomically against its latest authorized state.
 function planPatch(r,zone,workspace,now){
  const safe=record(r);time(now);if(!workspace||!Array.isArray(workspace.tasks)||!Array.isArray(workspace.plans))fail();
  const e=safe.event;if(!e)return {kind:'skip',reason:'no_event'};
  const planId='mail-plan-'+e.id,taskId='mail-task-'+e.id;
  const oldPlan=workspace.plans.find(p=>p.id===planId),oldTask=workspace.tasks.find(t=>t.id===taskId);
  if(e.status!=='confirmed')return {kind:oldPlan||oldTask?'review':'skip',reason:'event_'+e.status,eventId:e.id};
  if(Date.parse(e.endUtc)<=Date.parse(now))return {kind:'skip',reason:'past_event',eventId:e.id};
  if(safe.priority>2||['done','ignored'].includes(safe.status)||r.event.autoSchedule!==true)return {kind:'skip',reason:'not_auto_schedule_eligible',eventId:e.id};
  const p=eventPreview(safe,zone,workspace.plans);if(p.requiresReview)return {kind:'review',reason:p.reason,eventId:e.id};
  if(oldPlan||oldTask){
   if(oldPlan&&oldTask&&['taskId','date','start','duration'].every(k=>oldPlan[k]===p.plan[k]))return {kind:'unchanged',eventId:e.id,conflictIds:p.conflictIds};
   return {kind:'review',reason:'reschedule_or_existing_edit',eventId:e.id,preview:p};
  }
  return {kind:'add',eventId:e.id,upsert:{tasks:[p.task],plans:[p.plan]},conflictIds:p.conflictIds};
 }
 function isProtected(r){return ['pending','processing','waiting'].includes(r.status)&&r.priority<=1;}
 return Object.freeze({record,snapshot,prune,gmailLink,eventPreview,planPatch,isProtected,STATES:Object.freeze(STATES)});
}
const core=createMailCore(); if(typeof module==='object'&&module.exports)module.exports=core;else root.FocusGrowthMailCore=core;
})(typeof globalThis!=='undefined'?globalThis:this);
