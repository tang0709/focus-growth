using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace FocusGrowth {
public static class ResearchData {
 public const string Repository="tang0709/focus-growth-data", Path="sync/research-v1.json";
 public static readonly string[] Fields={"note","status","feedback"};
 public const int MaxDocumentBytes=220000;
 static readonly string[] Statuses={"未阅读","已浏览摘要","阅读中","已完成"};
 static readonly string[] Feedback={"","感兴趣","不感兴趣","值得精读"};
 public static string Date(DateTime time){return time.ToString("yyyy-MM-dd",CultureInfo.InvariantCulture);}
 public static bool Sha(string sha){return sha!=null&&Regex.IsMatch(sha,@"\A[0-9a-f]{40}\z");}
 public static bool Operation(string value){return value!=null&&Regex.IsMatch(value,@"\A[0-9a-f]{32}\z");}
 public static bool PaperId(string id){
  if(String.IsNullOrEmpty(id)||id.Length>2048||id.Any(Char.IsControl))return false;
  if(id.StartsWith("doi:",StringComparison.Ordinal))return Regex.IsMatch(id,@"\Adoi:10\.\d{4,9}/\S+\z")&&id==id.ToLowerInvariant();
  Uri url;
  return id.StartsWith("url:",StringComparison.Ordinal)&&Uri.TryCreate(id.Substring(4),UriKind.Absolute,out url)&&
    (url.Scheme=="https"||url.Scheme=="http")&&url.UserInfo==""&&url.Fragment==""&&url.Query=="";
 }
 public static void Exact(Dictionary<string,object> value,params string[] allowed){
  Schema.Require(value.Count==allowed.Length&&value.Keys.All(allowed.Contains),"research_unexpected_fields");
 }
 public static bool Field(string field,object value){
  var text=value as string;
  if(text==null)return false;
  if(field=="note")return text.Length<=20000&&!text.Any(c=>Char.IsControl(c)&&c!='\r'&&c!='\n'&&c!='\t');
  if(field=="status")return Statuses.Contains(text);
  return field=="feedback"&&Feedback.Contains(text);
 }
 public static Dictionary<string,object> Empty(){return J.Obj(J.Parse("{\"schemaVersion\":1,\"revision\":0,\"operationId\":null,\"records\":{}}"));}
 public static Dictionary<string,object> Records(Dictionary<string,object> document){return J.Obj(document["records"]);}
 public static string Value(Dictionary<string,object> records,string id,string field){
  object row=J.Get(records,id);
  return row==null?null:J.Str(J.Get(J.Obj(row),field));
 }
 public static void Set(Dictionary<string,object> records,string id,string field,string value){
  if(!records.ContainsKey(id))records[id]=new Dictionary<string,object>();
  J.Obj(records[id])[field]=value;
 }
 public static void Validate(Dictionary<string,object> document){
  Exact(document,"schemaVersion","revision","operationId","records");
  int revision=J.Num(document["revision"]);
  Schema.Require(J.Num(document["schemaVersion"])==1&&revision>=0&&revision<Int32.MaxValue&&
    (revision==0?document["operationId"]==null:Operation(J.Str(document["operationId"]))),"research_document_version");
  var records=Records(document);
  Schema.Require(records.Count<=4000,"research_document_capacity");
  foreach(var item in records){
   var row=J.Obj(item.Value);
   Schema.Require(PaperId(item.Key)&&row.Count>0&&row.All(p=>Field(p.Key,p.Value)),"research_private_record");
  }
  Schema.Require(Encoding.UTF8.GetByteCount(LocalJson.Dump(document))<=MaxDocumentBytes,"research_document_capacity");
 }
}

public sealed class ResearchReceipt {
 public string BlobSha,CommitSha;
 public object View(){return new{blobSha=BlobSha,commitSha=CommitSha};}
}
public interface IResearchCloud {
 Snapshot Read();
 ResearchReceipt Write(Dictionary<string,object> document,string originalSha);
 ResearchReceipt Recover(Dictionary<string,object> document,string originalSha,Snapshot latest);
}

public sealed class ResearchSync {
 readonly Disk disk;
 readonly LocalVault vault;
 readonly IResearchCloud cloud;
 readonly Func<DateTime> now;
 readonly Func<string> enabledSince;
 readonly object gate=new object();
 Dictionary<string,object> state;
 DateTime nextRetry=DateTime.MinValue;
 bool retry;
 public ResearchSync(Disk store,LocalVault backups,IResearchCloud transport,Func<string> enabled,Func<DateTime> clock=null){
  disk=store;vault=backups;cloud=transport;enabledSince=enabled;now=clock??(()=>DateTime.Now);
  state=disk.Load("research-state-v1")??new Dictionary<string,object>{
   {"schemaVersion",1},{"remote",ResearchData.Empty()},{"remoteSha",null},
   {"pending",new Dictionary<string,object>()},{"conflicts",new object[0]},{"flight",null},
   {"receipt",null},{"scheduledDate",null},{"lastSuccess",null},{"manualRequested",false}
  };
  Schema.Require(J.Num(J.Get(state,"schemaVersion"))==1,"research_local_version");
  ResearchData.Validate(Remote(state));
  retry=J.Get(state,"flight")!=null||J.Equal(J.Get(state,"manualRequested"),true);
 }
 static Dictionary<string,object> Remote(Dictionary<string,object> data){return J.Obj(data["remote"]);}
 static Dictionary<string,object> Pending(Dictionary<string,object> data){return J.Obj(data["pending"]);}
 static string Key(string id,string field){return id+"\n"+field;}
 static string Id(Dictionary<string,object> row){return J.Str(row["id"]);}
 static string Field(Dictionary<string,object> row){return J.Str(row["field"]);}
 static string Val(Dictionary<string,object> row){return J.Str(row["value"]);}
 static string RevDay(DateTime time){return ResearchData.Date(time.Hour>=23?time:time.AddDays(-1));}
 string error;
 void Save(Dictionary<string,object> next){disk.Save("research-state-v1",next);state=next;}
 void Backup(Dictionary<string,object> previous){
  byte[] plain=Encoding.UTF8.GetBytes(LocalJson.Dump(previous));
  try{vault.SaveVerified("research",plain);}finally{Array.Clear(plain,0,plain.Length);}
 }
 Dictionary<string,object> Effective(){
  var records=J.Copy(ResearchData.Records(Remote(state)));
  foreach(var item in Pending(state).Values){
   var row=J.Obj(item);
   ResearchData.Set(records,Id(row),Field(row),Val(row));
  }
  return records;
 }
 public object View(){
  lock(gate)return new{records=Effective(),pending=Pending(state).Count,conflicts=state["conflicts"],
   receipt=state["receipt"],lastSuccess=state["lastSuccess"],scheduledDate=state["scheduledDate"],
   remoteRevision=Remote(state)["revision"],enabled=enabledSince()!=null,error};
 }
 public object Stage(Dictionary<string,object> body){
  ResearchData.Exact(body,"changes");
  var changes=J.Arr(body["changes"]);
  Schema.Require(changes.Count>0&&changes.Count<=30,"research_batch_size");
  lock(gate){
   var next=J.Copy(state);
   var pending=Pending(next);
   var effective=Effective();
   var remote=ResearchData.Records(Remote(next));
   var stale=new List<object>();
   var seen=new HashSet<string>(StringComparer.Ordinal);
   foreach(var entry in changes){
    var row=J.Obj(entry);
    ResearchData.Exact(row,"id","field","before","value");
    string id=Id(row),field=Field(row),value=Val(row),before=J.Str(row["before"]),key=Key(id,field);
    Schema.Require(ResearchData.PaperId(id)&&ResearchData.Field(field,value)&&
      (row["before"]==null||ResearchData.Field(field,before))&&seen.Add(key),"research_stage_fields");
    string current=ResearchData.Value(effective,id,field);
    if(current==value)continue;
    if(current!=before){stale.Add(new{id,field,current,proposed=value});continue;}
    var prev=J.Get(pending,key) as Dictionary<string,object>;
    var baseline=prev==null?ResearchData.Value(remote,id,field):J.Str(prev["base"]);
    if(value==baseline&&J.Get(next,"flight")==null)pending.Remove(key);
    else pending[key]=new Dictionary<string,object>{{"id",id},{"field",field},{"base",baseline},{"value",value}};
   }
   if(stale.Count>0)return new{accepted=false,stale};
   Schema.Require(Encoding.UTF8.GetByteCount(LocalJson.Dump(pending))<=150000,"research_queue_capacity");
   if(!J.Equal(pending,Pending(state)))Save(next);
   return new{accepted=true,view=View()};
  }
 }
 public object Resolve(Dictionary<string,object> body){
  ResearchData.Exact(body,"id","field","choice","remote","local");
  string id=Id(body),field=Field(body),key=Key(id,field),choice=J.Str(body["choice"]);
  Schema.Require(ResearchData.PaperId(id)&&ResearchData.Fields.Contains(field)&&
    (choice=="local"||choice=="remote"),"research_resolution");
  lock(gate){
   var next=J.Copy(state);
   var list=J.Arr(next["conflicts"]).Select(J.Obj).ToList();
   var conflict=list.SingleOrDefault(item=>Id(item)==id&&Field(item)==field);
   var op=J.Get(Pending(next),key) as Dictionary<string,object>;
   Schema.Require(conflict!=null&&op!=null&&J.Equal(conflict["remote"],body["remote"])&&
     J.Equal(conflict["local"],body["local"])&&J.Equal(op["value"],body["local"]),"research_resolution_stale");
   if(choice=="remote")Pending(next).Remove(key);else op["base"]=conflict["remote"];
   next["conflicts"]=list.Where(item=>item!=conflict).ToArray();
   bool run=J.Arr(next["conflicts"]).Count==0&&enabledSince()!=null;
   if(run)next["manualRequested"]=true;
   Backup(state);
   Save(next);
   if(run){retry=true;nextRetry=DateTime.MinValue;}
   return View();
  }
 }
 public void Request(){
  lock(gate){
   Schema.Require(enabledSince()!=null,"research_sync_disabled");
   var next=J.Copy(state);
   next["manualRequested"]=true;
   Save(next);
   retry=true;
   nextRetry=DateTime.MinValue;
  }
 }
 public void Tick(bool manual=false){
  lock(gate){
   string enabled=enabledSince();
   if(enabled==null)return;
   var time=now();
   string due=RevDay(time);
   bool scheduled=String.CompareOrdinal(due,enabled)>=0&&String.CompareOrdinal(due,J.Str(state["scheduledDate"]))>0;
   if(!manual&&(!scheduled&&!retry||time<nextRetry))return;
   try{
    Synchronize();
    var next=J.Copy(state);
    if(scheduled)next["scheduledDate"]=due;
    next["manualRequested"]=false;
    next["lastSuccess"]=time.ToUniversalTime().ToString("o",CultureInfo.InvariantCulture);
    Save(next);
    retry=false;error=null;nextRetry=DateTime.MinValue;
   }catch(Fault fault){retry=true;error=fault.Code;nextRetry=time.AddSeconds(45);}
   catch{retry=true;error="research_sync_failed";nextRetry=time.AddSeconds(45);}
  }
 }
 void CheckRead(Snapshot latest){
  ResearchData.Validate(latest.State);
  Schema.Require(ResearchData.Sha(latest.Sha),"research_remote_blob");
  int previous=J.Num(Remote(state)["revision"]),current=J.Num(latest.State["revision"]);
  string anchor=J.Str(state["remoteSha"]);
  Schema.Require(anchor==null||current>previous||current==previous&&latest.Sha==anchor,"research_remote_rollback");
  foreach(var old in ResearchData.Records(Remote(state)))foreach(var field in J.Obj(old.Value).Keys)
   Schema.Require(ResearchData.Value(ResearchData.Records(latest.State),old.Key,field)!=null,"research_remote_omission");
 }
 void Acknowledge(Dictionary<string,object> flight,ResearchReceipt receipt,Snapshot latest){
  Schema.Require(ResearchData.Sha(receipt.CommitSha)&&ResearchData.Sha(receipt.BlobSha),"research_unverified_receipt");
  var document=J.Obj(flight["document"]);
  if(latest!=null)foreach(var item in ResearchData.Records(document))foreach(var field in J.Obj(item.Value).Keys)
   Schema.Require(ResearchData.Value(ResearchData.Records(latest.State),item.Key,field)!=null,"research_remote_omission");
  var next=J.Copy(state);
  foreach(var item in J.Obj(flight["changes"])){
   var sent=J.Obj(item.Value);
   var queued=J.Get(Pending(next),item.Key) as Dictionary<string,object>;
   if(queued==null)continue;
   if(Val(queued)==Val(sent))Pending(next).Remove(item.Key);
   else queued["base"]=Val(sent);
  }
  // A later commit can advance the same file after an acknowledged operation.
  next["remote"]=latest==null?document:latest.State;
  next["remoteSha"]=latest==null?receipt.BlobSha:latest.Sha;
  next["receipt"]=receipt.View();
  next["flight"]=null;
  next["conflicts"]=new object[0];
  Save(next);
 }
 void Synchronize(){
  Snapshot latest=cloud.Read();
  CheckRead(latest);
  var flight=J.Get(state,"flight") as Dictionary<string,object>;
  if(flight!=null&&latest.Sha!=J.Str(flight["baseSha"])){
   var receipt=cloud.Recover(J.Obj(flight["document"]),J.Str(flight["baseSha"]),latest);
   if(receipt!=null){Backup(state);Acknowledge(flight,receipt,latest);}
   else {
    var abandoned=J.Copy(state);
    abandoned["flight"]=null;
    Save(abandoned);
   }
   flight=null;
  }
  if(flight!=null){
   var receipt=cloud.Write(J.Obj(flight["document"]),J.Str(flight["baseSha"]));
   Acknowledge(flight,receipt,null);
   return;
  }
  var next=J.Copy(state);
  var desired=J.Copy(latest.State);
  var remote=ResearchData.Records(latest.State);
  var conflicts=new List<object>();
  var changes=new Dictionary<string,object>();
  foreach(var entry in Pending(next).ToArray()){
   var row=J.Obj(entry.Value);string id=Id(row),field=Field(row),mine=Val(row);
   var theirs=ResearchData.Value(remote,id,field);
   if(mine==theirs){Pending(next).Remove(entry.Key);continue;}
   if(J.Str(row["base"])!=theirs){conflicts.Add(new{id,field,local=mine,remote=theirs});continue;}
   ResearchData.Set(ResearchData.Records(desired),id,field,mine);
   changes[entry.Key]=row;
  }
  next["remote"]=latest.State;
  next["remoteSha"]=latest.Sha;
  next["conflicts"]=conflicts.ToArray();
  if(!J.Equal(Remote(state),latest.State))Backup(state);
  if(conflicts.Count>0||changes.Count==0){Save(next);return;}
  desired["revision"]=checked(J.Num(desired["revision"])+1);
  desired["operationId"]=Guid.NewGuid().ToString("N");
  ResearchData.Validate(desired);
  flight=new Dictionary<string,object>{{"baseSha",latest.Sha},{"document",desired},{"changes",changes}};
  next["flight"]=flight;
  Backup(next);
  Save(next);
  var verified=cloud.Write(desired,latest.Sha);
  Acknowledge(flight,verified,null);
 }
}
}
