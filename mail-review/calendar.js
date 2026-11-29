'use strict';
const {createHash}=require('node:crypto');
const {requireThat:guard}=require('./validation');
const zones={'AUS Eastern Standard Time':'Australia/Sydney','China Standard Time':'Asia/Shanghai','GMT Standard Time':'Europe/London','Eastern Standard Time':'America/New_York'};
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,40);
function dateTime(value,zone){
 guard(/^\d{8}T\d{6}Z?$/.test(value),'calendar_datetime_review');
 const iso=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8)+'T'+value.slice(9,11)+':'+value.slice(11,13)+':'+value.slice(13,15)+'Z',base=Date.parse(iso);
 guard(Number.isFinite(base)&&new Date(base).toISOString().slice(0,19)===iso.slice(0,19),'calendar_invalid_date');
 if(value.endsWith('Z'))return new Date(base).toISOString();
 guard(zone,'calendar_floating_time_review');zone=zones[zone]||zone;
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}),matches=[];
 const desired=value.replace('T','');
 for(let t=base-15*3600000;t<=base+15*3600000;t+=60000){const p=Object.fromEntries(fmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));if(p.year+p.month+p.day+p.hour+p.minute+p.second===desired)matches.push(t);}
 guard(matches.length===1,'calendar_dst_ambiguous_or_missing');return new Date(matches[0]).toISOString();
}
function parseCalendar(text){
 guard(typeof text==='string'&&Buffer.byteLength(text)<=65536,'calendar_size_limit');const lines=text.replace(/\r?\n[ \t]/g,'').split(/\r?\n/);guard(lines.filter(l=>l==='BEGIN:VEVENT').length===1&&lines.includes('END:VEVENT'),'calendar_multiple_events_review');
 const eventLines=lines.slice(lines.indexOf('BEGIN:VEVENT')+1,lines.indexOf('END:VEVENT')),fields=new Map();
 for(const line of eventLines){const pos=line.indexOf(':');if(pos<0)continue;const [key,...params]=line.slice(0,pos).split(';');guard(!fields.has(key),'calendar_duplicate_property_review');fields.set(key,{value:line.slice(pos+1),params});}
 guard(!['RRULE','RDATE','EXDATE','RECURRENCE-ID'].some(k=>fields.has(k)),'calendar_recurrence_review');
 const uid=fields.get('UID')?.value;guard(uid&&uid.length<=500,'calendar_uid_missing');const status=fields.get('STATUS')?.value,method=lines.find(l=>l.startsWith('METHOD:'))?.slice(7),cancel=method==='CANCEL'||status==='CANCELLED';
 const start=fields.get('DTSTART'),end=fields.get('DTEND');guard(start&&end,'calendar_time_missing_review');const zoneOf=f=>f.params.find(x=>x.startsWith('TZID='))?.slice(5).replace(/^"|"$/g,'');const zone=zoneOf(start)||'Etc/UTC';const startUtc=dateTime(start.value,zoneOf(start)),endUtc=dateTime(end.value,zoneOf(end));
 guard(Date.parse(endUtc)>Date.parse(startUtc),'calendar_end_before_start');const sequence=+(fields.get('SEQUENCE')?.value||0);guard(Number.isSafeInteger(sequence)&&sequence>=0,'calendar_sequence_invalid');
 return {event:{id:hash(uid),startUtc,endUtc,timeZone:zones[zone]||zone,status:cancel?'cancelled':status==='TENTATIVE'?'tentative':'confirmed',autoSchedule:false},sequence};
}
module.exports={parseCalendar,dateTime,hash};
