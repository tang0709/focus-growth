'use strict';
// A wake-up timer checks due work, not the mailbox. Only the daily run/explicit retry scans mail.
const {requireThat:guard}=require('./validation');
const formatters=new Map();
function parts(ms,zone){if(!formatters.has(zone))formatters.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));const p=Object.fromEntries(formatters.get(zone).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return {date:`${p.year}-${p.month}-${p.day}`,minute:+p.hour*60+ +p.minute};}
function atEight(date,zone){const approx=Date.parse(date+'T08:00:00Z'),hits=[];for(let t=approx-15*3600000;t<=approx+15*3600000;t+=60000){const p=parts(t,zone);if(p.date===date&&p.minute===480)hits.push(t);}guard(hits.length===1,'schedule_ambiguous_or_missing_0800');return hits[0];}
function schedule(now,zone,lastDailyKey=null){guard(Number.isFinite(Date.parse(now)),'schedule_invalid_now');new Intl.DateTimeFormat('en',{timeZone:zone});const ms=Date.parse(now),p=parts(ms,zone),today=atEight(p.date,zone),key=zone+'|'+p.date;
 const due=ms>=today&&lastDailyKey!==key;
 const date=new Date(Date.parse(p.date+'T12:00:00Z')+86400000).toISOString().slice(0,10);
 return {due,dailyKey:key,nextRun:new Date(ms<today?today:atEight(date,zone)).toISOString()};
}
function retryAt(now,attempt){return new Date(Date.parse(now)+Math.min(3600000,60000*2**Math.min(attempt,6))).toISOString();}
module.exports={schedule,retryAt,atEight};
