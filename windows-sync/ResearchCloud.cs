using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;

namespace FocusGrowth {
public sealed class ResearchCloud : IResearchCloud, IDisposable {
 const string Api="https://api.github.com/repos/"+ResearchData.Repository;
 const string Contents="/contents/"+ResearchData.Path;
 const string CommitPrefix="Synchronize private research reading data ";
 readonly HttpClient client;
 readonly Func<bool> allowed;
 readonly Func<string> credential;
 public ResearchCloud(Func<bool> authorization,HttpMessageHandler handler=null,Func<string> testCredential=null){
  allowed=authorization;credential=testCredential??CredentialStore.ReadResearch;
  client=new HttpClient(handler??new HttpClientHandler{AllowAutoRedirect=false}){
   Timeout=TimeSpan.FromSeconds(12),MaxResponseContentBufferSize=4000000
  };
  client.DefaultRequestHeaders.UserAgent.ParseAdd("FocusGrowthResearch/1");
  client.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
  client.DefaultRequestHeaders.Add("X-GitHub-Api-Version","2022-11-28");
 }
 object Send(string method,string path,object body=null){
  Schema.Require(allowed(),"research_authorization_required");
  try{
   using(var request=new HttpRequestMessage(new HttpMethod(method),Api+path)){
    request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",credential());
    if(body!=null)request.Content=new StringContent(LocalJson.Dump(body),Encoding.UTF8,"application/json");
    using(var response=client.SendAsync(request,HttpCompletionOption.ResponseContentRead).GetAwaiter().GetResult()){
     int status=(int)response.StatusCode;
     if(method=="PUT"&&(status==409||status==422))throw new Fault("research_sha_conflict");
     if(status==404)throw new Fault("research_private_target_unavailable");
     if(status==401||status==403||status==429)throw new Fault("research_cloud_access");
     Schema.Require(status==200,"research_cloud_response");
     var data=response.Content.ReadAsStringAsync().GetAwaiter().GetResult();
     Schema.Require(data.Length<4000000,"research_cloud_response_size");
     return LocalJson.Parse(data);
    }
   }
  }catch(Fault){throw;}catch(HttpRequestException){throw new Fault("research_offline");}
  catch(System.Threading.Tasks.TaskCanceledException){throw new Fault("research_offline");}
 }
 void VerifyTarget(){
  var repo=J.Obj(Send("GET",""));
  Schema.Require(J.Str(J.Get(repo,"full_name"))==ResearchData.Repository&&J.Equal(J.Get(repo,"private"),true),
    "research_repository_identity_or_privacy");
 }
 public static string BlobSha(byte[] bytes){
  byte[] header=Encoding.ASCII.GetBytes("blob "+bytes.Length.ToString(System.Globalization.CultureInfo.InvariantCulture)+"\0");
  using(var sha=SHA1.Create()){
   sha.TransformBlock(header,0,header.Length,header,0);
   sha.TransformFinalBlock(bytes,0,bytes.Length);
   return BitConverter.ToString(sha.Hash).Replace("-","").ToLowerInvariant();
  }
 }
 Snapshot ReadAt(string reference){
  Schema.Require(reference=="main"||ResearchData.Sha(reference),"research_cloud_ref");
  var file=J.Obj(Send("GET",Contents+"?ref="+reference));
  string sha=J.Str(J.Get(file,"sha"));
  Schema.Require(J.Str(J.Get(file,"type"))=="file"&&J.Str(J.Get(file,"path"))==ResearchData.Path&&
    J.Str(J.Get(file,"encoding"))=="base64"&&ResearchData.Sha(sha),"research_cloud_file");
  byte[] bytes=Convert.FromBase64String(J.Str(file["content"]));
  try{
   Schema.Require(bytes.Length<=ResearchData.MaxDocumentBytes&&BlobSha(bytes)==sha,"research_cloud_blob_mismatch");
   var document=J.Obj(LocalJson.Parse(new UTF8Encoding(false,true).GetString(bytes)));
   ResearchData.Validate(document);
   return new Snapshot{State=document,Sha=sha};
  }finally{Array.Clear(bytes,0,bytes.Length);}
 }
 public Snapshot Read(){VerifyTarget();return ReadAt("main");}
 ResearchReceipt VerifyReceipt(Dictionary<string,object> document,string baseSha,string commitSha,string expectedBlob){
  Schema.Require(ResearchData.Sha(commitSha)&&ResearchData.Sha(expectedBlob),"research_receipt_sha");
  var commit=J.Obj(Send("GET","/commits/"+commitSha));
  var parents=J.Arr(commit["parents"]);
  var files=J.Arr(commit["files"]);
  Schema.Require(J.Str(commit["sha"])==commitSha&&parents.Count==1&&files.Count==1&&
    J.Str(J.Get(J.Obj(commit["commit"]),"message"))==CommitPrefix+J.Str(document["operationId"]),"research_receipt_commit");
  var file=J.Obj(files[0]);
  Schema.Require(J.Str(file["filename"])==ResearchData.Path&&J.Str(file["status"])=="modified"&&
    J.Str(file["sha"])==expectedBlob,"research_receipt_file");
  string parent=J.Str(J.Obj(parents[0])["sha"]);
  Schema.Require(ResearchData.Sha(parent)&&ReadAt(parent).Sha==baseSha,"research_receipt_parent");
  var readback=ReadAt(commitSha);
  byte[] expected=Encoding.UTF8.GetBytes(LocalJson.Dump(document));
  try{
   Schema.Require(readback.Sha==expectedBlob&&readback.Sha==BlobSha(expected)&&J.Equal(readback.State,document),
    "research_receipt_readback");
  }finally{Array.Clear(expected,0,expected.Length);}
  var compare=J.Obj(Send("GET","/compare/"+commitSha+"...main"));
  Schema.Require(new[]{"identical","ahead"}.Contains(J.Str(compare["status"]))&&
    J.Str(J.Obj(compare["merge_base_commit"])["sha"])==commitSha,"research_receipt_branch");
  return new ResearchReceipt{BlobSha=expectedBlob,CommitSha=commitSha};
 }
 public ResearchReceipt Write(Dictionary<string,object> document,string originalSha){
  Schema.Require(ResearchData.Sha(originalSha),"research_sha_required");
  ResearchData.Validate(document);
  VerifyTarget();
  byte[] bytes=Encoding.UTF8.GetBytes(LocalJson.Dump(document));
  try{
   var result=J.Obj(Send("PUT",Contents,new{
    branch="main",sha=originalSha,message=CommitPrefix+J.Str(document["operationId"]),content=Convert.ToBase64String(bytes)
   }));
   string blob=J.Str(J.Obj(result["content"])["sha"]);
   Schema.Require(BlobSha(bytes)==blob,"research_receipt_blob");
   return VerifyReceipt(document,originalSha,J.Str(J.Obj(result["commit"])["sha"]),blob);
  }finally{Array.Clear(bytes,0,bytes.Length);}
 }
 public ResearchReceipt Recover(Dictionary<string,object> document,string originalSha,Snapshot latest){
  VerifyTarget();
  int age=J.Num(latest.State["revision"])-J.Num(document["revision"]);
  if(age<0)return null;
  // A bounded history scan is safe only when the revision gap fits the window.
  Schema.Require(age<30,"research_receipt_history_limit");
  var commits=J.Arr(Send("GET","/commits?sha=main&per_page=30&path="+Uri.EscapeDataString(ResearchData.Path)));
  string message=CommitPrefix+J.Str(document["operationId"]);
  var matches=commits.Select(J.Obj).Where(commit=>J.Str(J.Get(J.Obj(commit["commit"]),"message"))==message).ToList();
  Schema.Require(matches.Count<=1,"research_receipt_duplicate");
  if(matches.Count==0){
   Schema.Require(J.Str(latest.State["operationId"])!=J.Str(document["operationId"]),"research_receipt_not_visible");
   return null;
  }
  byte[] bytes=Encoding.UTF8.GetBytes(LocalJson.Dump(document));
  try{return VerifyReceipt(document,originalSha,J.Str(matches[0]["sha"]),BlobSha(bytes));}
  finally{Array.Clear(bytes,0,bytes.Length);}
 }
 public void Dispose(){client.Dispose();}
}
}
