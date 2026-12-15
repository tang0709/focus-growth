'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const g=require('../mail-gpt-direct');
const NOW='2026-11-30T00:00:00.000Z',ID='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const ws=()=>({projects:[{id:'p',name:'Synthetic project'}],tasks:[],plans:[],activity:[{synthetic:true}],taskTimer:{synthetic:true}});
const item=(id='aaaaaaaa00000001',thread=id)=>({messageId:id,threadId:thread,subject:'Synthetic scholarship',sender:'test@example.invalid',receivedAt:'2026-11-29T00:00:00.000Z',baselinePriority:1,routineSubscription:false,summary:'Synthetic summary',reason:'Synthetic reason',status:'pending',tasks:[{title:'Prepare synthetic application',projectId:'p',estimateMinutes:15,deadlineUtc:null,existingTaskId:null,autoCreate:true}],meeting:null,replyDraft:null,questions:[]});
const req=(w,s=g.empty())=>g.request(w,s,NOW,'Asia/Shanghai',ID);
const result=(r,items,patch={})=>JSON.stringify({requestId:r.requestId,coverage:{complete:true,candidateCount:items.length,knownCount:0,sensitiveCount:0,unreadCount:0,...patch},items});
test('request uses Primary, excludes promotions, and includes bounded work context',()=>{const r=req(ws());assert.match(r.query,/in:inbox category:primary -category:promotions/);assert.equal(r.windowStart,'2026-11-23T00:00:00.000Z');assert.match(g.prompt(r),/baselinePriority/);});
test('direct result adds tasks without touching actual activity, timers or prior workspace',()=>{const w=ws(),s=g.empty(),r=req(w,s);const before=JSON.stringify(w);const a=item();a.tasks.push({...a.tasks[0],title:'Second synthetic action'});const out=g.stage(w,s,r,result(r,[a]),NOW);assert.equal(out.addedTasks.length,2);assert.equal(JSON.stringify(w),before);assert.deepEqual(out.workspace.activity,w.activity);assert.deepEqual(out.workspace.taskTimer,w.taskTimer);assert.equal(out.state.lastSuccess,r.windowEnd);assert.equal(out.state.records[0].taskIds.length,2);});
test('routine subscription downgraded exactly once and not auto-created',()=>{const w=ws(),r=req(w),a={...item(),baselinePriority:2,routineSubscription:true};const out=g.stage(w,g.empty(),r,result(r,[a]),NOW);assert.equal(out.state.records[0].priority,3);assert.equal(out.addedTasks.length,0);});
test('partial coverage never advances cursor; next request skips reviewed IDs',()=>{const w=ws(),r=req(w),a=item();const out=g.stage(w,g.empty(),r,result(r,[a],{complete:false,candidateCount:2,unreadCount:1}),NOW);assert.equal(out.state.lastSuccess,null);assert.ok(req(out.workspace,out.state).knownMessageIds.includes(a.messageId));});
test('bad coverage, duplicate IDs, stale request, unknown project or unrelated fields are rejected',()=>{const w=ws(),s=g.empty(),r=req(w,s),a=item();assert.throws(()=>g.stage(w,s,r,result(r,[a],{unreadCount:1}),NOW));assert.throws(()=>g.stage(w,s,r,result(r,[a,a]),NOW));assert.throws(()=>g.stage(w,{...s,revision:1},r,result(r,[a]),NOW));assert.throws(()=>g.stage(w,s,r,result(r,[{...a,tasks:[{...a.tasks[0],projectId:'unknown'}]}]),NOW));assert.throws(()=>g.stage(w,s,r,result(r,[{...a,rawBody:'unsafe'}]),NOW));});
test('fixed meeting adds one plan, reports overlap, and preserves existing plan',()=>{const w=ws();w.tasks.push({id:'old',name:'Existing'});w.plans.push({id:'oldplan',taskId:'old',date:'2026-12-11',start:690,duration:60});const r=req(w),a={...item(),tasks:[],meeting:{title:'Synthetic workshop',startUtc:'2026-12-11T03:30:00.000Z',endUtc:'2026-12-11T05:30:00.000Z',timeZone:'Australia/Melbourne',status:'confirmed',autoSchedule:true}};const out=g.stage(w,g.empty(),r,result(r,[a]),NOW);assert.equal(out.addedPlans.length,1);assert.equal(out.addedPlans[0].start,690);assert.equal(out.addedPlans[0].duration,120);assert.deepEqual(out.workspace.plans[0],w.plans[0]);assert.ok(out.warnings.length);});
test('new message in same thread does not duplicate a task or existing meeting',()=>{const w=ws(),r=req(w),a=item(),first=g.stage(w,g.empty(),r,result(r,[a]),NOW);const r2=req(first.workspace,first.state),b=item('aaaaaaaa00000002',a.threadId);b.receivedAt='2026-11-29T23:55:00.000Z';const next=g.stage(first.workspace,first.state,r2,result(r2,[b]),NOW);assert.equal(next.addedTasks.length,0);assert.equal(next.state.records.length,1);assert.equal(next.state.records[0].messageId,b.messageId);});
test('manual feedback retained; low records expire after seven days without deleting tasks',()=>{const w=ws(),r=req(w),a={...item(),baselinePriority:4,tasks:[],status:'ignored'};const first=g.stage(w,g.empty(),r,result(r,[a]),NOW);first.state.feedback[a.threadId]={priority:3};const later=g.state(first.state,'2026-12-08T00:00:00.000Z');assert.equal(later.records.length,0);assert.ok(later.feedback[a.threadId]);assert.ok(later.seen[a.messageId]);});

