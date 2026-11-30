using System;
using System.IO;
using System.Threading;
using FocusGrowth;

// Standalone synthetic test host. The production executable has no test-control routes.
static class ResearchBrowserFixture {
 static int Main(string[] args){
  string folder=args[0],web=args[1];
  Directory.CreateDirectory(folder);
  var disk=new Disk(Path.Combine(folder,"local"));
  var cloud=new FakeResearchCloud(new Disk(Path.Combine(folder,"cloud")));
  var pairing=new Pairing();
  var devices=new DeviceSessions(disk,null,origin=>origin==ResearchBridge.TestOrigin,"FocusGrowth/research/session/v1");
  DateTime time=new DateTime(2026,11,30,21,0,0);
  var sync=new ResearchSync(disk,new LocalVault(Path.Combine(folder,"backups")),cloud,()=>"2026-11-30",()=>time);
  var control=Path.Combine(folder,"control.json");
  var signal=Path.Combine(folder,"evidence.json");
  var ready=Path.Combine(folder,"ready.json");
  using(var bridge=new ResearchBridge(sync,pairing,devices,()=>true,origin=>origin==ResearchBridge.TestOrigin,web)){
   bridge.Start();
   File.WriteAllText(ready,LocalJson.Dump(new{code=pairing.Code,pid=System.Diagnostics.Process.GetCurrentProcess().Id}));
   string last="";
   while(!File.Exists(Path.Combine(folder,"exit"))){
    try{
     string input=File.Exists(control)?File.ReadAllText(control):"{}";
     if(input!=last){
      var settings=J.Obj(LocalJson.Parse(input));
      string clock=J.Str(J.Get(settings,"clock"));
      if(clock!=null)time=DateTime.ParseExact(clock,"yyyy-MM-dd HH:mm:ss",
       System.Globalization.CultureInfo.InvariantCulture);
      cloud.Offline=J.Equal(J.Get(settings,"offline"),true);
      if(J.Get(settings,"externalNote") is string)cloud.Edit("doi:10.1234/browser-native","note",(string)settings["externalNote"]);
      last=input;
     }
     sync.Tick();
     var view=J.Copy(sync.View());
     File.WriteAllText(signal,LocalJson.Dump(new{pending=view["pending"],error=view["error"],
      scheduledDate=view["scheduledDate"],revision=view["remoteRevision"],receipt=view["receipt"],
      conflicts=J.Arr(view["conflicts"]).Count}));
    }catch(IOException){}catch(Fault){}
    Thread.Sleep(175);
   }
  }
  return 0;
 }
}
