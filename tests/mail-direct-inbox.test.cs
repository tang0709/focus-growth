using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using FocusGrowth;
class DirectInboxFake : HttpMessageHandler {
 public int Requests;
 public bool Private=true,WrongRepo,Missing,WrongPath,WrongId,RevokeOnFile,Malformed;
 public Action Revoke;
 public const string Id="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
 protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r,CancellationToken token){
  Requests++;
  if(r.Method!=HttpMethod.Get||r.RequestUri.Host!="api.github.com"||r.Headers.Authorization.Parameter!="SYNTHETIC")throw new Exception("unexpected network scope");
  object data;int status=200;
  if(r.RequestUri.AbsolutePath=="/repos/tang0709/focus-growth-data")data=new{full_name=WrongRepo?"wrong/repo":"tang0709/focus-growth-data",@private=Private};
  else{
   string path=MailDirectInbox.Prefix+Id+".json";
   if(r.RequestUri.AbsolutePath!="/repos/tang0709/focus-growth-data/contents/"+path||r.RequestUri.Query!="?ref=main")throw new Exception("wrong fixed path");
   if(RevokeOnFile&&Revoke!=null)Revoke();
   if(Missing){status=404;data=new{};}
   else{
    string raw=J.Dump(new{requestId=WrongId?"bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee":Id,coverage=new{complete=true,candidateCount=0,knownCount=0,sensitiveCount=0,unreadCount=0},items=new object[0]});
    data=new{type="file",path=WrongPath?"wrong.json":path,encoding="base64",content=Malformed?"invalid!":Convert.ToBase64String(Encoding.UTF8.GetBytes(raw))};
   }
  }
  return Task.FromResult(new HttpResponseMessage((HttpStatusCode)status){Content=new StringContent(J.Dump(data),Encoding.UTF8,"application/json")});
 }
}
class MailDirectInboxTests {
 static int passed;
 static void Check(bool value){if(!value)throw new Exception("assertion");passed++;}
 static void Reject(Action a){try{a();}catch(Fault){passed++;return;}throw new Exception("expected rejection");}
 static int Main(string[] args){
  try{
   bool consent=true;var fake=new DirectInboxFake();
   using(var inbox=new MailDirectInbox(()=>consent,fake,()=>"SYNTHETIC")){
    Check(inbox.Available);
    Reject(()=>inbox.Read("../state"));Check(fake.Requests==0);
    var ready=J.Obj(J.Parse(J.Dump(inbox.Read(DirectInboxFake.Id))));
    Check(J.Equal(ready["ready"],true));Check(J.Str(J.Obj(J.Parse(J.Str(ready["result"])))["requestId"])==DirectInboxFake.Id);
    fake.Missing=true;Check(J.Equal(J.Obj(J.Parse(J.Dump(inbox.Read(DirectInboxFake.Id))))["ready"],false));fake.Missing=false;
    fake.Private=false;int before=fake.Requests;Reject(()=>inbox.Read(DirectInboxFake.Id));Check(fake.Requests==before+1);fake.Private=true;
    fake.WrongRepo=true;Reject(()=>inbox.Read(DirectInboxFake.Id));fake.WrongRepo=false;
    fake.WrongPath=true;Reject(()=>inbox.Read(DirectInboxFake.Id));fake.WrongPath=false;
    fake.WrongId=true;Reject(()=>inbox.Read(DirectInboxFake.Id));fake.WrongId=false;
    fake.Malformed=true;Reject(()=>inbox.Read(DirectInboxFake.Id));fake.Malformed=false;
    consent=false;before=fake.Requests;Check(!inbox.Available);Reject(()=>inbox.Read(DirectInboxFake.Id));Check(before==fake.Requests);
    consent=true;fake.RevokeOnFile=true;fake.Revoke=()=>consent=false;Reject(()=>inbox.Read(DirectInboxFake.Id));
   }
   Console.WriteLine("PASS "+passed+" direct private inbox checks; network and real credentials=0");return 0;
  }catch(Exception e){Console.WriteLine("FAIL direct inbox "+(e is Fault?((Fault)e).Code:e.GetType().Name));return 1;}
 }
}
