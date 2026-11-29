/* Provider-neutral Gmail read-only candidate collection. Inject authorized GET transport. */
(function(root){
function createGmailSource(){
 'use strict';
 const safeId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(x);
 const historyId=x=>typeof x==='string'&&/^[0-9]{1,40}$/.test(x);
 function guard(x,message){if(!x)throw Error(message);}
 // Only caller-supplied, authenticated Gmail GET transport; no token, files or logs here.
 function connect(get,{maxPages=250,maxIds=50000}={}){
  guard(typeof get==='function','transport_required');
  guard(Number.isSafeInteger(maxPages)&&maxPages>0&&Number.isSafeInteger(maxIds)&&maxIds>0,'invalid_limits');
  async function pages(path,params,consume){
   const seen=new Set();let token,final;
   for(let i=0;i<maxPages;i++){
    const r=await get(path,{...params,...(token?{pageToken:token}:{})});
    guard(r&&typeof r==='object','invalid_gmail_response');
    consume(r);final=r;
    if(!r.nextPageToken)return final;
    guard(typeof r.nextPageToken==='string'&&!seen.has(r.nextPageToken),'gmail_pagination_cycle');
    seen.add(r.nextPageToken);token=r.nextPageToken;
   }
   throw Error('gmail_page_limit_no_commit');
  }
  async function collect(checkpoint,now=new Date().toISOString(),{primaryOnly=false}={}){
   const nowMs=Date.parse(now);guard(Number.isFinite(nowMs),'invalid_now');
   guard(!checkpoint||(historyId(checkpoint.historyId)&&Number.isFinite(Date.parse(checkpoint.lastSuccess))),'invalid_checkpoint');
   const ids=new Set();
   const add=m=>{guard(m&&safeId(m.id),'invalid_message_id');ids.add(m.id);guard(ids.size<=maxIds,'gmail_message_limit_no_commit');};
   if(checkpoint){
    try{
     const final=await pages('/gmail/v1/users/me/history',{startHistoryId:checkpoint.historyId,historyTypes:'messageAdded',maxResults:500},r=>{
      for(const h of r.history||[])for(const entry of h.messagesAdded||[])add(entry.message);
     });
     guard(historyId(final.historyId)&&BigInt(final.historyId)>=BigInt(checkpoint.historyId),'invalid_history_id');
     return {mode:'incremental',candidateIds:[...ids],proposedHistoryId:final.historyId,requiresGapReview:false};
    }catch(e){if(e?.status!==404&&e?.statusCode!==404)throw e;ids.clear();}
   }
   // Capture a watermark BEFORE listing so concurrent arrivals can be picked up next run.
   const p=await get('/gmail/v1/users/me/profile',{});
   guard(historyId(p?.historyId),'invalid_profile_history_id');
   const from=checkpoint?Math.min(nowMs,Date.parse(checkpoint.lastSuccess))-86400000:nowMs-7*86400000;
   await pages('/gmail/v1/users/me/messages',{q:'after:'+Math.floor(from/1000)+(primaryOnly?' in:inbox category:primary -category:promotions':''),includeSpamTrash:false,maxResults:500},r=>{for(const m of r.messages||[])add(m);});
   return {mode:checkpoint?'expired_cursor_recovery':'initial',candidateIds:[...ids],proposedHistoryId:p.historyId,requiresGapReview:Boolean(checkpoint)};
  }
  async function getMessage(messageId,format='metadata'){
   guard(safeId(messageId)&&['metadata','full','minimal'].includes(format),'invalid_message_request');
   return get('/gmail/v1/users/me/messages/'+messageId,{format});
  }
  async function getAttachment(messageId,attachmentId){
   guard(safeId(messageId)&&typeof attachmentId==='string'&&/^[A-Za-z0-9_-]{1,4096}$/.test(attachmentId),'invalid_attachment_request');
   return get('/gmail/v1/users/me/messages/'+messageId+'/attachments/'+attachmentId,{});
  }
  // Exact Gmail Primary membership for history arrivals and reopened pending messages.
  // Metadata only; never read a promotion body. Query is fixed, not user/model-controlled.
  async function filterPrimary(ids){
   const candidates=[];let oldest=Infinity;
   for(const id of ids){
    let m;try{m=await getMessage(id,'metadata');}catch(e){if(e?.status===404||e?.statusCode===404)continue;throw e;}
    guard(m.id===id,'gmail_message_identity');
    if(!primaryCandidate(m))continue;
    const received=Number(m.internalDate);guard(Number.isFinite(received)&&received>0,'invalid_message_date');
    oldest=Math.min(oldest,received);
    const subject=(m.payload?.headers||[]).find(h=>h.name?.toLowerCase()==='subject')?.value||'';
    const rank=/scholarship|stipend|fellowship|confirmation of candidature|research workshop|research training|doctoral training|mentoring program|hdr orientation|奖学金|博士培训|博士培养/i.test(subject)?0:1;
    candidates.push({id,rank,received});
   }
   if(!candidates.length)return [];
   const matching=new Set();
   const wanted=new Set(candidates.map(m=>m.id));
   await pages('/gmail/v1/users/me/messages',{q:'after:'+Math.max(0,Math.floor(oldest/1000)-1)+' in:inbox category:primary -category:promotions',includeSpamTrash:false,maxResults:500},r=>{for(const m of r.messages||[]){guard(safeId(m.id),'invalid_message_id');if(wanted.has(m.id))matching.add(m.id);}});
   return candidates.filter(m=>matching.has(m.id)).sort((a,b)=>a.rank-b.rank||b.received-a.received).map(m=>m.id);
  }
  return Object.freeze({collect,getMessage,getAttachment,filterPrimary});
 }
 function classifyMessage(m){
  guard(m&&safeId(m.id)&&Array.isArray(m.labelIds),'invalid_message');
  if(m.labelIds.some(l=>['TRASH','SPAM','DRAFT'].includes(l)))return 'exclude';
  if(m.labelIds.includes('SENT'))return 'sent_evidence';
  return 'received';
 }
 function primaryCandidate(m){return classifyMessage(m)==='received'&&m.labelIds.includes('INBOX')&&!m.labelIds.includes('CATEGORY_PROMOTIONS');}
 return Object.freeze({connect,classifyMessage,primaryCandidate});
}
const api=createGmailSource();if(typeof module==='object'&&module.exports)module.exports=api;else root.FocusGrowthGmailSource=api;
})(typeof globalThis!=='undefined'?globalThis:this);
