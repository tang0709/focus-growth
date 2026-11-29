using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using FocusGrowth;

sealed class FakeResearchCloud : IResearchCloud {
 readonly Disk disk;
 public bool Offline, LoseReceipt;
 public int Reads, Writes;
 public FakeResearchCloud(Disk store){disk=store;}
 Dictionary<string,object> Stored(){return disk.Load("fixture-cloud")??new Dictionary<string,object>{
  {"document",ResearchData.Empty()},{"receipt",null},{"before",null}
 };}
 public Snapshot Read(){
  if(Offline)throw new Fault("research_offline");
  Reads++;
  var document=J.Obj(Stored()["document"]);
  return new Snapshot{State=document,Sha=ResearchCloud.BlobSha(Encoding.UTF8.GetBytes(LocalJson.Dump(document)))};
 }
 public ResearchReceipt Write(Dictionary<string,object> document,string originalSha){
  if(Read().Sha!=originalSha)throw new Fault("research_sha_conflict");
  Writes++;
  var result=new ResearchReceipt{
   BlobSha=ResearchCloud.BlobSha(Encoding.UTF8.GetBytes(LocalJson.Dump(document))),
   CommitSha=Guid.NewGuid().ToString("N")+"12345678"
  };
  disk.Save("fixture-cloud",new{document,receipt=result.View(),before=originalSha});
  if(LoseReceipt){LoseReceipt=false;throw new Fault("research_offline");}
  return result;
 }
 public ResearchReceipt Recover(Dictionary<string,object> document,string originalSha,Snapshot latest){
  var saved=Stored();
  if(!J.Equal(document,saved["document"])||!J.Equal(originalSha,saved["before"]))return null;
  var receipt=J.Obj(saved["receipt"]);
  return new ResearchReceipt{BlobSha=J.Str(receipt["blobSha"]),CommitSha=J.Str(receipt["commitSha"])};
 }
 public void Edit(string id,string field,string value){
  var snapshot=Read();
  snapshot.State["operationId"]=Guid.NewGuid().ToString("N");
  snapshot.State["revision"]=J.Num(snapshot.State["revision"])+1;
  ResearchData.Set(ResearchData.Records(snapshot.State),id,field,value);
  Write(snapshot.State,snapshot.Sha);
 }
}

sealed class ResearchHttpFixture : HttpMessageHandler {
 public bool IsPrivate=true, Stale, WrongReceipt, Diverged;
 public int Writes;
 public string MainBlob;
 public readonly string Parent=new string('a',40), Commit=new string('b',40);
 byte[] before=Encoding.UTF8.GetBytes(LocalJson.Dump(ResearchData.Empty())), after;
 string message;
 readonly string root="/repos/"+ResearchData.Repository;
 const string Path=ResearchData.Path;
 object File(byte[] bytes){return new{type="file",path=Path,sha=ResearchCloud.BlobSha(bytes),
  encoding="base64",content=Convert.ToBase64String(bytes)};}
 protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token){
  if(request.RequestUri.Host!="api.github.com"||request.Headers.Authorization.Parameter!="SYNTHETIC-RESEARCH-CREDENTIAL")
   throw new InvalidOperationException("transport escaped");
  string path=request.RequestUri.PathAndQuery;
  object body;
  int status=200;
  if(path==root)body=new{full_name=ResearchData.Repository,@private=IsPrivate};
  else if(path==root+"/contents/"+Path&&request.Method==HttpMethod.Put){
   var sent=J.Obj(LocalJson.Parse(request.Content.ReadAsStringAsync().Result));
   if(Stale||(string)sent["sha"]!=ResearchCloud.BlobSha(before)){status=409;body=new{};}
   else {
    if((string)sent["branch"]!="main")throw new InvalidOperationException("wrong branch");
    Writes++;after=Convert.FromBase64String((string)sent["content"]);message=(string)sent["message"];
    MainBlob=ResearchCloud.BlobSha(after);
    body=new{content=new{sha=MainBlob},commit=new{sha=Commit}};
   }
  }
  else if(path==root+"/contents/"+Path+"?ref=main")body=File(after??before);
  else if(path==root+"/contents/"+Path+"?ref="+Parent)body=File(before);
  else if(path==root+"/contents/"+Path+"?ref="+Commit)body=File(after);
  else if(path==root+"/commits/"+Commit)body=new{sha=Commit,commit=new{message},
   parents=new[]{new{sha=Parent}},files=new[]{new{filename=WrongReceipt?"sync/state.json":Path,status="modified",sha=MainBlob}}};
  else if(path.StartsWith(root+"/commits?"))body=new[]{new{sha=Commit,commit=new{message}}};
  else if(path==root+"/compare/"+Commit+"...main")body=new{status=Diverged?"diverged":"identical",merge_base_commit=new{sha=Commit}};
  else throw new InvalidOperationException("unexpected private transport path");
  return Task.FromResult(new HttpResponseMessage((HttpStatusCode)status){
   Content=new StringContent(LocalJson.Dump(body),Encoding.UTF8,"application/json")
  });
 }
}

