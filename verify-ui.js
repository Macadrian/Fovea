'use strict';
// Exercise the shipped renderer with an example project and isolated desktop adapters.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const resources=path.join(process.argv[2],'resources'),b=fs.readFileSync(path.join(resources,'app.asar'));
const tree=JSON.parse(b.toString('utf8',16,16+b.readUInt32LE(12)));
function read(name){const e=tree.files.build.files[name],start=8+b.readUInt32LE(4)+Number(e.offset);return b.toString('utf8',start,start+e.size);}
const elements=[], ids=new Map(),winEvents={}, pending=[];
function element(tag){
  const classes=new Set();
  const el={tag,style:{},dataset:{},children:[],classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k),add:k=>classes.add(k),remove:(...keys)=>keys.forEach(k=>classes.delete(k))},
    setAttribute(k,v){this[k]=v;},contains(){return false;},appendChild(child){this.children.push(child);if(child.id)ids.set(child.id,child);},getContext(){return new Proxy({},{get:(_,key)=>key==='measureText'?()=>({width:40}):()=>{}});}};
  elements.push(el);return el;
}
for(const match of read('index.html').matchAll(/<(\w+)([^<>]*)>/g)){
  const el=element(match[1]);
  for(const a of match[2].matchAll(/(id|value|data-[a-z]+)="([^"]*)"/g)){if(a[1]==='id')ids.set(a[2],el);else if(a[1]==='value')el.value=a[2];else el.dataset[a[1].slice(5)]=a[2];}
}
function select(query){const m=query.match(/\[data-(\w+)(?:="(.*?)")?\]/);return elements.filter(el=>el.dataset[m[1]]!==undefined&&(!m[2]||el.dataset[m[1]]===m[2]));}
const bytes=fs.readFileSync(path.join(resources,'example.fspy')),saved=JSON.parse(bytes.toString('utf8',16,16+bytes.readUInt32LE(8)));
const state=Object.assign({},saved,{image:{url:null,width:800,height:500},solverResult:{cameraParameters:saved.cameraParameters},uiState:{}});
const img={getBoundingClientRect:()=>({left:100,top:60,width:800,height:500})};
const document={body:element('body'),createElement:element,querySelectorAll:select,querySelector:q=>q.includes('#center-panel')?(state.image.url?img:null):select(q)[0],getElementById:id=>ids.get(id),addEventListener(){}};
ids.get('showChecks').checked=true;
const store={getState:()=>state,subscribe(cb){this.listener=cb;},dispatch(action){if(action.type==='WORKBENCH')state.globalSettings.workbench=Object.assign({},state.globalSettings.workbench,action.fields);if(action.type==='SET_OVERLAY_3D_GUIDE')state.globalSettings.overlay3DGuide=action.overlay3DGuide;if(action.type==='STUDIO_MARKS')state.globalSettings.studioMarks=action.items;this.listener();}};
let menuClick=false;
const fakeRemote={Menu:{getApplicationMenu:()=>({items:[{id:'open-example-project',click:()=>{menuClick=true;}}]})},getCurrentWindow:()=>({})};
const window={studioStore:store,addEventListener:(type,cb)=>{const prev=winEvents[type];winEvents[type]=prev?e=>{prev(e);cb(e);}:cb;}};
document.documentElement={};document.createTreeWalker=()=>({nextNode:()=>null});
elements.forEach(el=>el.querySelectorAll=()=>[]);
ids.set('center-panel',{getBoundingClientRect:img.getBoundingClientRect});
const sandbox={window,document,NodeFilter:{SHOW_TEXT:4},devicePixelRatio:1,localStorage:{getItem:()=>'es',setItem(){}},
require:()=>({remote:fakeRemote,ipcRenderer:{on(){},send(){}}}),requestAnimationFrame:cb=>pending.push(cb),setTimeout};
for(const f of ['space.js','detect.js','i18n.js','desk.js'])vm.runInNewContext(read(f),sandbox);
function flush(){while(pending.length)pending.shift()();}
flush();assert.equal(ids.get('welcome').hidden,false);
select('[data-file="open-example-project"]')[0].onclick();assert(menuClick);
state.image.url='example';store.listener();flush();assert(ids.get('welcome').hidden);
select('[data-mode="check"]')[0].onclick();ids.get('draw').onclick();
const canvas=ids.get('studioCanvas');canvas.onclick({clientX:150,clientY:80});canvas.onclick({clientX:220,clientY:130});flush();
assert.equal(state.globalSettings.studioMarks.length,1);assert.equal(state.globalSettings.studioMarks[0].axis,'z');
canvas.onmousedown({clientX:150,clientY:80,button:0,preventDefault(){}});winEvents.mousemove({clientX:180,clientY:90});winEvents.mouseup();flush();
assert.equal(state.globalSettings.studioMarks[0].a.x,0.1);
select('[data-mode="cam"]')[0].onclick();assert.equal(ids.get('heading').textContent,'Cámara');
assert(ids.get('metrics').children.length>=2);
console.log('PASS: start screen, example action, workspace modes, trace, edit endpoints, camera inspector.');

