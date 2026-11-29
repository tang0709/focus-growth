(function(root){
 "use strict";
 const C=typeof module==="object"&&module.exports?require("./core.js"):root.FGResearchCore;
 const R=typeof module==="object"&&module.exports?require("./report-files.js"):root.FGResearchReportFiles;
 const TYPES=["方法迁移","理论机制","实验对照","结果矛盾","材料与结构","其他"];
 const QUESTION_STATES=["待研究","研究中","已解决","暂缓"];
 const LINK_STATES=["待确认","已确认","已排除"];
 const clean=(s,max)=>typeof s==="string"&&s.trim().length>0&&s.length<=max;
 const stamp=s=>typeof s==="string"&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
 const shape=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
 const id=s=>clean(s,200)&&/^[a-zA-Z0-9_-]+$/.test(s);
 const pid=s=>clean(s,2048)&&/^(doi:|url:)/.test(s)&&!(/[\u0000-\u001f]/.test(s));
 const blank=()=>({schemaVersion:1,questions:[],links:[],reports:[]});
 function requireOK(ok,msg){if(!ok)throw Error(msg);}
 function validate(v){
  requireOK(shape(v,["schemaVersion","questions","links","reports"])&&v.schemaVersion===1,"科研知识库版本不支持");
  for(const k of ["questions","links","reports"])requireOK(Array.isArray(v[k])&&v[k].length<=2000,"科研知识库集合不合法");
  requireOK(v.questions.every(q=>shape(q,["id","paperId","text","status","createdAt","updatedAt"])&&id(q.id)&&pid(q.paperId)&&clean(q.text,3000)&&QUESTION_STATES.includes(q.status)&&stamp(q.createdAt)&&stamp(q.updatedAt)),"科研问题不合法");
  requireOK(v.links.every(l=>shape(l,["id","from","to","type","reason","evidence","origin","status","createdAt","updatedAt"])&&id(l.id)&&pid(l.from)&&pid(l.to)&&l.from!==l.to&&TYPES.includes(l.type)&&clean(l.reason,3000)&&typeof l.evidence==="string"&&l.evidence.length<=3000&&["user","ai-proposal"].includes(l.origin)&&LINK_STATES.includes(l.status)&&stamp(l.createdAt)&&stamp(l.updatedAt)),"论文关联不合法");
  requireOK(v.reports.every(r=>shape(r,["id","paperId","path","summary","createdAt","verification"])&&id(r.id)&&pid(r.paperId)&&clean(r.path,1000)&&/^[a-zA-Z]:[\\/].+\.md$/i.test(r.path)&&!(/[\u0000-\u001f]/.test(r.path))&&clean(r.summary,4000)&&stamp(r.createdAt)&&
   (r.verification===undefined||R.reportPath(r.path)&&R.evidence(r.verification))),"精读报告记录不合法");
  for(const k of ["questions","links","reports"])requireOK(new Set(v[k].map(x=>x.id)).size===v[k].length,"科研知识记录ID重复");
  requireOK(new Set(v.links.map(linkKey)).size===v.links.length,"论文关联重复");
  return v;
 }
 function linkKey(l){return JSON.stringify([[l.from,l.to].sort(),l.type]);}
 const paperKey=p=>p.id||C.keyOf(p);
 function available(papers){return papers.filter(p=>p&&!p.deletedAt&&pid(paperKey(p)));}
 function findPaper(papers,key){return available(papers).find(p=>paperKey(p)===key);}
 function checkPaper(papers,key){requireOK(findPaper(papers,key),"论文不存在或已移至回收站");}
 function newQuestion(v,papers,paperId,text,newId,now){
  validate(v);checkPaper(papers,paperId);requireOK(clean(text,3000),"问题需为1–3000字符");
  const next=C.clone(v);next.questions.push({id:newId,paperId,text:text.trim(),status:"待研究",createdAt:now,updatedAt:now});return validate(next);
 }
 function setQuestion(v,qid,status,now){
  validate(v);requireOK(QUESTION_STATES.includes(status),"科研问题状态无效");
  const next=C.clone(v),q=next.questions.find(x=>x.id===qid);requireOK(q,"科研问题不存在");
  q.status=status;q.updatedAt=now;return validate(next);
 }
 function propose(v,papers,l,newId,now,origin="user"){
  validate(v);checkPaper(papers,l.from);checkPaper(papers,l.to);
  requireOK(l.from!==l.to&&TYPES.includes(l.type)&&clean(l.reason,3000)&&typeof(l.evidence??"")==="string"&&(l.evidence??"").length<=3000,"关联理由、类型或论文不合法");
  const next=C.clone(v),row={id:newId,from:l.from,to:l.to,type:l.type,reason:l.reason.trim(),evidence:(l.evidence||"").trim(),origin,status:"待确认",createdAt:now,updatedAt:now};
  requireOK(!next.links.some(x=>linkKey(x)===linkKey(row)),"该论文关联已存在（含已排除记录）");
  next.links.push(row);return validate(next);
 }
 function importRelations(v,papers,bundle,makeId,now){
  validate(v);
  requireOK(shape(bundle,["schemaVersion","relations"])&&bundle.schemaVersion===1&&Array.isArray(bundle.relations)&&bundle.relations.length>0&&bundle.relations.length<=100,"关联导入须为1–100条、schemaVersion=1的relations数组");
  let next=C.clone(v),added=0,skipped=0;
  for(const item of bundle.relations){
   requireOK(shape(item,["from","to","type","reason","evidence"])&&typeof item.from==="string"&&typeof item.to==="string","关联候选字段不合法");
   checkPaper(papers,item.from);checkPaper(papers,item.to);
   requireOK(item.from!==item.to&&TYPES.includes(item.type)&&clean(item.reason,3000)&&typeof item.evidence==="string"&&item.evidence.length<=3000,"关联候选内容不合法");
   if(next.links.some(l=>linkKey(l)===linkKey(item))){skipped++;continue;}
   next=propose(next,papers,item,makeId(),now,"ai-proposal");added++;
  }
  return {value:validate(next),added,skipped};
 }
 function setLink(v,lid,status,now){
  validate(v);requireOK(LINK_STATES.includes(status),"论文关联状态不合法");
  const next=C.clone(v),l=next.links.find(x=>x.id===lid);requireOK(l,"关联不存在");
  l.status=status;l.updatedAt=now;return validate(next);
 }
 function report(v,papers,paperId,path,summary,newId,now){
  validate(v);checkPaper(papers,paperId);
  const next=C.clone(v);next.reports.push({id:newId,paperId,path:path.trim(),summary:summary.trim(),createdAt:now});return validate(next);
 }
 function verifiedReport(v,papers,bundle,newId,now){
  validate(v);checkPaper(papers,bundle.paperId);
  requireOK(R.reportPath(bundle.path)&&R.evidence(bundle.verification)&&clean(bundle.summary,4000),"报告校验记录不合法");
  const next=C.clone(v);
  const normalize=path=>path.replace(/\\/g,"/").toLowerCase();
  const existing=next.reports.find(row=>row.paperId===bundle.paperId&&normalize(row.path)===normalize(bundle.path));
  if(existing){existing.verification=bundle.verification;existing.path=bundle.path;}
  else next.reports.push({id:newId,paperId:bundle.paperId,path:bundle.path,summary:bundle.summary.trim(),
   createdAt:now,verification:bundle.verification});
  return validate(next);
 }
 function graph(v,papers,focus,type){
  validate(v);const nodes=available(papers),map=new Map(nodes.map(p=>[paperKey(p),p]));
  let edges=v.links.filter(l=>l.status==="已确认"&&map.has(l.from)&&map.has(l.to)&&(!type||type==="all"||l.type===type));
  if(focus&&map.has(focus)){edges=edges.filter(l=>l.from===focus||l.to===focus);}
  const wanted=new Set(edges.flatMap(e=>[e.from,e.to]));
  if(focus&&map.has(focus))wanted.add(focus);
  return {nodes:nodes.filter(p=>wanted.has(paperKey(p))),edges};
 }
 function statistics(papers,now){
  const active=available(papers),dates={};const today=C.localDate(now),monday=new Date(now.getTime());monday.setHours(12,0,0,0);monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
  const week=C.localDate(monday),month=today.slice(0,7);
  const statuses=Object.fromEntries(C.PAPER_STATUSES.map(s=>[s,0]));
  const feedback={"感兴趣":0,"不感兴趣":0,"值得精读":0};
  const tracks={core:0,explore:0};let daily=0,weekly=0,monthly=0,events=0,deep=0;
  const seen=new Set();
  for(const p of active){
   statuses[C.PAPER_STATUSES.includes(p.status)?p.status:"未阅读"]++;
   if(Object.hasOwn(feedback,p.feedback))feedback[p.feedback]++;
   if(p.thoroughlyReadAt)deep++;
   for(const e of p.events||[]){
    if(!e||typeof e.id!=="string"||seen.has(e.id)||!C.dateOnly(e.date)||e.date>today)continue;
    seen.add(e.id);events++;dates[e.date]=(dates[e.date]||0)+1;
    if(e.date===today)daily++;
    if(e.date>=week)weekly++;
    if(e.date.slice(0,7)===month)monthly++;
    if(Object.hasOwn(tracks,e.track))tracks[e.track]++;
   }
  }
  return {papers:active.length,events,daily,weekly,monthly,deep,statuses,feedback,tracks,dates};
 }
 function prompts(p,papers,mode,question){
  requireOK(p,"论文不存在");const meta={id:paperKey(p),doi:p.doi||"",title:p.title,sourceUrl:p.sourceUrl||"",summaryZh:p.summaryZh||""};
  if(mode==="relations"){
   return "请对指定论文与下列文献库论文寻找可验证的关联。优先全文核实，区分共同主题与真实方法/机制关联，不编造引用或实验。仅输出 JSON 对象：schemaVersion 为 1，relations 为数组，每个元素仅含 from、to、type、reason、evidence。from/to 必须使用下列现有论文ID。所有关联仅为待确认候选，不自动归档。每条给出两篇论文ID、类型（"+TYPES.join("、")+"）、关联理由、证据（章节/图表/公式/DOI或可靠来源）。\n目标论文："+JSON.stringify(meta)+"\n其他论文："+JSON.stringify(available(papers).filter(x=>paperKey(x)!==meta.id).map(x=>({id:paperKey(x),title:x.title,doi:x.doi||"",keywords:x.keywords||[],hook:x.hook||""})));
  }
  if(mode==="task")return "请把以下科研问题拆成可执行的阅读或研究任务，给出预计分钟数与验收标准。不自动改变现有计划或历史工时。\n"+JSON.stringify({paper:meta,question});
  return "请对以下论文执行全文精读（若无法依法取得全文则明确说明，禁止虚构）。为本地工具分别提供一段登记摘要，以及完整 Markdown 正文，正文须包含以下二级标题：研究问题与创新、方法与假设、图表与证据、统计与局限、可迁移思路、反例与待解决问题。对每项结论记录原文 PDF 页码及图表或公式编号，区分作者陈述、证据和推断。只提取可合法保存的原文图片，并记录对应页码和权利依据。报告、PDF 与原图保存在 Windows 本地。\n论文："+JSON.stringify(meta);
 }
 const api={TYPES,QUESTION_STATES,LINK_STATES,blank,validate,available,paperKey,newQuestion,setQuestion,propose,importRelations,setLink,report,verifiedReport,graph,statistics,prompts};
 if(typeof module==="object"&&module.exports)module.exports=api;root.FGResearchKnowledge=api;
})(typeof globalThis!=="undefined"?globalThis:this);