static class ResearchTests {
 const string Paper="doi:10.1234/research-fixture";
 static int checks;
 static void Check(bool condition){if(!condition)throw new Exception("assertion "+(checks+1));checks++;}
 static void Deny(Action action,string code){
  try{action();}catch(Fault fault){Check(fault.Code==code);return;}
  throw new Exception("expected "+code);
 }
 static Dictionary<string,object> View(ResearchSync sync){return J.Copy(sync.View());}
 static object Stage(ResearchSync sync,string field,string before,string value){
  return sync.Stage(J.Copy(new{changes=new[]{new{id=Paper,field,before,value}}}));
 }
 static void Engine(string root){
  var disk=new Disk(Path.Combine(root,"local"));
  var vault=new LocalVault(Path.Combine(root,"vault"));
  var remote=new FakeResearchCloud(new Disk(Path.Combine(root,"cloud")));
  var grant=new ResearchGrant(disk);
  disk.Save("continuous-authorization",new{approved=true});
  disk.Save("mail-feature-authorization",new{approved=true});
  Check(!grant.Authorized()&&grant.EnabledSince()==null);
  Deny(grant.Enable,"research_authorization_required");
  grant.Issue();
  Check(grant.Authorized()&&grant.EnabledSince()==null);
  grant.Enable();
  Check(new ResearchGrant(disk).EnabledSince()!=null);
  grant.Pause();
  Check(grant.Authorized()&&grant.EnabledSince()==null);
  grant.Revoke();
  Check(!new ResearchGrant(disk).Authorized());

  DateTime time=new DateTime(2026,11,30,22,59,0);
  string enabled="2026-11-30";
  Func<ResearchSync> reopen=()=>new ResearchSync(disk,vault,remote,()=>enabled,()=>time);
  var sync=reopen();
  Check(J.Equal(J.Copy(Stage(sync,"note",null,"SYNTHETIC private line"))["accepted"],true));
  sync.Tick();
  Check(remote.Reads==0&&J.Num(View(sync)["pending"])==1);
  sync=reopen();
  time=time.AddMinutes(1);
  sync.Tick();
  Check(remote.Writes==1&&J.Num(View(sync)["pending"])==0&&View(sync)["receipt"]!=null);
  Check(J.Equal(View(sync)["scheduledDate"],"2026-11-30"));
  int reads=remote.Reads;
  sync.Tick();
  Check(remote.Reads==reads);
  var backups=Directory.GetFiles(vault.Folder,"*.dat");
  Check(backups.Length>0&&backups.All(path=>!Encoding.UTF8.GetString(File.ReadAllBytes(path)).Contains("SYNTHETIC private line")));
  Check(!Encoding.UTF8.GetString(File.ReadAllBytes(Path.Combine(root,"local","research-state-v1.dat"))).Contains("SYNTHETIC private line"));
  Check(!J.Equal(J.Copy(Stage(sync,"note","stale note","would overwrite"))["accepted"],true));
  Deny(()=>Stage(sync,"tasks",null,"fixture"),"research_stage_fields");
  Deny(()=>sync.Stage(J.Copy(new{changes=new[]{new{id=Paper,field="note",before=(string)null,value="x",token="x"}}})),"research_unexpected_fields");
  Stage(sync,"note","SYNTHETIC private line","local edit");
  Stage(sync,"feedback",null,"感兴趣");
  remote.Edit(Paper,"note","remote edit");
  remote.Edit(Paper,"status","阅读中");
  sync.Request();sync.Tick();
  Check(J.Arr(View(sync)["conflicts"]).Count==1&&J.Num(View(sync)["pending"])==2);
  Check(ResearchData.Value(J.Obj(View(sync)["records"]),Paper,"note")=="local edit");
  Deny(()=>sync.Resolve(J.Copy(new{id=Paper,field="note",choice="local",remote="other",local="local edit"})),"research_resolution_stale");
  sync.Resolve(J.Copy(new{id=Paper,field="note",choice="local",remote="remote edit",local="local edit"}));
  sync.Tick();
  var row=J.Obj(ResearchData.Records(remote.Read().State)[Paper]);
  Check(J.Equal(row["note"],"local edit")&&J.Equal(row["feedback"],"感兴趣")&&J.Equal(row["status"],"阅读中"));

  Stage(sync,"note","local edit","ambiguous write");
  remote.LoseReceipt=true;
  sync.Request();sync.Tick();
  Check(View(sync)["error"]!=null&&J.Num(View(sync)["pending"])==1);
  Stage(sync,"note","ambiguous write","newer queued note");
  int previousWrites=remote.Writes;
  sync=reopen();
  sync.Tick();
  Check(remote.Writes==previousWrites+1&&J.Num(View(sync)["pending"])==0);
  Check(ResearchData.Value(ResearchData.Records(remote.Read().State),Paper,"note")=="newer queued note");

  time=time.AddHours(2);
  remote.Offline=true;
  Stage(sync,"feedback","感兴趣","值得精读");
  sync.Request();sync.Tick();
  Check(J.Str(View(sync)["error"])=="research_offline"&&J.Num(View(sync)["pending"])==1);
  enabled=null;
  sync=reopen();
  sync.Tick();
  Deny(sync.Request,"research_sync_disabled");
  Check(J.Num(View(sync)["pending"])==1);
  enabled="2026-11-30";remote.Offline=false;sync.Tick();
  Check(ResearchData.Value(ResearchData.Records(remote.Read().State),Paper,"feedback")=="值得精读");
  time=time.AddDays(2).AddHours(7);
  sync.Tick();
  Check(J.Equal(View(sync)["scheduledDate"],"2026-12-02"));
 }
 static void Transport(){
  var handler=new ResearchHttpFixture();
  bool allowed=false;
  using(var cloud=new ResearchCloud(()=>allowed,handler,()=>"SYNTHETIC-RESEARCH-CREDENTIAL")){
   Deny(()=>cloud.Read(),"research_authorization_required");
   allowed=true;handler.IsPrivate=false;
   Deny(()=>cloud.Read(),"research_repository_identity_or_privacy");
   handler.IsPrivate=true;
   Snapshot previous=cloud.Read();
   var document=J.Copy(previous.State);
   document["revision"]=1;document["operationId"]=Guid.NewGuid().ToString("N");
   ResearchData.Set(ResearchData.Records(document),Paper,"note","SYNTHETIC transport");
   handler.Stale=true;
   Deny(()=>cloud.Write(document,previous.Sha),"research_sha_conflict");
   Check(handler.Writes==0);
   handler.Stale=false;
   var receipt=cloud.Write(document,previous.Sha);
   Check(receipt.BlobSha==handler.MainBlob&&receipt.CommitSha==handler.Commit&&handler.Writes==1);
   Check(cloud.Recover(document,previous.Sha,cloud.Read()).CommitSha==receipt.CommitSha);
   handler.WrongReceipt=true;
   Deny(()=>cloud.Recover(document,previous.Sha,cloud.Read()),"research_receipt_file");
   handler.WrongReceipt=false;handler.Diverged=true;
   Deny(()=>cloud.Recover(document,previous.Sha,cloud.Read()),"research_receipt_branch");
   Check(handler.Writes==1);
  }
 }
 static int Main(string[] args){
  try{Engine(args[0]);Transport();Console.WriteLine("PASS "+checks+" native research transaction, transport and DPAPI assertions");return 0;}
  catch(Exception e){Console.WriteLine(e);return 1;}
 }
}
