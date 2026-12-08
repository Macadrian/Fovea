'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=process.argv[2], source=fs.readFileSync(path.join(root,'resources','app.asar'));
if(crypto.createHash('sha256').update(source).digest('hex')!=='919f79ee8970850ab961e036a1c15de6449565ba69b303f2cf3ec08405646eb1')throw Error('Unsupported fSpy build');
const start=8+source.readUInt32LE(4);
const tree=JSON.parse(source.toString('utf8',16,16+source.readUInt32LE(12)));
const blocks=[], operations=[];
function literal(b){b=Buffer.from(b);blocks.push(b);operations.push([-1,b.length]);}
function copy(offset,length){operations.push([offset,length]);}
const files=tree.files.build.files;
let dataLength=source.length-start;
function addFile(name,parts){
  let size=0;
  for(const part of parts){if(Array.isArray(part)){copy(part[0],part[1]);size+=part[1];}else{literal(part);size+=Buffer.byteLength(part);}}
  files[name]={size,offset:String(dataLength)};dataLength+=size;
}
function patch(name,edits){
  const entry=files[name],base=start+Number(entry.offset),old=source.subarray(base,base+entry.size);
  const spans=edits.map(([match,replacement])=>{
    const offset=old.indexOf(match);
    if(offset<0 || old.indexOf(match,offset+1)>=0)throw Error('Patch mismatch: '+match);
    return {offset,match,replacement};
  }).sort((a,b)=>a.offset-b.offset);
  let pos=0;const parts=[];
  for(const e of spans){parts.push([base+pos,e.offset-pos],e.replacement);pos=e.offset+Buffer.byteLength(e.match);}
  parts.push([base+pos,old.length-pos]);addFile(name,parts);
}
copy(start,source.length-start);
patch('gui.js',[
 // Dropdowns built every option (the camera list has hundreds) on each state change while closed.
 ['{ref:this.scrollContainerRef,style:e},this.props.options.map(','{ref:this.scrollContainerRef,style:e},(this.state.menuIsVisible?this.props.options:[]).map('],
 // The origin is drawn over the scale anchor: while they coincide, a drag moves the origin and uncovers the anchor.
 ["i.createElement(o.default,{absolutePosition:this.rel2AbsPoint(this.props.controlPointsStateBase.origin),dragCallback:e=>{this.didDragControlPoint(e),this.props.callbacks.onOriginDrag(this.abs2RelPoint(e))}}),this.renderReferenceDistanceControl())","this.renderReferenceDistanceControl(),i.createElement(o.default,{absolutePosition:this.rel2AbsPoint(this.props.controlPointsStateBase.origin),dragCallback:e=>{this.didDragControlPoint(e),this.props.callbacks.onOriginDrag(this.abs2RelPoint(e))}}))"],
// Scale reference: a free anchor (fSpy's unfinished referenceDistanceAnchorEnabled), read on the ground plane
// (XY through the origin) for every reference axis, so the measured edge does not have to start at the origin.
 ['class i{}t.default=i,i.referenceDistanceAnchorEnabled=!1','class i{}t.default=i,i.referenceDistanceAnchorEnabled=!0'],
 ['referenceDistanceAnchor:a.default.referenceDistanceAnchorEnabled?{x:.5080116846430406,y:.6779647921622778}:o','referenceDistanceAnchor:o'],
 ['case i.Axis.PositiveX:p.y=1,g.z=1,v.x=1;break;case i.Axis.PositiveY:p.x=1,g.z=1,v.y=1;break;case i.Axis.PositiveZ:p.x=1,g.y=1,v.z=1}','case i.Axis.PositiveX:p.x=1,g.y=1,v.x=1;break;case i.Axis.PositiveY:p.x=1,g.y=1,v.y=1;break;case i.Axis.PositiveZ:p.x=1,g.y=1,v.z=1}'],
 ['o=(a+1)%3,s=(a+2)%3,l=this.props.controlPointsStateBase.referenceDistanceAnchor','o=t.vanishingPointAxes.findIndex(q=>q[0]==="x"),s=t.vanishingPointAxes.findIndex(q=>q[0]==="y"),l=this.props.controlPointsStateBase.referenceDistanceAnchor'],
 ['return i.createElement(s.Group,null,i.createElement(l.default,{points:[n,r],color:o.Palette.referenceDistanceControlColor,dimmed:!0}),i.createElement(a.default,','return i.createElement(s.Group,null,i.createElement(a.default,'],
 ['t.default=f,f.EXAMPLE_PROJECT_FILENAME=','t.default=f,window.fspyProjectFile=f,f.EXAMPLE_PROJECT_FILENAME='],
 ['createStore)(r.default,','createStore)((prev,action)=>window.spaceTools.reduceOrigin(r.default,prev,action,window.studioSolver),'],
["onDragStart:e=>{this.setState(Object.assign({},this.state,{isDragging:!0,dragPosition:{x:e.target.x(),y:e.target.y()},previousDragPosition:{x:e.target.x(),y:e.target.y()}})),this.onDragPositionChanged()},onDragMove:e=>{const t=e.target.x()-this.state.previousDragPosition.x,n=e.target.y()-this.state.previousDragPosition.y,i={x:this.state.dragPosition.x+this.state.dragDamping*t,y:this.state.dragPosition.y+this.state.dragDamping*n};this.setState(Object.assign({},this.state,{dragPosition:i,previousDragPosition:{x:e.target.x(),y:e.target.y()}})),this.onDragPositionChanged()},onDragEnd:e=>{this.setState(Object.assign({},this.state,{previousDragPosition:{x:e.target.x(),y:e.target.y()},isDragging:!1})),this.onDragPositionChanged()}", "onDragStart:e=>{const p=this.props.absolutePosition;this.livePoint={x:p.x,y:p.y};this.rawPoint={x:e.evt.clientX,y:e.evt.clientY};this.setState({isDragging:true})},onDragMove:e=>{if(!this.livePoint)return;const q={x:e.evt.clientX,y:e.evt.clientY},k=typeof window!=='undefined'&&window.fspyFine?window.fspyFine.k(e.evt):(e.evt.shiftKey?0.1:1);this.livePoint={x:this.livePoint.x+k*(q.x-this.rawPoint.x),y:this.livePoint.y+k*(q.y-this.rawPoint.y)};this.rawPoint=q;e.target.position(this.livePoint);this.props.onControlPointDrag(this.livePoint);if(typeof window!=='undefined'&&window.fspyFine){const c=e.target.getStage().container().getBoundingClientRect(),a=e.target.getAbsolutePosition();window.fspyFine.show(e.evt,c.left+a.x,c.top+a.y);}},onDragEnd:e=>{if(typeof window!=='undefined'&&window.fspyFine)window.fspyFine.hide();if(this.livePoint){e.target.position(this.livePoint);this.props.onControlPointDrag(this.livePoint)}this.livePoint=null;this.setState({isDragging:false})}"],
["style:{willChange:\"transform\",width:\"180px\"", "style:{pointerEvents:\"none\",willChange:\"transform\",width:\"180px\""],
 ['e?null:i.createElement(v.default,{onClickedLoadExampleProject:this.props.onOpenExampleProjectPressed})','null'],
 ['let r=this.pad,a=r,o=r,s=1;return e/t>', 'const rect=this.props.globalSettings.view||this.props.globalSettings.workbench&&this.props.globalSettings.workbench.frame;if(rect)return window.spaceTools.frame(rect,e,t,n,i,this.pad);let r=this.pad,a=r,o=r,s=1;return e/t>'],
 ['this.renderBox();case u.Overlay3DGuide.XYGridFloor:return this.renderGridFloor(l.Axis.PositiveZ);case u.Overlay3DGuide.YZGridFloor:return this.renderGridFloor(l.Axis.PositiveX);case u.Overlay3DGuide.ZXGridFloor:return this.renderGridFloor(l.Axis.PositiveY)','null;case u.Overlay3DGuide.XYGridFloor:case u.Overlay3DGuide.YZGridFloor:case u.Overlay3DGuide.ZXGridFloor:return null'],
 ['t.cameraPresets={"aps-c":','t.cameraPresets=window.fspyCameraPresets||{"aps-c":'],
 ['t.default=f,f.DEFAULT_CAMERA_DISTANCE_SCALE=10','window.studioSolver=f;t.default=f,f.DEFAULT_CAMERA_DISTANCE_SCALE=10'],
 ['static solve2VP(e,t,n,a,o){','static solve2VP(e,t,n,a,o,marks){'],
 // Every edit queued its own solve of both modes. One pending solve now serves all edits made before it
 // runs (it reads the latest state), and only the mode in use is solved: the other result was discarded.
 ['t.recalculateCalibrationResult=function(){return(e,t)=>{setTimeout(()=>{let n=t(),i=o.default.solve1VP(n.calibrationSettingsBase,n.calibrationSettings1VP,n.controlPointsStateBase,n.controlPointsState1VP,n.image),a=o.default.solve2VP(n.calibrationSettingsBase,n.calibrationSettings2VP,n.controlPointsStateBase,n.controlPointsState2VP,n.image),s=n.globalSettings.calibrationMode==r.CalibrationMode.OneVanishingPoint;e(l(s?i:a))},0)}}',
  't.recalculateCalibrationResult=function(){return(e,t)=>{if(o.default.fspyQueued)return;o.default.fspyQueued=!0;setTimeout(()=>{o.default.fspyQueued=!1;let n=t(),s=n.globalSettings.calibrationMode==r.CalibrationMode.OneVanishingPoint;e(l(s?o.default.solve1VP(n.calibrationSettingsBase,n.calibrationSettings1VP,n.controlPointsStateBase,n.controlPointsState1VP,n.image):o.default.solve2VP(n.calibrationSettingsBase,n.calibrationSettings2VP,n.controlPointsStateBase,n.controlPointsState2VP,n.image,n.globalSettings.studioMarks)))},0)}}'],
 ['if(!g)return u.errors=c,u;let v=', 'if(!g)return u.errors=c,u;g=window.studioFit(g,marks,e,[f,p],d,h);let v='],
 ['(o.appMiddleware,a.default));t.default=l','(o.appMiddleware,a.default));window.studioStore=l;t.default=l'],
 ['case i.ActionTypes.SET_OVERLAY_3D_GUIDE:', 'case "FSPY_VIEW":return Object.assign({},e,{view:t.rect});case "WORKBENCH":return Object.assign({},e,{workbench:Object.assign({},e.workbench,t.fields)});case "STUDIO_MARKS":return Object.assign({},e,{studioMarks:t.items});case "SET_IMAGE":if(window.fspyImageArrived)setTimeout(window.fspyImageArrived,0);return Object.assign({},e,{workbench:{},studioMarks:[],view:null});case i.ActionTypes.SET_OVERLAY_3D_GUIDE:'],
 ['actionTypesTriggeringRecalculation=[','actionTypesTriggeringRecalculation=["STUDIO_MARKS",'],
 ['actionTypesSettingNeedsSaveFlag=[','actionTypesSettingNeedsSaveFlag=["WORKBENCH","STUDIO_MARKS",']
]);
patch('main.js',[
 // Windows passes the double-clicked .fspy as an argument; fSpy only opened files on macOS (open-file).
 ['e?(f.CLI.run(process.argv),process.exit()):P()}','e?(f.CLI.run(process.argv),process.exit()):((()=>{const fp=process.argv.slice(1).find(a=>/[.]fspy$/i.test(a)&&require("fs").existsSync(a));fp&&(m=new r.OpenProjectMessage(require("path").resolve(fp),!1))})(),P())}'],
 // Interface scale (Settings > General) uses the layout zoom; fSpy reset it to 1 and locked it on load.
 ['h.setZoomFactor(1),h.setVisualZoomLevelLimits(1,1),h.setLayoutZoomLevelLimits(0,0)','h.setVisualZoomLevelLimits(1,1),h.setLayoutZoomLevelLimits(-2,3)'],
 ['this.menu=i.Menu.buildFromTemplate(r)','this.menu=require("./menu3.js")(this,r,i)'],
 ['t+=" - fSpy"','t+=" · Fovea"'],
 ['minWidth:800,minHeight:768,show:!1','minWidth:800,minHeight:768,frame:!1,show:!1,backgroundColor:"#1e1e1e"'],
 ['function T(e,t){if(null!==g)','function T(e,t){const closing=T.closing;T.closing=!1;if(!closing)return t(!1);if(null!==g)'],
 ['n.on("close",e=>{T(n,','n.on("close",e=>{T.closing=!0;T(n,'],
 ['t.manage(n),S=n;','t.manage(n),S=n;require("./uxbridge.js")(n,i,r);require("./splash.js").track(n);'],
 // Start-up splash (splash.js): it opens with the app, and the main window shows once its interface has drawn.
 ['function P(){let e,t=','function P(){require("./splash.js").start();let e,t='],
 ['n.on("ready-to-show",()=>{v(n),n.show(),n.focus(),','n.on("ready-to-show",()=>{v(n),require("./splash.js").ready(n),'],
 // Maximizing a hidden window shows it at once on Windows: lay it out at the work area while hidden, and
 // splash.js puts back the saved normal size and maximizes it when it shows. Left at the work area size
 // without maximizing, it looked full screen with rounded corners and restored to that size.
 ['manage:function(e){f.maximize&&t.isMaximized&&e.maximize(),','manage:function(e){f.maximize&&t.isMaximized&&(e.isVisible()?e.maximize():(e.fspyNormal=e.getBounds(),e.setBounds(require("electron").screen.getDisplayMatching(e.getBounds()).workArea))),'],
 // Data moves from "Fspy Workbench" to "Fovea" once. Electron may already have made its logs folder (the exe is named Fovea), so the
 // contents move one by one; if that fails before the settings are across, the old folder stays in use.
 ['!function(e){var t={};','require("electron").app.commandLine.appendSwitch("lang","en-US");require("electron").app.setPath("userData",process.env.FSPY_USER_DATA||(function(){var p=require("path"),f=require("fs"),a=require("electron").app.getPath("appData"),x=process.argv.indexOf("--ux-test")>=0?" UX Test":"",n=p.join(a,"Fovea"+x),o=p.join(a,"Fspy Workbench"+x);if(f.existsSync(o)&&!f.existsSync(p.join(n,"fspy-settings.json"))&&!f.existsSync(p.join(n,"Local Storage"))){try{if(!f.existsSync(n))f.renameSync(o,n);else{f.readdirSync(o).forEach(function(e){if(!f.existsSync(p.join(n,e)))f.renameSync(p.join(o,e),p.join(n,e));});try{f.rmdirSync(o);}catch(e){}}}catch(e){if(!f.existsSync(p.join(n,"fspy-settings.json")))return o;}}return n;})());!function(e){var t={};']
]);
patch('index.html',[['<html lang="en">','<html lang="es">'],['<head>','<head><meta charset="utf-8"><link rel="stylesheet" href="desk.css"><script>setTimeout(function(){document.documentElement.classList.add("fspyReady")},2500)</script>'],['<div id="root">',fs.readFileSync(path.join(__dirname,'shell.html'),'utf8')+'<div id="root">'],['src="gui.js"></script>','src="space.js"></script><script src="detect.js"></script><script src="fit.js"></script><script src="tabs.js"></script><script src="cameras.js"></script><script src="gui.js"></script><link rel="stylesheet" href="desk.css"><script src="i18n.js"></script><script src="desk.js"></script><script src="whatsnew.js"></script>']]);
for(const f of ['fit.js','i18n.js','desk.js','whatsnew.js','desk.css','space.js','detect.js','menu3.js','uxbridge.js','splash.js','splash.html','splash-art.jpg','tabs.js','cameras.js','mark.png'])addFile(f,[fs.readFileSync(path.join(__dirname,f))]);
const json=Buffer.from(JSON.stringify(tree)), headerSize=8+Math.ceil(json.length/4)*4;
const header=Buffer.alloc(8+headerSize);header.writeUInt32LE(4,0);header.writeUInt32LE(headerSize,4);
header.writeUInt32LE(headerSize-4,8);header.writeUInt32LE(json.length,12);json.copy(header,16);
const output=[header];let index=0;
for(const [off,n] of operations)output.push(off<0?blocks[index++]:source.subarray(off,off+n));
if(process.argv[3])fs.writeFileSync(process.argv[3],Buffer.concat(output));
const digest=crypto.createHash('sha256').update(Buffer.concat(output)).digest('hex');
const descriptor=Buffer.alloc(8+8*operations.length);
descriptor.writeInt32LE(header.length);descriptor.writeInt32LE(operations.length,4);
operations.forEach(([offset,size],i)=>{descriptor.writeInt32LE(offset,8+8*i);descriptor.writeInt32LE(size,12+8*i);});
fs.writeFileSync(path.join(__dirname,'patch.dat'),Buffer.concat([descriptor,header,...blocks]));
console.log('Generated Studio archive fingerprint:',digest);







