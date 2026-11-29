'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {review,empty}=require('../mail-review/pipeline');
const NOW='2026-11-29T01:00:00.000Z',ZONE='Asia/Shanghai';
const ws=()=>({projects:[],tasks:[],plans:[],activity:[{synthetic:true}]});
const msg=(id='a',sender='example@example.invalid',body='SYNTHETIC_PRIVATE_BODY_CANARY')=>({id,threadId:'thread-'+id,labelIds:['INBOX'],internalDate:String(Date.parse(NOW)),snippet:body,payload:{mimeType:'text/plain',headers:[{name:'Subject',value:'Synthetic event preparation'},{name:'From',value:sender}],body:{}}});
const source=(messages=[msg()])=>({collect:async()=>({candidateIds:messages.map(m=>m.id),proposedHistoryId:'42',requiresGapReview:false}),getMessage:async id=>messages.find(m=>m.id===id)});
const item=(id='a')=>({messageId:id,priority:2,reason:'Synthetic',summary:'Prepare synthetic materials',statusRecommendation:'pending',meeting:null,tasks:[{title:'Prepare synthetic materials',kind:'flexible',projectId:null,estimateMinutes:20,deadlineUtc:null,existingTaskId:null,autoCreate:true}],scheduleEligible:false,replyMode:'none',replyDraft:null,questions:[]});
const opts=(patch={})=>({source:source(),workspace:ws(),now:NOW,timeZone:ZONE,requestId:'synthetic-manual-1',analyze:()=>{throw Error('unexpected_model_call');},...patch});
const prep=o=>review({...o,manual:{mode:'prepare'}});
const apply=(o,p,items)=>review({...o,manual:{mode:'apply',scan:p.scan,fingerprint:p.fingerprint,analysis:{items}}});
test('manual preparation contains metadata and thread IDs but never the body; no AI or mutation',async()=>{const prior=empty(ZONE),o=opts({previous:prior}),before=JSON.stringify(prior);const p=await prep(o);assert.equal(JSON.stringify(prior),before);assert.equal(p.request.messages[0].threadId,'thread-a');assert.ok(!JSON.stringify(p).includes('SYNTHETIC_PRIVATE_BODY_CANARY'));assert.equal(p.request.batch.eligible,1);assert.equal(prior.checkpoint,null);});
test('manual import reuses pipeline and commits only result envelope; no schedule or model',async()=>{const o=opts(),p=await prep(o),r=await apply(o,p,[item()]);assert.equal(r.additions.tasks.length,1);assert.equal(r.additions.tasks[0].actual,null);assert.equal(r.state.checkpoint.historyId,'42');assert.equal(r.state.summary.nextRun,null);assert.equal(r.state.summary.runState,'idle');assert.equal(o.workspace.tasks.length,0);});
test('unknown or missing message ID rejects import',async()=>{const o=opts(),p=await prep(o);await assert.rejects(apply(o,p,[item('unknown')]),/analysis_unknown_message/);await assert.rejects(apply(o,p,[]),/analysis_message_cardinality/);});
test('changed mail or work context rejects stale import without advancing checkpoint',async()=>{const prior=empty(ZONE),o=opts({previous:prior}),p=await prep(o);await assert.rejects(apply({...o,source:source([msg('a','example@example.invalid','changed')])},p,[item()]),/manual_request_stale/);await assert.rejects(apply({...o,workspace:{...ws(),tasks:[{id:'new',name:'New',projectId:null,done:false}]}},p,[item()]),/manual_request_stale/);assert.equal(prior.checkpoint,null);});
test('canonical fingerprint survives reordered JSON object keys and elapsed time',async()=>{const o=opts(),p=await prep(o);const scan=Object.fromEntries(Object.entries(p.scan).reverse());const r=await apply({...o,now:'2026-11-29T01:10:00.000Z'}, {...p,scan},[item()]);assert.equal(r.state.checkpoint.historyId,'42');});
test('manual review includes authorized school forwards but excludes sensitive content',async()=>{const o=opts({source:source([msg('school','person@rmit.edu.au'),msg('secret','example@example.invalid','Your verification code is 000000')])});const p=await prep(o);assert.deepEqual(p.request.messages.map(m=>m.messageId),['school']);const r=await apply(o,p,[item('school')]);assert.equal(r.state.privacy.excludedSchool,0);assert.equal(r.state.privacy.excludedSensitive,1);assert.equal(r.state.summary.records.length,1);assert.equal(Object.values(r.state.details)[0].schoolReply,true);});
test('zero eligible messages completes only after explicit empty import',async()=>{const o=opts({source:source([msg('secret','example@example.invalid','Your verification code is 000000')])});const p=await prep(o);assert.equal(p.request.messages.length,0);const r=await apply(o,p,[]);assert.equal(r.state.checkpoint.historyId,'42');assert.equal(r.state.summary.records.length,0);});
test('multi-batch manual review leaves final cursor uncommitted until all batches imported',async()=>{const messages=Array.from({length:21},(_,i)=>msg('m'+i)),o=opts({source:source(messages)});const p=await prep(o);const first=await apply(o,p,p.request.messages.map(m=>({...item(m.messageId),tasks:[]})));assert.equal(first.state.scan.position,20);assert.equal(first.state.checkpoint,null);assert.equal(first.state.summary.runState,'idle');const next=opts({source:source(messages),previous:first.state});const p2=await prep(next);assert.equal(p2.request.batch.start,20);const last=await apply(next,p2,p2.request.messages.map(m=>({...item(m.messageId),tasks:[]})));assert.equal(last.state.scan,null);assert.equal(last.state.checkpoint.historyId,'42');});
test('new meeting generates additive plan with conflict but preserves original task and plan',async()=>{const w=ws();w.plans=[{id:'existing',date:'2026-12-11',start:700,duration:30}];const o=opts({workspace:w}),p=await prep(o);const a={...item(),tasks:[],scheduleEligible:true,meeting:{startLocal:'2026-12-11T14:30:00',endLocal:'2026-12-11T16:30:00',timeZone:'Australia/Melbourne',location:null,url:null,status:'confirmed'}};const r=await apply(o,p,[a]);assert.equal(r.additions.plans.length,1);assert.equal(r.additions.plans[0].start,690);assert.equal(r.additions.plans[0].duration,120);assert.deepEqual(Object.values(r.state.details)[0].conflictIds,['existing']);assert.equal(w.plans.length,1);});


