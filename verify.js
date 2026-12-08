'use strict';
const fs=require('fs'), vm=require('vm'), assert=require('assert'), path=require('path');
const resources=path.join(process.argv[2],'resources');
const b=fs.readFileSync(path.join(resources,'app.asar'));
const head=JSON.parse(b.toString('utf8',16,16+b.readUInt32LE(12)));
function get(file){const e=head.files.build.files[file],p=8+b.readUInt32LE(4)+Number(e.offset);return b.toString('utf8',p,p+e.size);}
const sandbox={window:{},require:require};vm.createContext(sandbox);
for(const name of ['desk.js','gui.js','main.js','fit.js'])new vm.Script(get(name));
vm.runInContext(get('fit.js'),sandbox);
vm.runInContext(get('gui.js').replace('n(n.s=142)','window.modules=e;window.load=n'),sandbox);
const w=sandbox.window;
const findModule=signature=>w.modules.findIndex(fn=>fn.toString().includes(signature));
const solver=w.load(findModule('static solve2VP')).default;
const f=fs.readFileSync(path.join(resources,'example.fspy'));
const s=JSON.parse(f.toString('utf8',16,16+f.readUInt32LE(8)));
const img={width:s.cameraParameters.imageWidth,height:s.cameraParameters.imageHeight};
const solve=marks=>solver.solve2VP(s.calibrationSettingsBase,s.calibrationSettings2VP,s.controlPointsStateBase,s.controlPointsState2VP,img,marks).cameraParameters;
const baseline=solve([]);
assert(Math.abs(baseline.horizontalFieldOfView-s.cameraParameters.horizontalFieldOfView)<1e-8);
const axis=s.calibrationSettingsBase.firstVanishingPointAxis[0];
const line=s.controlPointsStateBase.firstVanishingPoint.lineSegments[0];
const mark={axis,a:line[0],b:{x:line[1].x+.015,y:line[1].y},used:false};
assert.deepStrictEqual(solve([mark]),baseline);
const fitted=solve([Object.assign({},mark,{used:true})]);
assert(fitted && Math.abs(fitted.horizontalFieldOfView-baseline.horizontalFieldOfView)>1e-5);
assert.deepStrictEqual(solve([]),baseline);
const reducer=w.load(findModule('case "STUDIO_MARKS"')).globalSettings;
const saved=reducer(s.globalSettings,{type:'STUDIO_MARKS',items:[mark]});
assert.strictEqual(saved.studioMarks.length,1);
assert.strictEqual(reducer(saved,{type:'SET_IMAGE'}).studioMarks.length,0);
assert.deepStrictEqual(reducer(s.globalSettings,{type:'LOAD_STATE',savedState:{globalSettings:JSON.parse(JSON.stringify(saved))}}).studioMarks[0].axis,axis);
console.log('PASS: original camera, check-only marks, multi-line fit, exclusion, saved settings and reset.');

