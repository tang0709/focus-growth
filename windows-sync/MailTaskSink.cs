using System;using System.IO;using System.Text;using System.Collections.Generic;
namespace FocusGrowth {
// Adds only host-validated mail proposals. This does not acquire or bypass a browser workspace lease.
public sealed class MailTaskSink:IDisposable {
 readonly object gate=new object();readonly ContinuousCloud cloud;readonly Engine engine;readonly LocalVault backups;readonly Func<bool> approved;
 public MailTaskSink(string folder,Func<bool> allowed){approved=allowed;cloud=new ContinuousCloud("sync/state.json",true,allowed);engine=new Engine(cloud,new Disk(Path.Combine(folder,"task-outbox")));backups=new LocalVault(Path.Combine(folder,"task-backups"));}
 public Dictionary<string,object> Workspace(){lock(gate){Schema.Require(approved(),"mail_authorization_required");engine.RefreshReadOnly(true);Schema.Require(engine.Error==null,"mail_task_remote_unavailable");var state=J.Obj(engine.View()["state"]);Schema.Require(J.Get(state,"initialized") is bool&&(bool)state["initialized"],"mail_task_workspace_not_initialized");Schema.Validate(state);return J.Copy(state);}}
 public void Apply(Dictionary<string,object> additions,string operationId){lock(gate){Schema.Require(approved(),"mail_authorization_required");engine.Sync(true);var view=engine.View();Schema.Require(!(bool)view["pending"]&&engine.Error==null,"mail_task_commit_pending");var baseline=J.Obj(view["state"]);if(J.Arr(baseline["operationIds"]).Contains(operationId))return;var desired=MailEnvelope.Additions(baseline,additions);if(Schema.SameData(baseline,desired))return;backups.SaveVerified("before-mail-additions",Encoding.UTF8.GetBytes(LocalJson.Dump(baseline)));engine.Queue(new Dictionary<string,object>{{"base",baseline},{"desired",desired},{"operationId",operationId}});engine.Sync(true);var after=engine.View();Schema.Require(!(bool)after["pending"]&&J.Arr(J.Obj(after["state"])["operationIds"]).Contains(operationId),"mail_task_commit_pending");}}
 public void Dispose(){cloud.Dispose();}
}
}