test('partial scan retains the exact window across days',()=>{const w=ws(),r=req(w),a=item();const out=g.stage(w,g.empty(),r,result(r,[a],{complete:false,candidateCount:2,unreadCount:1}),NOW);const later=g.request(out.workspace,out.state,'2026-12-03T00:00:00.000Z','Asia/Shanghai',ID);assert.equal(later.windowStart,r.windowStart);assert.equal(later.windowEnd,r.windowEnd);assert.ok(later.knownMessageIds.includes(a.messageId));});
test('optional migration preserves legacy record without advancing direct scan or creating tasks',()=>{const a=item();const legacy={records:[{id:'old',messageId:a.messageId,subject:a.subject,sender:a.sender,receivedAt:a.receivedAt,summary:a.summary,priority:1,status:'processing',taskIds:['old-task'],event:null}],details:{old:{threadId:a.threadId,reason:a.reason,confirmedDeadlines:{'old-task':'2026-12-01T00:00:00Z'}}}};const s=g.empty(),m=g.migrateLegacy(s,legacy,NOW);assert.equal(m.imported,1);assert.equal(m.state.records[0].status,'processing');assert.deepEqual(m.state.records[0].taskIds,['old-task']);assert.equal(m.state.lastSuccess,null);assert.equal(s.records.length,0);assert.equal(g.migrateLegacy(m.state,legacy,NOW).imported,0);assert.throws(()=>g.migrateLegacy(s,{...legacy,manualPending:true},NOW));});

test('routine login confirmation drops P1 to P3 and does not create verification tasks',()=>{const w=ws(),r=req(w),a={...item(),subject:'ImmiAccount new browser login',summary:'Routine login confirmation',confirmationOnly:true};const out=g.stage(w,g.empty(),r,result(r,[a]),NOW);assert.equal(out.state.records[0].priority,3);assert.equal(out.addedTasks.length,0);assert.equal(out.state.records[0].suggestions.length,0);});
test('two-tier rule caps at P4 and does not stack with subscription downgrade',()=>{const w=ws(),r=req(w),a={...item(),subject:'New device login',baselinePriority:2,routineSubscription:true,confirmationOnly:true};const out=g.stage(w,g.empty(),r,result(r,[a]),NOW);assert.equal(out.state.records[0].priority,4);assert.equal(out.addedTasks.length,0);});
test('explicit incident and visa acknowledgement retain priority',()=>{for(const subject of ['Suspicious login blocked','IMMI Acknowledgement of Application Received','Scholarship application now open']){const w=ws(),r=req(w),a={...item(),subject,confirmationOnly:true};const out=g.stage(w,g.empty(),r,result(r,[a]),NOW);assert.equal(out.state.records[0].priority,1);}});
test('existing confirmation records migrate once, preserve task links and manual priority',()=>{const w=ws(),r=req(w),a=item();const out=g.stage(w,g.empty(),r,result(r,[a]),NOW),s=out.state;const row=s.records[0];row.subject='ImmiAccount new browser login';delete row.confirmationRuleVersion;delete row.confirmationOnly;const m=g.state(s,NOW);assert.equal(m.records[0].priority,3);assert.deepEqual(m.records[0].taskIds,row.taskIds);assert.equal(g.state(m,NOW).records[0].priority,3);s.feedback[row.threadId]={priority:1};assert.equal(g.state(s,NOW).records[0].priority,1);});

