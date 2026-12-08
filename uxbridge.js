'use strict';
// UX test bridge. Inert unless Fovea starts with --ux-test and FSPY_UX_PIPE names a pipe.
// It answers a closed set of commands from fspy-ux-mcp.js over that pipe: no generic
// desktop access and no code from the client is ever evaluated.
module.exports=function(win,electron,messages){
  const pipe=process.env.FSPY_UX_PIPE;
  if(process.argv.indexOf('--ux-test')<0||!pipe||!/^\\\\\.\\pipe\\fspy-ux-[0-9a-f]{32}$/.test(pipe))return;
  const net=require('net');
  win.setContentSize(1440,900); // a fixed size keeps screenshots comparable between runs
  const doc={hasUnsavedChanges:false,filePath:null};
  electron.ipcMain.on('SetDocumentStateMessage',(e,m)=>{
    if(m.filePath!==undefined)doc.filePath=m.filePath;if(m.hasUnsavedChanges!==undefined)doc.hasUnsavedChanges=m.hasUnsavedChanges;
  });
  let ready=false;const waiting=[];
  win.webContents.on('did-finish-load',()=>{ready=true;waiting.splice(0).forEach(f=>f());});
  const whenReady=()=>new Promise(r=>ready?r():waiting.push(r));
  const renderer=(method,arg)=>whenReady().then(()=>win.webContents.executeJavaScript(
    'Promise.resolve().then(()=>window.fspyUx.'+method+'('+(arg===undefined?'':JSON.stringify(arg))+')).then(v=>({ok:true,v}),e=>({ok:false,e:String(e&&e.message||e)}))'))
    .then(r=>{if(!r.ok)throw new Error(r.e);return r.v;});
  const settle=ms=>new Promise(r=>setTimeout(r,ms));
  const commands={
    state:()=>renderer('state').then(s=>{
      const b=win.getContentBounds();
      return Object.assign(s,{unsavedChanges:doc.hasUnsavedChanges,filePath:doc.filePath,window:{width:b.width,height:b.height,focused:win.isFocused(),scaleFactor:electron.screen.getDisplayMatching(win.getBounds()).scaleFactor}});
    }),
    open:a=>{
      if(typeof a.path!=='string'||!/\.(fspy|jpe?g|png)$/i.test(a.path))return Promise.reject(new Error('A .fspy, .jpg or .png path is required'));
      const image=!/\.fspy$/i.test(a.path);
      return whenReady().then(()=>{win.webContents.send(image?messages.OpenImageMessage.type:messages.OpenProjectMessage.type,image?new messages.OpenImageMessage(a.path):new messages.OpenProjectMessage(a.path,false));return settle(image?2500:1200);})
        .then(()=>commands.state());
    },
    screenshot:a=>whenReady().then(()=>settle(150)).then(()=>new Promise(r=>win.webContents.capturePage(img=>{
      const max=Math.max(320,Math.min(3840,Math.round(a.maxWidth)||1280));
      if(img.getSize().width>max)img=img.resize({width:max,quality:'good'});
      const size=img.getSize();r({png:img.toPNG().toString('base64'),width:size.width,height:size.height});
    }))),
    tool:a=>renderer('setTool',a.tool).then(()=>settle(200)).then(()=>commands.state()),
    guide:a=>renderer('setGuide',{center:a.center,size:a.size,kind:a.kind}).then(()=>settle(200)).then(()=>commands.state()),
    switchTab:a=>renderer('switchTab',Number(a.index)).then(()=>settle(400)).then(()=>commands.state()),
    closeTab:a=>renderer('closeTab',{index:a.index===undefined?undefined:Number(a.index),discard:!!a.discard}).then(()=>settle(400)).then(()=>commands.state()),
    detect:a=>renderer('detect',{apply:!!a.apply,swap:!!a.swap}).then(r=>settle(300).then(()=>commands.state()).then(s=>Object.assign({result:r},s))),
    setting:a=>renderer('setSetting',{key:String(a.key),value:a.value}).then(()=>settle(200)).then(()=>commands.state()),
    settingsPanel:a=>renderer('showSettings',{open:!!a.open,section:a.section}).then(()=>settle(200)).then(()=>commands.state()),
    measure:a=>renderer('measure',{a:a.a,b:a.b,mode:a.mode,keep:a.keep!==false}).then(r=>settle(200).then(()=>commands.state()).then(s=>Object.assign({result:r},s))),
    key:a=>{
      const key=String(a.key||'');if(!/^([A-Za-z0-9,]|F[0-9]{1,2}|Escape|Tab|Delete|Backspace|Enter|Space|Up|Down|Left|Right)$/.test(key))return Promise.reject(new Error('Unsupported key'));
      const mods=(Array.isArray(a.modifiers)?a.modifiers:[]).filter(m=>['control','shift','alt'].indexOf(m)>=0);
      return whenReady().then(()=>{win.focus();win.webContents.focus();win.webContents.sendInputEvent({type:'keyDown',keyCode:key,modifiers:mods});if(key.length===1&&!mods.length)win.webContents.sendInputEvent({type:'char',keyCode:key});win.webContents.sendInputEvent({type:'keyUp',keyCode:key,modifiers:mods});return settle(400);}).then(()=>commands.state());
    },
    drag:a=>{
      const ok=p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==='number'&&n>=-0.2&&n<=1.2);
      if(!ok(a.from)||!ok(a.to))return Promise.reject(new Error('from and to are [x,y] in image-relative coordinates'));
      return renderer('imageRect').then(r=>{
        const mods=a.shift?['shift']:[],pt=p=>({x:Math.round(r.left+p[0]*r.width),y:Math.round(r.top+p[1]*r.height)}),f=pt(a.from),t=pt(a.to),wc=win.webContents,steps=12;
        win.focus();wc.focus();
        const at=(type,p,extra)=>wc.sendInputEvent(Object.assign({type,x:p.x,y:p.y},extra||{}));
        at('mouseMove',f);
        return settle(60).then(()=>{at('mouseDown',f,{button:'left',clickCount:1,modifiers:mods});
          let chain=settle(40);
          for(let i=1;i<=steps;i++)chain=chain.then(()=>{at('mouseMove',{x:Math.round(f.x+(t.x-f.x)*i/steps),y:Math.round(f.y+(t.y-f.y)*i/steps)},{modifiers:['leftButtonDown'].concat(mods)});return settle(25);});
          return chain.then(()=>{at('mouseUp',t,{button:'left',clickCount:1,modifiers:mods});return settle(500);});
        });
      }).then(()=>renderer('scaleState'));
    },
    scaleState:()=>renderer('scaleState'),
    dom:a=>renderer('dom',String(a.selector||'body')),
    perf:a=>{
      const run=()=>renderer('perf',{moves:Number(a.moves)||60,bare:!!a.bare});
      if(!a.trace)return run();
      // Records a Chromium trace of the benchmark into the temp folder, for reading frame costs.
      const ct=electron.contentTracing,file=require('path').join(require('os').tmpdir(),'fspy-perf-trace.json');
      const opts={categoryFilter:'devtools.timeline,disabled-by-default-devtools.timeline,blink,cc,gpu,v8,toplevel,viz,disabled-by-default-v8.cpu_profiler',traceOptions:'record-until-full'};
      const start=()=>new Promise(r=>{const p=ct.startRecording(opts,r);if(p&&p.then)p.then(r);});
      const stop=()=>new Promise(r=>{const p=ct.stopRecording(file,r);if(p&&p.then)p.then(r);});
      let out;return start().then(run).then(v=>{out=v;return stop();}).then(()=>Object.assign({trace:file},out));
    },
    hover:a=>renderer('rect',String(a.selector)).then(r=>{const wc=win.webContents;win.focus();wc.focus();wc.sendInputEvent({type:'mouseMove',x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});return settle(Number(a.wait)||900).then(()=>({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}));}),
    saveView:a=>renderer('saveView',a.path),
    panel:a=>renderer('showPanel',a.name).then(()=>settle(400)).then(()=>commands.state()),
    calibration:a=>renderer('setCalibration',{vanishingPoints:a.vanishing_points,principalPoint:a.principal_point,referenceAxis:a.reference_axis}).then(r=>settle(500).then(()=>commands.state()).then(s=>Object.assign({result:r},s))),
    blenders:()=>renderer('listBlenders'),
    sendBlender:a=>renderer('sendToBlender',{target:a.target,scene:a.scene,newScene:a.new_scene,install:a.install}).then(r=>settle(300).then(()=>commands.state()).then(s=>Object.assign({result:r},s))),
    blenderDialog:a=>renderer('showBlender',!!a.open).then(()=>settle(1500)).then(()=>commands.state()),
    view:a=>renderer('setView',{zoom:Number(a.zoom)||100,center:Array.isArray(a.center)?a.center.slice(0,2).map(Number):undefined}).then(()=>settle(300)).then(()=>commands.state()),
    resize:a=>{
      const w=Math.round(a.width),h=Math.round(a.height);
      if(!(w>=800&&w<=3840&&h>=768&&h<=2160))return Promise.reject(new Error('Width 800-3840 and height 768-2160'));
      win.setContentSize(w,h);return settle(300).then(()=>commands.state());
    },
    quit:()=>{setTimeout(()=>electron.app.exit(0),50);return Promise.resolve({closed:true});}
  };
  const server=net.createServer(socket=>{
    server.close(); // one client: the MCP server that launched this instance
    let buffer='';
    socket.setEncoding('utf8');
    socket.on('data',chunk=>{
      buffer+=chunk;let i;
      while((i=buffer.indexOf('\n'))>=0){
        const line=buffer.slice(0,i);buffer=buffer.slice(i+1);let req;
        try{req=JSON.parse(line);}catch(e){continue;}
        const run=commands.hasOwnProperty(req.cmd)?commands[req.cmd]:null;
        (run?Promise.resolve().then(()=>run(req.args||{})):Promise.reject(new Error('Unknown command')))
          .then(result=>socket.write(JSON.stringify({id:req.id,ok:true,result})+'\n'),
                err=>socket.write(JSON.stringify({id:req.id,ok:false,error:String(err&&err.message||err)})+'\n'));
      }
    });
    socket.on('close',()=>electron.app.exit(0)); // the test instance lives only as long as its client
  });
  server.listen(pipe);
};
