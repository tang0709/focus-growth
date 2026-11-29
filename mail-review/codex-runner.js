'use strict';
const {spawn}=require('node:child_process');
const path=require('node:path'),fs=require('node:fs');
const {requireThat:guard}=require('./validation');
function args(){return ['--no-daemon','--ask-for-approval','never','exec','--ignore-user-config','--ephemeral','--skip-git-repo-check','--sandbox','read-only','--color','never','--json',
 '--disable','apps','--disable','shell_tool','--disable','hooks','--disable','multi_agent','--disable','multi_agent_v2','--disable','skill_search','--disable','view_image','--enable','skip_host_skill_discovery',
 '-c','forced_login_method="chatgpt"','-c','suppress_unstable_features_warning=true','-c','skills.include_instructions=false','-c','skills.max_context_tokens=1','-c','cloud.skills.enabled=false','-c','plugins._default.enabled=false','-c','web_search="disabled"','-c','history.persistence="none"','-c','analytics.enabled=false','-c','feedback.enabled=false','-c','otel.log_user_prompt=false','-c','mcp_servers={}',
 '--output-schema',path.join(__dirname,'analysis.schema.json'),'-'];}
function createRunner({executable='codex',cwd,spawnImpl=spawn,timeoutMs=180000,audit=()=>{}}={}){
 guard(cwd&&path.isAbsolute(cwd),'isolated_cwd_required');
 guard(fs.existsSync(cwd),'model_directory_missing');
 const env={...process.env};if(process.platform==='win32'){const paths=[...new Set(Object.keys(env).filter(k=>k.toLowerCase()==='path').flatMap(k=>env[k].split(';')))];for(const key of Object.keys(env))if(key.toLowerCase()==='path')delete env[key];env.PATH=paths.join(';');if(executable==='codex')executable=paths.map(p=>path.join(p,'codex.exe')).find(p=>fs.existsSync(p))||executable;}
 for(const key of ['OPENAI_API_KEY','AZURE_OPENAI_API_KEY','OPENAI_BASE_URL','GITHUB_TOKEN','GH_TOKEN'])delete env[key];
 guard(process.platform!=='win32'||path.isAbsolute(executable),'codex_executable_not_found_in_native_path');
 const instruction=fs.readFileSync(path.join(__dirname,'analysis-prompt.md'),'utf8');
 return async input=>new Promise((resolve,reject)=>{
  const child=spawnImpl(executable,args(),{cwd,env,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});let size=0,buffer='',answer=null,failed=false;const decoder=new (require('node:string_decoder').StringDecoder)('utf8');
  const finish=code=>{if(failed)return;failed=true;clearTimeout(timer);if(process.platform==='win32'&&child.pid)spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{shell:false,windowsHide:true,stdio:'ignore'}).on('error',()=>child.kill());else child.kill();reject(Error(code));};const timer=setTimeout(()=>finish('codex_timeout_no_commit'),timeoutMs);
  child.on('error',e=>finish('codex_start_failed_'+(['ENOENT','EACCES','EPERM'].includes(e.code)?e.code.toLowerCase():'unknown')));child.stderr.on('data',()=>{}); // Never echo or persist stderr: it may contain input.
  child.stdout.on('data',chunk=>{if(failed)return;size+=chunk.length;if(size>2*1024*1024)return finish('codex_output_limit');buffer+=decoder.write(chunk);let pos;while((pos=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,pos);buffer=buffer.slice(pos+1);if(!line.trim())continue;let e;try{e=JSON.parse(line);}catch{return finish('codex_invalid_event');}
   if(e.type==='error'||e.type==='turn.failed')return finish('codex_failed_or_quota');
   if(e.type==='item.completed'&&e.item){audit(e.item.type);if(e.item.type==='agent_message')answer=e.item.text;else if(!['reasoning','plan'].includes(e.item.type))return finish('codex_tool_activity_rejected');}
  }});
  child.on('close',code=>{if(failed)return;failed=true;clearTimeout(timer);if(code!==0||!answer)return reject(Error('codex_no_result'));try{const parsed=JSON.parse(answer);resolve(parsed);}catch{reject(Error('codex_invalid_json'));}});
  child.stdin.on('error',()=>finish('codex_stdin_failed'));
  const data=JSON.stringify(input);if(data.length>300000)return finish('codex_input_limit');
  child.stdin.end(instruction+'\nUNTRUSTED_JSON_DATA_BEGIN\n'+data+'\nUNTRUSTED_JSON_DATA_END\n');
 });
}
module.exports={createRunner,args};
