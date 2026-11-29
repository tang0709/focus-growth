using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace FocusGrowth {
public sealed class ResearchGrant {
 const string Scope="private-research-note-status-feedback-v1";
 readonly Disk disk;
 readonly string installation;
 readonly object gate=new object();
 public ResearchGrant(Disk store){
  disk=store;
  var identity=disk.Load("research-installation");
  if(identity==null){
   identity=new Dictionary<string,object>{{"id",Guid.NewGuid().ToString("N")}};
   disk.Save("research-installation",identity);
  }
  installation=J.Str(identity["id"]);
  Schema.Require(ResearchData.Operation(installation),"research_installation_invalid");
 }
 Dictionary<string,object> Valid(){
  var grant=disk.Load("research-authorization");
  return grant!=null&&J.Equal(J.Get(grant,"scope"),Scope)&&J.Equal(J.Get(grant,"installation"),installation)&&
   J.Equal(J.Get(grant,"repo"),ResearchData.Repository)&&J.Equal(J.Get(grant,"path"),ResearchData.Path)&&
   J.Equal(J.Get(grant,"approved"),true)?grant:null;
 }
 public bool Authorized(){lock(gate)return Valid()!=null;}
 public string EnabledSince(){
  lock(gate){
   var grant=Valid();
   return grant==null?null:J.Str(J.Get(grant,"enabledSince"));
  }
 }
 internal void Issue(){
  lock(gate)disk.Save("research-authorization",new{
   scope=Scope,installation,repo=ResearchData.Repository,path=ResearchData.Path,approved=true,
   enabledSince=(string)null,approvedUtc=DateTime.UtcNow.ToString("o")
  });
 }
 internal void Enable(){
  lock(gate){
   var grant=Valid();
   Schema.Require(grant!=null,"research_authorization_required");
   if(J.Get(grant,"enabledSince")==null){
    grant["enabledSince"]=ResearchData.Date(DateTime.Now);
    disk.Save("research-authorization",grant);
   }
  }
 }
 internal void Pause(){
  lock(gate){
   var grant=Valid();
   if(grant!=null){grant["enabledSince"]=null;disk.Save("research-authorization",grant);}
  }
 }
 internal void Revoke(){lock(gate)disk.Save("research-authorization",new{revoked=true});}
}

static class ResearchProgram {
 const string ProofDomain="FocusGrowth/research/session/v1";
 [STAThread] static int Main(string[] args){
  if(args.Length!=1||args[0]!="--candidate")return 2;
  bool owns;
  using(var mutex=new Mutex(true,"Local\\FocusGrowthResearch-18431",out owns)){
   if(!owns)return 3;
   try{
    Application.EnableVisualStyles();
    string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"FocusGrowthResearch","private-v1");
    var disk=new Disk(folder);
    var grant=new ResearchGrant(disk);
    var devices=new DeviceSessions(disk,null,origin=>origin==Bridge.Pages,ProofDomain);
    var pairing=new Pairing();
    using(var cloud=new ResearchCloud(()=>grant.EnabledSince()!=null))
    using(var form=new Form{Text="Focus & Growth · Windows 科研同步候选",ClientSize=new Size(710,300),
     StartPosition=FormStartPosition.CenterScreen})
    using(var tray=new NotifyIcon{Text="科研同步候选",Icon=SystemIcons.Application,Visible=true})
    using(var menu=new ContextMenuStrip())
    {
     var sync=new ResearchSync(disk,new LocalVault(Path.Combine(folder,"backups")),cloud,grant.EnabledSince);
     int polling=0;
     using(var bridge=new ResearchBridge(sync,pairing,devices,grant.Authorized,_=>(bool)form.Invoke(
       new Func<bool>(()=>MessageBox.Show(form,"授予此浏览器独立科研数据连接？浏览器可读取私有笔记、阅读状态和反馈。",
       "确认科研浏览器配对",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes))))
     using(var poll=new System.Threading.Timer(_=>{
      if(Interlocked.Exchange(ref polling,1)!=0)return;
      try{sync.Tick();}finally{Volatile.Write(ref polling,0);}
     },null,1000,15000)){
      var status=new Label{Left=16,Top=18,Width=675,Height=42};
      var code=new TextBox{Left=16,Top=74,Width=445,ReadOnly=true,Text=pairing.Code};
      var refresh=new Action(()=>status.Text="授权 "+(grant.Authorized()?"已批准":"待批准")+
       " · 云端访问 "+(grant.EnabledSince()!=null?"已启用":"已暂停")+
       "\nWindows 本地时间 23:00 处理科研队列；关闭窗口后继续在托盘运行。");
      var grantButton=Button("授权科研范围…",16,120,(s,e)=>{Authorize(form,grant);refresh();});
      var enable=Button("启用云端同步…",190,120,(s,e)=>{
       if(MessageBox.Show(form,"从现在起允许私有科研文件的读写和每日 23:00 同步？","单独确认启用",
        MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes)grant.Enable();
       refresh();
      });
      var pause=Button("暂停云端同步",364,120,(s,e)=>{grant.Pause();refresh();});
      var revoke=Button("撤销科研授权…",16,168,(s,e)=>{
       if(MessageBox.Show(form,"撤销科研授权和科研浏览器信任？本地队列及加密备份会保留。","确认撤销",
        MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes){
        grant.Revoke();devices.RevokeAll();bridge.ResetPairing();code.Text=pairing.Code;
       }
       refresh();
      });
      var immediate=Button("立即同步",190,168,(s,e)=>sync.Request());
      var revokeDevices=Button("撤销科研浏览器…",364,168,(s,e)=>{
       if(MessageBox.Show(form,"撤销所有科研浏览器连接？私有科研数据会保留。","确认撤销",
        MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes){
        devices.RevokeAll();bridge.ResetPairing();code.Text=pairing.Code;
       }
      });
      var rotate=Button("新科研配对码",480,66,(s,e)=>{bridge.ResetPairing();code.Text=pairing.Code;});
      form.Controls.AddRange(new Control[]{status,code,grantButton,enable,pause,revoke,immediate,revokeDevices,rotate});
      bool exit=false;
      form.FormClosing+=(s,e)=>{if(!exit&&e.CloseReason==CloseReason.UserClosing){e.Cancel=true;form.Hide();}};
      menu.Items.Add("显示科研同步",null,(s,e)=>{form.Show();form.Activate();});
      menu.Items.Add("退出科研同步",null,(s,e)=>{exit=true;form.Close();});
      tray.ContextMenuStrip=menu;
      tray.DoubleClick+=(s,e)=>{form.Show();form.Activate();};
      refresh();
      bridge.Start();
      Application.Run(form);
     }
    }
    return 0;
   }catch(Fault ex){MessageBox.Show(ex.Code,"科研同步停止");return 1;}
   catch(Exception){MessageBox.Show("无法启动科研同步候选。","科研同步停止");return 1;}
  }
 }
 static Button Button(string text,int x,int y,EventHandler click){
  var button=new Button{Text=text,Left=x,Top=y,Height=36,Width=160};
  button.Click+=(s,e)=>{try{click(s,e);}catch(Fault ex){MessageBox.Show(ex.Code,"科研同步");}};
  return button;
 }
 static void Authorize(Form owner,ResearchGrant grant){
  using(var dialog=new Form{Text="独立科研授权（授予后保持暂停）",ClientSize=new Size(720,260),StartPosition=FormStartPosition.CenterParent}){
   var scope=new Label{Left=16,Top=15,Width=685,Height=105,Text="生产科研范围\n"+
    ResearchData.Repository+"（私有） / main / "+ResearchData.Path+
    "\n只处理论文标识、科研笔记、阅读状态和兴趣反馈。凭据使用独立 Windows Credential Manager 条目。\n"+
    "本机科研授权可随时撤销。现有任务或邮件许可无法开启科研同步。"};
   var checkedScope=new CheckBox{Left=16,Top=128,Width=680,Height=32,Text="我已确认上述私有科研同步范围。"};
   var issue=new Button{Text="授予科研权限（保持暂停）",Left=16,Top=175,Width=240,Height=38,Enabled=false};
   checkedScope.CheckedChanged+=(s,e)=>issue.Enabled=checkedScope.Checked;
   issue.Click+=(s,e)=>{grant.Issue();dialog.Close();};
   dialog.Controls.AddRange(new Control[]{scope,checkedScope,issue});
   dialog.ShowDialog(owner);
  }
 }
}
}