select('[data-mode="cal"]')[0].onclick();
assert.equal(canvas.style.visibility,'visible');assert.equal(canvas.style.pointerEvents,'none');
select('[data-mode="guide"]')[0].onclick();flush();
const spatial=ids.get('spatial');spatial.getBoundingClientRect=img.getBoundingClientRect;
const cam=state.solverResult.cameraParameters,geom=window.spaceTools;
function resizeFace(sign,amount,alt){
  const old=state.globalSettings.workbench&&state.globalSettings.workbench.guide||geom.defaults;
  const from=old.center.slice();from[0]+=sign*old.size[0]/2;
  const to=from.slice();to[0]+=amount;
  const pixel=v=>{const q=geom.project(cam,v);return {clientX:100+q.x*800,clientY:60+q.y*500};};
  spatial.onmousedown(Object.assign(pixel(from),{button:0,altKey:alt}));winEvents.mousemove(pixel(to));winEvents.mouseup();flush();
  const next=state.globalSettings.workbench.guide;
  assert(Math.abs(next.size[0]-old.size[0]-sign*amount*(alt?2:1))<1e-6);
  assert(Math.abs(next.center[0]-old.center[0]-(alt?0:amount/2))<1e-6);
}
resizeFace(1,.2,false);resizeFace(-1,-.1,true);
{ // Same tool: the centre diamond moves the guide without resizing it.
  const old=state.globalSettings.workbench.guide,q=geom.project(cam,old.center),at={clientX:100+q.x*800,clientY:60+q.y*500};
  spatial.onmousedown(Object.assign({},at,{button:0}));winEvents.mousemove({clientX:at.clientX+30,clientY:at.clientY+10});winEvents.mouseup();flush();
  const next=state.globalSettings.workbench.guide;
  assert.deepEqual(next.size,old.size);assert(Math.hypot(...next.center.map((v,i)=>v-old.center[i]))>1e-3,'centre drag moves the guide');
}
select('[data-mode="crop"]')[0].onclick();assert.equal(spatial.style.pointerEvents,'auto');
console.log('PASS: persistent validation, crop selection, anchored and symmetrical box handles and centre move in one guide tool.');
select('[data-mode="cal"]')[0].onclick();flush();
const pop=ids.get('prefsPop');assert(ids.get('prefsBtn'),'settings button in the options bar');assert.equal(ids.get('detectCard').hidden,false);
const prefsBody=()=>pop.children.filter(c=>c.className==='prefsBody').pop(); // the fake DOM keeps old children
assert.deepEqual(prefsBody().children[0].children.map(b=>b.dataset.section),['general','canvas','calibration','detection','blender']);
prefsBody().children[0].children.find(b=>b.dataset.section==='detection').onclick();
const detectRow=prefsBody().children[1].children.find(c=>c.className==='popRow check');detectRow.children[0].checked=false;detectRow.children[0].onchange();flush();
assert.equal(ids.get('detectCard').hidden,true);
console.log('PASS: settings dialog sections; Detection section disables perspective detection.');
{ // Measure: ground distance and height recover the world lengths that produced the image points.
  const cam=state.solverResult.cameraParameters,P=v=>window.spaceTools.project(cam,v),xy=v=>{const q=P(v);return [q.x,q.y];};
  const ground=window.fspyUx.measure({a:xy([0,0,0]),b:xy([1.5,.5,0]),mode:'XY',keep:false});
  assert(Math.abs(ground.length-Math.hypot(1.5,.5))<1e-3,JSON.stringify(ground));
  const height=window.fspyUx.measure({a:xy([.3,.2,0]),b:xy([.3,.2,.8]),mode:'Z',keep:false});
  assert(Math.abs(height.length-.8)<1e-3,JSON.stringify(height));
  const wall=window.fspyUx.measure({a:xy([0,0,0]),b:xy([.4,0,.9]),mode:'XZ'});
  assert(Math.abs(wall.length-Math.hypot(.4,.9))<1e-3);assert.equal(state.globalSettings.workbench.measures.length,1);
  // A click 3 px from an existing end snaps onto it; Shift does not.
  select('[data-mode="measure"]')[0].onclick();flush();
  const first=state.globalSettings.workbench.measures[0].a,px=q=>({clientX:100+q.x*800,clientY:60+q.y*500,button:0});
  const near=Object.assign(px(first),{clientX:px(first).clientX+3,clientY:px(first).clientY+2});spatial.onmousedown(near);winEvents.mouseup(near);spatial.onmousedown(px({x:.7,y:.4}));flush();
  const second=state.globalSettings.workbench.measures[1];
  assert(second&&second.a.x===first.x&&second.a.y===first.y,JSON.stringify([first,second]));
  // Dragging an end edits that measure instead of starting a new one.
  const count=state.globalSettings.workbench.measures.length,end=state.globalSettings.workbench.measures[1].b;
  spatial.onmousedown(px(end));winEvents.mousemove(px({x:.75,y:.45}));winEvents.mouseup(px({x:.75,y:.45}));flush();
  const edited=state.globalSettings.workbench.measures[1].b;
  assert.equal(state.globalSettings.workbench.measures.length,count);assert(Math.abs(edited.x-.75)<1e-9&&Math.abs(edited.y-.45)<1e-9,JSON.stringify(edited));
  console.log('PASS: measure tool recovers ground, wall and height lengths; ends snap to existing ones and can be dragged.');
}
{ // Camera page: placement rows agree with the solved camera transform.
  select('[data-mode="cam"]')[0].onclick();flush();
  const C=state.solverResult.cameraParameters.cameraTransform.rows;
  const rows=ids.get('metrics').children.map(r=>r.children.map(c=>c.textContent));
  const row=names=>rows.find(r=>names.indexOf(r[0])>=0);
  const height=row(['Camera height','Altura de cámara']),dist=row(['Distance to origin','Distancia al origen']),tilt=row(['Tilt','Inclinación']);
  assert(height&&dist&&tilt,JSON.stringify(rows));
  assert(Math.abs(parseFloat(height[1])-C[2][3])<Math.max(.01,Math.abs(C[2][3])*.002),height[1]);
  assert(Math.abs(parseFloat(dist[1])-Math.hypot(C[0][3],C[1][3],C[2][3]))<.05,dist[1]);
  assert(Math.abs(parseFloat(tilt[1])-Math.asin(-C[2][2])*180/Math.PI)<.06,tilt[1]);
  console.log('PASS: camera page reports height, distance and tilt of the solved camera.');
}
