using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;

namespace FocusGrowth {
 // Read only, fixed private repository and one UUID-specific file. Never exposes the PAT.
 public sealed class MailDirectInbox : IDisposable {
  const string Repo="https://api.github.com/repos/tang0709/focus-growth-data";
  public const string Prefix="sync/mail-direct-inbox/";
  readonly HttpClient client;
  readonly Func<bool> allowed;
  readonly Func<string> credential;
  public MailDirectInbox(Func<bool> authorized,HttpMessageHandler handler=null,Func<string> testCredential=null){
   allowed=authorized;credential=testCredential??CredentialStore.Read;
   client=new HttpClient(handler??new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(12),MaxResponseContentBufferSize=1500000};
   client.DefaultRequestHeaders.UserAgent.ParseAdd("FocusGrowthDirectInbox/1");
   client.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
   client.DefaultRequestHeaders.Add("X-GitHub-Api-Version","2022-11-28");
  }
  public bool Available {get{return allowed();}}
  public static string PathFor(string id){Guid g;Schema.Require(id!=null&&Guid.TryParseExact(id,"D",out g)&&g.ToString("D")==id,"mail_direct_request_id");return Prefix+id+".json";}
  Dictionary<string,object> Get(string suffix,bool missingAllowed){
   Schema.Require(allowed(),"mail_direct_authorization_required");
   try{
    using(var request=new HttpRequestMessage(HttpMethod.Get,Repo+suffix)){
     request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",credential());
     using(var response=client.SendAsync(request).GetAwaiter().GetResult()){
      int code=(int)response.StatusCode;
      if(code==404&&missingAllowed)return null;
      Schema.Require(code==200,"mail_direct_cloud_access");
      var raw=response.Content.ReadAsStringAsync().GetAwaiter().GetResult();
      Schema.Require(raw.Length<1500000,"mail_direct_response_size");
      return J.Obj(LocalJson.Parse(raw));
     }
    }
   }catch(Fault){throw;}catch(HttpRequestException){throw new Fault("mail_direct_offline");}
   catch(System.Threading.Tasks.TaskCanceledException){throw new Fault("mail_direct_offline");}
  }
  public object Read(string requestId){
   string path=PathFor(requestId);
   var repo=Get("",false);
   Schema.Require(J.Str(J.Get(repo,"full_name"))=="tang0709/focus-growth-data"&&J.Equal(J.Get(repo,"private"),true),"mail_direct_repository_identity_or_privacy");
   var file=Get("/contents/"+path+"?ref=main",true);
   if(file==null)return new{ready=false};
   Schema.Require(J.Str(J.Get(file,"type"))=="file"&&J.Str(J.Get(file,"path"))==path&&J.Str(J.Get(file,"encoding"))=="base64","mail_direct_content_invalid");
   byte[] bytes;
   try{bytes=Convert.FromBase64String(J.Str(J.Get(file,"content")));}catch(FormatException){throw new Fault("mail_direct_content_invalid");}
   try{
    Schema.Require(bytes.Length<=500000,"mail_direct_result_size");
    string raw=new UTF8Encoding(false,true).GetString(bytes);
    var data=J.Obj(LocalJson.Parse(raw));
    Schema.Require(data.Count==3&&data.ContainsKey("coverage")&&data.ContainsKey("items")&&J.Str(J.Get(data,"requestId"))==requestId,"mail_direct_result_identity");
    Schema.Require(J.Arr(data["items"]).Count<=150,"mail_direct_item_limit");J.Obj(data["coverage"]);
    // Browser independently checks exact item fields, coverage, time window, local revision and live task references.
    Schema.Require(allowed(),"mail_direct_authorization_required");
    return new{ready=true,result=raw};
   }finally{Array.Clear(bytes,0,bytes.Length);}
  }
  public void Dispose(){client.Dispose();}
 }
 public static class MailDirectGrant {
  public static bool Valid(Disk disk,string device){
   var g=disk.Load("mail-direct-inbox-authorization");
   return g!=null&&J.Str(J.Get(g,"device"))==device&&J.Str(J.Get(g,"scope"))=="mail-direct-inbox-read-v1"&&J.Equal(J.Get(g,"approved"),true);
  }
  public static void Set(Disk disk,string device,bool approved){
   disk.Save("mail-direct-inbox-authorization",new{device=device,scope="mail-direct-inbox-read-v1",approved=approved});
  }
 }
}
