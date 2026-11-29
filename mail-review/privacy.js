'use strict';
// Conservative local-only screening before any content reaches the model or cloud summary.
function screening(subject,sender,headers=[],body='',allowSchool=false){
 const envelope=[subject,sender,...headers.map(h=>h.value||'')].join('\n');
 if(!allowSchool&&/(?:[a-z0-9-]+\.)?rmit\.edu\.au\b/i.test(envelope+'\n'+body))return 'school';
 if(/-----BEGIN [A-Z ]*PRIVATE KEY-----|GOCSPX-|\bAIza[A-Za-z0-9_-]{20,}|\b(?:one[- ]time password|verification code|password reset|passport number|bank account|medical record|strictly confidential)\b|验证码|动态口令|护照号码|银行账号|病历|保密材料/i.test(envelope+'\n'+body))return 'sensitive';
 return null;
}
module.exports={screening};
