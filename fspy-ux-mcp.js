'use strict';
// Fovea UX test MCP server (stdio, no dependencies, runs on Node 8+ or on Fovea itself with
// ELECTRON_RUN_AS_NODE=1). It starts its own Fovea instance with --ux-test, opens copies of
// test projects in a temporary sandbox and exposes a fixed set of tools. It never touches
// the user's open Fovea window, their settings or the original project files.
const fs=require('fs'),path=require('path'),os=require('os'),net=require('net'),crypto=require('crypto'),child=require('child_process');
const VERSION='1.0.0';
const log=m=>process.stderr.write('[fspy-ux] '+m+'\n');

const exe=process.env.FSPY_EXE||process.execPath;
const resources=path.join(path.dirname(exe),'resources');
const roots=(process.env.FSPY_UX_PROJECTS||'').split(';').map(s=>s.trim()).filter(Boolean);
const sandbox=path.join(os.tmpdir(),'fspy-ux',crypto.randomBytes(6).toString('hex'));

function listProjects(){
  const out=[];
  const example=path.join(resources,'example.fspy');
  if(fs.existsSync(example))out.push({name:'example',source:example});
  const walk=(dir,depth)=>{
    let entries=[];try{entries=fs.readdirSync(dir);}catch(e){return;}
    for(const n of entries){
      const p=path.join(dir,n);let st;try{st=fs.statSync(p);}catch(e){continue;}
      if(st.isDirectory()&&depth<2)walk(p,depth+1);
      else if(st.isFile()&&/\.(fspy|jpe?g|png)$/i.test(n))out.push({name:path.relative(roots.find(r=>p.startsWith(r))||dir,p).replace(/\\/g,'/'),source:p,sizeMB:Math.round(st.size/1e5)/10});
    }
  };
  roots.forEach(r=>walk(path.resolve(r),0));
  return out;
}

// --- Fovea test instance -------------------------------------------------------------
let app=null,copies=0; // {proc, socket, pending:Map, nextId, buffer}
// Presence file read by Fovea's status bar: this MCP server is running, for which client, and whether its test window is open.
const beaconFile=path.join(os.tmpdir(),'fspy-ux-mcp',process.pid+'.json');let client='';
function beacon(){try{mkdir(path.dirname(beaconFile));fs.writeFileSync(beaconFile,JSON.stringify({pid:process.pid,version:VERSION,client,testWindow:!!app,since:Date.now()}));}catch(e){}}
function launch(){
  if(app)return Promise.resolve(app);
  if(!fs.existsSync(exe)||!/(fspy|fovea)\.exe$/i.test(exe))return Promise.reject(new Error('Fovea executable not found. Run this server with Fovea (ELECTRON_RUN_AS_NODE=1) or set FSPY_EXE.'));
  const pipe='\\\\.\\pipe\\fspy-ux-'+crypto.randomBytes(16).toString('hex');
  const env=Object.assign({},process.env,{FSPY_UX_PIPE:pipe});delete env.ELECTRON_RUN_AS_NODE;
  const proc=child.spawn(exe,['--ux-test'],{env,stdio:'ignore',windowsHide:false});
  const state={proc,socket:null,pending:new Map(),nextId:1,buffer:''};
  proc.on('exit',()=>{if(app===state){app=null;beacon();}state.pending.forEach(p=>p.reject(new Error('Fovea test instance closed')));state.pending.clear();});
  return new Promise((resolve,reject)=>{
    const started=Date.now();
    const attempt=()=>{
      const socket=net.connect(pipe);
      socket.once('connect',()=>{
        socket.setEncoding('utf8');state.socket=socket;app=state;beacon();
        socket.on('data',chunk=>{
          state.buffer+=chunk;let i;
          while((i=state.buffer.indexOf('\n'))>=0){
            const msg=JSON.parse(state.buffer.slice(0,i));state.buffer=state.buffer.slice(i+1);
            const p=state.pending.get(msg.id);if(!p)continue;state.pending.delete(msg.id);
            msg.ok?p.resolve(msg.result):p.reject(new Error(msg.error));
          }
        });
        socket.on('close',()=>{if(app===state){app=null;beacon();}});
        resolve(state);
      });
      socket.once('error',()=>{
        if(proc.exitCode!==null)return reject(new Error('Fovea exited during start-up (code '+proc.exitCode+')'));
        if(Date.now()-started>20000){proc.kill();return reject(new Error('Fovea test instance did not open its test channel'));}
        setTimeout(attempt,250);
      });
    };
    attempt();
  });
}
function call(cmd,args,timeout){
  return launch().then(a=>new Promise((resolve,reject)=>{
    const id=a.nextId++;const t=setTimeout(()=>{a.pending.delete(id);reject(new Error(cmd+' timed out'));},timeout||20000);
    a.pending.set(id,{resolve:v=>{clearTimeout(t);resolve(v);},reject:e=>{clearTimeout(t);reject(e);}});
    a.socket.write(JSON.stringify({id,cmd,args})+'\n');
  }));
}
function mkdir(dir){try{fs.mkdirSync(dir);}catch(e){if(e.code==='ENOENT'){mkdir(path.dirname(dir));fs.mkdirSync(dir);}else if(e.code!=='EEXIST')throw e;}}
function cleanup(){
  if(app){try{app.proc.kill();}catch(e){}}
  const remove=p=>{try{if(fs.statSync(p).isDirectory()){fs.readdirSync(p).forEach(n=>remove(path.join(p,n)));fs.rmdirSync(p);}else fs.unlinkSync(p);}catch(e){}};
  remove(sandbox);
  try{fs.unlinkSync(beaconFile);}catch(e){}
}

