'use strict';
const schema=require('./analysis.schema.json');
function requireThat(ok,code){if(!ok)throw Error(code);}
function validate(value,s=schema){
 if(s.anyOf){for(const option of s.anyOf){try{validate(value,option);return;}catch{}}throw Error('analysis_schema_union');}
 const types=Array.isArray(s.type)?s.type:[s.type];
 requireThat(types.some(t=>t==='null'?value===null:t==='integer'?Number.isSafeInteger(value):t==='array'?Array.isArray(value):t==='object'?value!==null&&typeof value==='object'&&!Array.isArray(value):typeof value===t),'analysis_schema_type');
 if(s.enum)requireThat(s.enum.includes(value),'analysis_schema_enum');
 if(value===null)return;
 if(typeof value==='string')requireThat(value.length<=12000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value),'analysis_text_bounds');
 if(typeof value==='string'&&s.pattern)requireThat(new RegExp(s.pattern).test(value),'analysis_schema_pattern');
 if(Array.isArray(value)){requireThat(value.length<=100,'analysis_array_bounds');value.forEach(x=>validate(x,s.items));}
 else if(typeof value==='object'){requireThat((s.required||[]).every(k=>Object.hasOwn(value,k)),'analysis_missing_field');requireThat(Object.keys(value).every(k=>Object.hasOwn(s.properties,k)),'analysis_unexpected_field');for(const [k,v] of Object.entries(value))validate(v,s.properties[k]);}
}
function utc(value){if(value===null)return;requireThat(typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===(value.includes('.')?value:value.replace('Z','.000Z')),'analysis_invalid_time');}
function analysis(value,ids,taskIds,projectIds=[]){
 validate(value);requireThat(value.items.length===ids.length&&new Set(value.items.map(x=>x.messageId)).size===ids.length,'analysis_message_cardinality');
 for(const r of value.items){requireThat(ids.includes(r.messageId),'analysis_unknown_message');requireThat(r.summary.length<=500&&r.reason.length<=240&&r.tasks.length<=12&&r.questions.length<=8&&r.questions.every(q=>q.length<=300)&&(r.replyDraft===null||r.replyDraft.length<=3000),'analysis_content_bounds');
  requireThat((r.replyMode==='draft'&&typeof r.replyDraft==='string'&&!r.questions.length)||(r.replyMode==='questions'&&r.questions.length>0&&r.replyDraft===null)||(r.replyMode==='none'&&r.replyDraft===null&&!r.questions.length),'analysis_reply_contract');
  if(r.meeting){const m=r.meeting;for(const k of ['startLocal','endLocal'])requireThat(m[k]===null||/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(m[k]),'analysis_meeting_time');requireThat((m.location===null||m.location.length<=300)&&(m.url===null||m.url.length<=2048&&/^https:\/\//.test(m.url))&&(m.timeZone===null||m.timeZone.length<=80),'analysis_meeting_bounds');}
  for(const t of r.tasks){requireThat(t.title.length>0&&t.title.length<=120&&(t.estimateMinutes===null||t.estimateMinutes>=1&&t.estimateMinutes<=1440),'analysis_task_bounds');utc(t.deadlineUtc);requireThat(t.projectId===null||projectIds.includes(t.projectId),'analysis_unknown_project');requireThat(t.existingTaskId===null||taskIds.includes(t.existingTaskId),'analysis_unknown_task');requireThat(t.kind!=='deadline'||t.deadlineUtc!==null,'analysis_deadline_missing');}
 }
 return value.items;
}
module.exports={analysis,requireThat,utc};