test('bulk done is scoped to selected priority, search and active status',()=>{
 const rows=[{id:'a',priority:2,status:'pending',subject:'Scholar',taskIds:['task1']},{id:'b',priority:2,status:'processing',subject:'Scholar'},{id:'c',priority:2,status:'waiting',subject:'Other'},{id:'d',priority:1,status:'pending',subject:'Scholar'},{id:'e',priority:2,status:'done',subject:'Scholar'},{id:'f',priority:2,status:'ignored',subject:'Scholar'}];
 assert.deepEqual(g.bulkDoneIds(rows,'active','2',''),['a','b','c']);
 assert.deepEqual(g.bulkDoneIds(rows,'active','2','scholar'),['a','b']);
 assert.deepEqual(g.bulkDoneIds(rows,'all','2',''),['a','b','c']);
 assert.deepEqual(g.bulkDoneIds(rows,'active','all',''),[]);
 assert.deepEqual(g.bulkDoneIds(rows,'done','2',''),[]);
 const s={records:rows};assert.equal(g.markDone(s,['a','b']),2);
 assert.deepEqual(rows.map(r=>r.status),['done','done','waiting','pending','done','ignored']);
 assert.deepEqual(rows[0].taskIds,['task1']);
 assert.equal(g.markDone(s,['a','b']),0);
});
test('bulk done includes low priority collapsed items without changing other priority',()=>{
 const rows=[{id:'x',priority:4,status:'pending',subject:'x'},{id:'y',priority:3,status:'pending',subject:'y'}];
 assert.deepEqual(g.bulkDoneIds(rows,'active','4',''),['x']);
 assert.equal(g.markDone({records:rows},['x']),1);assert.equal(rows[1].status,'pending');
});

test('quick completion undo restores exact prior statuses, not task or priority changes',()=>{
 const s={records:[{id:'a',messageId:'aaaaaaaa',priority:2,status:'pending',taskIds:['t']},{id:'b',messageId:'bbbbbbbb',priority:2,status:'processing'},{id:'c',messageId:'cccccccc',priority:2,status:'waiting'},{id:'d',messageId:'dddddddd',priority:1,status:'pending'}]};
 assert.equal(g.markDone(s,['a','b','c']),3);
 s.records[0].priority=3;
 const restored=JSON.parse(JSON.stringify(s));
 assert.equal(g.undoableDone(restored).length,3);
 assert.equal(g.undoDone(restored),3);
 assert.deepEqual(restored.records.map(r=>r.status),['pending','processing','waiting','pending']);
 assert.equal(restored.records[0].priority,3);assert.deepEqual(restored.records[0].taskIds,['t']);assert.equal(g.undoDone(restored),0);
});
test('undo ignores updated message identity and explicit subsequent status edits',()=>{
 const s={records:[{id:'a',messageId:'aaaaaaaa',status:'pending'},{id:'b',messageId:'bbbbbbbb',status:'waiting'},{id:'c',messageId:'cccccccc',status:'processing'}]};
 g.markDone(s,['a','b','c']);s.records[0].messageId='dddddddd';
 g.setMailStatus(s,'b','pending');g.setMailStatus(s,'b','done');
 assert.equal(g.undoableDone(s).length,1);assert.equal(g.undoDone(s),1);
 assert.deepEqual(s.records.map(r=>r.status),['done','done','processing']);
});
test('completion undo survives persisted mail state validation and restores only latest operation',()=>{
 const w=ws(),r=req(w),a=item(),b=item('bbbbbbbb00000001');const s=g.stage(w,g.empty(),r,result(r,[a,b]),NOW).state;
 g.markDone(s,[s.records[0].id]);g.markDone(s,[s.records[1].id]);
 const saved=g.state(JSON.parse(JSON.stringify(s)),NOW);assert.equal(g.undoableDone(saved).length,1);assert.equal(g.undoDone(saved),1);assert.deepEqual(saved.records.map(x=>x.status),['done','pending']);
});

