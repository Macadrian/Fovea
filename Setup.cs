using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Threading;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;
using System.Drawing;
using System.Drawing.Drawing2D;
using Microsoft.Win32;
using System.Diagnostics;
using System.Runtime.InteropServices;

// Fovea setup for Windows. Built by build-release.ps1 with the .NET Framework compiler (C# 5: no string
// interpolation or ?. here). With no arguments it runs a guided wizard (welcome, licence, folder,
// options, progress, finish). Other modes:
//   /silent [/dir=PATH]  install or update without a window; exit code 0 = done, 2 = the Blender add-on failed
//     /blender, /noblender   install the add-on into the Blenders found, or not (default: the last wizard choice)
//     /waitpid=PID /relaunch from the app's updater: wait for Fovea to close, then open it again
//   /uninstall           ask, then remove the installation this setup copy belongs to
//   /stage PATH          only unpack the program (used by build-release.ps1)
// Installs for the current user only, so it never needs administrator rights.
class StudioSetup {
    public const string Product="Fovea",Version="1.0.1",Exe="Fovea.exe",SetupExe="Fovea-Setup.exe";
    // FSPY_SETUP_SANDBOX=folder: a test run. Registry entries go under HKCU\Software\FspySetupTest and
    // shortcuts into that folder, so a test install never touches the real one.
    static readonly string Sandbox=Environment.GetEnvironmentVariable("FSPY_SETUP_SANDBOX");
    static readonly string Key=Sandbox!=null?@"Software\FspySetupTest\Uninstall":@"Software\Microsoft\Windows\CurrentVersion\Uninstall\FspyWorkbench03";
    static readonly string Classes=Sandbox!=null?@"Software\FspySetupTest\Classes\":@"Software\Classes\";
    static readonly string ProgramsDir=Sandbox??Environment.GetFolderPath(Environment.SpecialFolder.Programs);
    const string ProgId="Fspy.Project";
    static readonly string Local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    public static readonly string DefaultTarget=Sandbox!=null?Path.Combine(Sandbox,"Programs","Fovea"):Path.Combine(Local,"Programs","Fovea");
    // Installations made before the wizard (0.x and early 1.0 builds) live here and have no InstallLocation.
    static readonly string LegacyTarget=Sandbox!=null?Path.Combine(Sandbox,"legacy"):Path.Combine(Local,"Programs","FspyWorkbench03");
    static readonly string StartShortcut=Path.Combine(ProgramsDir,"Fovea.lnk"),OldStartShortcut=Path.Combine(ProgramsDir,"Fspy.lnk");
    static readonly string LegacyStartShortcut=Path.Combine(ProgramsDir,"Fspy Workbench","Fspy.lnk");
    static readonly string DesktopShortcut=Path.Combine(Sandbox!=null?Path.Combine(Sandbox,"Desktop"):Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"Fovea.lnk");
    static readonly string OldDesktopShortcut=Path.Combine(Path.GetDirectoryName(DesktopShortcut),"Fspy.lnk");
    public static bool Spanish=System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="es";
    public static string T(string en,string es){return Spanish?es:en;}

    // BlenderAddon: also install the add-on into the Blenders found. BlenderSaved: an earlier install recorded that choice.
    public class Options{public string Target;public bool StartMenu=true,Desktop=false,Associate=true,BlenderAddon=true,BlenderSaved=false;}

    // ---------- Existing installation ----------
    public static string InstalledLocation(){
        using(var k=Registry.CurrentUser.OpenSubKey(Key)){
            var loc=k==null?null:k.GetValue("InstallLocation") as string;
            if(!string.IsNullOrEmpty(loc)&&IsManaged(loc))return loc;
        }
        return IsManaged(LegacyTarget)?LegacyTarget:null;
    }
    public static Options SavedOptions(){
        var o=new Options();o.Target=InstalledLocation()??DefaultTarget;
        using(var k=Registry.CurrentUser.OpenSubKey(Key)){
            if(k!=null){
                o.Associate=(k.GetValue("Associate") as string)!="0";
                o.Desktop=(k.GetValue("DesktopShortcut") as string)=="1";
                o.StartMenu=(k.GetValue("StartMenuShortcut") as string)!="0";
                var addon=k.GetValue("BlenderAddon") as string;o.BlenderSaved=addon!=null;o.BlenderAddon=addon!="0";
            }
        }
        return o;
    }
    static bool IsManaged(string dir){
        return Directory.Exists(dir)&&File.Exists(Path.Combine(dir,"installed.txt"))&&(File.Exists(Path.Combine(dir,SetupExe))||File.Exists(Path.Combine(dir,"Fspy-Setup.exe")));
    }
    public static bool IsRunningFrom(string dir){
        string prefix=Path.GetFullPath(dir).TrimEnd('\\')+"\\";
        return Process.GetProcessesByName("Fovea").Concat(Process.GetProcessesByName("fSpy")).Any(p=>{try{return p.MainModule.FileName.StartsWith(prefix,StringComparison.OrdinalIgnoreCase);}catch{return false;}});
    }

