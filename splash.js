'use strict';
// Start-up splash. A small frameless window shows while the main window loads; the main window
// appears only once its interface has drawn, so it never shows blank. A fast start keeps the
// splash for a short minimum and fades it out, so it does not flash. Skipped in UX test runs.
const electron=require('electron'),fs=require('fs'),path=require('path');
const {BrowserWindow,ipcMain,app}=electron;
const MIN_MS=3400,FADE_MS=260,MAX_WAIT_MS=12000,VERSION='1.0.0';
// FSPY_STARTUP_LOG=file appends start-up milestones (ms since the process started), for timing tests.
const T0=Date.now()-Math.round(process.uptime()*1000);
function mark(what){const f=process.env.FSPY_STARTUP_LOG;if(f)try{fs.appendFileSync(f,process.pid+' '+(Date.now()-T0)+' '+what+'\n');}catch(e){}}
let splash=null,shownAt=0,uiReady=false,started=false,pending=null;
const langFile=()=>path.join(app.getPath('userData'),'language.txt');

ipcMain.on('fspy-ui-ready',()=>{mark('ui-ready');uiReady=true;if(pending)pending();});
// Remember the interface language for the next splash (the renderer keeps it in its own storage).
ipcMain.on('fspy-language',(event,lang)=>{try{fs.writeFileSync(langFile(),String(lang||'').slice(0,8));}catch(e){}});

function status(text){if(splash&&!splash.isDestroyed())splash.webContents.send('fspy-splash',text);}

function start(){
  if(started||process.argv.indexOf('--ux-test')>=0)return;started=true;mark('start');
  let lang='';try{lang=fs.readFileSync(langFile(),'utf8').trim();}catch(e){}
  if(!lang)lang=app.getLocale();
  splash=new BrowserWindow({width:640,height:380,frame:false,transparent:true,resizable:false,movable:true,
    skipTaskbar:false,show:false,center:true,alwaysOnTop:false,hasShadow:false,title:'Fovea',
    icon:process.resourcesPath?path.join(process.resourcesPath,process.platform==='win32'?'icon.ico':'icon.png'):undefined,
    webPreferences:{webSecurity:true}});
  splash.setMenu&&splash.setMenu(null);
  splash.loadURL('file://'+path.join(__dirname,'splash.html').replace(/\\/g,'/')+'?lang='+encodeURIComponent(lang)+'&v='+VERSION);
  splash.once('ready-to-show',()=>{if(!splash||splash.isDestroyed())return;splash.show();shownAt=Date.now();mark('splash shown');});
  splash.on('closed',()=>{splash=null;});
}

// Called when the main window is ready to show: wait for its interface, then swap the windows.
function ready(win,afterShow){
  mark('main ready-to-show');
  const show=()=>{if(win.isDestroyed())return;mark('main shown');
    const normal=win.fspyNormal;win.fspyNormal=null;
    if(normal){try{win.setBounds(normal);}catch(e){}win.maximize();}else win.show();win.focus();if(afterShow)afterShow();};
  if(!splash){show();return;}
  status('workspace');
  let done=false;
  const finish=()=>{
    if(done)return;done=true;pending=null;
    const wait=Math.max(0,MIN_MS-(Date.now()-(shownAt||Date.now())));
    setTimeout(()=>{
      status('ready');
      show();
      if(splash&&!splash.isDestroyed()){splash.webContents.send('fspy-splash','fade');setTimeout(()=>{if(splash&&!splash.isDestroyed())splash.close();},FADE_MS);}
    },wait);
  };
  if(uiReady)finish();else{pending=finish;setTimeout(finish,MAX_WAIT_MS);}
}
// Progress while the main window loads its page.
function track(win){
  if(!splash)return;
  win.webContents.on('did-start-loading',()=>{mark('main loading');status('interface');});
  win.webContents.on('dom-ready',()=>mark('main dom-ready'));win.webContents.on('did-finish-load',()=>mark('main loaded'));
}
module.exports={start,ready,track,status};
