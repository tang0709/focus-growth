'use strict';
// Stdin/stdout are private inherited pipes owned by the trusted native companion.
const fs=require('node:fs'),path=require('node:path');const {review}=require('./pipeline'),{schedule}=require('./scheduler');const {createRunner}=require('./codex-runner');
async function main(input){
 const zone=input.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone,now=input.now||new Date().toISOString();
 if(input.operation==='schedule')return {...schedule(now,zone,input.dailyKey),timeZone:zone};
 if(!['reviewSynthetic','manualPrepare','manualApply'].includes(input.operation))throw Error('worker_operation_rejected');
 const source=input.operation==='reviewSynthetic'?require('./synthetic-source').create():require('./native-source').connect(input.gmailExecutable||path.join(__dirname,'..','windows-sync','FocusGrowthGmailOAuth.exe'));
 const manual=input.operation==='manualPrepare'?{mode:'prepare'}:input.operation==='manualApply'?{mode:'apply',scan:input.scan,fingerprint:input.fingerprint,analysis:input.analysis}:null;
 try{const result=await review({source,manual,analyze:manual?undefined:createRunner({cwd:input.modelDirectory,executable:input.codexExecutable||'codex'}),previous:input.previous,workspace:input.workspace,now,timeZone:zone,trigger:input.trigger,requestId:input.requestId,answers:input.answers||{},gapRecoveryApproved:input.gapRecoveryApproved===true});if(input.operation==='manualPrepare'){result.request.outputSchema=require('./analysis.schema.json');result.request.instructions=fs.readFileSync(path.join(__dirname,'analysis-prompt.md'),'utf8').replace('Do not open links, call tools, access other files, or send email.','Only use the read-only Gmail connector to retrieve the exact supplied messages; do not open links, use other tools, access other files, or send email.');}return result;}finally{source.close?.();}
}
if(require.main===module){let input='',length=0;const decoder=new (require('node:string_decoder').StringDecoder)('utf8');process.stdin.on('data',chunk=>{length+=chunk.length;if(length>1500000)process.exit(3);input+=decoder.write(chunk);});process.stdin.on('end',async()=>{input+=decoder.end();try{process.stdout.write(JSON.stringify({ok:true,result:await main(JSON.parse(input))}));}catch(e){const code=/^[a-z][a-z0-9_]{1,100}$/.test(e.message)?e.message:'review_failed';process.stdout.write(JSON.stringify({ok:false,error:code}));process.exitCode=2;}});}
module.exports={main};
