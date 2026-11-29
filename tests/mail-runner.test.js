'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),os=require('node:os'),path=require('node:path');
const {createRunner,args}=require('../mail-review/codex-runner');
test('UTF8 model events survive arbitrary byte boundaries without losing Chinese text',async()=>{
 const spawnImpl=()=>{const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};child.stdin.on('finish',()=>setImmediate(()=>{const event=JSON.stringify({type:'item.completed',item:{type:'agent_message',text:JSON.stringify({summary:'虚构邮件与任务'})}})+'\n';for(const byte of Buffer.from(event))child.stdout.write(Buffer.from([byte]));child.emit('close',0);}));return child;};
 const result=await createRunner({cwd:os.tmpdir(),executable:path.resolve('synthetic-codex.exe'),spawnImpl})({messages:[]});assert.equal(result.summary,'虚构邮件与任务');
});
test('runner retains readonly sandbox and disables tools without enabling paid fallback',()=>{
 const flags=args();for(const value of ['--ephemeral','read-only','shell_tool','hooks','apps','multi_agent','web_search="disabled"','forced_login_method="chatgpt"','history.persistence="none"'])assert.ok(flags.includes(value));assert.ok(!flags.includes('--ignore-rules'));assert.ok(!flags.includes('--dangerously-bypass-approvals-and-sandbox'));
});
