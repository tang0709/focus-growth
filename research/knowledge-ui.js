(function(root){
 "use strict";
 const K=root.FGResearchKnowledge,C=root.FGResearchCore,R=root.FGResearchReportFiles;
 if(!K||!C||!R)return;
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
 function btn(action,label,id){return '<button type="button" data-r-k-action="'+esc(action)+'"'+(id?' data-r-k-id="'+esc(id)+'"':'')+'>'+esc(label)+'</button>';}
 const options=(items,selected)=>items.map(([v,t])=>'<option value="'+esc(v)+'"'+(selected===v?' selected':'')+'>'+esc(t)+'</option>').join("");
 function create({state,save,render,copy,notify}){
  let focus="",type="all",linkStatus="all",selectedFiles=[];
  const papers=()=>K.available(state().papers);
  const value=()=>state().knowledge;
  const label=p=>p.storyTitle||p.title;
  const title=id=>label(papers().find(p=>K.paperKey(p)===id)||{title:"已隐藏或移除的论文"});
  function selectPaper(name,selected=""){return '<select name="'+esc(name)+'" required><option value="">选择论文</option>'+options(papers().map(p=>[K.paperKey(p),label(p)]),selected)+'</select>';}
  function form(name,contents){return '<form data-r-k-form="'+name+'" class="r-k-form">'+contents+'<button type="submit">保存</button></form>';}
  function persist(v,message){
   const prior=state().knowledge;state().knowledge=v;
   if(!save()){state().knowledge=prior;notify("保存失败，未提交知识库修改。");return false;}
   notify(message);return true;
  }
  function questionList(){
   const rows=value().questions.map(q=>'<article class="r-k-row"><div><b>'+esc(q.text)+'</b><small>'+esc(title(q.paperId))+' · '+esc(q.createdAt.slice(0,10))+'</small></div><div class="r-k-actions">'+
    '<select data-r-k-question="'+esc(q.id)+'" aria-label="科研问题状态">'+options(K.QUESTION_STATES.map(s=>[s,s]),q.status)+'</select>'+btn("task-open","创建/打开研究任务",q.id)+btn("task","生成任务拆解指令",q.id)+'</div></article>').join("");
   return '<div class="r-intro"><div><h2>科研问题</h2><p>从论文阅读中形成可执行的研究问题，独立追踪，不将思考等同于已完成任务。</p></div></div>'+
    form("question",'<label>来源论文'+selectPaper("paper")+'</label><label>待解决问题<textarea name="text" maxlength="3000" required placeholder="研究假设、疑问或下一步实验"></textarea></label>')+
    (rows||'<p class="r-muted">还没有科研问题。</p>');
  }
  function graph(){
   const g=K.graph(value(),state().papers,focus,type);
   const nodes=g.nodes.slice(0,36),ids=new Set(nodes.map(K.paperKey)),edges=g.edges.filter(e=>ids.has(e.from)&&ids.has(e.to));
   if(!nodes.length)return '<p class="r-empty">暂无已确认关联。可先提出候选，再确认加入网络。</p>';
   const points=new Map(nodes.map((p,i)=>{const angle=2*Math.PI*i/nodes.length-Math.PI/2;return [K.paperKey(p),{x:360+285*Math.cos(angle),y:205+155*Math.sin(angle),i}];}));
   const lines=edges.map(e=>{const a=points.get(e.from),b=points.get(e.to);return '<line x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'" stroke="#8295ab" stroke-width="1.5"><title>'+esc(e.type)+'</title></line>';}).join("");
   const dots=nodes.map(p=>{const a=points.get(K.paperKey(p));return '<g><circle cx="'+a.x+'" cy="'+a.y+'" r="15" fill="'+(focus===K.paperKey(p)?"#005a9e":"#5684a8")+'"><title>'+esc(label(p))+'</title></circle><text x="'+a.x+'" y="'+(a.y+4)+'" text-anchor="middle" font-size="11" fill="white">'+(a.i+1)+'</text></g>';}).join("");
   return '<svg class="r-k-graph" viewBox="0 0 720 410" role="img" aria-label="已确认论文关联网络">'+lines+dots+'</svg><p class="r-muted">编号对应论文。网络只显示已确认关联；较大的网络限制前36个节点，可用焦点论文筛选。</p><div class="r-k-node-list">'+nodes.map((p,i)=>'<span><b>'+(i+1)+'.</b> '+esc(label(p))+'</span>').join("")+'</div>';
  }
  function relations(){
   const rows=value().links.filter(l=>(linkStatus==="all"||l.status===linkStatus)&&(type==="all"||l.type===type)&&(!focus||l.from===focus||l.to===focus)).map(l=>'<article class="r-k-row"><div><b>'+esc(title(l.from))+' ↔ '+esc(title(l.to))+'</b><small>'+esc(l.type)+' · '+esc(l.origin==="ai-proposal"?"AI候选":"用户候选")+' · '+esc(l.status)+'</small><p>'+esc(l.reason)+'</p>'+(l.evidence?'<p class="r-muted">证据：'+esc(l.evidence)+'</p>':'<p class="r-muted">尚无具体证据记录，确认前请核查。</p>')+'</div><div class="r-k-actions">'+btn("approve","确认关联",l.id)+btn("reject","排除",l.id)+btn("pending","返回待确认",l.id)+'</div></article>').join("");
   return '<div class="r-intro"><div><h2>论文关联网络</h2><p>只有确认的关联进入网络，AI 推断需经人工核查。</p></div></div>'+
   '<div class="r-k-filter"><label>焦点论文<select data-r-k-filter="focus">'+options([["","全局网络"],...papers().map(p=>[K.paperKey(p),label(p)])],focus)+'</select></label><label>关联类别<select data-r-k-filter="type">'+options([["all","全部类别"],...K.TYPES.map(t=>[t,t])],type)+'</select></label><label>候选状态<select data-r-k-filter="status">'+options([["all","全部状态"],...K.LINK_STATES.map(t=>[t,t])],linkStatus)+'</select></label></div>'+
   graph()+'<h3>提出关联</h3>'+form("relation",'<label>论文 A'+selectPaper("from",focus)+'</label><label>论文 B'+selectPaper("to")+'</label><label>类型<select name="type">'+options(K.TYPES.map(t=>[t,t]),"方法迁移")+'</select></label><label>来源<select name="origin">'+options([["user","本人"],["ai-proposal","AI建议"]],"user")+'</select></label><label>理由<textarea name="reason" required maxlength="3000"></textarea></label><label>证据位置与限制<textarea name="evidence" maxlength="3000"></textarea></label>')+
   '<h3>导入 ChatGPT 关联候选</h3><p class="r-muted">将寻找关联返回的 JSON 粘贴到这里。导入时全批验证，重复关联跳过，任何新关联都保持待确认。</p>'+form("relation-import",'<label>关联 JSON<textarea name="json" rows="6" maxlength="650000" required placeholder="粘贴 schemaVersion=1 的 relations JSON"></textarea></label>')+
   '<h3>关联记录</h3>'+(rows||'<p class="r-muted">暂无符合筛选条件的关联。</p>');
  }
  function reports(){
   const rows=value().reports.map(r=>'<article class="r-k-row"><div><b>'+esc(title(r.paperId))+'</b><small>'+
    (r.verification?'Windows 路径记录 '+esc(new Date(r.verification.nativeCheckedAt).toLocaleString())+
     ' · 网页内容已校验 '+esc(new Date(r.verification.browserCheckedAt).toLocaleString())+' · '+r.verification.figureCount+' 张图':
     esc(r.createdAt.slice(0,10))+' · 手动登记 · 未校验文件')+'</small><code>'+esc(r.path)+'</code><p>'+esc(r.summary)+'</p></div><div class="r-k-actions">'+btn("copy-path","复制路径",r.id)+'</div></article>').join("");
   return '<div class="r-intro"><div><h2>精读报告</h2><p>用本地工具保存 PDF、Markdown 和获准提取的原图。选择报告文件夹后，网页核对清单和文件哈希，保存路径与摘要。</p></div></div>'+
    '<form data-r-k-form="report-bundle" class="r-k-form"><label>报告文件夹<input name="folder" type="file" webkitdirectory multiple data-r-k-folder></label>'+
    (selectedFiles.length?'<small>本次已选择 '+selectedFiles.length+' 个文件</small>':"")+
    '<button type="submit">核验并登记报告</button><small>再次选择同一文件夹可复核。移动文件夹后，先在 Windows 重新核验绝对路径。</small></form>'+
    form("report",'<label>论文'+selectPaper("paper")+'</label><label>已保存的 Windows Markdown 路径<input name="path" maxlength="1000" placeholder="C:\\Research\\report.md" required></label><label>简要结论及证据限制<textarea name="summary" maxlength="4000" required></textarea></label>')+
    (rows||'<p class="r-muted">尚未登记精读报告。通过论文卡片生成精读指令。</p>');
  }
  function stats(){
   const s=K.statistics(state().papers,new Date());
   const pairs=[["文献库论文",s.papers],["历史推荐次数",s.events],["今日推荐",s.daily],["本周推荐",s.weekly],["本月推荐",s.monthly],["标记精读",s.deep]];
   const bar=(name,count,total)=>'<div class="r-k-bar"><span>'+esc(name)+'</span><div><i style="width:'+Math.round(100*count/Math.max(total,1))+'%"></i></div><b>'+count+'</b></div>';
   return '<div class="r-intro"><div><h2>科研统计</h2><p>按当前浏览器文献库与推荐事件统计。阅读状态不是实际阅读工时，已移至回收站的论文不计入。</p></div></div>'+
   '<div class="r-k-stats">'+pairs.map(([n,v])=>'<div><small>'+n+'</small><strong>'+v+'</strong></div>').join("")+'</div>'+
   '<h3>当前阅读状态</h3>'+Object.entries(s.statuses).map(([n,v])=>bar(n,v,s.papers)).join("")+
   '<h3>明确兴趣反馈</h3>'+Object.entries(s.feedback).map(([n,v])=>bar(n,v,s.papers)).join("")+
   '<h3>推荐类别（历史事件）</h3>'+bar("核心研究",s.tracks.core,s.events)+bar("跨学科探索",s.tracks.explore,s.events)+
   '<h3>已确认论文关联与科研问题</h3><p>'+value().links.filter(l=>l.status==="已确认").length+' 条已确认关联 · '+value().questions.filter(q=>q.status==="已解决").length+' / '+value().questions.length+' 个科研问题已解决</p>';
  }
  function panel(tab){return tab==="questions"?questionList():tab==="relations"?relations():tab==="reports"?reports():stats();}
  function paperActions(p){const id=K.paperKey(p);return '<div class="r-k-actions r-k-paper-actions">'+btn("read-task","创建/打开精读任务",id)+btn("deep","生成精读指令",id)+btn("find","寻找关联",id)+btn("question-prompt","添加科研问题",id)+'</div>';}
  function act(a,id){
   const v=value(),p=papers().find(p=>K.paperKey(p)===id);
   if(a==="read-task"||a==="task-open"){
    const q=a==="task-open"?v.questions.find(q=>q.id===id):null;
    const paper=q?papers().find(x=>K.paperKey(x)===q.paperId):p;
    if(!paper||a==="task-open"&&!q)throw Error("来源论文或问题不存在");
    if(!window.FocusGrowthResearchTasks?.open)throw Error("原工作台任务入口暂不可用");
    return window.FocusGrowthResearchTasks.open({kind:q?"question":"paper",sourceId:q?q.id:K.paperKey(paper),title:q?q.text:label(paper),paperTitle:paper.title,question:q?.text||""}).catch(err=>notify("任务入口未完成："+err.message));
   }
   if(a==="deep"||a==="find"){if(!p)throw Error("论文不存在");copy(K.prompts(p,papers(),a==="find"?"relations":"deep"));return;}
   if(a==="question-prompt"){
    if(!p)throw Error("论文不存在");
    const question=window.prompt("新增科研问题（1–3000字）");
    if(question===null||!question.trim())return;
    persist(K.newQuestion(v,state().papers,id,question,crypto.randomUUID(),new Date().toISOString()),"科研问题已保存于本机。");return;
   }
   if(a==="task"){const q=v.questions.find(q=>q.id===id);if(!q)throw Error("科研问题不存在");const paper=papers().find(p=>K.paperKey(p)===q.paperId);if(!paper)throw Error("来源论文已隐藏或移除");copy(K.prompts(paper,papers(),"task",q.text));return;}
   if(a==="copy-path"){const r=v.reports.find(r=>r.id===id);if(!r)throw Error("报告记录不存在");copy(r.path);return;}
   const statuses={approve:"已确认",reject:"已排除",pending:"待确认"};
   if(Object.hasOwn(statuses,a)){
    const l=v.links.find(x=>x.id===id);if(!l)throw Error("关联不存在");
    if(a==="approve"&&!l.evidence&&!window.confirm("这条关联尚未记录证据。确认后仍需自行核查，是否继续？"))return;
    persist(K.setLink(v,id,statuses[a],new Date().toISOString()),"关联状态已更新。");
   }
  }
  async function submit(f){
   if(f.dataset.rKForm==="report-bundle"){
    const bundle=await R.verify(selectedFiles);
    const checked=K.verifiedReport(value(),state().papers,bundle,crypto.randomUUID(),new Date().toISOString());
    if(persist(checked,"已校验所选文件夹的报告、PDF 与原图，并登记 Windows 路径。")){selectedFiles=[];render();}
    return;
   }
   const data=new FormData(f),get=k=>String(data.get(k)||""),v=value(),now=new Date().toISOString(),id=crypto.randomUUID();
   let next, message="已保存到本机知识库；未同步至公开或私有仓库。";
   switch(f.dataset.rKForm){
    case "relation-import":{const result=K.importRelations(v,state().papers,JSON.parse(get("json")),()=>crypto.randomUUID(),now);next=result.value;message="已导入 "+result.added+" 条待确认关联，跳过 "+result.skipped+" 条重复记录。未自动确认或云端同步。";break;}
    case "question":next=K.newQuestion(v,state().papers,get("paper"),get("text"),id,now);break;
    case "relation":next=K.propose(v,state().papers,{from:get("from"),to:get("to"),type:get("type"),reason:get("reason"),evidence:get("evidence")},id,now,get("origin"));break;
    case "report":next=K.report(v,state().papers,get("paper"),get("path"),get("summary"),id,now);break;
    default:return;
   }
   const prior=state().knowledge;state().knowledge=next;
   if(!save()){state().knowledge=prior;notify("知识库保存失败，请保留输入并重试。");return;}
   f.reset();notify(message);
  }
  function change(e){
   if(e.hasAttribute("data-r-k-folder")){selectedFiles=Array.from(e.files);return;}
   if(e.dataset.rKQuestion){persist(K.setQuestion(value(),e.dataset.rKQuestion,e.value,new Date().toISOString()),"问题状态已保存。");return;}
   if(e.dataset.rKFilter==="focus")focus=e.value;
   if(e.dataset.rKFilter==="type")type=e.value;
   if(e.dataset.rKFilter==="status")linkStatus=e.value;
   render();
  }
  return {panel,paperActions,act,submit,change};
 }
 root.FGResearchKnowledgeUI={create};
})(window);