test('mail dashboard counts retained conversations, distinguishes waiting and ignores closed important mail',()=>{
 const rows=[{status:'pending',priority:0},{status:'processing',priority:2},{status:'waiting',priority:1},{status:'done',priority:1},{status:'ignored',priority:4}];
 const m=g.mailMetrics(rows);
 assert.deepEqual(m.map(x=>x.value),['5 封','2 封','2 封','1 封','1 封','40%']);
 assert.equal(m[2].alert,true);assert.equal(m[2].detail,'P0 1 封 · P1 1 封');
 assert.equal(m[4].detail,'另有 1 封已忽略');
 assert.equal(g.mailMetrics([])[5].value,'0%');
});
test('mail metrics reflect completion and undo immediately',()=>{
 const s={records:[{id:'a',messageId:'aaaaaaaa',status:'pending',priority:1}]};
 assert.equal(g.mailMetrics(s.records)[5].value,'0%');
 g.markDone(s,['a']);assert.equal(g.mailMetrics(s.records)[5].value,'100%');
 assert.equal(g.mailMetrics(s.records)[2].value,'0 封');
 g.undoDone(s);assert.equal(g.mailMetrics(s.records)[5].value,'0%');
});

test('mail history retains old low priority records even after summaries expire',()=>{
 const w=ws(),r=req(w),a={...item(),baselinePriority:4,tasks:[]};const original=g.stage(w,g.empty(),r,result(r,[a]),NOW).state;
 const aged=g.state(original,'2026-12-20T00:00:00.000Z');assert.equal(aged.records.length,0);assert.equal(Object.keys(aged.history.entries).length,1);
 const stats=g.historyStats(aged,'month','2026-11-30','Asia/Shanghai');assert.equal(stats.received,1);assert.equal(stats.counts[4],1);assert.equal(stats.statuses.ignored,1);
});
test('backfill never fabricates completion time or generated outputs',()=>{
 const w=ws(),r=req(w),out=g.stage(w,g.empty(),r,result(r,[item()]),NOW).state;delete out.history;out.records[0].status='done';
 const s=g.state(out,NOW),d=g.historyStats(s,'month','2026-11-30','Asia/Shanghai');assert.equal(d.statuses.done,1);assert.equal(d.unknown,1);assert.equal(d.closed,0);assert.equal(d.medianHours,null);assert.equal(d.tasks,0);
});
test('history closure tracking and undo restore only valid resolution stats',()=>{
 const w=ws(),r=req(w),s=g.stage(w,g.empty(),r,result(r,[item()]),NOW).state;
 const id=s.records[0].id;g.markDone(s,[id]);g.syncHistory(s,NOW,true);let d=g.historyStats(s,'month','2026-11-30','Asia/Shanghai');assert.equal(d.processed,1);assert.equal(d.rate,100);assert.equal(d.sampleCount,1);assert.ok(d.medianHours>=0);
 g.undoDone(s);g.syncHistory(s,NOW,true);d=g.historyStats(s,'month','2026-11-30','Asia/Shanghai');assert.equal(d.closed,0);assert.equal(d.rate,0);assert.equal(d.tasks,1);
});
test('history counts a conversation once and retains oldest observed timestamp',()=>{
 const w=ws(),r=req(w),a=item(),b={...a,messageId:'bbbbbbbb00000001',receivedAt:'2026-11-29T12:00:00.000Z'};const s=g.stage(w,g.empty(),r,result(r,[a,b]),NOW).state;
 const d=g.historyStats(s,'month','2026-11-30','Asia/Shanghai');assert.equal(d.received,1);assert.equal(d.tasks,1);assert.equal(Object.values(s.history.entries)[0].firstAt,a.receivedAt);
});
test('period boundaries respect leap years, Monday weeks and local UTC offsets',()=>{
 assert.deepEqual(g.historyRange('month','2028-02-12'),{start:'2028-02-01',end:'2028-02-29'});assert.deepEqual(g.historyRange('week','2026-11-30'),{start:'2026-11-30',end:'2026-12-06'});
 const s={history:{entries:{aaaaaaaa:{firstAt:'2026-11-30T17:00:00.000Z',status:'done',priority:1,closedAt:'2026-12-01T00:00:00.000Z'}},outputs:{}}};
 assert.equal(g.historyStats(s,'month','2026-11-30','Asia/Shanghai').received,0);const d=g.historyStats(s,'day','2026-12-01','Asia/Shanghai');assert.equal(d.received,1);assert.equal(d.buckets[1].received,1);assert.equal(d.buckets[8].closed,1);assert.equal(d.medianHours,7);
});

