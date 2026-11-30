using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace FocusGrowth {
public sealed class ResearchBridge:IDisposable {
 public const int ProductionPort=18431, TestPort=18432;
 public const string TestOrigin="http://127.0.0.1:18432";
 readonly TcpListener listener;
 readonly ResearchSync sync;
 readonly Pairing pairing;
 readonly DeviceSessions devices;
 readonly Func<bool> scoped;
 readonly Func<string,bool> approve;
 readonly string origin,host,web;
 readonly Dictionary<string,string> tokens=new Dictionary<string,string>(StringComparer.Ordinal);
 readonly object sessions=new object();
 volatile bool stopped;
 int active;
 static readonly string[] Routes={"/research/pair","/research/enroll","/research/challenge","/research/prove",
  "/research/state","/research/stage","/research/sync","/research/resolve"};
 static readonly string[] Assets={"index.html","device-session.js","sync.js","preparation.js","mail-review.js",
  "mail-review-core.js","mail-gpt-direct.js","research/core.js","research/contract.js","research/sync.js",
  "research/native-sync.js","research/app.js","research/style.css","research/knowledge.js","research/knowledge-ui.js",
  "research/report-files.js","research/data/config.json","research/data/papers.json"};
 public ResearchBridge(ResearchSync service,Pairing code,DeviceSessions identity,Func<bool> grant,
  Func<string,bool> confirm,string syntheticWeb=null){
  sync=service;pairing=code;devices=identity;scoped=grant;approve=confirm;web=syntheticWeb;
  int port=web==null?ProductionPort:TestPort;
  origin=web==null?Bridge.Pages:TestOrigin;
  host="127.0.0.1:"+port;
  listener=new TcpListener(IPAddress.Loopback,port);
 }
 public void Start(){
  listener.Start(12);
  ThreadPool.QueueUserWorkItem(_=>{
   while(!stopped){
    try {
     var socket=listener.AcceptTcpClient();
     if(Interlocked.Increment(ref active)>8){Interlocked.Decrement(ref active);socket.Dispose();continue;}
     ThreadPool.QueueUserWorkItem(__=>Handle(socket));
    }catch(SocketException){if(!stopped)Thread.Sleep(100);}
    catch(ObjectDisposedException){break;}
   }
  });
 }
 public void ResetPairing(){lock(sessions){tokens.Clear();pairing.Rotate();}}
 void Response(NetworkStream stream,int status,object value,bool cors,string type="application/json; charset=utf-8"){
  byte[] bytes=value as byte[]??Encoding.UTF8.GetBytes(LocalJson.Dump(value));
  string headers="HTTP/1.1 "+status+" Result\r\nConnection: close\r\nContent-Type: "+type+
   "\r\nContent-Length: "+bytes.Length+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n";
  if(cors)headers+="Access-Control-Allow-Origin: "+origin+"\r\nVary: Origin\r\nAccess-Control-Allow-Methods: GET, POST\r\n"+
   "Access-Control-Allow-Headers: Authorization, Content-Type, X-FG-Research\r\nAccess-Control-Allow-Private-Network: true\r\n";
  byte[] head=Encoding.ASCII.GetBytes(headers+"\r\n");
  stream.Write(head,0,head.Length);stream.Write(bytes,0,bytes.Length);
 }
 bool ServeTestAsset(NetworkStream stream,Request request){
  if(web==null||request.Method!="GET")return false;
  string file=request.Path=="/"?"index.html":request.Path.Substring(1);
  if(!Assets.Contains(file))return false;
  string path=Path.Combine(web,file.Replace('/',Path.DirectorySeparatorChar));
  if(!File.Exists(path)){Response(stream,404,new byte[0],false);return true;}
  string type=file.EndsWith(".html")?"text/html":file.EndsWith(".css")?"text/css":
    file.EndsWith(".json")?"application/json":"text/javascript";
  Response(stream,200,File.ReadAllBytes(path),false,type+"; charset=utf-8");return true;
 }
 void Handle(TcpClient socket){
  try {
   using(socket){
    socket.ReceiveTimeout=5000;socket.SendTimeout=5000;
    using(var stream=socket.GetStream()){
     bool cors=false;
     try{
      var request=ContinuousBridge.Parse(stream);
      string value;
      Schema.Require(request.Headers.TryGetValue("Host",out value)&&value==host,"research_host");
      if(ServeTestAsset(stream,request))return;
      bool sentOrigin=request.Headers.TryGetValue("Origin",out value);
      cors=sentOrigin&&value==origin;
      bool sameTest=!sentOrigin&&web!=null&&request.Method=="GET"&&
        request.Headers.TryGetValue("Sec-Fetch-Site",out value)&&value=="same-origin";
      Schema.Require(cors||sameTest,"research_origin");
      Schema.Require(Routes.Contains(request.Path),"research_route");
      if(request.Method=="OPTIONS"){
       Schema.Require(request.Headers.TryGetValue("Access-Control-Request-Method",out value)&&
          (value=="GET"||value=="POST"),"research_preflight");
       Response(stream,204,new byte[0],cors);return;
      }
      Schema.Require(request.Headers.TryGetValue("X-FG-Research",out value)&&value=="1","research_client");
      Schema.Require((request.Path=="/research/state"&&request.Method=="GET")||
        (request.Path!="/research/state"&&request.Method=="POST"),"research_method");
      var body=request.Method=="POST"?J.Obj(LocalJson.Parse(request.Body)):null;
      var result=Dispatch(request,body);
      Response(stream,200,result,cors);
     }catch(Fault ex){
      int status=ex.Code=="research_unauthorized"?401:ex.Code=="research_authorization_required"||
       ex.Code=="research_sync_disabled"?403:ex.Code=="research_resolution_stale"?409:400;
      Response(stream,status,new{error=ex.Code},cors);
     }catch{Response(stream,500,new{error="research_request_failed"},cors);}
    }
   }
  }catch(IOException){}catch(SocketException){}finally{Interlocked.Decrement(ref active);}
 }
 object Dispatch(Request request,Dictionary<string,object> body){
  Schema.Require(scoped(),"research_authorization_required");
  if(request.Path=="/research/pair"){
   ResearchData.Exact(body,"code");
   string code=J.Str(body["code"]);
   Schema.Require(code!=null&&code.Length<=100,"research_pair_code");
   lock(sessions){
    string session=pairing.Pair(code,origin,approve);
    foreach(var key in tokens.Keys.Where(key=>!pairing.Auth(key,origin)).ToArray())tokens.Remove(key);
    tokens[session]=null;
    return new{session};
   }
  }
  if(request.Path=="/research/challenge"){
   ResearchData.Exact(body,"id","purpose");
   return new{nonce=devices.Challenge(J.Str(body["id"]),origin,J.Str(body["purpose"]))};
  }
  if(request.Path=="/research/prove"){
   ResearchData.Exact(body,"id","purpose","nonce","signature");
   string id=J.Str(body["id"]);
   lock(sessions){
    object info=devices.Prove(id,origin,J.Str(body["purpose"]),J.Str(body["nonce"]),J.Str(body["signature"]));
    string session=pairing.IssueVerified(origin,false);
    foreach(var key in tokens.Keys.Where(key=>tokens[key]==id||!pairing.Auth(key,origin)).ToArray())tokens.Remove(key);
    tokens[session]=id;
    return new{session,info};
   }
  }
  lock(sessions){
   string auth,device;
   Schema.Require(request.Headers.TryGetValue("Authorization",out auth)&&auth.StartsWith("Bearer ",StringComparison.Ordinal),
    "research_unauthorized");
   string token=auth.Substring(7);
   Schema.Require(tokens.TryGetValue(token,out device)&&pairing.Auth(token,origin),"research_unauthorized");
   if(request.Path=="/research/enroll"){
    ResearchData.Exact(body,"n","e");
    Schema.Require(device==null,"research_already_enrolled");
    string id=devices.Enroll(origin,J.Str(body["n"]),J.Str(body["e"]));
    tokens[token]=id;
    return new{id,info=devices.Info(id,origin)};
   }
   Schema.Require(device!=null&&devices.Active(device,origin),"research_unauthorized");
  }
  if(request.Path=="/research/state")return sync.View();
  if(request.Path=="/research/stage")return sync.Stage(body);
  if(request.Path=="/research/resolve")return sync.Resolve(body);
  ResearchData.Exact(body);
  sync.Request();
  return new{accepted=true};
 }
 public void Dispose(){stopped=true;listener.Stop();}
}
}
