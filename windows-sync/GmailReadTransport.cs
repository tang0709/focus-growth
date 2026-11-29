using System;using System.IO;using System.Text;using System.Linq;using System.Collections.Generic;using System.Net.Http;using System.Net.Http.Headers;using System.Text.RegularExpressions;
namespace FocusGrowth {
// Private process pipes only. This transport is never exposed over the browser bridge.
public static class GmailReadTransport {
 public static string Url(Dictionary<string,object> request){
  Schema.Require(request.Count==2&&request.ContainsKey("path")&&request.ContainsKey("params"),"gmail_request_shape");string path=J.Str(request["path"]);Schema.Require(path!=null&&Regex.IsMatch(path,@"^/gmail/v1/users/me/(?:profile|history|messages|messages/[A-Za-z0-9_-]{1,150}(?:/attachments/[A-Za-z0-9_-]{1,4096})?|threads/[A-Za-z0-9_-]{1,150})$"),"gmail_path_rejected");
  var p=J.Obj(request["params"]);Schema.Require(p.Count<=6,"gmail_query_limit");var parts=new List<string>();foreach(var pair in p){string value=pair.Value is bool?((bool)pair.Value?"true":"false"):Convert.ToString(pair.Value,System.Globalization.CultureInfo.InvariantCulture);bool ok=false;
   if(pair.Key=="q")ok=path.EndsWith("/messages")&&Regex.IsMatch(value,@"^after:[0-9]{1,15}(?: in:inbox category:primary -category:promotions)?$");
   if(pair.Key=="maxResults")ok=Regex.IsMatch(value,@"^[0-9]{1,3}$")&&Int32.Parse(value)>=1&&Int32.Parse(value)<=500;
   if(pair.Key=="startHistoryId")ok=path.EndsWith("/history")&&Regex.IsMatch(value,@"^[0-9]{1,40}$");
   if(pair.Key=="historyTypes")ok=path.EndsWith("/history")&&value=="messageAdded";
   if(pair.Key=="includeSpamTrash")ok=path.EndsWith("/messages")&&value=="false";
   if(pair.Key=="format")ok=!path.EndsWith("/messages")&&new[]{"metadata","full","minimal"}.Contains(value);
   if(pair.Key=="pageToken")ok=Regex.IsMatch(value,@"^[A-Za-z0-9_+=/.-]{1,4096}$");
   Schema.Require(ok,"gmail_query_rejected");parts.Add(Uri.EscapeDataString(pair.Key)+"="+Uri.EscapeDataString(value));
  }return "https://gmail.googleapis.com"+path+(parts.Count==0?"":"?"+String.Join("&",parts));
 }
 public static void Pipe(string vaultFolder,Func<bool> consent){
  string token=null;DateTime valid=DateTime.MinValue;using(var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false})){client.Timeout=TimeSpan.FromSeconds(40);string line;while((line=Console.ReadLine())!=null){try{Schema.Require(line.Length<=16384,"gmail_request_limit");Schema.Require(consent(),"mail_live_access_not_approved");string url=Url(J.Obj(J.Parse(line)));if(token==null||DateTime.UtcNow>=valid){var result=GmailOAuth.RefreshTokens(vaultFolder);token=(string)result["access_token"];valid=DateTime.UtcNow.AddMinutes(45);}Schema.Require(consent(),"mail_live_access_not_approved");client.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",token);
   using(var response=client.GetAsync(url,HttpCompletionOption.ResponseHeadersRead).GetAwaiter().GetResult()){
    if((int)response.StatusCode!=200){Console.WriteLine(J.Dump(new{ok=false,status=(int)response.StatusCode,error="gmail_read_failed"}));if((int)response.StatusCode==401||((int)response.StatusCode==403)){token=null;return;}continue;}
    using(var stream=response.Content.ReadAsStreamAsync().GetAwaiter().GetResult())using(var memory=new MemoryStream()){byte[] bytes=new byte[8192];int n;while((n=stream.Read(bytes,0,bytes.Length))>0){Schema.Require(memory.Length+n<=4194304,"gmail_response_limit");memory.Write(bytes,0,n);}Schema.Require(consent(),"mail_live_access_not_approved");var data=J.Parse(Encoding.UTF8.GetString(memory.ToArray()));Console.WriteLine(J.Dump(new{ok=true,data=data}));}
   }
  }catch(Fault f){Console.WriteLine(J.Dump(new{ok=false,error=f.Code}));return;}catch{Console.WriteLine(J.Dump(new{ok=false,error="gmail_transport_unavailable"}));return;}}}token=null;
 }
}
}
