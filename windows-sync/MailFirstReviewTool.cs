using System;using System.IO;using System.Text;using System.Threading;using System.Collections.Generic;
namespace FocusGrowth {
// Operator entry: requires the separate native grant. Never used by the browser or scheduler.
public static class MailFirstReviewTool {
 public static int Main(string[] args){MailReviewService service=null;try{
  Schema.Require(args.Length==2&&Path.IsPathRooted(args[0])&&Path.IsPathRooted(args[1]),"absolute_report_folder_and_receipt_required");
  var receipt=J.Obj(LocalJson.Parse(File.ReadAllText(args[1])));string source=J.Str(J.Get(receipt,"sourceExportPath"));Schema.Require(source!=null&&LocalJson.Hash(File.ReadAllBytes(source))==J.Str(receipt["sourceExportSha256"]),"mail_source_changed");
  var preflight=J.Obj(J.Parse(J.Dump(MailPreflight.Run(source))));Schema.Require(J.Str(preflight["status"])=="BACKUP_VERIFIED","mail_preflight_source_mismatch");
  string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"FocusGrowthSync","v04-production");var disk=new Disk(folder);var config=disk.Load("workspace");Schema.Require(config!=null,"existing_production_device_required");string device=(string)config["device"];var grant=new ContinuousGrant(folder,device);Func<bool> allowed=()=>grant.Valid&&MailGrant.Valid(disk,device);Schema.Require(allowed(),"separate_native_mail_authorization_required");
  bool owns;using(var mutex=new Mutex(true,"Local\\FocusGrowthMailFirstReview",out owns)){Schema.Require(owns,"mail_first_review_already_running");string mailFolder=Path.Combine(folder,"mail-review");var store=new Disk(mailFolder);service=new MailReviewService(store,allowed,()=>true);var old=service.WorkState();Schema.Require(J.Get(old,"checkpoint")==null,"first_mail_review_already_completed_use_companion");
   using(var cloud=new MailCloud(store,allowed))using(var tasks=new MailTaskSink(mailFolder,()=>allowed()&&service.CanRun))using(var runtime=new MailRuntime(service,null,MailRuntimeLocator.SourceRoot(AppDomain.CurrentDomain.BaseDirectory),mailFolder,cloud.Publish,false,tasks.Workspace,tasks.Apply,false)){
    service.Ready=null;var settings=service.Settings();service.Configure(new Dictionary<string,object>{{"timeZone",settings["timeZone"]},{"paused",false}});service.Review(new Dictionary<string,object>{{"requestId",Guid.NewGuid().ToString("D")}});
    for(int batch=0;batch<260;batch++){runtime.Tick(false);Schema.Require(service.lastError==null,service.lastError??"mail_review_failed");var current=service.WorkState();if(J.Get(current,"scan")==null&&J.Get(current,"checkpoint")!=null&&service.Pending()==null){service.Configure(new Dictionary<string,object>{{"timeZone",service.Settings()["timeZone"]},{"paused",true}});var summary=J.Obj(current["summary"]);Directory.CreateDirectory(args[0]);var result=new{status="SUCCESS",realGmail=true,summaryRecords=J.Arr(summary["records"]).Count,mailRevision=summary["revision"],lastSuccess=summary["lastSuccess"],privacy=current["privacy"],cursorCommitted=true,mailPaused=true,rawBodiesSaved=false,crossDeviceEnabled=false};File.WriteAllText(Path.Combine(args[0],"FIRST-REAL-REVIEW.json"),J.Dump(result),new UTF8Encoding(false));Console.WriteLine(J.Dump(result));return 0;}}
    throw new Fault("mail_first_review_batch_limit");
   }
  }
 }catch(Fault f){Console.WriteLine(J.Dump(new{status="BLOCKED",error=f.Code,mailPaused=true}));return 2;}catch{Console.WriteLine("{\"status\":\"BLOCKED\",\"error\":\"mail_first_review_local_or_network_failure\"}");return 3;}finally{if(service!=null){try{service.Configure(new Dictionary<string,object>{{"timeZone",service.Settings()["timeZone"]},{"paused",true}});}catch{}}}}
}
}