const handlers=get('gui.js').match(/onDragStart:e=>\{const p=this\.props\.absolutePosition;[\s\S]*?this\.setState\(\{isDragging:false\}\)\}/)[0];
const point={props:{absolutePosition:{x:10,y:20},onControlPointDrag(p){point.latest=p;}},setState(){}};
const callbacks=Function('return ({'+handlers+'})').call(point);
const evt=(x,shift)=>({evt:{clientX:x,clientY:50,shiftKey:shift},target:{position(){}}});
callbacks.onDragStart(evt(100,false));callbacks.onDragMove(evt(110,false));
callbacks.onDragMove(evt(120,true));assert.equal(point.latest.x,21);
callbacks.onDragMove(evt(123,false));callbacks.onDragEnd(evt(123,false));assert.equal(point.latest.x,24);
console.log('PASS: calibration Shift transitions keep the same anchor and commit the final position.');
vm.runInContext(get('space.js'),sandbox);
const baseReducer=w.load(findModule('case a.ActionTypes.SET_ORIGIN:')).default || w.load(findModule('case a.ActionTypes.SET_ORIGIN:')).controlPointsStateBase;
const originReducer=(prev,action)=>Object.assign({},prev,{controlPointsStateBase:baseReducer(prev.controlPointsStateBase,action)});
for(const distanceAxis of [null,'xPositive']){
  const test=JSON.parse(JSON.stringify(s));test.image=img;
  test.calibrationSettingsBase.referenceDistanceAxis=distanceAxis;
  test.calibrationSettingsBase.referenceDistance=200;
  test.calibrationSettingsBase.referenceDistanceUnit='Centimeters';
  const wb=test.globalSettings.workbench={guide:{center:[1,2,.5],size:[4,2,1]}};
  const calc=x=>solver.solve2VP(x.calibrationSettingsBase,x.calibrationSettings2VP,x.controlPointsStateBase,x.controlPointsState2VP,img,[]).cameraParameters;
  const before=calc(test);assert(before);
  let after=test;
  for(const pos of [{x:.48,y:.53},{x:.64,y:.42}])after=w.spaceTools.reduceOrigin(originReducer,after,{type:'SET_ORIGIN',position:pos},solver);
  const camera=calc(after);assert(camera);
  for(const kind of ['Box','XYGridFloor','YZGridFloor','ZXGridFloor']){
    const vertices=w.spaceTools.geometry(kind,wb.guide).pts,changed=w.spaceTools.geometry(kind,after.globalSettings.workbench.guide).pts;
    vertices.forEach((v,i)=>{const a=w.spaceTools.project(before,v),t=w.spaceTools.project(camera,changed[i]);assert(a&&t&&Math.hypot(a.x-t.x,a.y-t.y)<1e-9);});
  }
  assert.deepEqual(after.globalSettings.workbench.guide.size,[4,2,1]);
}
console.log('PASS: repeated origin changes preserve all box and grid projections and dimensions, including a 200 cm reference.');
{ // Flipping or swapping vanishing point axes keeps every guide where it was in the photo.
  const axisReducer=(prev,action)=>{const b=Object.assign({},prev.calibrationSettingsBase);if(action.type==='SET_FIRST_VANISHING_POINT_AXIS')b.firstVanishingPointAxis=action.axis;else b.secondVanishingPointAxis=action.axis;return Object.assign({},prev,{calibrationSettingsBase:b});};
  const flip=a=>a.indexOf('Negative')>0?a.replace('Negative','Positive'):a.replace('Positive','Negative');
  const calc=x=>solver.solve2VP(x.calibrationSettingsBase,x.calibrationSettings2VP,x.controlPointsStateBase,x.controlPointsState2VP,img,[]).cameraParameters;
  const key=(cam,pts)=>pts.map(v=>{const q=w.spaceTools.project(cam,v);return q?q.x.toFixed(6)+','+q.y.toFixed(6):'x';}).sort().join(' ');
  for(const kind of ['Box','XYGridFloor','YZGridFloor','ZXGridFloor']){
    const test=JSON.parse(JSON.stringify(s));test.image=img;test.globalSettings.overlay3DGuide=kind;
    test.globalSettings.workbench={guide:{center:[1,2,.5],size:[4,2,1]}};
    const first=test.calibrationSettingsBase.firstVanishingPointAxis,second=test.calibrationSettingsBase.secondVanishingPointAxis;
    const free=['x','y','z'].find(l=>l!==first[0]&&l!==second[0]);
    let after=test;
    for(const action of [{type:'SET_FIRST_VANISHING_POINT_AXIS',axis:flip(first)},{type:'SET_SECOND_VANISHING_POINT_AXIS',axis:free+'Positive'}]){
      const before=after;after=w.spaceTools.reduceOrigin(axisReducer,before,action,solver);
      const g0=w.spaceTools.geometry(before.globalSettings.overlay3DGuide,before.globalSettings.workbench.guide).pts,g1=w.spaceTools.geometry(after.globalSettings.overlay3DGuide,after.globalSettings.workbench.guide).pts;
      assert.equal(key(calc(before),g0),key(calc(after),g1),kind+' moved after '+action.type);
      assert(after.solverResult&&key(after.solverResult.cameraParameters,g1)===key(calc(after),g1),'the new camera is stored with the remapped guide (no one-frame jump)');
    }
    // Swap the first two axes with the dropdowns: the middle step is an invalid assignment.
    const swap=JSON.parse(JSON.stringify(test));swap.image=img;let mid=swap;
    for(const action of [{type:'SET_FIRST_VANISHING_POINT_AXIS',axis:second},{type:'SET_SECOND_VANISHING_POINT_AXIS',axis:first}])mid=w.spaceTools.reduceOrigin(axisReducer,mid,action,solver);
    assert(!calc(w.spaceTools.reduceOrigin(axisReducer,swap,{type:'SET_FIRST_VANISHING_POINT_AXIS',axis:second},solver))&&calc(mid),'swap passes through an invalid state');
    const s0=w.spaceTools.geometry(swap.globalSettings.overlay3DGuide,swap.globalSettings.workbench.guide).pts,s1=w.spaceTools.geometry(mid.globalSettings.overlay3DGuide,mid.globalSettings.workbench.guide).pts;
    assert.equal(key(calc(swap),s0),key(calc(mid),s1),kind+' moved after a two-step swap');
  }
  console.log('PASS: flipping and swapping axes (also through an invalid step) keeps the box and every grid plane in place, without a stale frame.');
}
{ // Changing the scale reference rescales the guide so it stays on the same pixels.
  const refReducer=(prev,action)=>{const b=Object.assign({},prev.calibrationSettingsBase);if(action.type==='SET_REFERENCE_DISTANCE')b.referenceDistance=action.distance;else if(action.type==='SET_REFERENCE_DISTANCE_AXIS')b.referenceDistanceAxis=action.axis;return Object.assign({},prev,{calibrationSettingsBase:b});};
  const calc=x=>solver.solve2VP(x.calibrationSettingsBase,x.calibrationSettings2VP,x.controlPointsStateBase,x.controlPointsState2VP,img,[]).cameraParameters;
  for(const kind of ['Box','ZXGridFloor']){
    const test=JSON.parse(JSON.stringify(s));test.image=img;test.globalSettings.overlay3DGuide=kind;
    test.calibrationSettingsBase.referenceDistanceAxis=null;test.calibrationSettingsBase.referenceDistance=200;test.calibrationSettingsBase.referenceDistanceUnit='Centimeters';
    test.globalSettings.workbench={guide:{center:[1,2,.5],size:[4,2,1]}};
    let after=test;
    for(const action of [{type:'SET_REFERENCE_DISTANCE_AXIS',axis:'xPositive'},{type:'SET_REFERENCE_DISTANCE',distance:350},{type:'SET_REFERENCE_DISTANCE',distance:90}]){
      const before=after;after=w.spaceTools.reduceOrigin(refReducer,before,action,solver);
      const g0=w.spaceTools.geometry(kind,before.globalSettings.workbench.guide).pts,g1=w.spaceTools.geometry(kind,after.globalSettings.workbench.guide).pts;
      g0.forEach((v,i)=>{const a=w.spaceTools.project(calc(before),v),t=w.spaceTools.project(calc(after),g1[i]);assert(a&&t&&Math.hypot(a.x-t.x,a.y-t.y)<1e-9,kind+' moved after '+action.type);});
    }
    const r=after.globalSettings.workbench.guide.size[0]/4;assert(Math.abs(r-1)>1e-3&&after.globalSettings.workbench.guide.size.every((v,i)=>Math.abs(v/[4,2,1][i]-r)<1e-9),'size scales uniformly');
  }
  console.log('PASS: changing the scale reference keeps the box and grids on the same pixels.');
}
{ // Free scale anchor: it stays put when the origin moves, is read on the ground plane, and the
  // handles stay on the photo before the vanishing point.
  const calc=x=>solver.solve2VP(x.calibrationSettingsBase,x.calibrationSettings2VP,x.controlPointsStateBase,x.controlPointsState2VP,img,[]).cameraParameters;
  const refReducer=(prev,action)=>{const b=Object.assign({},prev.calibrationSettingsBase);if(action.type==='SET_REFERENCE_DISTANCE')b.referenceDistance=action.distance;else if(action.type==='SET_REFERENCE_DISTANCE_AXIS')b.referenceDistanceAxis=action.axis;return Object.assign({},originReducer(prev,action),{calibrationSettingsBase:b});};
  const test=JSON.parse(JSON.stringify(s));test.image=img;test.globalSettings.workbench={};
  test.calibrationSettingsBase.referenceDistanceAxis=null;
  const free=calc(test);test.solverResult={cameraParameters:free};
  const anchorBefore=test.controlPointsStateBase.referenceDistanceAnchor;
  let st=w.spaceTools.reduceOrigin(refReducer,test,{type:'SET_ORIGIN',position:{x:.4,y:.6}},solver);
  assert.deepEqual(st.controlPointsStateBase.referenceDistanceAnchor,anchorBefore,'the anchor does not follow the origin');
  st=test;
  for(const axis of ['xPositive','yPositive','zPositive']){
    // A ground point away from the origin and a known length L along the axis from it.
    const P=[1.5,-.8,0],L=.9,Q=P.slice();Q['xyz'.indexOf(axis[0])]+=L;
    const p=w.spaceTools.project(free,P),q=w.spaceTools.project(free,Q);
    let t=Object.assign({},test,{calibrationSettingsBase:Object.assign({},test.calibrationSettingsBase,{referenceDistanceAxis:axis,referenceDistance:2.7})});
    t=w.spaceTools.reduceOrigin(refReducer,t,{type:'SET_REFERENCE_DISTANCE_ANCHOR',position:{x:p.x,y:p.y}},solver);
    const range=w.spaceTools.referenceRange(free,axis,t.controlPointsStateBase.referenceDistanceAnchor,img);
    const vi=free.vanishingPointAxes.findIndex(z=>z[0]===axis[0]),vp=free.vanishingPoints[vi],M=Math.max(img.width,img.height),vr={x:.5+vp.x*M/(2*img.width),y:.5-vp.y*M/(2*img.height)};
    const vd=Math.hypot(vr.x-p.x,vr.y-p.y),u=[(vr.x-p.x)/vd,(vr.y-p.y)/vd],len=(q.x-p.x)*u[0]+(q.y-p.y)*u[1];
    assert(range&&Math.abs(Math.hypot(q.x-p.x,q.y-p.y)-Math.abs(len))<1e-9&&len>range[0]&&len<range[1],axis+' handle in range');
    t=w.spaceTools.reduceOrigin(refReducer,t,{type:'ADJUST_REFERENCE_DISTANCE_HANDLE',handleIndex:0,position:len},solver);
    t=w.spaceTools.reduceOrigin(refReducer,t,{type:'ADJUST_REFERENCE_DISTANCE_HANDLE',handleIndex:1,position:0},solver);
    const scaled=calc(t),k=Math.hypot(...[0,1,2].map(i=>scaled.viewTransform.rows[i][3]))/Math.hypot(...[0,1,2].map(i=>free.viewTransform.rows[i][3]));
    assert(Math.abs(k-2.7/L)<1e-6,axis+': the reference starts at the anchor on the ground (k='+k+')');
    // A handle dragged far away stops on the photo, before the vanishing point.
    t=w.spaceTools.reduceOrigin(refReducer,t,{type:'ADJUST_REFERENCE_DISTANCE_HANDLE',handleIndex:0,position:50},solver);
    const off=t.controlPointsStateBase.referenceDistanceHandleOffsets[0],an=t.controlPointsStateBase.referenceDistanceAnchor;
    const hx=an.x+off*u[0],hy=an.y+off*u[1];assert(off<50&&hx>=0&&hx<=1&&hy>=0&&hy<=1,axis+' handle kept on the photo');
  }
  const out=w.spaceTools.reduceOrigin(refReducer,test,{type:'SET_REFERENCE_DISTANCE_ANCHOR',position:{x:1.7,y:-.2}},solver).controlPointsStateBase.referenceDistanceAnchor;
  assert(out.x===1&&out.y===0,'anchor kept on the photo');
  console.log('PASS: free scale anchor on the ground for X, Y and Z; handles and anchor stay on the photo.');
}