test('incremental review uses ten minutes overlap and separates new and actual ranges',()=>{
 const s=g.empty();s.lastSuccess='2026-11-29T18:04:19.000Z';
 const r=g.request(ws(),s,'2026-11-29T18:41:00.000Z','Asia/Shanghai',ID);
 assert.equal(r.windowStart,'2026-11-29T17:54:19.000Z');
 assert.equal(r.windowEnd,'2026-11-29T18:41:00.000Z');
 assert.deepEqual(g.reviewWindowInfo(s,r),{newStart:s.lastSuccess,bufferMinutes:10,initial:false,resuming:false});
 assert.ok(r.query.includes('after:'+ (Date.parse(r.windowStart)/1000-1)));
});
test('existing unfinished review windows are not truncated by new overlap policy',()=>{
 const s=g.empty();s.lastSuccess='2026-11-29T18:04:19.000Z';s.pendingWindow={start:'2026-11-27T18:04:19.000Z',end:'2026-11-29T18:41:00.000Z'};
 const r=g.request(ws(),s,NOW,'Asia/Shanghai',ID);
 assert.equal(r.windowStart,s.pendingWindow.start);assert.equal(r.windowEnd,s.pendingWindow.end);
 assert.equal(g.reviewWindowInfo(s,r).bufferMinutes,2880);assert.equal(g.reviewWindowInfo(s,r).resuming,true);
 const fresh=g.empty(),first=req(ws(),fresh);assert.equal(g.reviewWindowInfo(fresh,first).initial,true);assert.equal(g.reviewWindowInfo(fresh,first).bufferMinutes,0);
});

test('direct return prompt authorizes exactly a private UUID-specific target and manual mode stays available',()=>{
 const w=ws(),s=g.empty(),r=req(w,s);assert.equal(g.validDirectRequest(r),false);assert.ok(!g.prompt(r).includes('sync/mail-direct-inbox/'));
 r.directReturn=true;assert.equal(g.validDirectRequest(r),true);
 assert.deepEqual(g.directTarget(r.requestId),{repository:'tang0709/focus-growth-data',branch:'main',path:'sync/mail-direct-inbox/'+ID+'.json'});
 assert.match(g.prompt(r),/当前为 PRIVATE/);assert.match(g.prompt(r),/禁止自动覆盖不同内容/);assert.throws(()=>g.directTarget('../sync/state'));
});
test('private result validates request, coverage and revision; replay is rejected, existing workspace is preserved',()=>{
 const w=ws(),s=g.empty(),r=req(w,s);r.directReturn=true;const raw=result(r,[item()]);const response={ready:true,result:raw};
 const out=g.directStage(w,s,r,response,NOW);
 assert.equal(out.addedTasks.length,1);assert.deepEqual(out.workspace.activity,w.activity);assert.deepEqual(out.workspace.taskTimer,w.taskTimer);
 assert.equal(w.tasks.length,0);assert.throws(()=>g.directStage(out.workspace,out.state,r,response,NOW));
 assert.throws(()=>g.directStage(w,s,r,{ready:false},NOW));
 assert.throws(()=>g.directStage(w,s,r,{ready:true,result:raw.replace(ID,'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee')},NOW));
 assert.throws(()=>g.directStage(w,s,r,{ready:true,result:result(r,[item()],{candidateCount:2})},NOW));
});