test('Primary membership excludes promotions before batching and prioritizes doctoral opportunities',async()=>{
 const gmail=require('../mail-review/gmail-source'),calls=[];
 const messages=[
  {...msg('promo'),labelIds:['INBOX','CATEGORY_PROMOTIONS']},
  {...msg('ordinary'),labelIds:['INBOX','CATEGORY_PERSONAL']},
  {...msg('training'),labelIds:['INBOX','CATEGORY_PERSONAL']},
  {...msg('archived'),labelIds:['CATEGORY_PERSONAL']},
  {...msg('other'),labelIds:['INBOX','CATEGORY_SOCIAL']}
 ];
 messages[2].payload.headers[0].value='Research Workshop: Academic writing';
 const api=gmail.connect(async(path,p)=>{
  calls.push({path,p});
  if(path.endsWith('/profile'))return {historyId:'42'};
  if(path.endsWith('/messages')){
   assert.match(p.q,/ in:inbox category:primary -category:promotions$/);
   return {messages:[{id:'ordinary'},{id:'training'}]};
  }
  return messages.find(m=>path.endsWith('/'+m.id));
 });
 const first=await api.collect(null,NOW,{primaryOnly:true});
 assert.deepEqual(first.candidateIds,['ordinary','training']);
 assert.deepEqual(await api.filterPrimary(messages.map(m=>m.id)),['training','ordinary']);
 assert.ok(!calls.some(c=>c.p.format==='full'));
 const p=await prep(opts({source:api}));
 assert.equal(p.request.batch.total,2);
 assert.deepEqual(p.request.messages.map(m=>m.messageId),['training','ordinary']);
});
test('incremental Primary filtering checks membership, not just history additions',async()=>{
 const gmail=require('../mail-review/gmail-source');
 const rows=[msg('main'),{...msg('promo'),labelIds:['INBOX','CATEGORY_PROMOTIONS']},{...msg('social'),labelIds:['INBOX','CATEGORY_SOCIAL']}];
 const api=gmail.connect(async(path,p)=>{
  if(path.endsWith('/history'))return {historyId:'44',history:[{messagesAdded:rows.map(m=>({message:{id:m.id}}))}]};
  if(path.endsWith('/messages'))return {messages:[{id:'main'}]};
  return rows.find(m=>path.endsWith('/'+m.id));
 });
 const state=empty(ZONE);state.checkpoint={historyId:'42',lastSuccess:NOW};
 const p=await prep(opts({source:api,previous:state}));
 assert.deepEqual(p.request.messages.map(m=>m.messageId),['main']);
 assert.equal(p.scan.historyId,'44');
 assert.equal(state.checkpoint.historyId,'42');
});
test('routine Scholar subscription lowers priority once and scholarship notification remains protected from subscription downgrade',async()=>{
 const digest=msg('digest','Google Scholar Alerts <scholaralerts-noreply@google.com>','论文 3D printing digest');
 digest.payload.headers[0].value='New related research';
 const scholarship=msg('grant','office@example.invalid');
 scholarship.payload.headers[0].value='Scholarship application now open';
 scholarship.payload.headers.push({name:'List-Unsubscribe',value:'<https://example.invalid/unsubscribe>'});
 const o=opts({source:source([digest,scholarship])}),p=await prep(o);
 assert.equal(p.request.messages[0].routineSubscription,true);
 assert.equal(p.request.messages[1].routineSubscription,false);
 const r=await apply(o,p,[{...item('digest'),tasks:[],priority:2},{...item('grant'),tasks:[],priority:1}]);
 assert.equal(r.state.summary.records.find(x=>x.messageId==='digest').priority,3);
 assert.equal(r.state.summary.records.find(x=>x.messageId==='grant').priority,1);
});
test('manual review never fetches full content of a promotion',async()=>{
 const promotion={...msg('promo'),labelIds:['INBOX','CATEGORY_PROMOTIONS']};
 const calls=[];
 const p=await prep(opts({source:{...source([promotion]),getMessage:async(id,format)=>{calls.push(format);return promotion;}}}));
 assert.deepEqual(p.request.messages,[]);
 assert.deepEqual(calls,['metadata']);
});
