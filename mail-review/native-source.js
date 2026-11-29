'use strict';
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline');const gmail=require('./gmail-source');
function connect(executable){
 const child=spawn(executable,['--gmail-stdio'],{shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});const lines=createInterface({input:child.stdout});let active=null,dead=false;
 child.stderr.on('data',()=>{});function fail(){dead=true;if(active){active.reject(Error('gmail_native_pipe_failed'));active=null;}}
 child.on('error',fail);child.on('exit',fail);lines.on('line',line=>{if(!active||line.length>6*1024*1024)return fail();const job=active;active=null;try{const r=JSON.parse(line);if(!r.ok)throw Object.assign(Error(r.error||'gmail_read_failed'),{status:r.status});job.resolve(r.data);}catch(e){job.reject(e);}});
 function get(path,params){return new Promise((resolve,reject)=>{if(dead||active)return reject(Error('gmail_native_busy_or_closed'));const timer=setTimeout(()=>{fail();child.kill();},60000);active={resolve:x=>{clearTimeout(timer);resolve(x);},reject:e=>{clearTimeout(timer);reject(e);}};child.stdin.write(JSON.stringify({path,params})+'\n',e=>{if(e)fail();});});}
 const source=gmail.connect(get);return {...source,getThread:id=>get('/gmail/v1/users/me/threads/'+id,{format:'minimal'}),close:()=>{child.stdin.end();child.kill();}};
}
module.exports={connect};