    // ---------- Program payload ----------
    static ZipArchive Payload(){return new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("program.zip"),ZipArchiveMode.Read);}
    public static long PayloadSize(){using(var z=Payload())return z.Entries.Sum(e=>e.Length);}
    static void Stage(string destination,Action<int,int> progress){
        if(Directory.Exists(destination))throw new IOException("Destination exists: "+destination);
        string root=Path.GetFullPath(destination).TrimEnd('\\')+"\\";
        using(var zip=Payload()){
            var files=zip.Entries.ToList();int done=0;
            foreach(var e in files){
                string path=Path.GetFullPath(Path.Combine(root,e.FullName));
                if(!path.StartsWith(root,StringComparison.OrdinalIgnoreCase))throw new IOException("Invalid entry in the package: "+e.FullName);
                if(e.FullName.EndsWith("/")||e.FullName.EndsWith("\\")){Directory.CreateDirectory(path);}
                else{Directory.CreateDirectory(Path.GetDirectoryName(path));e.ExtractToFile(path);}
                done++;if(progress!=null&&(done%16==0||done==files.Count))progress(done,files.Count);
            }
        }
    }
    static IEnumerable<string> RegularFiles(string root){
        foreach(string path in Directory.EnumerateFileSystemEntries(root)){
            var flags=File.GetAttributes(path);
            if((flags & FileAttributes.ReparsePoint)!=0)throw new IOException(T("Move linked files out of the application folder before updating.","Saca los archivos enlazados de la carpeta de Fovea antes de actualizar."));
            if((flags & FileAttributes.Directory)!=0){foreach(string child in RegularFiles(path))yield return child;}
            else yield return path;
        }
    }

    // Checks a folder chosen for a new installation; returns an error to show, or null.
    public static string CheckTarget(string target){
        if(string.IsNullOrWhiteSpace(target))return T("Choose a folder.","Elige una carpeta.");
        try{target=Path.GetFullPath(target);}catch{return T("The folder path is not valid.","La ruta de la carpeta no es válida.");}
        if(!Path.IsPathRooted(target)||target.Length<4)return T("Choose a folder inside a drive, not a drive itself.","Elige una carpeta dentro de una unidad, no la unidad entera.");
        if(Directory.Exists(target)&&!IsManaged(target)&&Directory.EnumerateFileSystemEntries(target).Any())
            return T("This folder is not empty. Choose an empty or new folder.","Esta carpeta no está vacía. Elige una carpeta vacía o nueva.");
        // Per-user install: the folder must be writable without administrator rights.
        try{
            string probe=target;while(!Directory.Exists(probe)){var up=Path.GetDirectoryName(probe);if(up==null)break;probe=up;}
            string test=Path.Combine(probe,".fspy-write-test-"+Guid.NewGuid().ToString("N"));
            File.WriteAllText(test,"");File.Delete(test);
        }catch{return T("Fovea installs without administrator rights, and this folder needs them. Choose one in your user folder, such as the one proposed.","Fovea se instala sin permisos de administrador y esta carpeta los necesita. Elige una dentro de tu usuario, como la propuesta.");}
        try{
            var free=new DriveInfo(Path.GetPathRoot(target)).AvailableFreeSpace;
            if(free<PayloadSize()+(50L<<20))return T("There is not enough free space on this drive.","No hay espacio suficiente en esta unidad.");
        }catch{}
        return null;
    }

    // ---------- Install ----------
    public static void Install(Options o,Action<int,int> progress){
        string target=Path.GetFullPath(o.Target).TrimEnd('\\');
        if(IsRunningFrom(target))throw new IOException(T("Close Fovea before updating.","Cierra Fovea antes de actualizar."));
        string backup=target+".update-backup",temp=target+".stage-"+Guid.NewGuid().ToString("N");
        Directory.CreateDirectory(Path.GetDirectoryName(target));
        if(Directory.Exists(backup)){
            if(!Directory.Exists(target))Directory.Move(backup,target);
            else throw new IOException("A prior update backup is present: "+backup);
        }
        if(Directory.Exists(target)&&!IsManaged(target)){
            if(Directory.EnumerateFileSystemEntries(target).Any())throw new IOException(T("The folder is not empty.","La carpeta no está vacía."));
            Directory.Delete(target);
        }
        bool hadOld=Directory.Exists(target),installed=false,backed=false;
        try{
            Stage(temp,progress);
            File.Copy(Application.ExecutablePath,Path.Combine(temp,SetupExe));
            var manifest=RegularFiles(temp).Select(f=>f.Substring(temp.Length+1)).ToArray();
            File.WriteAllLines(Path.Combine(temp,"installed.txt"),manifest);
            if(hadOld){
                // Files the user added to the folder are carried over to the new version.
                var owned=new HashSet<string>(File.ReadAllLines(Path.Combine(target,"installed.txt")),StringComparer.OrdinalIgnoreCase);
                owned.Add("installed.txt");
                foreach(string previous in RegularFiles(target)){
                    string rel=previous.Substring(target.Length+1);
                    if(owned.Contains(rel))continue;
                    string dest=Path.Combine(temp,rel);
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    File.Copy(previous,dest,false);
                }
                Directory.Move(target,backup);backed=true;
            }
            Directory.Move(temp,target);installed=true;
            Register(target,o);
        }catch{
            if(installed)Directory.Move(target,temp);
            if(backed)Directory.Move(backup,target);
            throw;
        }finally{if(Directory.Exists(temp))Directory.Delete(temp,true);}
        if(backed)Directory.Delete(backup,true);
        // An older build installed elsewhere is left for its own uninstaller; only its shortcut goes.
        if(File.Exists(LegacyStartShortcut)){File.Delete(LegacyStartShortcut);var d=Path.GetDirectoryName(LegacyStartShortcut);if(!Directory.EnumerateFileSystemEntries(d).Any())Directory.Delete(d);}
        foreach(var oldLink in new[]{Path.Combine(ProgramsDir,"Fspy 0.3.lnk"),OldStartShortcut,OldDesktopShortcut})
        if(File.Exists(oldLink))File.Delete(oldLink);
    }
    static void Link(string at,string target){
        Directory.CreateDirectory(Path.GetDirectoryName(at));
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link=shell.CreateShortcut(at);link.TargetPath=Path.Combine(target,Exe);link.IconLocation=Path.Combine(target,@"resources\icon.ico");link.WorkingDirectory=target;
        link.Description=T("Perspective matching for Blender","Ajuste de perspectiva para Blender");link.Save();
    }
    static void Register(string target,Options o){
        if(o.StartMenu)Link(StartShortcut,target);else if(File.Exists(StartShortcut))File.Delete(StartShortcut);
        if(o.Desktop)Link(DesktopShortcut,target);else if(File.Exists(DesktopShortcut))File.Delete(DesktopShortcut);
        long size=0;foreach(var f in RegularFiles(target))size+=new FileInfo(f).Length;
        using(var k=Registry.CurrentUser.CreateSubKey(Key)){
            k.SetValue("DisplayName",Product);k.SetValue("DisplayVersion",Version);k.SetValue("Publisher","Fovea");
            k.SetValue("DisplayIcon",Path.Combine(target,Exe));k.SetValue("InstallLocation",target);
            k.SetValue("UninstallString","\""+Path.Combine(target,SetupExe)+"\" /uninstall");
            k.SetValue("QuietUninstallString","\""+Path.Combine(target,SetupExe)+"\" /uninstall /silent");
            k.SetValue("EstimatedSize",(int)(size>>10),RegistryValueKind.DWord);
            k.DeleteValue("URLInfoAbout",false);k.SetValue("NoModify",1,RegistryValueKind.DWord);k.SetValue("NoRepair",1,RegistryValueKind.DWord);
            k.SetValue("Associate",o.Associate?"1":"0");k.SetValue("DesktopShortcut",o.Desktop?"1":"0");k.SetValue("StartMenuShortcut",o.StartMenu?"1":"0");
            k.SetValue("BlenderAddon",o.BlenderAddon?"1":"0");
        }
        if(o.Associate)Associate(target);else Unassociate();
    }

    // .fspy opens with this Fovea. The program it replaces (the original fSpy) is remembered and stays
    // under Open with; uninstalling gives .fspy back to it. A program picked by hand in Windows
    // ("Always use this app") still wins: that is the person's choice and is left alone.
    [DllImport("shell32.dll")] static extern void SHChangeNotify(int e,int f,IntPtr a,IntPtr b);
    static void Associate(string target){
        string exe=Path.Combine(target,Exe);
        using(var p=Registry.CurrentUser.CreateSubKey(Classes+ProgId)){
            p.SetValue("","Fovea project");p.SetValue("FriendlyTypeName","Fovea project");
            using(var i=p.CreateSubKey("DefaultIcon"))i.SetValue("",Path.Combine(target,@"resources\icon.ico"));
            using(var c=p.CreateSubKey(@"shell\open"))c.SetValue("FriendlyAppName","Fovea");
            using(var c=p.CreateSubKey(@"shell\open\command"))c.SetValue("","\""+exe+"\" \"%1\"");
        }
        using(var x=Registry.CurrentUser.CreateSubKey(Classes+".fspy")){
            var previous=x.GetValue("") as string;
            if(!string.IsNullOrEmpty(previous)&&previous!=ProgId)x.SetValue("Fspy.Previous",previous);
            x.SetValue("",ProgId);
            using(var o=x.CreateSubKey("OpenWithProgids")){
                o.SetValue(ProgId,new byte[0],RegistryValueKind.None);
                if(!string.IsNullOrEmpty(previous)&&previous!=ProgId)o.SetValue(previous,new byte[0],RegistryValueKind.None);
            }
        }
        SHChangeNotify(0x08000000,0,IntPtr.Zero,IntPtr.Zero);
    }
    static void Unassociate(){
        using(var x=Registry.CurrentUser.OpenSubKey(Classes+".fspy",true)){
            if(x!=null){
                if((x.GetValue("") as string)==ProgId){
                    var previous=x.GetValue("Fspy.Previous") as string;
                    if(!string.IsNullOrEmpty(previous))x.SetValue("",previous);else x.DeleteValue("",false);
                }
                x.DeleteValue("Fspy.Previous",false);
                using(var o=x.OpenSubKey("OpenWithProgids",true))if(o!=null)o.DeleteValue(ProgId,false);
            }
        }
        Registry.CurrentUser.DeleteSubKeyTree(Classes+ProgId,false);
        SHChangeNotify(0x08000000,0,IntPtr.Zero,IntPtr.Zero);
    }

    // ---------- Blender add-on ----------
    // The same places the app looks (Program Files, the user's Programs, Steam, the program for .blend files).
    // One Blender per version: installs of the same version share the user's preferences.
    public class Blender{public string Exe,Version;}
    static Version BlenderVersion(string exe){
        try{
            var m=System.Text.RegularExpressions.Regex.Match(FileVersionInfo.GetVersionInfo(exe).ProductVersion??"",@"(\d+)\.(\d+)");
            if(m.Success)return new Version(int.Parse(m.Groups[1].Value),int.Parse(m.Groups[2].Value));
        }catch{}
        return null;
    }
    public static List<Blender> FindBlenders(){
        var exes=new List<string>();
        var roots=new[]{Environment.GetEnvironmentVariable("ProgramFiles"),Environment.GetEnvironmentVariable("ProgramFiles(x86)"),Environment.GetEnvironmentVariable("ProgramW6432"),Path.Combine(Local,"Programs")};
        foreach(var r in roots.Where(x=>!string.IsNullOrEmpty(x)).Distinct(StringComparer.OrdinalIgnoreCase)){
            var bf=Path.Combine(r,"Blender Foundation");
            try{if(Directory.Exists(bf))foreach(var d in Directory.GetDirectories(bf))exes.Add(Path.Combine(d,"blender.exe"));}catch{}
            exes.Add(Path.Combine(r,"Steam","steamapps","common","Blender","blender.exe"));
        }
        try{
            using(var k=Registry.ClassesRoot.OpenSubKey(@"blendfile\shell\open\command")){
                var cmd=k==null?null:k.GetValue("") as string;
                var m=System.Text.RegularExpressions.Regex.Match(cmd??"","\"([^\"]*blender[^\"]*\\.exe)\"",System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                if(m.Success)exes.Add(m.Groups[1].Value);
            }
        }catch{}
        var list=new List<Blender>();var seen=new HashSet<string>();
        foreach(var exe in exes){
            if(!File.Exists(exe))continue;
            var v=BlenderVersion(exe);if(v==null||v<new Version(2,93))continue;  // the add-on needs 2.93 or later
            if(seen.Add(v.Major+"."+v.Minor))list.Add(new Blender{Exe=Path.GetFullPath(exe),Version=v.Major+"."+v.Minor});
        }
        return list.OrderByDescending(b=>new Version(b.Version)).ToList();
    }
    // Run inside Blender in the background, like Fovea's own "install the add-on" step: 4.2+ installs it as an
    // extension (an old copy installed as a classic add-on is switched off so the two do not clash).
    const string AddonScript=@"import bpy, sys, addon_utils
ZIP = @ZIP@
try:
    if bpy.app.version >= (4, 2, 0):
        if 'fspy_workbench' in bpy.context.preferences.addons:
            addon_utils.disable('fspy_workbench', default_set=True)
        bpy.ops.extensions.package_install_files(filepath=ZIP, repo='user_default', enable_on_install=True)
    else:
        bpy.ops.preferences.addon_install(filepath=ZIP, overwrite=True)
        addon_utils.enable('fspy_workbench', default_set=True)
    bpy.ops.wm.save_userpref()
    ok = any(a.module.split('.')[-1] == 'fspy_workbench' for a in bpy.context.preferences.addons)
    print('FOVEA-ADDON ' + ('OK' if ok else 'NOT-ENABLED'))
except Exception as e:
    print('FOVEA-ADDON ERROR', e)
";
    // Returns the versions where it could not be installed (empty: all done).
    public static List<string> InstallAddon(string target,List<Blender> blenders,Action<string> status){
        var failed=new List<string>();
        string zip=null;try{zip=Directory.GetFiles(Path.Combine(target,"resources"),"Fovea-Blender-*.zip").FirstOrDefault();}catch{}
        if(zip==null){failed.AddRange(blenders.Select(b=>b.Version));return failed;}
        string script=Path.Combine(Path.GetTempPath(),"fovea-addon-"+Guid.NewGuid().ToString("N")+".py");
        // A Python string literal: backslashes and quotes escaped.
        File.WriteAllText(script,AddonScript.Replace("@ZIP@","'"+zip.Replace("\\","\\\\").Replace("'","\\'")+"'"));
        try{
            foreach(var b in blenders){
                if(status!=null)status(b.Version);
                bool ok=false;
                try{
                    var psi=new ProcessStartInfo(b.Exe,"-b --python \""+script+"\""){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};
                    if(Sandbox!=null)psi.EnvironmentVariables["BLENDER_USER_RESOURCES"]=Path.Combine(Sandbox,"blender-user");
                    var output=new System.Text.StringBuilder();
                    using(var p=new Process{StartInfo=psi}){
                        p.OutputDataReceived+=(s,e)=>{if(e.Data!=null)lock(output)output.AppendLine(e.Data);};
                        p.ErrorDataReceived+=(s,e)=>{};
                        p.Start();p.BeginOutputReadLine();p.BeginErrorReadLine();
                        if(!p.WaitForExit(180000)){try{p.Kill();}catch{}}
                        else p.WaitForExit();
                    }
                    lock(output)ok=output.ToString().Contains("FOVEA-ADDON OK");
                    if(Sandbox!=null)File.AppendAllText(Path.Combine(Sandbox,"blender-addon.log"),b.Exe+"\r\n"+output+"\r\n");
                }catch{}
                if(!ok)failed.Add(b.Version);
            }
        }finally{try{File.Delete(script);}catch{}}
        return failed;
    }

    // ---------- Uninstall ----------
    static void Uninstall(string target,bool silent){
        target=Path.GetFullPath(target).TrimEnd('\\');
        if(!IsManaged(target))throw new Exception(T("No Fovea installation was found in ","No hay una instalación de Fovea en ")+target);
        if(!silent&&MessageBox.Show(T("Uninstall Fovea from ","¿Desinstalar Fovea de ")+target+T("?\n\nYour settings are kept.","?\n\nTus ajustes se conservan."),Product,MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
        if(IsRunningFrom(target))throw new Exception(T("Close Fovea before uninstalling.","Cierra Fovea antes de desinstalar."));
        var manifest=Path.Combine(target,"installed.txt");
        foreach(var name in File.ReadAllLines(manifest)){
            var file=Path.GetFullPath(Path.Combine(target,name));
            if(!file.StartsWith(target+"\\",StringComparison.OrdinalIgnoreCase))throw new Exception("Invalid path in the installation list.");
            if(File.Exists(file))File.Delete(file);
        }
        File.Delete(manifest);
        foreach(var l in new[]{StartShortcut,DesktopShortcut,LegacyStartShortcut,OldStartShortcut,OldDesktopShortcut})if(File.Exists(l))File.Delete(l);
        using(var k=Registry.CurrentUser.OpenSubKey(Key)){
            var loc=k==null?null:k.GetValue("InstallLocation") as string;
            bool ours=loc==null||string.Equals(Path.GetFullPath(loc).TrimEnd('\\'),target,StringComparison.OrdinalIgnoreCase);
            if(k!=null)k.Close();
            if(ours){Registry.CurrentUser.DeleteSubKeyTree(Key,false);Unassociate();}
        }
        foreach(var dir in Directory.GetDirectories(target,"*",SearchOption.AllDirectories).OrderByDescending(x=>x.Length))if(!Directory.EnumerateFileSystemEntries(dir).Any())Directory.Delete(dir);
        if(!Directory.EnumerateFileSystemEntries(target).Any())Directory.Delete(target);
        if(!silent)MessageBox.Show(T("Fovea has been uninstalled.","Fovea se ha desinstalado."),Product);
    }

    static string Arg(string[] args,string name){
        foreach(var a in args)if(a.StartsWith(name+"=",StringComparison.OrdinalIgnoreCase))return a.Substring(name.Length+1).Trim('"');
        return null;
    }
    // Temporary copies: the uninstall helper (Fovea-Uninstall-*.exe, Fspy-Uninstall-*.exe before the rename)
    // and the updater's downloads (Fovea-Update-*). One still in use, this one included, stays.
    static void SweepTemp(){
        string temp=Path.GetTempPath(),self=Application.ExecutablePath;
        try{
            foreach(var f in Directory.GetFiles(temp,"Fovea-Uninstall-*.exe").Concat(Directory.GetFiles(temp,"Fspy-Uninstall-*.exe")))
                if(!string.Equals(f,self,StringComparison.OrdinalIgnoreCase))try{File.Delete(f);}catch{}
            foreach(var d in Directory.GetDirectories(temp,"Fovea-Update-*"))
                if(!self.StartsWith(d.TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase))try{Directory.Delete(d,true);}catch{}
        }catch{}
    }
    // A running program cannot delete its own file: a hidden command deletes it a moment after this one exits.
    static void DeleteSelfLater(){
        string self=Application.ExecutablePath;
        if(!Path.GetFileName(self).StartsWith("Fovea-Uninstall-",StringComparison.OrdinalIgnoreCase))return;
        try{Process.Start(new ProcessStartInfo("cmd.exe","/c ping 127.0.0.1 -n 3 >nul & del /f /q \""+self+"\""){CreateNoWindow=true,UseShellExecute=false,WindowStyle=ProcessWindowStyle.Hidden});}catch{}
    }
    [STAThread] static int Main(string[] args){
        bool silent=args.Contains("/silent");
        try{
            if(args.Length==2&&args[0]=="/stage"){Stage(Path.GetFullPath(args[1]),null);return 0;}
            SweepTemp();
            if(args.Length>=2&&args[0]=="/remove"){
                // Started by the installed copy: wait until it has exited, or its own file stays locked.
                int parent;if(int.TryParse(Arg(args,"/parent")??"",out parent)){try{Process.GetProcessById(parent).WaitForExit(15000);}catch{}}
                try{Uninstall(args[1],silent);}finally{DeleteSelfLater();}
                return 0;
            }
            if(args.Contains("/uninstall")){
                // The installed copy cannot delete itself: a temporary copy does the removal.
                string helper=Path.Combine(Path.GetTempPath(),"Fovea-Uninstall-"+Guid.NewGuid().ToString("N")+".exe");File.Copy(Application.ExecutablePath,helper);
                Process.Start(helper,"/remove \""+Application.StartupPath+"\" /parent="+Process.GetCurrentProcess().Id+(silent?" /silent":""));
                return 0;
            }
            using(var mutex=new Mutex(false,"Local\\FspyWorkbenchSetup")){
                bool acquired;
                try{acquired=mutex.WaitOne(0);}catch(AbandonedMutexException){acquired=true;}
                if(!acquired)throw new IOException(T("Another Fovea installer is running.","Ya hay otro instalador de Fovea abierto."));
                try{
                    if(silent){
                        var o=SavedOptions();var dir=Arg(args,"/dir");if(dir!=null)o.Target=dir;
                        // From Fovea's updater (/waitpid=PID /relaunch): wait for that window and any other Fovea
                        // of this installation to close (up to 30 minutes), then install and open Fovea again,
                        // also when the update fails, so the user is never left without the app.
                        int waitPid;
                        if(int.TryParse(Arg(args,"/waitpid")??"",out waitPid)){
                            try{Process.GetProcessById(waitPid).WaitForExit(30*60*1000);}catch{}
                            var until=DateTime.Now.AddMinutes(30);
                            while(Directory.Exists(o.Target)&&IsRunningFrom(o.Target)&&DateTime.Now<until)Thread.Sleep(1000);
                        }
                        try{
                            if(InstalledLocation()==null){var err=CheckTarget(o.Target);if(err!=null)throw new IOException(err);}
                            // The add-on only when asked (/blender) or chosen in an earlier wizard; /noblender turns it off.
                            if(args.Contains("/noblender"))o.BlenderAddon=false;
                            else if(args.Contains("/blender"))o.BlenderAddon=true;
                            else if(!o.BlenderSaved)o.BlenderAddon=false;
                            Install(o,null);
                            if(o.BlenderAddon){var bl=FindBlenders();if(bl.Count>0&&InstallAddon(o.Target,bl,null).Count>0)return 2;}
                            return 0;
                        }finally{
                            if(args.Contains("/relaunch")){
                                string exe=new[]{Exe,"fSpy.exe"}.Select(n=>Path.Combine(o.Target,n)).FirstOrDefault(File.Exists);
                                if(exe!=null)try{Process.Start(new ProcessStartInfo(exe){WorkingDirectory=o.Target});}catch{}
                            }
                        }
                    }
                    Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
                    Application.Run(new Wizard());
                }finally{mutex.ReleaseMutex();}
            }
            return 0;
        }catch(Exception ex){
            if(silent){try{File.WriteAllText(Path.Combine(Path.GetTempPath(),"Fovea-Setup-error.txt"),ex.ToString());}catch{}}
            else if(!args.Contains("/stage"))MessageBox.Show(ex.Message,Product,MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}

// ---------- Wizard ----------
// Dark like the app. Sidebar: the splash artwork with the logo and the steps; pages on the right.
class Wizard:Form{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h,int a,ref int v,int s);
    static readonly Color Bg=Color.FromArgb(24,24,24),Panel=Color.FromArgb(32,32,32),Line=Color.FromArgb(52,52,52),
        Text1=Color.FromArgb(236,236,236),Text2=Color.FromArgb(160,160,160),Accent=Color.FromArgb(45,140,235),Lime=Color.FromArgb(200,230,80);
    static string T(string en,string es){return StudioSetup.T(en,es);}
    float k=1;int S(float v){return (int)Math.Round(v*k);}
    readonly string[] steps;int page=0;
    readonly List<Control> pages=new List<Control>();
    Button back,next,cancel;Label title,sub;Panel content,side;
    TextBox dirBox;Label spaceLabel,dirError,finishNote;CheckBox optStart,optDesk,optAssoc,optBlender,launch;
    readonly List<StudioSetup.Blender> blenders=StudioSetup.FindBlenders();
    Label progressLabel;ProgressLine progress;bool busy,done;
    readonly string existing=StudioSetup.InstalledLocation();
    readonly StudioSetup.Options opts=StudioSetup.SavedOptions();
    Image art,mark;

    public Wizard(){
        try{SetProcessDPIAware();}catch{}
        using(var g=CreateGraphics())k=g.DpiX/96f;
        art=Res("art.jpg");mark=Res("mark.png");
        bool update=existing!=null;
        steps=update?new[]{T("Welcome","Bienvenida"),T("Installing","Instalación"),T("Done","Listo")}
                    :new[]{T("Welcome","Bienvenida"),T("Licence","Licencia"),T("Folder","Ubicación"),T("Options","Opciones"),T("Installing","Instalación"),T("Done","Listo")};
        Text=update?T("Update Fovea","Actualizar Fovea"):T("Install Fovea","Instalar Fovea");
        try{Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);}catch{}
        FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
        BackColor=Bg;ForeColor=Text1;Font=new Font("Segoe UI",9.5f);ClientSize=new Size(S(780),S(500));
        side=new Panel{Bounds=new Rectangle(0,0,S(230),S(500)),BackColor=Color.Black};side.Paint+=PaintSide;Controls.Add(side);
        title=new Label{Bounds=new Rectangle(S(262),S(30),S(490),S(34)),Font=new Font("Segoe UI Semibold",15f),ForeColor=Text1,BackColor=Bg};
        sub=new Label{Bounds=new Rectangle(S(262),S(66),S(490),S(22)),ForeColor=Text2,BackColor=Bg};
        content=new Panel{Bounds=new Rectangle(S(262),S(104),S(490),S(312)),BackColor=Bg};
        Controls.Add(title);Controls.Add(sub);Controls.Add(content);
        var bar=new Panel{Bounds=new Rectangle(S(230),S(436),S(550),S(64)),BackColor=Panel};bar.Paint+=(s,e)=>{using(var p=new Pen(Line))e.Graphics.DrawLine(p,0,0,bar.Width,0);};Controls.Add(bar);
        cancel=Btn(T("Cancel","Cancelar"),false);cancel.Location=new Point(S(232),S(16));cancel.Click+=(s,e)=>Close();
        back=Btn(T("Back","Atrás"),false);back.Location=new Point(S(332),S(16));back.Click+=(s,e)=>Go(page-1);
        next=Btn(T("Next","Siguiente"),true);next.Location=new Point(S(430),S(16));next.Click+=(s,e)=>Next();
        bar.Controls.AddRange(new Control[]{cancel,back,next});
        AcceptButton=next;
        if(update){pages.Add(Welcome(true));pages.Add(Progress());pages.Add(Finish());}
        else{pages.Add(Welcome(false));pages.Add(Licence());pages.Add(Folder());pages.Add(OptionsPage());pages.Add(Progress());pages.Add(Finish());}
        foreach(var p in pages){p.Dock=DockStyle.Fill;p.Visible=false;content.Controls.Add(p);}
        FormClosing+=(s,e)=>{
            if(busy){e.Cancel=true;return;}
            if(!done&&MessageBox.Show(T("Cancel the installation?","¿Cancelar la instalación?"),StudioSetup.Product,MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)e.Cancel=true;
        };
        HandleCreated+=(s,e)=>{int on=1;try{DwmSetWindowAttribute(Handle,20,ref on,4);}catch{}}; // dark title bar
        next.TabIndex=0;back.TabIndex=1;cancel.TabIndex=2;bar.TabIndex=0;
        Shown+=(s,e)=>{next.Focus();};
        Go(0);
    }
    static Image Res(string name){try{return Image.FromStream(Assembly.GetExecutingAssembly().GetManifestResourceStream(name));}catch{return null;}}

    void PaintSide(object s,PaintEventArgs e){
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;g.InterpolationMode=InterpolationMode.HighQualityBicubic;
        var r=side.ClientRectangle;
        if(art!=null){float sc=Math.Max((float)r.Width/art.Width,(float)r.Height/art.Height);float w=art.Width*sc,h=art.Height*sc;g.DrawImage(art,(r.Width-w)/2,(r.Height-h)/2,w,h);}
        using(var b=new LinearGradientBrush(r,Color.FromArgb(150,10,10,10),Color.FromArgb(235,10,10,10),LinearGradientMode.Vertical))g.FillRectangle(b,r);
        if(mark!=null)g.DrawImage(mark,S(24),S(28),S(40),S(40));
        using(var f=new Font("Segoe UI Semibold",17f))using(var br=new SolidBrush(Text1))g.DrawString("Fovea",f,br,S(72),S(30));
        using(var f=new Font("Segoe UI",8.5f))using(var br=new SolidBrush(Text2))g.DrawString(T("Perspective matching for Blender","Ajuste de perspectiva para Blender"),f,br,S(26),S(80));
        for(int i=0;i<steps.Length;i++){
            int y=S(140+i*34);bool cur=i==page,past=i<page;
            using(var br=new SolidBrush(cur?Accent:past?Color.FromArgb(120,Accent):Color.FromArgb(70,70,70)))g.FillEllipse(br,S(26),y+S(4),S(10),S(10));
            using(var f=new Font("Segoe UI",cur?10f:9.5f,cur?FontStyle.Bold:FontStyle.Regular))using(var br=new SolidBrush(cur?Text1:past?Text2:Color.FromArgb(120,120,120)))g.DrawString(steps[i],f,br,S(46),y);
        }
        using(var f=new Font("Segoe UI",8f))using(var br=new SolidBrush(Color.FromArgb(130,130,130)))g.DrawString(T("Version ","Versión ")+StudioSetup.Version,f,br,S(26),r.Height-S(36));
    }

    Button Btn(string text,bool primary){
        var b=new Button{Text=text,Size=new Size(S(primary?104:88),S(32)),FlatStyle=FlatStyle.Flat,BackColor=primary?Accent:Color.FromArgb(44,44,44),ForeColor=Color.White,Cursor=Cursors.Hand,UseVisualStyleBackColor=false};
        b.FlatAppearance.BorderColor=primary?Accent:Color.FromArgb(70,70,70);b.FlatAppearance.MouseOverBackColor=primary?Color.FromArgb(70,160,245):Color.FromArgb(58,58,58);
        return b;
    }
    Label Para(Control host,string text,int y,int h,Color? color=null){
        var l=new Label{Text=text,Bounds=new Rectangle(0,S(y),S(490),S(h)),ForeColor=color??Text1,BackColor=Bg};host.Controls.Add(l);return l;
    }
    CheckBox Check(Control host,string text,string note,int y,bool value){
        var c=new CheckBox{Text=text,Checked=value,Bounds=new Rectangle(0,S(y),S(490),S(24)),ForeColor=Text1,BackColor=Bg,FlatStyle=FlatStyle.Flat,Cursor=Cursors.Hand};
        c.FlatAppearance.BorderColor=Color.FromArgb(110,110,110);c.FlatAppearance.CheckedBackColor=Accent;host.Controls.Add(c);
        if(note!=null)Para(host,note,y+24,36,Text2).Padding=new Padding(S(18),0,0,0);
        return c;
    }

    Control Welcome(bool update){
        var p=new Panel{BackColor=Bg};
        if(update)Para(p,T("Fovea is already installed in:","Fovea ya está instalado en:"),0,22);
        if(update)Para(p,existing,24,40,Lime);
        Para(p,update?T("This assistant updates it to version ","Este asistente lo actualiza a la versión ")+StudioSetup.Version+T(". Your settings, recent projects and options are kept."," y conserva tus ajustes, proyectos recientes y opciones.")
                     :T("This assistant installs Fovea on your computer. Fovea matches the camera of a photo so you can model on top of it in Blender.","Este asistente instala Fovea en tu equipo. Fovea calcula la cámara de una foto para que puedas modelar encima en Blender."),update?72:0,48);
        Para(p,T("It is installed for your user only and does not need administrator rights.","Se instala solo para tu usuario y no necesita permisos de administrador."),update?130:58,40,Text2);
        if(update&&blenders.Count>0)BlenderOption(p,176);
        Para(p,T("Based on fSpy by Per Gantelius (2018), free software under the GNU GPL v3.","Basado en fSpy de Per Gantelius (2018), software libre bajo la GNU GPL v3."),260,40,Text2);
        return p;
    }
    Control Licence(){
        var p=new Panel{BackColor=Bg};
        Para(p,T("Fovea is free software: you may use, study, share and change it under the GNU General Public License v3. There is nothing to accept to use it.","Fovea es software libre: puedes usarlo, estudiarlo, compartirlo y modificarlo según la GNU General Public License v3. No hay nada que aceptar para usarlo."),0,44,Text2);
        string text="";try{text=File.ReadAllText(Path.Combine(Application.StartupPath,"LICENSE-Fspy.txt"));}catch{}
        if(text==""){try{using(var r=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("LICENSE.txt")))text=r.ReadToEnd();}catch{text="GNU GPL v3";}}
        var box=new TextBox{Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Vertical,Text=text.Replace("\r\n","\n").Replace("\n","\r\n"),Bounds=new Rectangle(0,S(52),S(490),S(256)),
            BackColor=Panel,ForeColor=Text2,BorderStyle=BorderStyle.FixedSingle,Font=new Font("Consolas",8.5f)};
        p.Controls.Add(box);return p;
    }
    Control Folder(){
        var p=new Panel{BackColor=Bg};
        Para(p,T("Fovea will be installed in this folder. You can keep it or choose another one.","Fovea se instalará en esta carpeta. Puedes dejarla o elegir otra."),0,40,Text2);
        dirBox=new TextBox{Text=opts.Target,Bounds=new Rectangle(0,S(50),S(390),S(28)),BackColor=Panel,ForeColor=Text1,BorderStyle=BorderStyle.FixedSingle};
        dirBox.TextChanged+=(s,e)=>{dirError.Text="";};p.Controls.Add(dirBox);
        var browse=Btn(T("Browse…","Examinar…"),false);browse.Location=new Point(S(400),S(48));browse.Click+=(s,e)=>Browse();p.Controls.Add(browse);
        var reset=new LinkLabel{Text=T("Use the proposed folder","Usar la carpeta propuesta"),Bounds=new Rectangle(0,S(84),S(300),S(20)),LinkColor=Accent,ActiveLinkColor=Lime,BackColor=Bg};
        reset.LinkClicked+=(s,e)=>dirBox.Text=StudioSetup.DefaultTarget;p.Controls.Add(reset);
        spaceLabel=Para(p,"",120,40,Text2);
        dirError=Para(p,"",170,60,Color.FromArgb(255,150,110));
        long need=StudioSetup.PayloadSize();
        Action refresh=()=>{
            string free="";try{free=" · "+T("available: ","disponible: ")+Gb(new DriveInfo(Path.GetPathRoot(Path.GetFullPath(dirBox.Text))).AvailableFreeSpace);}catch{}
            spaceLabel.Text=T("Space needed: ","Espacio necesario: ")+Mb(need)+free;
        };
        dirBox.TextChanged+=(s,e)=>refresh();refresh();
        return p;
    }
    static string Mb(long b){return (b/1048576.0).ToString("0")+" MB";}
    static string Gb(long b){return (b/1073741824.0).ToString("0.0")+" GB";}
    void Browse(){
        using(var d=new FolderBrowserDialog{Description=T("Choose where to install Fovea. A Fovea folder is created inside the one you pick.","Elige dónde instalar Fovea. Se crea una carpeta Fovea dentro de la que elijas."),ShowNewFolderButton=true}){
            try{var cur=dirBox.Text;while(cur!=null&&!Directory.Exists(cur))cur=Path.GetDirectoryName(cur);if(cur!=null)d.SelectedPath=cur;}catch{}
            if(d.ShowDialog(this)!=DialogResult.OK)return;
            var pick=d.SelectedPath;
            // Picking a parent such as D:\Apps installs into D:\Apps\Fovea, unless it already is an empty folder for it.
            bool empty=Directory.Exists(pick)&&!Directory.EnumerateFileSystemEntries(pick).Any();
            dirBox.Text=string.Equals(Path.GetFileName(pick),"Fovea",StringComparison.OrdinalIgnoreCase)||empty?pick:Path.Combine(pick,"Fovea");
        }
    }
    Control OptionsPage(){
        var p=new Panel{BackColor=Bg};
        Para(p,T("Choose how Fovea is added to your computer.","Elige cómo se integra Fovea en tu equipo."),0,30,Text2);
        optStart=Check(p,T("Start menu shortcut","Acceso directo en el menú Inicio"),null,40,opts.StartMenu);
        optDesk=Check(p,T("Desktop shortcut","Acceso directo en el escritorio"),null,76,opts.Desktop);
        optAssoc=Check(p,T("Open .fspy projects with Fovea","Abrir los proyectos .fspy con Fovea"),
            T("The program that opened them until now stays under Open with, and gets them back if you uninstall Fovea.","El programa que los abría hasta ahora sigue en «Abrir con» y los recupera si desinstalas Fovea."),112,opts.Associate);
        BlenderOption(p,180);
        return p;
    }
    // Install the add-on into the Blenders found; disabled when there is none.
    void BlenderOption(Control p,int y){
        string names=string.Join(", ",blenders.Select(b=>"Blender "+b.Version));
        optBlender=Check(p,blenders.Count>0?T("Install the Blender add-on","Instalar el complemento de Blender"):T("Install the Blender add-on (no Blender found)","Instalar el complemento de Blender (no se ha encontrado Blender)"),
            blenders.Count>0?T("In ","En ")+names+T(". If Blender is open, restart it to see the Fovea panel.",". Si Blender está abierto, reinícialo para ver el panel de Fovea.")
                            :T("You can add it later from Help > Blender add-on in Fovea.","Puedes añadirlo después desde Ayuda > Complemento de Blender en Fovea."),y,blenders.Count>0&&opts.BlenderAddon);
        optBlender.Enabled=blenders.Count>0;
    }
    Control Progress(){
        var p=new Panel{BackColor=Bg};
        progressLabel=Para(p,"",0,24,Text2);
        progress=new ProgressLine{Bounds=new Rectangle(0,S(34),S(490),S(8)),Track=Panel,Fill=Accent};p.Controls.Add(progress);
        return p;
    }
    Control Finish(){
        var p=new Panel{BackColor=Bg};
        Para(p,existing!=null?T("Fovea has been updated.","Fovea se ha actualizado."):T("Fovea is installed and ready.","Fovea está instalado y listo."),0,26);
        Para(p,T("You will find it in the Start menu. The Blender add-on is in Help > Blender add-on inside Fovea.","Lo encontrarás en el menú Inicio. El complemento de Blender está en Ayuda > Complemento de Blender dentro de Fovea."),34,44,Text2);
        finishNote=Para(p,"",84,44,Text2);
        launch=Check(p,T("Open Fovea now","Abrir Fovea ahora"),null,140,true);
        return p;
    }

    void Go(int i){
        if(i<0||i>=pages.Count)return;
        page=i;for(int j=0;j<pages.Count;j++)pages[j].Visible=j==i;
        bool update=existing!=null;string name=steps[i];
        if(i==0){title.Text=update?T("Update Fovea","Actualizar Fovea"):T("Welcome to Fovea","Te damos la bienvenida a Fovea");sub.Text=T("Version ","Versión ")+StudioSetup.Version;}
        else if(name==T("Licence","Licencia")){title.Text=T("Licence","Licencia");sub.Text="GNU General Public License v3";}
        else if(name==T("Folder","Ubicación")){title.Text=T("Install location","Ubicación de la instalación");sub.Text=T("Where the program files go","Dónde se guardan los archivos del programa");}
        else if(name==T("Options","Opciones")){title.Text=T("Options","Opciones");sub.Text=T("Shortcuts and files","Accesos directos y archivos");}
        else if(name==T("Installing","Instalación")){title.Text=update?T("Updating","Actualizando"):T("Installing","Instalando");sub.Text=T("This takes a few seconds","Tarda unos segundos");}
        else{title.Text=T("Done","Listo");sub.Text="";done=true;}
        back.Visible=i>0&&name!=T("Installing","Instalación")&&name!=T("Done","Listo");
        cancel.Visible=name!=T("Done","Listo");
        next.Text=name==T("Done","Listo")?T("Finish","Finalizar"):(i+1<pages.Count&&steps[i+1]==T("Installing","Instalación"))?(update?T("Update","Actualizar"):T("Install","Instalar")):T("Next","Siguiente");
        next.Enabled=name!=T("Installing","Instalación");
        side.Invalidate();if(next.Visible&&next.Enabled)ActiveControl=next;
        if(name==T("Installing","Instalación"))Run();
    }
    void Next(){
        string name=steps[page];
        if(name==T("Installing","Instalación")){progressLabel.ForeColor=Text2;progressLabel.Height=S(24);Run();return;}
        if(name==T("Folder","Ubicación")){
            var err=StudioSetup.CheckTarget(dirBox.Text);if(err!=null){dirError.Text=err;return;}
            opts.Target=Path.GetFullPath(dirBox.Text);
        }
        if(name==T("Options","Opciones")){opts.StartMenu=optStart.Checked;opts.Desktop=optDesk.Checked;opts.Associate=optAssoc.Checked;}        if(name==T("Done","Listo")){
            done=true;
            if(launch.Checked){try{Process.Start(new ProcessStartInfo(Path.Combine(opts.Target,StudioSetup.Exe)){WorkingDirectory=opts.Target});}catch{}}
            Close();return;
        }
        Go(page+1);
    }
    void Run(){
        busy=true;cancel.Visible=false;back.Visible=false;next.Enabled=false;progressLabel.Text=T("Copying files…","Copiando archivos…");
        if(existing!=null)opts.Target=existing;
        if(optBlender!=null&&blenders.Count>0)opts.BlenderAddon=optBlender.Checked;
        bool addonWanted=opts.BlenderAddon&&blenders.Count>0;
        var th=new Thread(()=>{
            Exception error=null;
            List<string> addonFailed=null;
            try{StudioSetup.Install(opts,(d,n)=>BeginInvoke((Action)(()=>{progress.Value=(float)d/n*(addonWanted?0.6f:1f);progressLabel.Text=T("Copying files… ","Copiando archivos… ")+d+" / "+n;})));}
            catch(Exception ex){error=ex;}
            // The add-on is a bonus: if Blender cannot take it, the program is still installed.
            if(error==null&&addonWanted){
                int i=0;
                addonFailed=StudioSetup.InstallAddon(opts.Target,blenders,v=>BeginInvoke((Action)(()=>{
                    progress.Value=0.6f+0.4f*i++/blenders.Count;
                    progressLabel.Text=T("Adding the add-on to Blender ","Añadiendo el complemento a Blender ")+v+"…";})));
            }
            BeginInvoke((Action)(()=>{
                busy=false;
                if(error==null){
                    if(addonFailed!=null)finishNote.Text=addonFailed.Count==0
                        ?T("The Blender add-on is installed and enabled in ","El complemento de Blender está instalado y activado en ")+string.Join(", ",blenders.Select(b=>"Blender "+b.Version))+"."
                        :T("The add-on could not be installed in ","No se ha podido instalar el complemento en ")+string.Join(", ",addonFailed.Select(v=>"Blender "+v))+T(". Use Help > Blender add-on in Fovea.",". Usa Ayuda > Complemento de Blender en Fovea.");
                    progress.Value=1;Go(page+1);return;
                }
                progressLabel.Text=T("The installation could not finish: ","No se ha podido completar la instalación: ")+error.Message;progressLabel.Height=S(90);progressLabel.ForeColor=Color.FromArgb(255,150,110);
                progress.Value=0;cancel.Visible=true;back.Visible=existing==null;
                next.Text=T("Retry","Reintentar");next.Enabled=true;
            }));
        });
        th.IsBackground=true;th.Start();
    }
    protected override void OnLoad(EventArgs e){base.OnLoad(e);}
}

// A thin progress bar in the app's accent colour (the system one ignores colours with visual styles).
class ProgressLine:Control{
    public Color Track,Fill;float v;
    public float Value{get{return v;}set{v=Math.Max(0,Math.Min(1,value));Invalidate();}}
    public ProgressLine(){DoubleBuffered=true;}
    protected override void OnPaint(PaintEventArgs e){
        using(var t=new SolidBrush(Track))e.Graphics.FillRectangle(t,ClientRectangle);
        using(var f=new SolidBrush(Fill))e.Graphics.FillRectangle(f,0,0,(int)(Width*v),Height);
    }
}