test('Tao Ye Scholar routing has a bounded sender-specific exception and retains the primary query',()=>{
 const r=req(ws());
 assert.match(r.query,/category:primary/);
 assert.match(r.scholarQuery,/from:scholaralerts-noreply@google.com/);
 assert.match(r.scholarQuery,/subject:"Ye Tao"/);
 assert.match(r.scholarQuery,/subject:"Tao Ye"/);
 assert.match(r.scholarQuery,/subject:"陶冶"/);
 assert.match(r.scholarQuery,/-category:promotions -in:spam -in:trash/);
 assert.ok(r.scholarQuery.endsWith(r.query.slice(r.query.indexOf('after:'))));
 const p=g.prompt({...r,directReturn:true,researchRouting:{ready:true,configBlobSha:'a'.repeat(40),excludeKeys:[]}});
 assert.match(p,/contract.importPapers/);assert.match(p,/sync.project/);
 assert.match(p,/research\/data\/papers\.json/);
 assert.match(p,/scholar-alert-/);assert.match(p,/unreadCount/);assert.match(p,/status=ignored/);
 assert.match(p,/严禁公开/);
});
test('failed paper routing can retain the original review window; successful ignored receipt is deduplicated without tasks',()=>{
 const w=ws(),r=req(w),a={...item(),subject:'Ye Tao (陶冶) - new related research',sender:'scholaralerts-noreply@google.com',baselinePriority:3,routineSubscription:true,status:'ignored',tasks:[],summary:'论文已核验并归档。'};
 const partial=g.stage(w,g.empty(),r,result(r,[],{complete:false,candidateCount:1,unreadCount:1}),NOW);
 assert.equal(partial.state.lastSuccess,null);assert.deepEqual(partial.state.pendingWindow,{start:r.windowStart,end:r.windowEnd});
 const finished=g.stage(w,g.empty(),r,result(r,[a]),NOW);
 assert.equal(finished.state.records[0].priority,4);assert.equal(finished.state.records[0].status,'ignored');assert.equal(finished.addedTasks.length,0);
 assert.ok(req(finished.workspace,finished.state).knownMessageIds.includes(a.messageId));
});

test('recover an earlier automatic request only at matching cursor and revision',()=>{
 const w=ws(),s=g.empty();s.revision=14;s.lastSuccess='2026-12-02T07:11:45.000Z';
 const link={requestId:ID,revision:14,windowStart:'2026-12-02T07:01:45.000Z',windowEnd:'2026-12-15T04:43:40.000Z',timeZone:'Asia/Shanghai',routineDate:'2026-12-15'};
 const r=g.recoverDirectRequest(w,s,link,'2026-12-15T05:00:00.000Z');assert.equal(r.directReturn,true);assert.equal(r.requestId,ID);assert.equal(r.routineDate,link.routineDate);assert.equal(r.windowStart,link.windowStart);assert.equal(r.windowEnd,link.windowEnd);
 assert.throws(()=>g.recoverDirectRequest(w,{...s,revision:15},link,'2026-12-15T05:00:00.000Z'));
 assert.throws(()=>g.recoverDirectRequest(w,s,{...link,windowStart:'2026-12-02T07:02:45.000Z'},'2026-12-15T05:00:00.000Z'));
 assert.throws(()=>g.recoverDirectRequest(w,s,link,'2026-12-14T05:00:00.000Z'));
});