// --- Tools ---------------------------------------------------------------------------
const vec={type:'array',items:{type:'number'},minItems:3,maxItems:3};
const text=v=>({content:[{type:'text',text:typeof v==='string'?v:JSON.stringify(v,null,2)}]});
const tools=[
  {name:'fspy_list_test_projects',description:'List the Fovea projects available for UX testing: the built-in example and the .fspy, .jpg and .png files under the folders configured in FSPY_UX_PROJECTS.',
   inputSchema:{type:'object',properties:{}},
   run:()=>text(listProjects().map(p=>({name:p.name,sizeMB:p.sizeMB})))},
  {name:'fspy_open_test_project',description:'Open a copy of a test project or reference image in a separate Fovea test window (started on first use). The original file is never modified. Returns the document state.',
   inputSchema:{type:'object',properties:{project:{type:'string',description:'A name from fspy_list_test_projects'}},required:['project']},
   run:a=>{
     const p=listProjects().find(x=>x.name===a.project);
     if(!p)throw new Error('Unknown test project "'+a.project+'". Use fspy_list_test_projects.');
     const dir=path.join(sandbox,String(++copies));mkdir(dir);
     const copy=path.join(dir,path.basename(p.source));fs.copyFileSync(p.source,copy);
     return call('open',{path:copy}).then(text);
   }},
  {name:'fspy_get_state',description:'Read the state of the Fovea test window: document, active tool, calibration, guide box, frame, validation marks, camera estimate, hint text, window size and display scale.',
   inputSchema:{type:'object',properties:{}},run:()=>call('state').then(text)},
  {name:'fspy_screenshot',description:'Capture the content of the Fovea test window (canvas, toolbar and inspector; not the native title bar or menu) as a PNG.',
   inputSchema:{type:'object',properties:{max_width:{type:'integer',minimum:320,maximum:3840,description:'Scale down to this width. Default 1280.'}}},
   run:a=>call('screenshot',{maxWidth:a.max_width||1280}).then(s=>({content:[{type:'image',data:s.png,mimeType:'image/png'},{type:'text',text:'Screenshot '+s.width+'x'+s.height+' px'}]}))},
  {name:'fspy_set_tool',description:'Switch the active tool in the test window, like its toolbar or shortcut keys (V, L, C, W, M, I). guide is the single move-and-resize guide tool (move_guide and resize_box are aliases).',
   inputSchema:{type:'object',properties:{tool:{type:'string',enum:['calibrate','validate','frame','guide','move_guide','resize_box','measure','camera']}},required:['tool']},
   run:a=>call('tool',{tool:a.tool}).then(text)},
  {name:'fspy_set_guide',description:'Set the 3D guide box like the inspector fields: centre in world units and size (each > 0). Shows the box if no guide is visible.',
   inputSchema:{type:'object',properties:{center:vec,size:vec,kind:{type:'string',enum:['Box','XYGridFloor','YZGridFloor','ZXGridFloor','None']}}},
   run:a=>{if(!a.center&&!a.size&&!a.kind)throw new Error('Give center, size, kind or a combination');return call('guide',{center:a.center,size:a.size,kind:a.kind}).then(text);}},
  {name:'fspy_measure',description:'Measure between two image points (x, y in 0..1 of the reference) like the Measure tool: on the ground plane (XY), a wall plane through the origin (XZ, YZ) or as a height (Z: a = base on the ground, b = top). keep=false does not add it to the project.',
   inputSchema:{type:'object',properties:{a:{type:'array',items:{type:'number'},minItems:2,maxItems:2},b:{type:'array',items:{type:'number'},minItems:2,maxItems:2},mode:{type:'string',enum:['XY','XZ','YZ','Z']},keep:{type:'boolean'}},required:['a','b']},
   run:a=>call('measure',{a:a.a,b:a.b,mode:a.mode,keep:a.keep}).then(text)},
  {name:'fspy_set_view',description:'Zoom the canvas like the mouse wheel: zoom in percent of the fitted reference (100 = fit) around center [x, y] (0..1 of the reference). The view is not saved as a change.',
   inputSchema:{type:'object',properties:{zoom:{type:'number',minimum:100,maximum:20000},center:{type:'array',items:{type:'number'},minItems:2,maxItems:2}},required:['zoom']},
   run:a=>call('view',{zoom:a.zoom,center:a.center}).then(text)},
  {name:'fspy_press_key',description:'Send a key press to the test window, like the user typing (tool letters, Escape, F1, Ctrl+Tab...). modifiers: control, shift, alt.',
   inputSchema:{type:'object',properties:{key:{type:'string'},modifiers:{type:'array',items:{type:'string',enum:['control','shift','alt']}}},required:['key']},
   run:a=>call('key',{key:a.key,modifiers:a.modifiers}).then(text)},
  {name:'fspy_switch_tab',description:'Make another open document tab active (indexes from fspy_get_state tabs).',
   inputSchema:{type:'object',properties:{index:{type:'integer',minimum:0}},required:['index']},
   run:a=>call('switchTab',{index:a.index}).then(text)},
  {name:'fspy_close_tab',description:'Close a document tab (default: the active one). Refuses a tab with unsaved changes unless discard is true.',
   inputSchema:{type:'object',properties:{index:{type:'integer',minimum:0},discard:{type:'boolean'}}},
   run:a=>call('closeTab',{index:a.index,discard:a.discard}).then(text)},
  {name:'fspy_detect_perspective',description:'Run the automatic perspective detection on the active image (like Calibrate > Detect perspective) and report confidence, line families and estimated field of view. apply fills the two vanishing points with the proposal; swap exchanges the two families first.',
   inputSchema:{type:'object',properties:{apply:{type:'boolean'},swap:{type:'boolean'}}},
   run:a=>call('detect',{apply:!!a.apply,swap:!!a.swap},30000).then(text)},
  {name:'fspy_set_setting',description:'Change a setting of the test window like the Settings dialog. General: language (en|es|fr|de|pt|ja|zh), uiScale (0.9|1|1.1|1.25|1.5), accent (blue|orange|green|purple|pink), shortcuts, confirmClose. Canvas: canvasBg (dark|grey|light), zoomSpeed (slow|normal|fast), invertZoom, vpLines, precision (0.02-1), magnifier, loupeZoom (2|4|8). Calibration (new images): newMode (TwoVanishingPoints|OneVanishingPoint), newGuide (None|Box|XYGridFloor|YZGridFloor|ZXGridFloor), newUnit (Meters, Feet...), tolerance (degrees). Detection: detection, autoDetect, sensitivity (conservative|balanced|thorough). Blender: blenderPath (blender.exe or empty), blenderInstall, blenderBackground, blenderGuide, blenderSensor, blenderResolution, blenderUnits, blenderMeasures. Unnamed types are booleans.',
   inputSchema:{type:'object',properties:{key:{type:'string',enum:['language','uiScale','accent','shortcuts','confirmClose','canvasBg','zoomSpeed','invertZoom','vpLines','precision','magnifier','loupeZoom','newMode','newGuide','newUnit','tolerance','detection','autoDetect','sensitivity','blenderPath','blenderInstall','blenderBackground','blenderGuide','blenderSensor','blenderResolution','blenderUnits','blenderMeasures']},value:{}},required:['key','value']},
   run:a=>call('setting',{key:a.key,value:a.value}).then(text)},
  {name:'fspy_show_settings',description:'Open or close the Settings dialog of the test window (gear in the options bar), optionally on a section (general, canvas, calibration, detection, blender), for example before fspy_screenshot.',
   inputSchema:{type:'object',properties:{open:{type:'boolean'},section:{type:'string',enum:['general','canvas','calibration','detection','blender']}},required:['open']},
   run:a=>call('settingsPanel',{open:!!a.open,section:a.section}).then(text)},
  {name:'fspy_save_view_image',description:'Use View > Save view as image in the test window (without the file dialog): saves the canvas with guides and measurements as a PNG in the test sandbox and returns its path and size.',
   inputSchema:{type:'object',properties:{}},
   run:()=>{mkdir(sandbox);return call('saveView',{path:path.join(sandbox,'view-'+(++copies)+'.png')}).then(text);}},
  {name:'fspy_show_panel',description:'Show one of the original fSpy side panels in the test window: advanced (Scale, optics and advanced settings) or parameters (full camera parameters), or none.',
   inputSchema:{type:'object',properties:{name:{type:'string',enum:['advanced','parameters','none']}},required:['name']},
   run:a=>call('panel',{name:a.name}).then(text)},
  {name:'fspy_set_calibration',description:'Change calibration settings of the test window: vanishing_points (1 or 2), principal_point (Default, Manual, FromThirdVanishingPoint), reference_axis (xPositive, yPositive, zPositive or empty for off).',
   inputSchema:{type:'object',properties:{vanishing_points:{type:'integer'},principal_point:{type:'string'},reference_axis:{type:'string'}}},
   run:a=>call('calibration',a).then(text)},
  {name:'fspy_list_blenders',description:'Like File > Send to Blender: list the open Blender files that have the Fovea add-on (port, version, .blend file, scenes, active scene) and the Blender that a new file would use.',
   inputSchema:{type:'object',properties:{}},
   run:()=>call('blenders',{},15000).then(text)},
  {name:'fspy_send_to_blender',description:'Send the current project to Blender like File > Send to Blender. target is new (starts Blender with a new file) or the port of an open Blender from fspy_list_blenders; with a port, give scene (an existing scene) or new_scene (a name for a new scene in that file).',
   inputSchema:{type:'object',properties:{target:{type:['string','integer']},scene:{type:'string'},new_scene:{type:'string'},install:{type:'boolean'}},required:['target']},
   run:a=>call('sendBlender',{target:a.target,scene:a.scene,new_scene:a.new_scene,install:a.install},40000).then(text)},
  {name:'fspy_show_send_to_blender',description:'Open or close the Send to Blender dialog of the test window, for example before fspy_screenshot.',
   inputSchema:{type:'object',properties:{open:{type:'boolean'}},required:['open']},
   run:a=>call('blenderDialog',{open:!!a.open}).then(text)},
  {name:'fspy_drag',description:'Drag with the real mouse in the test window, from one point to another given in image-relative coordinates ([0,0] top-left, [1,1] bottom-right of the photo). Returns the origin, scale anchor and scale handle offsets afterwards.',
   inputSchema:{type:'object',properties:{from:{type:'array',items:{type:'number'}},to:{type:'array',items:{type:'number'}},shift:{type:'boolean',description:'Hold Shift (precision) during the drag.'}},required:['from','to']},
   run:a=>call('drag',{from:a.from,to:a.to,shift:!!a.shift}).then(text)},
  {name:'fspy_hover',description:'Move the real mouse over the centre of the first element that matches a CSS selector and wait (default 900 ms), to check hover states and tooltips; then take a screenshot.',
   inputSchema:{type:'object',properties:{selector:{type:'string'},wait:{type:'number'}},required:['selector']},
   run:a=>call('hover',{selector:a.selector,wait:a.wait}).then(text)},
  {name:'fspy_perf',description:'Move the origin point of the test window many times (default 60), one move per frame, and report the milliseconds spent per move in the store update, the language pass, the overlay drawing and the whole frame.',
   inputSchema:{type:'object',properties:{moves:{type:'number'},bare:{type:'boolean',description:'Skip the Fovea overlays and panels, to measure the base app alone.'},trace:{type:'boolean',description:'Also record a Chromium trace to fspy-perf-trace.json in the temp folder.'}}},
   run:a=>call('perf',{moves:a.moves,bare:!!a.bare,trace:!!a.trace}).then(text)},
  {name:'fspy_dom',description:'Return the HTML of the first element of the test window that matches a CSS selector (at most 40000 characters), to check markup while restyling.',
   inputSchema:{type:'object',properties:{selector:{type:'string'}},required:['selector']},
   run:a=>call('dom',{selector:a.selector}).then(text)},
  {name:'fspy_scale_state',description:'Read the active tool, origin, scale anchor and scale handle offsets of the test window.',
   inputSchema:{type:'object',properties:{}},
   run:()=>call('scaleState').then(text)},
  {name:'fspy_set_window_size',description:'Resize the test window content area (800-3840 x 768-2160) to check layouts.',
   inputSchema:{type:'object',properties:{width:{type:'integer'},height:{type:'integer'}},required:['width','height']},
   run:a=>call('resize',{width:a.width,height:a.height}).then(text)},
  {name:'fspy_close_test_instance',description:'Close the Fovea test window and discard its temporary project copies.',
   inputSchema:{type:'object',properties:{}},
   run:()=>app?call('quit').then(()=>text('Closed')):text('No test instance is running')}
];

