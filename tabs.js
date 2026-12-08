'use strict';
// Document tabs. Loaded before gui.js. The active document lives in the Redux store; every other
// tab keeps a full snapshot of its store state (image, calibration, marks, frame, guide, scale,
// file path and unsaved flag) and is swapped in whole with TAB_RESTORE (see space.js).
// Opening a project or image, or starting a new project, gets its own tab unless the current one
// is empty; opening a project that is already open switches to its tab.
(function(root){
  const electron=require('electron'),ipc=electron.ipcRenderer;
  const store=()=>root.studioStore;
  // Each tab has a stable id (indexes shift when a tab to the left closes).
  let nextId=1;
  const tabs=[{state:null,example:false,id:0}];let active=0,lastUi=null,listeners=[];
  const same=(a,b)=>!!a&&!!b&&a.replace(/\//g,'\\').toLowerCase()===b.replace(/\//g,'\\').toLowerCase();
  function stateOf(i){return i===active?store().getState():tabs[i].state;}
  function info(i){
    const s=stateOf(i),u=s.uiState||{};
    return {index:i,active:i===active,filePath:u.projectFilePath||null,dirty:!!u.projectHasUnsavedChanges,hasImage:!!(s.image&&s.image.url),example:tabs[i].example,imageName:s.image&&s.image.url?tabs[i].imageName||null:null};
  }
  function list(){return tabs.map((_,i)=>info(i));}
  const anyDirty=()=>tabs.some((_,i)=>info(i).dirty);
  function changed(){listeners.forEach(f=>f());}
  // Main tracks one document: the active one, but "unsaved" means any tab so closing the window warns.
  function report(){
    const a=info(active);
    ipc.send('SetDocumentStateMessage',{hasUnsavedChanges:anyDirty(),filePath:a.filePath,isExampleProject:a.example});
  }
  function watch(){
    if(lastUi!==null||!store())return;
    lastUi=store().getState().uiState;
    store().subscribe(()=>{const u=store().getState().uiState;if(u!==lastUi){lastUi=u;if(tabs.length>1)report();changed();}});
  }
  function activate(i){
    if(i===active||i<0||i>=tabs.length)return false;
    watch();
    const target=tabs[i].state;tabs[active].state=store().getState();tabs[i].state=null;active=i;
    store().dispatch({type:'TAB_RESTORE',state:target});report();changed();return true;
  }
  function addTab(){
    watch();
    tabs[active].state=store().getState();tabs.push({state:null,example:false,id:nextId++});active=tabs.length-1;
    store().dispatch({type:'LOAD_DEFAULT_STATE'});changed();
  }
  function close(i,force){
    if(i===undefined)i=active;if(i<0||i>=tabs.length)return false;
    const t=info(i);
    if(t.dirty&&!force){
      const name=t.filePath?t.filePath.split(/[\\/]/).pop():'this document';
      const answer=electron.remote.dialog.showMessageBox(electron.remote.getCurrentWindow(),{type:'question',buttons:['Discard','Cancel'],defaultId:1,cancelId:1,title:'Fovea',message:'Discard unsaved changes in '+name+'?'});
      if(answer!==0)return false;
    }
    if(tabs.length===1){tabs[0].example=false;tabs[0].imageName=null;store().dispatch({type:'LOAD_DEFAULT_STATE'});report();changed();return true;}
    if(i===active)activate(i>0?i-1:1);
    tabs.splice(i,1);if(i<active)active--;
    report();changed();return true;
  }
  // Runs before fSpy's own handler; returning false skips it.
  function beforeLoad(channel,message){
    if(!store())return true;
    if(channel==='openProject'&&!message.isExampleProject){
      const open=tabs.findIndex((_,i)=>same(info(i).filePath,message.filePath));
      if(open>=0){activate(open);return false;}
    }
    const current=info(active);
    if(current.hasImage||current.filePath||current.dirty)addTab();
    tabs[active].example=channel==='openProject'&&!!message.isExampleProject;
    tabs[active].imageName=channel==='openImage'&&message.filePath?String(message.filePath).split(/[\\/]/).pop():null;
    return true;
  }
  const on=ipc.on.bind(ipc);
  ipc.on=function(channel,listener){
    if(['openProject','openImage','newProject'].indexOf(channel)<0)return on(channel,listener);
    return on(channel,(event,message)=>{if(beforeLoad(channel,message||{})!==false)listener(event,message);});
  };
  // A dropped image opens like File > Open image (own tab, file name), not over the current
  // document. Dropped projects already go through main and come back as openProject.
  root.addEventListener('drop',e=>{
    const file=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
    if(!file||!file.path||/\.fspy$/i.test(file.path))return;
    e.preventDefault();e.stopPropagation();
    ipc.emit('openImage',{sender:ipc},{filePath:file.path});
  },true);
  root.fspyTabs={states:()=>tabs.map((t,i)=>i===active?null:t.state),list,activate,close,count:()=>tabs.length,activeIndex:()=>active,activeId:()=>tabs[active].id,onChange:f=>listeners.push(f),
    next:step=>activate((active+step+tabs.length)%tabs.length)};
})(window);