// --- MCP over stdio (newline-delimited JSON-RPC 2.0) -----------------------------------
const send=m=>process.stdout.write(JSON.stringify(m)+'\n');
function handle(msg){
  const reply=result=>msg.id!==undefined&&send({jsonrpc:'2.0',id:msg.id,result});
  const fail=(code,message)=>msg.id!==undefined&&send({jsonrpc:'2.0',id:msg.id,error:{code,message}});
  switch(msg.method){
    case 'initialize':
      client=String((msg.params&&msg.params.clientInfo&&msg.params.clientInfo.name)||'').slice(0,60);beacon();
      return reply({protocolVersion:(msg.params&&msg.params.protocolVersion)||'2025-06-18',capabilities:{tools:{}},
        serverInfo:{name:'fspy-ux',version:VERSION},
        instructions:'Fovea UX testing. Start with fspy_list_test_projects and fspy_open_test_project; then use fspy_get_state and fspy_screenshot to observe, and fspy_set_tool / fspy_set_guide to act. Everything happens in a separate test window on copies of the projects.'});
    case 'ping':return reply({});
    case 'tools/list':return reply({tools:tools.map(t=>({name:t.name,description:t.description,inputSchema:t.inputSchema}))});
    case 'tools/call':{
      const t=tools.find(x=>x.name===(msg.params&&msg.params.name));
      if(!t)return fail(-32602,'Unknown tool');
      return Promise.resolve().then(()=>t.run((msg.params&&msg.params.arguments)||{}))
        .then(reply,e=>reply({content:[{type:'text',text:String(e&&e.message||e)}],isError:true}));
    }
    default:
      if(msg.id!==undefined&&msg.method)fail(-32601,'Method not found: '+msg.method);
  }
}
let input='';
process.stdin.setEncoding('utf8');
process.stdin.on('data',chunk=>{
  input+=chunk;let i;
  while((i=input.indexOf('\n'))>=0){
    const line=input.slice(0,i).trim();input=input.slice(i+1);if(!line)continue;
    let msg;try{msg=JSON.parse(line);}catch(e){send({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});continue;}
    try{handle(msg);}catch(e){log(e.stack);}
  }
});
process.stdin.on('end',()=>{cleanup();process.exit(0);});
['SIGINT','SIGTERM'].forEach(s=>process.on(s,()=>{cleanup();process.exit(0);}));
process.on('exit',()=>{try{fs.unlinkSync(beaconFile);}catch(e){}});
beacon();
log('ready ('+exe+')');
