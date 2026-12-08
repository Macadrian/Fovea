'use strict';
(function () {
  const store=window.studioStore;
  // User preferences (Settings dialog), kept in fspy-settings.json (see i18n.js). Each one has a typed default; setPref() validates.
  const prefDefaults={
    // General
    uiScale:1,accent:'blue',shortcuts:false,confirmClose:true,checkUpdates:true,
    // Canvas
    canvasBg:'dark',zoomSpeed:'normal',invertZoom:false,vpLines:false,precision:.15,magnifier:true,loupeZoom:4,
    // Calibration: defaults for new images, and validation
    newMode:'TwoVanishingPoints',newGuide:'None',newUnit:'Meters',tolerance:1,
    // Detection
    detection:true,autoDetect:true,sensitivity:'balanced',
    // Blender
    blenderPath:'',blenderInstall:true,blenderBackground:true,blenderGuide:true,blenderSensor:true,blenderResolution:true,blenderUnits:true,blenderMeasures:true};
  const prefs=Object.assign({},prefDefaults);
  try{const saved=JSON.parse(window.fspyI18n.store.get('fspy.prefs')||'{}');Object.keys(prefDefaults).forEach(k=>{if(saved[k]!==undefined&&typeof saved[k]===typeof prefDefaults[k])prefs[k]=saved[k];});
    // Shortcut letters used to be on by default; settings saved before they became optional start without them.
    if(!saved.rev){prefs.shortcuts=false;}}catch(e){}
  const panel=document.getElementById('studioPanel');
  const canvas=document.createElement('canvas');
  canvas.id='studioCanvas'; document.body.appendChild(canvas);
  const ctx=canvas.getContext('2d'), $=id=>document.getElementById(id);
  const colors={x:'#ff846e',y:'#8bda97',z:'#70bcff'};
  let drawing=false, start=null, cursor=null, imageUrl=null, queued=false;
  function state(){return store.getState();}
  function marks(){return state().globalSettings.studioMarks || [];}
  function setMarks(items){store.dispatch({type:'STUDIO_MARKS',items:items});}
  function currentRect(){
    const img=document.querySelector('#center-panel img');
    return img && img.getBoundingClientRect();
  }
  function message(s){$('hint').textContent=s;applyLanguage();}
  function drawMode(on){
    drawing=on; start=cursor=null;
    canvas.style.pointerEvents=activeMode==='check'?'auto':'none';
    $('draw').textContent=on?'Cancelar':'Trazar comprobación';
    $('draw').classList.toggle('active',on);
    message(on?'Marca los dos extremos de una arista. Esc para salir.':activeMode==='check'?'Traza una arista para contrastarla con la cámara.':modeHint(activeMode));
    refresh();
  }
  function point(ev){return finePoint(ev);}
  canvas.onclick=function(ev){
    if(!drawing || !currentRect())return;
    const p=point(ev);
    if(!start){start=p;cursor=p;refresh();return;}
    const r=currentRect();
    if(Math.hypot((p.x-start.x)*r.width,(p.y-start.y)*r.height)<6)return;
    setMarks(marks().concat([{axis:$('sa').value.toLowerCase(),a:start,b:p,used:false}]));
    drawMode(false); panel.hidden=false; refresh();
  };
  canvas.onmousemove=function(ev){if(start && currentRect()){cursor=finePoint(ev,cursor);refresh();}};
  $('draw').onclick=()=>drawMode(!drawing);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){drawMode(false);closeExtra();}});
  let drag=null, swallowClick=false;
  const clickToTrace=canvas.onclick;
  canvas.onclick=ev=>{if(swallowClick){swallowClick=false;return;}clickToTrace(ev);};
  canvas.onmousedown=ev=>{
    if(drawing || activeMode!=='check' || ev.button!==0)return;
    const r=currentRect();if(!r)return;
    const p=point(ev);let nearest=10;
    marks().forEach((m,index)=>['a','b'].forEach(end=>{
      const q=m[end],dist=Math.hypot((p.x-q.x)*r.width,(p.y-q.y)*r.height);
      if(dist<nearest){nearest=dist;drag={index:index,end:end,position:q};}
    }));
    if(drag)ev.preventDefault();
  };
  window.addEventListener('mousemove',ev=>{
    if(!drag || !currentRect())return;
    const p=finePoint(ev,drag.position);drag.position={x:Math.max(0,Math.min(1,p.x)),y:Math.max(0,Math.min(1,p.y))};schedule();
  });
  window.addEventListener('mouseup',()=>{
    precision=null;lens.hidden=true;if(!drag)return;
    const edit=drag;drag=null;swallowClick=true;
    setMarks(marks().map((m,i)=>i===edit.index?Object.assign({},m,{[edit.end]:edit.position}):m));
    setTimeout(()=>{swallowClick=false;},0);
  });
  function segment(a,b,color,dashes){
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash(dashes||[]);
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    ctx.setLineDash([]);
  }
  function refresh(){
    Promise.resolve().then(applyLanguage);
    const s=state(), r=currentRect(), items=marks(), cam=s.solverResult.cameraParameters;
    if(imageUrl!==s.image.url){imageUrl=s.image.url;drawing=false;start=cursor=null;canvas.style.pointerEvents='none';$('draw').textContent='Trazar comprobación';$('draw').classList.remove('active');message(imageUrl?modeHint(activeMode):'Abre una imagen o un proyecto Fovea.');}
    document.getElementById("draw").disabled=!r; syncWorkspace(s);
    panel.textContent=''; const title=document.createElement('h3');title.textContent=window.fspyI18n.fill(window.fspyI18n.t('Edges · {1}',window.fspyI18n.current(),'Aristas · {1}'),[items.length]); panel.appendChild(title);
    
    canvas.style.display=r?'block':'none';if(!r)return;
    const w=r.width,h=r.height,d=Math.min(window.devicePixelRatio||1,4096/Math.max(w,h));
    const port=document.getElementById('center-panel').getBoundingClientRect();
    canvas.style.clipPath='inset('+[port.top-r.top,r.right-port.right,r.bottom-port.bottom,port.left-r.left].map(v=>Math.max(0,v)+'px').join(' ')+')';
    Object.assign(canvas.style,{left:r.left+'px',top:r.top+'px',width:w+'px',height:h+'px'});
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);}
    ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
    const px=p=>({x:p.x*w,y:p.y*h});
    items.forEach((m,i)=>{
      if(drag && drag.index===i)m=Object.assign({},m,{[drag.end]:drag.position});
      const a=px(m.a),b=px(m.b),color=colors[m.axis];segment(a,b,color,[8,4]);
      ctx.fillStyle=color;[a,b].forEach(q=>{ctx.beginPath();ctx.arc(q.x,q.y,3.5,0,Math.PI*2);ctx.fill();});
      ctx.fillStyle=color;ctx.font='bold 12px Segoe UI';ctx.fillText('✓ '+m.axis.toUpperCase()+(i+1),a.x+5,a.y-5);
      let error='Sin solución',ang=null;
      const axisIndex=cam?cam.vanishingPointAxes.findIndex(v=>v[0]===m.axis):-1;
      if(axisIndex>=0){
        const v=cam.vanishingPoints[axisIndex],size=Math.max(w,h);
        let dx=(w+v.x*size)/2-a.x,dy=(h-v.y*size)/2-a.y;
        const norm=Math.hypot(dx,dy);
        if(norm>1e-9 && isFinite(norm)){
          dx/=norm;dy/=norm;const bx=b.x-a.x,by=b.y-a.y;
          const dist=dx*bx+dy*by, miss=Math.abs(dx*by-dy*bx);
          const foot={x:a.x+dx*dist,y:a.y+dy*dist};
          segment(a,foot,'#d4dbeb',[1,5]);segment(b,foot,'#ffcd66');
          ang=Math.atan2(miss,Math.abs(dist))*180/Math.PI;error=ang.toFixed(1)+'° · '+(miss*s.image.width/w).toFixed(1)+' px';
        }
      }
      const row=document.createElement('div');row.className='markRow';
      const label=document.createElement('b');label.textContent=m.axis.toUpperCase()+(i+1);label.style.color=color;
      const value=document.createElement('span');value.textContent=error;if(ang!==null)value.className=ang<=prefs.tolerance?'within':'beyond';
      const use=document.createElement('button');
      const axes=[s.calibrationSettingsBase.firstVanishingPointAxis[0],s.calibrationSettingsBase.secondVanishingPointAxis[0]];
      const usable=s.globalSettings.calibrationMode==='TwoVanishingPoints'&&axes.indexOf(m.axis)>=0;
      use.disabled=!usable&&!m.used;use.textContent=m.used&&usable?'Excluir':m.used?'Desactivar':usable?'Usar en ajuste':'Solo control';
      if(usable && m.used && cam){
        const preview=()=>{
          const other=items.filter((_,j)=>j!==i);
          const result=window.studioSolver.solve2VP(s.calibrationSettingsBase,s.calibrationSettings2VP,s.controlPointsStateBase,s.controlPointsState2VP,s.image,other);
          const alt=result.cameraParameters;
          {const I=window.fspyI18n,lang=I.current();message(alt?I.fill(I.t('Excluding {1} changes the horizontal field of view by {2}°.',lang,'Al excluir {1}, el campo horizontal cambia {2}°.'),[label.textContent,(Math.abs(alt.horizontalFieldOfView-cam.horizontalFieldOfView)*180/Math.PI).toFixed(2)]):I.t('Excluding this mark loses the solution.',lang,'Al excluir esta marca se pierde la solución.'));}
        };
        use.onmouseenter=use.onfocus=preview;
        use.onmouseleave=use.onblur=()=>message('Traza una arista para contrastarla con la cámara.');
      }
      use.onclick=()=>setMarks(items.map((item,j)=>j===i?Object.assign({},item,{used:!item.used}):item));
      const del=document.createElement('button');del.textContent='×';del.title='Eliminar marca';del.onclick=()=>setMarks(items.filter((_,j)=>j!==i));
      [label,value,use,del].forEach(el=>row.appendChild(el));panel.appendChild(row);
    });
    if(start&&cursor)segment(px(start),px(cursor),colors[$('sa').value.toLowerCase()],[4,3]);
  }
  function schedule(){if(window.fspyPerfBare)return;if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;const L=window.fspyPerfLog,T=L?()=>performance.now():null,a=L&&T();refresh();const b=L&&T();syncExtras();const c=L&&T();applyLanguage();const d=L&&T();if(window.fspyPaintRanges)window.fspyPaintRanges();if(L)L.push([b-a,c-b,d-c,T()-d]);});}}
const by=id=>document.getElementById(id);
let activeMode='cal';
const remote=require('electron').remote;
function appMenuItem(key,menu){
  if(!menu)return null;
  for(const item of menu.items){
    if(item.id===key||item.label===key)return item;
    const child=appMenuItem(key,item.submenu);if(child)return child;
  }
  return null;
}
document.querySelectorAll('[data-file]').forEach(button=>button.onclick=()=>{
  const item=appMenuItem(button.dataset.file,remote.Menu.getApplicationMenu());
  if(item && item.enabled!==false)item.click(item,remote.getCurrentWindow());
});
let headingBeforeExtra=null;
function closeExtra(){
  const open=!by('closeAdvanced').hidden;
  document.body.classList.remove('advanced','parameters');by('closeAdvanced').hidden=true;
  if(open&&headingBeforeExtra!==null){by('heading').textContent=headingBeforeExtra;applyLanguage();}headingBeforeExtra=null;
}
function switchMode(next){
  if(activeMode==='crop'&&next!=='crop')cropFinish(true);
  if(activeMode!==next){tool="";guideCanvas.style.pointerEvents="none";drawMode(false);}
  activeMode=next;closeExtra();
  document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('sel',b.dataset.mode===next));
  document.querySelectorAll('[data-page]').forEach(section=>section.hidden=section.dataset.page!==next);
  by('heading').textContent={cal:'Calibración',check:'Comprobar aristas',cam:'Cámara',guide:loc('Guide','Guía'),crop:loc('Crop','Recortar'),measure:loc('Measure','Medir')}[next];
  if(next==='check')by('showChecks').checked=true;by('activeName').textContent=by('heading').textContent;canvas.style.visibility=by('showChecks').checked?'visible':'hidden';canvas.style.pointerEvents=next==='check'?'auto':'none';
  if(next==='guide'){
    const kind=state().globalSettings.overlay3DGuide;
    if(kind==='None')store.dispatch({type:'SET_OVERLAY_3D_GUIDE',overlay3DGuide:'Box'});
    setTool(next);
  }else if(next==='crop'){setTool('crop');cropBegin();}
  else if(next==='measure')setTool('measure');
  by('measureModes').hidden=next!=='measure';
  by('scaleDock').hidden=!['cal','cam','measure'].includes(next);
  message(modeHint(next));extraDraw();
}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>switchMode(b.dataset.mode));
by('closeTab').onclick=()=>window.fspyTabs&&window.fspyTabs.close(undefined,!prefs.confirmClose);
if(window.fspyTabs)window.fspyTabs.onChange(()=>schedule());
document.addEventListener('keydown',e=>{
  if(!e.ctrlKey||e.altKey||!window.fspyTabs)return;
  if(e.key==='Tab'){e.preventDefault();window.fspyTabs.next(e.shiftKey?-1:1);}
  else if(e.key.toLowerCase()==='w'&&!e.shiftKey){e.preventDefault();window.fspyTabs.close(undefined,!prefs.confirmClose);}
});
document.querySelectorAll('[data-axis]').forEach(b=>b.onclick=()=>{
  drawMode(false);by('sa').value=b.dataset.axis;syncWorkspace(state());
});
function tabLabel(t){
  return t.filePath?t.filePath.split(/[\\/]/).pop():t.example?loc('Example','Ejemplo'):t.imageName?t.imageName:t.hasImage?loc('Reference','Referencia'):loc('New project','Nuevo proyecto');
}
let tabSig='',tabEls=[];
function renderTabs(){
  const T=window.fspyTabs;if(!T)return;
  const items=T.list(),only=items.length===1&&!items[0].hasImage&&!items[0].filePath;
  by('activeTab').style.order=T.activeIndex()*2;by('closeTab').hidden=only;
  const sig=JSON.stringify(items.map(t=>[t.active,tabLabel(t),t.dirty]));if(sig===tabSig)return;tabSig=sig;
  tabEls.forEach(el=>el.remove&&el.remove());tabEls=[];
  items.forEach(t=>{
    if(t.active)return;
    const el=document.createElement('span'),label=document.createElement('span'),x=document.createElement('button');
    el.className='tab';el.style.order=t.index*2;label.textContent=(t.dirty?'● ':'')+tabLabel(t);el.title=t.filePath||tabLabel(t);
    x.className='tabClose';x.textContent='×';x.title=loc('Close tab','Cerrar pestaña');
    x.onclick=e=>{e.stopPropagation();T.close(t.index,!prefs.confirmClose);};
    el.onclick=()=>T.activate(t.index);el.onauxclick=e=>{if(e.button===1)T.close(t.index,!prefs.confirmClose);};
    el.appendChild(label);el.appendChild(x);by('documentTab').appendChild(el);tabEls.push(el);
  });
}
function modeHint(mode){
  return {measure:loc('Click two points on the chosen plane. Height: click the base on the ground, then the top. Drag an end to adjust it. Shift for precision.','Haz clic en dos puntos del plano elegido. Altura: clic en la base sobre el suelo y luego en la parte superior. Arrastra un extremo para ajustarlo. Mayús para precisión.'),guide:loc('Arrows and the diamond move the guide; squares resize it (Alt: from the centre).','Las flechas y el rombo mueven la guía; los cuadrados cambian su tamaño (Alt: desde el centro).'),crop:loc('Drag the handles or the frame, or draw a new frame outside it. Shift: precision · Enter: crop · Esc: reset.','Arrastra los tiradores o el marco, o dibuja uno nuevo por fuera. Mayús: precisión · Intro: recortar · Esc: restablecer.'),cal:'Ajusta las guías arrastrando sus extremos.',check:'Selecciona un eje y traza una arista.',cam:'Parámetros estimados a partir de las guías.'}[mode];
}
function extra(className){
  if(headingBeforeExtra===null)headingBeforeExtra=by('heading').textContent;
  document.body.classList.remove('advanced','parameters');document.body.classList.add(className);by('closeAdvanced').hidden=false;
  by('heading').textContent=className==='advanced'?loc('Advanced settings','Ajustes avanzados'):loc('Camera parameters','Parámetros de cámara');
}
by('advanced').onclick=()=>extra('advanced');by('details').onclick=()=>extra('parameters');by('closeAdvanced').onclick=closeExtra;
function bind(id,type,field,read,event){
  by(id)[event||'onchange']=()=>store.dispatch({type:type,[field]:read(by(id))});
}
['first','second'].forEach(id=>{
  for(const axis of ['x','y','z'])for(const sign of ['Positive','Negative']){
    const opt=document.createElement('option');opt.value=axis+sign;opt.textContent=(sign==='Positive'?'+':'−')+axis.toUpperCase();by(id).appendChild(opt);
  }
  bind(id,'SET_'+id.toUpperCase()+'_VANISHING_POINT_AXIS','axis',el=>el.value);
});
bind('mode','SET_CALIBRATION_MODE','calibrationMode',el=>el.value);
bind('quad','SET_QUAD_MODE_ENABLED','quadModeEnabled',el=>el.checked);
by('ppMode').onchange=()=>store.dispatch({type:store.getState().globalSettings.calibrationMode==='TwoVanishingPoints'?'SET_PRINCIPAL_POINT_MODE_2VP':'SET_PRINCIPAL_POINT_MODE_1VP',principalPointMode:by('ppMode').value});
by('focal1vp').onchange=()=>{const v=Number(by('focal1vp').value);if(v>0)store.dispatch({type:'SET_ABSOLUTE_FOCAL_LENGTH_1VP',absoluteFocalLength:v});};
bind('opacity','SET_IMAGE_OPACITY','opacity',el=>Number(el.value)/100,'oninput');
bind('guide','SET_OVERLAY_3D_GUIDE','overlay3DGuide',el=>el.value);
const units=['No unit','Millimeters','Centimeters','Meters','Kilometers','Inches','Feet','Miles'];
units.forEach(unit=>{const el=document.createElement('option');el.value=unit;el.textContent=unit;by('unit').appendChild(el);});
bind('measureAxis','SET_REFERENCE_DISTANCE_AXIS','axis',el=>el.value||null);
bind('unit','SET_REFERENCE_DISTANCE_UNIT','unit',el=>el.value);
by('measure').onchange=()=>{const distance=by('measure').valueAsNumber;if(isFinite(distance)&&distance>0)store.dispatch({type:'SET_REFERENCE_DISTANCE',distance});else syncWorkspace(state());};
by('showChecks').onchange=()=>{canvas.style.visibility=by('showChecks').checked?'visible':'hidden';};
function syncWorkspace(s){
  const measure=s.calibrationSettingsBase;
  by('measureAxis').value=measure.referenceDistanceAxis||'';by('unit').value=measure.referenceDistanceUnit;
  if(document.activeElement!==by('measure'))by('measure').value=measure.referenceDistance;
  by('measure').disabled=by('unit').disabled=!measure.referenceDistanceAxis;
  by('distanceRow').hidden=!measure.referenceDistanceAxis;
  setText(by('scaleHelp'),measure.referenceDistanceAxis?loc('With Measure (M), drag the yellow anchor to a floor point where the known length starts, then the two handles to its ends. The origin stays where it is.','Con Medir (M), arrastra el ancla amarilla a un punto del suelo donde empieza la longitud conocida y luego los dos tiradores a sus extremos. El origen no se mueve.'):loc('Choose the axis of a known length to give the scene real units.','Elige el eje de una longitud conocida para dar unidades reales a la escena.'));
  const short={Millimeters:'mm',Centimeters:'cm',Meters:'m',Kilometers:'km',Inches:'in',Feet:'ft',Miles:'mi'}[measure.referenceDistanceUnit];
  setText(by('guideUnit'),measure.referenceDistanceAxis&&short?' · '+short:'');
  const dirty=!!(s.uiState&&s.uiState.projectHasUnsavedChanges);
  const tabs=window.fspyTabs,current=tabs?tabs.list()[tabs.activeIndex()]:{filePath:s.uiState&&s.uiState.projectFilePath,hasImage:!!s.image.url,example:false};
  by('docName').title=dirty?loc('Unsaved changes','Cambios sin guardar'):'';
  setText(by('docName'),(dirty?'● ':'')+tabLabel(current));
  renderTabs();syncTitle();
  const loaded=!!s.image.url,g=s.globalSettings,cam=s.solverResult.cameraParameters;
  by('welcome').hidden=loaded;setText(by('dims'),loaded?s.image.width+' × '+s.image.height+' px':'');
  by('first').value=s.calibrationSettingsBase.firstVanishingPointAxis;by('second').value=s.calibrationSettingsBase.secondVanishingPointAxis;
    for(const pair of [['first','second'],['second','first']]){
    const other=by(pair[1]).value.charAt(0);
    for(const option of Array.from(by(pair[0]).options||[]))option.disabled=g.calibrationMode==='TwoVanishingPoints'&&option.value.charAt(0)===other;
  }
  by('mode').value=g.calibrationMode;by('secondLabel').hidden=by('quadLabel').hidden=g.calibrationMode!=='TwoVanishingPoints';
  by('quad').checked=s.calibrationSettings2VP.quadModeEnabled;
  {const two=g.calibrationMode==='TwoVanishingPoints',pp=two?s.calibrationSettings2VP.principalPointMode:s.calibrationSettings1VP.principalPointMode;const o3=(by('ppMode').options||[])[2];if(o3)o3.hidden=!two;by('ppMode').value=pp;by('focalLabel').hidden=two;if(document.activeElement!==by('focal1vp'))by('focal1vp').value=s.calibrationSettings1VP.absoluteFocalLength;}by('guide').value=g.overlay3DGuide;by('opacity').value=Math.round(g.imageOpacity*100);by('percent').textContent=by('opacity').value+' %';
  document.querySelectorAll('[data-axis]').forEach(b=>b.classList.toggle('sel',b.dataset.axis===by('sa').value));
  renderLens(s,cam);
  setText(by('quality'),cam?'Cámara calculada. Comprueba las direcciones sobre una arista independiente.':loaded?'Ajusta las guías para obtener una solución válida.':'Abre una referencia para calcular la cámara.');
  document.querySelector('[data-file="Camera parameters as JSON"]').disabled=!cam;
}

const words=[['Escala de escena','Scene scale'],['Eje de referencia','Reference axis'],['Distancia conocida','Known distance'],['Unidad','Unit'],['Desactivado','Off'],['Líneas de validación','Validation lines'],['Coloca los dos tiradores en los extremos de una longitud conocida.','Place the two distance handles on the endpoints of a known length.'],['Metros','Meters'],['Centímetros','Centimeters'],['Milímetros','Millimeters'],['Kilómetros','Kilometers'],['Pulgadas','Inches'],['Pies','Feet'],['Millas','Miles'],['Sin unidad','No unit'],['Propiedades','Properties'],['Arrastra un rectángulo sobre la zona de trabajo.','Drag a rectangle around the working area.'],
['Calibrar','Calibrate'],['Comprobar','Validate'],['Cámara','Camera'],['Calibración','Calibration'],['Comprobar aristas','Validate edges'],['Ajustar perspectiva','Match perspective'],['Arrastra una referencia o un proyecto .fspy al lienzo.','Drop a reference image or a .fspy project here.'],['Abrir imagen','Open image'],['Probar con un ejemplo','Open example'],['Alinea las guías del lienzo con aristas paralelas del objeto.','Align the guides with parallel edges of the object.'],['Puntos de fuga','Vanishing points'],['Dos puntos de fuga','Two vanishing points'],['Un punto de fuga','One vanishing point'],['Primer eje','First axis'],['Segundo eje','Second axis'],['Vincular esquinas del plano','Link plane corners'],['MCP de pruebas','Test MCP'],['MCP inactivo','MCP inactive'],['MCP activo','MCP active'],['MCP · ventana de prueba abierta','MCP · test window open'],['Punto principal','Principal point'],['Centro de la imagen','Image center'],['Desde un tercer punto de fuga','From third vanishing point'],['Focal (mm)','Focal length (mm)'],['Referencia','Reference'],['Opacidad','Opacity'],['Recientes','Recent'],['Brillo','Brightness'],['Copiar','Copy'],['Guía espacial','Spatial guide'],['Ninguna','None'],['Caja','Box'],['Plano XY','XY plane'],['Plano YZ','YZ plane'],['Plano ZX','ZX plane'],['Escala, óptica y ajustes avanzados…','Scale, optics and advanced settings…'],['Elige el eje que debería seguir la arista y señala sus extremos en la imagen.','Choose an axis and click both endpoints. Hold Shift for precision.'],['Dirección esperada','Expected direction'],['Trazar arista','Trace edge'],['Trazar comprobación','Trace edge'],['Cancelar','Cancel'],['Encuadre','Framing'],['Solución','Solution'],['Exportar cámara · JSON','Export camera · JSON'],['Ver parámetros completos…','Full camera parameters…'],['Volver (Esc)','Back (Esc)'],['Abre una imagen o prueba el ejemplo.','Open an image or try the example.'],['Elige un eje y marca dos puntos de la imagen.','Pick an axis and mark two points on the image.'],['Sin solución','Unsolved'],['Excluir','Exclude'],['Desactivar','Disable'],['Usar en ajuste','Use in fit'],['Solo control','Check only'],['Campo horizontal','Horizontal field of view'],['Campo vertical','Vertical field of view'],['Cámara calculada. Comprueba las direcciones sobre una arista independiente.','Camera solved. Check the directions against an independent edge.'],['Ajusta las guías para obtener una solución válida.','Adjust the guides to obtain a valid camera.'],['Abre una referencia para calcular la cámara.','Open a reference to solve a camera.'],['Marca los dos extremos de una arista. Esc para salir.','Click two endpoints. Hold Shift for precision. Esc cancels.'],['Traza una arista para contrastarla con la cámara.','Trace an edge to check the camera.'],['Abre una imagen o un proyecto Fovea.','Open an image or a Fovea project.'],['Ajusta las guías arrastrando sus extremos.','Drag endpoints to align the guides.'],['Selecciona un eje y traza una arista.','Choose an axis and trace an edge.'],['Parámetros estimados a partir de las guías.','Camera parameters estimated from the guides.'],['Reencuadrar','Frame reference'],['Ver imagen completa','Full reference'],['Sugerir perspectiva','Suggest perspective'],['Aplicar propuesta','Apply suggestion'],['Descartar','Dismiss'],['Suelo','Ground'],['Pared XZ','Wall XZ'],['Pared YZ','Wall YZ'],['Altura','Height'],['Líneas de fuga','Vanishing lines'],['Mide distancias reales sobre los planos que pasan por el origen. Elige el plano en la barra superior.','Measure real distances on the planes through the origin. Choose the plane in the top bar.'],['Aún no hay medidas.','No measurements yet.'],['Sin escala de escena las medidas están en unidades relativas. Indica una distancia conocida en Escala de escena para obtener unidades reales.','Without a scene scale, measurements are in relative units. Enter a known distance in Scene scale to get real units.'],['Borrar medidas','Clear measurements'],['Cámara y objetivo','Camera and lens'],['Ancho del sensor (mm)','Sensor width (mm)'],['Alto del sensor (mm)','Sensor height (mm)'],['Aplicar','Apply'],['Intercambiar','Swap'],['Intercambia las dos familias','Swap the two families'],['Detectar perspectiva','Detect perspective'],['Posición XYZ','Position XYZ'],['Dimensiones XYZ','Dimensions XYZ'],['Mover guía','Move guide'],['Enviar a Blender (Ctrl+B)','Send to Blender (Ctrl+B)'],['Guía: mover y redimensionar (W)','Guide: move and resize (W)'],['Guía','Guide'],['Mover','Move'],['Redimensionar','Resize'],['Anclar origen a un punto','Snap origin to point'],['Nuevo proyecto','New project'],['Referencia abierta','Open reference'],['Eliminar marca','Delete edge'],['Calibrar perspectiva','Calibrate perspective'],['Examinar la cámara','Inspect camera'],['Escala de referencia','Reference distance'],['Punto principal','Principal point'],['Ejes de los puntos de fuga','Vanishing point axes'],['Número de puntos de fuga','Number of vanishing points'],['Distancia focal','Focal length'],['Anchura','Width'],['Altura','Height'],['Imagen','Image'],['Preajuste de cámara','Camera preset'],['Centrado','Image midpoint'],['Distancia de referencia','Reference distance'],['Posición','Position'],['Orientación','Orientation'],['Horizontal','Horizontal'],['Vertical','Vertical'],['Desplazamiento','Shift'],['Personalizado','Custom'],['Revisa las familias de líneas resaltadas antes de aplicar.','Review the highlighted line families before applying.'],['No hay familias de líneas fiables. Ajusta las guías a mano.','No reliable line families found. Align the guides manually.'],['Arrastra un rectángulo sobre la zona de trabajo.','Drag a rectangle around the working area.']
];
window.fspyI18n.addPairs(words);
// Translating means walking the text of the whole interface, so after the first full pass only the
// nodes that changed since the last pass are walked; a language change walks everything again.
const LANG_ROOTS=['options','rail','welcome','inspector','status','closeAdvanced','left-panel','right-panel'];
let langLast=null,langObserver=null;
try{if(typeof MutationObserver!=='undefined'&&document.body){langObserver=new MutationObserver(()=>{});langObserver.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['title','data-tip']});}}catch(e){langObserver=null;}
function applyLanguage(){
  const lang=uiLang(),I=window.fspyI18n;
  // Static text on the page may be in any language: find its English key, then show the current language.
  function tr(t){const val=t.trim();if(!val)return t;const k=I.key(val);if(k===undefined)return t;const to=I.t(k,lang);return to===val?t:t.replace(val,to);}
  function text(n){const s=tr(n.nodeValue);if(n.nodeValue!==s)n.nodeValue=s;}
  function attrs(x){if(x.title){const v=tr(x.title);if(v!==x.title)x.title=v;}if(x.dataset&&x.dataset.tip){const v=tr(x.dataset.tip);if(v!==x.dataset.tip)x.dataset.tip=v;}}
  function whole(el){
    const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;
    while((n=walk.nextNode()))text(n);
    if(el.nodeType===1){attrs(el);el.querySelectorAll('[title],[data-tip]').forEach(attrs);}
  }
  const roots=LANG_ROOTS.map(id=>document.getElementById(id)).filter(Boolean);
  if(!langObserver||lang!==langLast){
    langLast=lang;document.documentElement.lang=lang;roots.forEach(whole);
  }else{
    const seen=new Set(),inRoots=n=>n.isConnected!==false&&roots.some(r=>r.contains(n));
    for(const r of langObserver.takeRecords()){
      const list=r.type==='childList'?Array.from(r.addedNodes):[r.target];
      for(const n of list){if(seen.has(n)||!inRoots(n))continue;seen.add(n);if(n.nodeType===3)text(n);else if(n.nodeType===1)whole(n);}
    }
  }
  if(langObserver)langObserver.takeRecords(); // our own replacements need no second look
}

const space=window.spaceTools;
const I18N=window.fspyI18n;
const uiLang=()=>I18N.current();
// loc(english, spanish): the text in the interface language; other languages come from i18n.js.
const loc=(en,es)=>I18N.t(en,uiLang(),es);
const guideCanvas=document.createElement('canvas');guideCanvas.id='spatial';
document.body.appendChild(guideCanvas);
const lens=document.createElement('canvas');lens.id='loupe';lens.width=lens.height=124;lens.hidden=true;document.body.appendChild(lens);
let handles=[];let tool='',cropStart=null,cropEnd=null,guideDrag=null,hoverPoint=null,hoverHandle=null,projected=[],suggestion=null,pendingDetection=false,observedUrl=null,precision=null;
function settings(){return state().globalSettings.workbench||{};}
// Writing the same text again still replaces the node, invalidates layout and wakes the language pass.
function setText(el,v){if(el&&el.textContent!==v)el.textContent=v;}
function update(fields){store.dispatch({type:'WORKBENCH',fields});}
function guide(){return settings().guide||space.defaults;}
function basePoint(ev){const r=currentRect();return {x:(ev.clientX-r.left)/r.width,y:(ev.clientY-r.top)/r.height};}
// Shift = precision, for every tool that moves or places points: the point follows the cursor at a
// fraction of its speed (Settings › Canvas) and the loupe shows the pixels under it.
// current: where the dragged point is now, so it does not jump when Shift is pressed mid-drag.
function finePoint(ev,current){
  const raw=basePoint(ev);
  if(!ev.shiftKey){hideLens();return raw;}
  if(!precision)precision={raw,ref:Object.assign({},current||raw)};
  const p={x:precision.ref.x+(raw.x-precision.raw.x)*prefs.precision,y:precision.ref.y+(raw.y-precision.raw.y)*prefs.precision};
  showLens(ev,p);return p;
}
function hideLens(){precision=null;lens.hidden=true;}
function showLens(ev,p){
  const img=document.querySelector('#center-panel img'),c=lens.getContext('2d');
  if(img&&img.naturalWidth&&prefs.magnifier){const n=Math.round(124/(prefs.loupeZoom||4));c.fillStyle='#192425';c.fillRect(0,0,124,124);
    c.imageSmoothingEnabled=false;c.drawImage(img,p.x*img.naturalWidth-n/2,p.y*img.naturalHeight-n/2,n,n,0,0,124,124);
    c.strokeStyle='#c9f35e';c.beginPath();c.moveTo(62,0);c.lineTo(62,124);c.moveTo(0,62);c.lineTo(124,62);c.stroke();
    lens.hidden=false;lens.style.left=Math.max(0,Math.min(innerWidth-128,ev.clientX+18))+'px';lens.style.top=Math.max(0,Math.min(innerHeight-128,ev.clientY+18))+'px';}
}
// The original fSpy control points (calibration, origin, principal point) use the same rule.
window.fspyFine={
  k:ev=>ev&&ev.shiftKey?prefs.precision:1,
  show(ev,clientX,clientY){if(!ev||!ev.shiftKey){hideLens();return;}const r=currentRect();if(r&&r.width)showLens(ev,{x:(clientX-r.left)/r.width,y:(clientY-r.top)/r.height});},
  hide:hideLens
};
window.addEventListener('keyup',e=>{if(e.key==='Shift'){precision=null;lens.hidden=true;}});
window.addEventListener('blur',()=>{precision=null;lens.hidden=true;});
function setTool(next){
  tool=next;cropStart=cropEnd=guideDrag=hoverPoint=hoverHandle=null;guideCanvas.style.cursor='';drawMode(false);guideCanvas.style.pointerEvents=tool?'auto':'none';if(tool==='snap')message(loc('Click a grid intersection or box vertex.','Haz clic en una intersección o un vértice de la caja.'));extraDraw();
}
function xy(ev){
  const r=guideCanvas.getBoundingClientRect();return {x:ev.clientX-r.left,y:ev.clientY-r.top};
}
function nearest(p){let best=null,dist=16;projected.forEach(q=>{if(q){const d=Math.hypot(q.x-p.x,q.y-p.y);if(d<dist){dist=d;best=q;}}});return best;}
function extraDraw(){
  const img=document.querySelector('#center-panel img'),host=document.getElementById('center-panel');
  if(!img||!host){guideCanvas.hidden=true;return;}
  guideCanvas.hidden=false;const r=img.getBoundingClientRect(),v=host.getBoundingClientRect();
  if(!r.width||!v.width){if(!img.complete&&!img.fspyRedraw){img.fspyRedraw=true;img.addEventListener('load',()=>{img.fspyRedraw=false;extraDraw();});}return;}
  Object.assign(guideCanvas.style,{left:v.left+'px',top:v.top+'px',width:v.width+'px',height:v.height+'px'});
  const d=devicePixelRatio||1,w=Math.round(v.width*d),h=Math.round(v.height*d);
  if(guideCanvas.width!==w||guideCanvas.height!==h){guideCanvas.width=w;guideCanvas.height=h;}
  const c=guideCanvas.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,v.width,v.height);
  const px=p=>({x:r.left-v.left+p.x*r.width,y:r.top-v.top+p.y*r.height});
  const cam=state().solverResult.cameraParameters,g=guideDrag?guideDrag.value:guide(),kind=state().globalSettings.overlay3DGuide;
  const graph=space.geometry(kind,g);
  projected=graph.pts.map(world=>{const pt=cam&&space.project(cam,world);return pt?Object.assign(px(pt),{world,pt}):null;});
  function line(a,b,color){if(!a||!b)return;c.strokeStyle=color;c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();}
  graph.edges.forEach(e=>line(projected[e[0]],projected[e[1]],kind==='Box'?'#a2efcd':'#87c9b8'));
  handles=[];
  if(cam && kind!=='None' && tool==='guide'){
    // One guide tool: square handles on the faces resize, axis arrows from the centre move,
    // and the centre diamond moves freely. An arrow that would end on a face handle reaches past it instead.
    const center=space.project(cam,g.center);
    if(center){
      const origin=px(center),colors3=['#ff8479','#8cdcab','#75abff'];
      const plane={XYGridFloor:[0,1],YZGridFloor:[1,2],ZXGridFloor:[2,0]}[kind];
      const lit=h=>hoverHandle&&hoverHandle.kind===h.kind&&hoverHandle.axis===h.axis&&hoverHandle.sign===h.sign;
      const sizers=[];
      for(let axis=0;axis<3;axis++){
        if(plane&&plane.indexOf(axis)<0)continue;
        for(const sign of [-1,1]){
          const world=g.center.slice();world[axis]+=sign*g.size[axis]/2;
          const target=space.project(cam,world);if(!target)continue;
          const hit=px(target),dist=Math.hypot(hit.x-origin.x,hit.y-origin.y);if(dist<3)continue;
          // On a guide that is tiny on screen, keep the squares clear of the centre diamond.
          if(dist<20){hit.x=origin.x+(hit.x-origin.x)*20/dist;hit.y=origin.y+(hit.y-origin.y)*20/dist;}
          const back=kind==='Box'&&(cam.cameraTransform.rows[axis][3]-world[axis])*sign<0;
          sizers.push({kind:'resize',x:hit.x,y:hit.y,axis,sign,depth:target.depth,world,back});
        }
      }
      const arrows=[];
      for(let axis=0;axis<3;axis++){
        const world=g.center.slice();world[axis]+=Math.max(.0001,center.depth*.08);
        const target=space.project(cam,world);if(!target)continue;
        const hit=px(target),dx=hit.x-origin.x,dy=hit.y-origin.y,length=Math.hypot(dx,dy);
        if(length<3)continue;
        const ux=dx/length,uy=dy/length;let reach=58;
        sizers.forEach(s=>{if(s.back)return;const t=(s.x-origin.x)*ux+(s.y-origin.y)*uy,off=Math.abs((s.x-origin.x)*uy-(s.y-origin.y)*ux);if(t>0&&off<16&&t<reach+20)reach=Math.max(reach,t+26);});
        arrows.push({kind:'move',x:origin.x+reach*ux,y:origin.y+reach*uy,ux,uy,axis,sign:1,depth:target.depth,world});
      }
      // Hidden faces first (faint), then arrows and centre, then visible faces on top.
      sizers.filter(s=>s.back).forEach(s=>{c.save();c.globalAlpha=lit(s)?.9:.45;c.lineWidth=1.5;c.strokeStyle=colors3[s.axis];c.strokeRect(s.x-4,s.y-4,8,8);c.restore();});
      arrows.forEach(a=>{
        const col=colors3[a.axis],hot=lit(a);c.save();c.lineWidth=hot?3:2;c.strokeStyle=col;
        c.beginPath();c.moveTo(origin.x+8*a.ux,origin.y+8*a.uy);c.lineTo(a.x-6*a.ux,a.y-6*a.uy);c.stroke();
        c.fillStyle=hot?'#fff':col;c.beginPath();c.moveTo(a.x+6*a.ux,a.y+6*a.uy);c.lineTo(a.x-6*a.ux-5*a.uy,a.y-6*a.uy+5*a.ux);c.lineTo(a.x-6*a.ux+5*a.uy,a.y-6*a.uy-5*a.ux);c.closePath();c.fill();
        c.strokeStyle='#181b20';c.lineWidth=1;c.stroke();c.restore();
      });
      const centre=Object.assign({kind:'move',axis:-1,sign:0,depth:center.depth},origin);
      c.save();c.translate(origin.x,origin.y);c.rotate(Math.PI/4);c.fillStyle=lit(centre)?'#fff':'#ffe3a0';c.strokeStyle='#181b20';c.lineWidth=1.5;c.fillRect(-5,-5,10,10);c.strokeRect(-5,-5,10,10);c.restore();
      sizers.filter(s=>!s.back).forEach(s=>{const hot=lit(s),r=hot?6:5;c.fillStyle=hot?'#fff':colors3[s.axis];c.strokeStyle=hot?colors3[s.axis]:'#181b20';c.lineWidth=1.5;c.fillRect(s.x-r,s.y-r,2*r,2*r);c.strokeRect(s.x-r,s.y-r,2*r,2*r);});
      handles=sizers.concat(arrows,[centre]);
    }
  }
  if(tool==='snap')projected.forEach(p=>{if(p){c.fillStyle=p===hoverPoint?'#fff':'#edcc67';c.fillRect(p.x-2,p.y-2,5,5);}});
  drawCrop(c,px,v,img);
  const fams=proposal();
  if(fams){
    c.save();
    fams.forEach(f=>{
      const col=colors[f.axis[0]];
      c.globalAlpha=.5;c.lineWidth=1.2;f.segments.forEach(s=>line(px(s[0]),px(s[1]),col));
      c.globalAlpha=.85;c.lineWidth=1;c.setLineDash([5,5]);
      if(f.vp)f.edges.forEach(e=>{const a=px(e[0]),b=px(e[1]),v=px(f.vp),near=Math.hypot(a.x-v.x,a.y-v.y)<Math.hypot(b.x-v.x,b.y-v.y)?a:b;line(near,v,col);});
      c.setLineDash([]);c.globalAlpha=1;c.lineWidth=3;c.strokeStyle='#101010';
      f.edges.forEach(e=>{const a=px(e[0]),b=px(e[1]);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();});
      c.lineWidth=2;f.edges.forEach(e=>line(px(e[0]),px(e[1]),col));
    });
    c.restore();
  }
  drawMeasures(c,px,cam);drawVanishingLines(c,px,cam,v);
}
// Scene scale controls (anchor and two handles) stay draggable while the measure tool owns the canvas.
let scaleDrag=null;
function scaleControls(){
  const s=state(),axis=s.calibrationSettingsBase.referenceDistanceAxis,cam=s.solverResult.cameraParameters;
  if(!axis||!cam||!s.image.width)return null;
  const a=s.controlPointsStateBase.referenceDistanceAnchor,idx=cam.vanishingPointAxes.findIndex(q=>q[0]===axis[0]);if(idx<0)return null;
  const w=s.image.width,h=s.image.height,m=Math.max(w,h),vp=cam.vanishingPoints[idx];
  const rel={x:.5+vp.x*m/(2*w),y:.5-vp.y*m/(2*h)},d=Math.hypot(rel.x-a.x,rel.y-a.y);if(!(d>1e-9))return null;
  const u={x:(rel.x-a.x)/d,y:(rel.y-a.y)/d};
  return {u,pts:[{kind:'anchor',rel:a}].concat(s.controlPointsStateBase.referenceDistanceHandleOffsets.map((t,i)=>({kind:'handle',index:i,rel:{x:a.x+t*u.x,y:a.y+t*u.y}})))};
}
function scalePick(ev){
  const sc=scaleControls(),r=currentRect();if(!sc||!r)return null;
  const u=sc.u,pts=sc.pts;let best=null,dist=11;
  pts.forEach(p=>{const q=Math.hypot(r.left+p.rel.x*r.width-ev.clientX,r.top+p.rel.y*r.height-ev.clientY);if(q<dist){dist=q;best=p;}});
  return best&&Object.assign(best,{u});
}
function pickHandle(at){
  // Nearest handle within reach; hidden faces lose ties, visible face squares win over arrows.
  const score=h=>Math.hypot(h.x-at.x,h.y-at.y)+(h.back?9:0)+(h.kind==='move'&&h.axis>=0?2:0);
  const h=handles.slice().sort((p,q)=>score(p)-score(q))[0];
  return h&&Math.hypot(h.x-at.x,h.y-at.y)<=13?h:null;
}
guideCanvas.onmousedown=ev=>{
  if(ev.button!==0)return;
  const cam=state().solverResult.cameraParameters;
  if(tool==='crop'){cropDown(ev);return;}
  if(!cam)return;
  if(tool==='measure'&&!measureStart){const hit=scalePick(ev);if(hit){scaleDrag=hit;return;}}
  if(tool==='measure'&&!measureStart){const hit=measureEndAt(ev);if(hit){measurePress=Object.assign(hit,{x:ev.clientX,y:ev.clientY,moved:false,rel:hit.pos});return;}}
  if(tool==='measure'){const p=measureSnap(finePoint(ev),ev);if(!measureStart){measureStart=measureHover=p;}else{setMeasures(measures().concat([{a:measureStart,b:p,mode:measureMode}]));measureStart=measureHover=null;}extraDraw();return;}
  if(tool==='guide'){
    const at=xy(ev),h=pickHandle(at);if(!h)return;
    const g=guide();guideDrag={initial:g,value:g,start:at,depth:h.depth,handle:h,anchored:!ev.altKey};
  }
  if(tool==='snap'){
    const hit=nearest(xy(ev));if(!hit)return;
    const g=guide(),oldCam=cam;
    const origin={x:hit.pt.x,y:hit.pt.y};
    // Run the same solve with the proposed origin to preserve projected guide size.
    const s=state(),base=Object.assign({},s.controlPointsStateBase,{origin});
    const solve=s.globalSettings.calibrationMode==='TwoVanishingPoints'?window.studioSolver.solve2VP(s.calibrationSettingsBase,s.calibrationSettings2VP,base,s.controlPointsState2VP,s.image,s.globalSettings.studioMarks):window.studioSolver.solve1VP(s.calibrationSettingsBase,s.calibrationSettings1VP,base,s.controlPointsState1VP,s.image);
    if(!solve.cameraParameters)return;
    const newDepth=space.project(solve.cameraParameters,[0,0,0]).depth,ratio=newDepth/hit.pt.depth;
    store.dispatch({type:'SET_ORIGIN',position:origin});update({guide:{center:g.center.map((n,i)=>(n-hit.world[i])*ratio),size:g.size.map(n=>n*ratio)}});setTool('');
  }
};
window.addEventListener('mousemove',ev=>{
  if(cropDrag){cropMove(ev);return;}
  if(tool==='crop'&&cropBox)guideCanvas.style.cursor=cropCursor[cropHit(ev)];
  if(scaleDrag){
    const sc=scaleControls(),now=sc&&sc.pts.find(q=>q.kind===scaleDrag.kind&&q.index===scaleDrag.index),p=finePoint(ev,now&&now.rel);
    if(scaleDrag.kind==='anchor')store.dispatch({type:'SET_REFERENCE_DISTANCE_ANCHOR',position:p});
    else{const a=state().controlPointsStateBase.referenceDistanceAnchor;store.dispatch({type:'ADJUST_REFERENCE_DISTANCE_HANDLE',handleIndex:scaleDrag.index,position:(p.x-a.x)*scaleDrag.u.x+(p.y-a.y)*scaleDrag.u.y});}
    return;
  }
  if(measurePress){
    if(!measurePress.moved&&Math.hypot(ev.clientX-measurePress.x,ev.clientY-measurePress.y)<4)return;
    measurePress.moved=true;const mp=measurePress,p=measureSnap(finePoint(ev,mp.rel),ev,mp);mp.rel=p;
    setMeasures(measures().map((m,i)=>i===mp.index?Object.assign({},m,{[mp.end]:{x:p.x,y:p.y}}):m));extraDraw();return;
  }
  if(tool==='measure'&&!measureStart&&currentRect())guideCanvas.style.cursor=scalePick(ev)||measureEndAt(ev)?'move':'';
  if(tool==='measure'&&measureStart&&currentRect()){measureHover=measureSnap(finePoint(ev),ev);extraDraw();}
  if(tool==='snap'){hoverPoint=nearest(xy(ev));extraDraw();}
  if(tool==='guide'&&!guideDrag){
    const at=xy(ev),h=pickHandle(at),was=hoverHandle;hoverHandle=h;
    guideCanvas.style.cursor=h?(h.kind==='resize'?'pointer':'move'):'';
    if(h!==was&&(!h||!was||h.kind!==was.kind||h.axis!==was.axis||h.sign!==was.sign))extraDraw();
  }
  if(!guideDrag)return;
  const cam=state().solverResult.cameraParameters,r=currentRect(),z=guideDrag.depth;
  guideDrag.rel=finePoint(ev,guideDrag.rel);
  const g0=guideCanvas.getBoundingClientRect(),p={x:r.left-g0.left+guideDrag.rel.x*r.width,y:r.top-g0.top+guideDrag.rel.y*r.height};
  const k=2*z*Math.tan(cam.horizontalFieldOfView/2)/Math.max(r.width,r.height),m=cam.cameraTransform.rows;
  const h=guideDrag.handle;
  if(h.axis>=0){
    const delta=space.axisDrag(cam,h.world,h.axis,p.x-guideDrag.start.x,p.y-guideDrag.start.y,r.width,r.height);
    if(delta===null)return;
    const value={center:guideDrag.initial.center.slice(),size:guideDrag.initial.size.slice()};
    if(h.kind==='resize'){
      const axis=h.axis,old=value.size[axis];
      value.size[axis]=Math.max(.0001,old+h.sign*delta*(guideDrag.anchored?1:2));
      if(guideDrag.anchored)value.center[axis]+=h.sign*(value.size[axis]-old)/2;
    }else value.center[h.axis]+=delta;
    guideDrag.value=value;extraDraw();return;
  }
  guideDrag.value={size:guideDrag.initial.size,center:guideDrag.initial.center.map((n,i)=>n+k*((p.x-guideDrag.start.x)*m[i][0]-(p.y-guideDrag.start.y)*m[i][1]))};extraDraw();
});
window.addEventListener('mouseup',()=>{
  hideLens();
  if(scaleDrag){scaleDrag=null;return;}
  if(measurePress){const mp=measurePress;measurePress=null;
    // A click without dragging starts a new measure from that end, as before.
    if(!mp.moved){measureStart=measureHover={x:mp.pos.x,y:mp.pos.y};}
    renderMeasureList();extraDraw();return;}
  if(cropDrag){cropDrag=null;syncCropPanel();extraDraw();}
  else if(guideDrag){update({guide:guideDrag.value});guideDrag=null;extraDraw();}
});
const toolKeys={v:'cal',l:'check',c:'crop',w:'guide',m:'measure',i:'cam'};
document.addEventListener('keydown',event=>{
  if(event.altKey||event.ctrlKey||event.metaKey||event.repeat||/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)||event.target.isContentEditable)return;
  const next=toolKeys[event.key.toLowerCase()];if(next){event.preventDefault();switchMode(next);}
});
function startCrop(){if(currentRect())switchMode('crop');}
// --- Crop (C) ---------------------------------------------------------------------------------
// Works like the crop tool of an image editor. The cropped pixels replace the reference, and every
// point, mark and measure moves with them. Calibration, detection and Blender only see what is kept.
// The optical centre and the sensor size are carried over, so the solved camera does not change
// (in Blender the camera gets a lens shift). The full photo stays in memory for the session, so the
// crop can be widened again or undone (Ctrl+Z).
var cropOriginals={}; // url of a cropped image -> {image, rect: crop inside the full photo (0..1), el, cameraData}
var cropBox=null,cropUrl=null,cropDrag=null,cropBusy=false,cropScreen=null;
function cropSource(){const u=state().image.url;return u&&cropOriginals[u]||null;}
// Where the box may go, in coordinates of the current image: the whole photo when it is known.
function cropLimits(){const o=cropSource();if(!o)return {x:0,y:0,w:1,h:1};const R=o.rect;return {x:-R.x/R.w,y:-R.y/R.h,w:1/R.w,h:1/R.h};}
function isWhole(b){return Math.abs(b.x)<1e-6&&Math.abs(b.y)<1e-6&&Math.abs(b.w-1)<1e-6&&Math.abs(b.h-1)<1e-6;}
function cropChanged(){return !!cropBox&&!isWhole(cropBox);}
function cropBegin(){
  const s=state();cropDrag=null;
  if(!s.image.url){cropBox=null;cropUrl=null;syncCropPanel();return;}
  cropBox={x:0,y:0,w:1,h:1};cropUrl=s.image.url;
  const L=cropLimits();setView(isWhole(L)?null:L);
  syncCropPanel();extraDraw();
}
// Leaving the tool keeps the crop, as an image editor does.
function cropFinish(apply){
  const box=cropBox,changed=cropChanged();cropBox=null;cropDrag=null;cropUrl=null;
  if(apply&&changed&&box)cropApply(box);
  setView(null);extraDraw();
}
function cropRatio(){
  const v=Number(by('cropRatio')&&by('cropRatio').value)||0,s=state(),o=cropSource();
  if(v>0)return v;if(v<0)return o?o.image.width/o.image.height:s.image.width/s.image.height;return 0;
}
// New box when a side or corner moves. (ax,ay) stays fixed; sx/sy say which way the handle pulls
// (0: that side does not move).
function cropResize(ax,ay,sx,sy,p,S){
  const L=cropLimits(),W=state().image.width,H=state().image.height,minW=8/W,minH=8/H;
  const roomX=sx>0?L.x+L.w-ax:sx<0?ax-L.x:2*Math.min(ax-L.x,L.x+L.w-ax);
  const roomY=sy>0?L.y+L.h-ay:sy<0?ay-L.y:2*Math.min(ay-L.y,L.y+L.h-ay);
  let w=sx?Math.max(minW,sx*(p.x-ax)):S.w,h=sy?Math.max(minH,sy*(p.y-ay)):S.h;
  const rho=cropRatio();
  if(rho){const k=W/(rho*H);if(sx&&sy){if(h<w*k)h=w*k;else w=h/k;}else if(sx)h=w*k;else w=h/k;const f=Math.min(1,roomX/w,roomY/h);w*=f;h*=f;}
  else{w=Math.min(w,roomX);h=Math.min(h,roomY);}
  return {x:sx>0?ax:sx<0?ax-w:ax-w/2,y:sy>0?ay:sy<0?ay-h:ay-h/2,w,h};
}
function cropHandles(p,q){
  const mx=(p.x+q.x)/2,my=(p.y+q.y)/2;
  return [['nw',p.x,p.y],['n',mx,p.y],['ne',q.x,p.y],['e',q.x,my],['se',q.x,q.y],['s',mx,q.y],['sw',p.x,q.y],['w',p.x,my]].map(a=>({kind:a[0],x:a[1],y:a[2]}));
}
function cropHit(ev){
  if(!cropScreen)return 'new';const at=xy(ev),p=cropScreen.p,q=cropScreen.q;
  let best=null,dist=10;cropHandles(p,q).forEach(h=>{const d=Math.hypot(h.x-at.x,h.y-at.y);if(d<dist){dist=d;best=h.kind;}});
  if(best)return best;return at.x>p.x&&at.x<q.x&&at.y>p.y&&at.y<q.y?'move':'new';
}
const cropCursor={nw:'nwse-resize',se:'nwse-resize',ne:'nesw-resize',sw:'nesw-resize',n:'ns-resize',s:'ns-resize',e:'ew-resize',w:'ew-resize',move:'move',new:'crosshair'};
function cropDown(ev){
  if(!cropBox||cropUrl!==state().image.url)cropBegin();if(!cropBox||cropBusy)return;
  const kind=cropHit(ev),p=basePoint(ev),L=cropLimits();
  const a={x:Math.max(L.x,Math.min(L.x+L.w,p.x)),y:Math.max(L.y,Math.min(L.y+L.h,p.y))};
  cropDrag={kind,start:Object.assign({},cropBox),grab:p,rel:p,anchor:a};
}
function cropMove(ev){
  const d=cropDrag,S=d.start,p=finePoint(ev,d.rel);d.rel=p;
  if(d.kind==='move'){
    const L=cropLimits();
    cropBox={x:Math.max(L.x,Math.min(L.x+L.w-S.w,S.x+p.x-d.grab.x)),y:Math.max(L.y,Math.min(L.y+L.h-S.h,S.y+p.y-d.grab.y)),w:S.w,h:S.h};
  }else if(d.kind==='new'){
    if(Math.hypot(p.x-d.anchor.x,p.y-d.anchor.y)<.002)return;
    cropBox=cropResize(d.anchor.x,d.anchor.y,p.x<d.anchor.x?-1:1,p.y<d.anchor.y?-1:1,p,S);
  }else{
    const sx=d.kind.indexOf('e')>=0?1:d.kind.indexOf('w')>=0?-1:0,sy=d.kind.indexOf('s')>=0?1:d.kind.indexOf('n')>=0?-1:0;
    cropBox=cropResize(sx>0?S.x:sx<0?S.x+S.w:S.x+S.w/2,sy>0?S.y:sy<0?S.y+S.h:S.y+S.h/2,sx,sy,p,S);
  }
  syncCropPanel();extraDraw();
}
function drawCrop(c,px,v,img){
  cropScreen=null;
  if(activeMode!=='crop'||!state().image.url)return;
  if(!cropBox||cropUrl!==state().image.url){cropBox={x:0,y:0,w:1,h:1};cropUrl=state().image.url;cropDrag=null;}
  const o=cropSource(),L=cropLimits(),a=px({x:L.x,y:L.y}),b=px({x:L.x+L.w,y:L.y+L.h}),i0=px({x:0,y:0}),i1=px({x:1,y:1});
  // The rest of the full photo, around the cropped reference, so the crop can be widened again.
  if(o&&o.el&&o.el.naturalWidth){c.save();const cs=getComputedStyle(img);c.globalAlpha=Number(cs.opacity)||1;if(cs.filter&&cs.filter!=='none')c.filter=cs.filter;c.beginPath();c.rect(a.x,a.y,b.x-a.x,b.y-a.y);c.rect(i0.x,i0.y,i1.x-i0.x,i1.y-i0.y);c.clip('evenodd');c.drawImage(o.el,a.x,a.y,b.x-a.x,b.y-a.y);c.restore();}
  const p=px({x:cropBox.x,y:cropBox.y}),q=px({x:cropBox.x+cropBox.w,y:cropBox.y+cropBox.h});cropScreen={p,q};
  c.save();
  c.beginPath();c.rect(0,0,v.width,v.height);c.rect(p.x,p.y,q.x-p.x,q.y-p.y);c.fillStyle='rgba(0,0,0,.62)';c.fill('evenodd');
  c.strokeStyle='rgba(255,255,255,.32)';c.lineWidth=1;c.beginPath();
  for(let k=1;k<3;k++){const x=p.x+(q.x-p.x)*k/3,y=p.y+(q.y-p.y)*k/3;c.moveTo(x,p.y);c.lineTo(x,q.y);c.moveTo(p.x,y);c.lineTo(q.x,y);}c.stroke();
  c.strokeStyle='#fff';c.lineWidth=1.5;c.strokeRect(p.x,p.y,q.x-p.x,q.y-p.y);
  cropHandles(p,q).forEach(h=>{c.fillStyle='#fff';c.strokeStyle='#181b20';c.lineWidth=1.5;c.fillRect(h.x-4,h.y-4,8,8);c.strokeRect(h.x-4,h.y-4,8,8);});
  c.restore();
}
function syncCropPanel(){
  if(!by('cropSize'))return;const s=state(),o=cropSource(),b=cropBox;
  by('cropSize').textContent=b&&s.image.width?Math.round(b.w*s.image.width)+' × '+Math.round(b.h*s.image.height)+' px':'';
  by('cropApply').disabled=!cropChanged()||cropBusy;by('cropReset').disabled=!cropChanged();
  by('cropRestore').hidden=!o;by('cropNote').hidden=!o;
}
// Cut the box out of the full photo (whole pixels) and make it the reference.
function cropApply(box){
  const s=state(),o=cropSource(),full=o?o.image:s.image,R=o?o.rect:{x:0,y:0,w:1,h:1},FW=full.width,FH=full.height;
  if(!FW||!FH||cropBusy)return;
  const cl=(n,m)=>Math.max(0,Math.min(m,n));
  const x0=cl(Math.round((R.x+box.x*R.w)*FW),FW),y0=cl(Math.round((R.y+box.y*R.h)*FH),FH),x1=cl(Math.round((R.x+(box.x+box.w)*R.w)*FW),FW),y1=cl(Math.round((R.y+(box.y+box.h)*R.h)*FH),FH);
  if(x1-x0<8||y1-y0<8)return;
  const N={x:x0/FW,y:y0/FH,w:(x1-x0)/FW,h:(y1-y0)/FH},b={x:(N.x-R.x)/R.w,y:(N.y-R.y)/R.h,w:N.w/R.w,h:N.h/R.h};
  const cameraData=o?o.cameraData:s.calibrationSettingsBase.cameraData;
  if(x0===0&&y0===0&&x1===FW&&y1===FH){cropCommit(b,full,null,cameraData);return;}
  cropBusy=true;syncCropPanel();message(loc('Cropping…','Recortando…'));
  const withElement=el=>{
    const cv=document.createElement('canvas');cv.width=x1-x0;cv.height=y1-y0;
    cv.getContext('2d').drawImage(el,x0,y0,x1-x0,y1-y0,0,0,x1-x0,y1-y0);
    const d=full.data,jpeg=d&&d.length>2&&d[0]===0xFF&&d[1]===0xD8;
    cv.toBlob(blob=>{
      if(!blob){cropBusy=false;syncCropPanel();message(loc('The image could not be cropped.','No se ha podido recortar la imagen.'));return;}
      const fr=new FileReader();
      fr.onload=()=>{
        cropBusy=false;
        const image={data:Buffer.from(fr.result),url:URL.createObjectURL(blob),width:x1-x0,height:y1-y0};
        cropCommit(b,image,{image:full,rect:N,el,cameraData},cameraData);
      };
      fr.readAsArrayBuffer(blob);
    },jpeg?'image/jpeg':'image/png',.95);
  };
  if(o&&o.el&&o.el.naturalWidth)withElement(o.el);
  else{const el=new Image();el.onload=()=>withElement(el);el.onerror=()=>{cropBusy=false;syncCropPanel();};el.src=full.url;}
}
// Move the document into the new frame b (coordinates of the current image) and show the new image.
function cropCommit(b,image,original,fullCamera){
  const before=store.getState(),s=before,sc=scaleControls(),o=cropSource();
  const mp=q=>({x:(q.x-b.x)/b.w,y:(q.y-b.y)/b.h});
  const deep=v=>Array.isArray(v)?v.map(deep):v&&typeof v==='object'?(Object.keys(v).length===2&&typeof v.x==='number'&&typeof v.y==='number'?mp(v):Object.keys(v).reduce((n,k)=>{n[k]=deep(v[k]);return n;},{})):v;
  const base=deep(s.controlPointsStateBase);
  // The scale handles are distances along the reference axis, not points.
  const u=sc?sc.u:{x:Math.SQRT1_2,y:Math.SQRT1_2},f=Math.hypot(u.x/b.w,u.y/b.h);
  base.referenceDistanceHandleOffsets=(s.controlPointsStateBase.referenceDistanceHandleOffsets||[]).map(t=>t*f);
  // The optical centre stays where it was in the photo.
  const c1=Object.assign({},s.calibrationSettings1VP),c2=Object.assign({},s.calibrationSettings2VP);
  const active=s.globalSettings.calibrationMode==='OneVanishingPoint'?c1:c2,centre=mp({x:.5,y:.5});
  if(active.principalPointMode==='Default')base.principalPoint=centre;
  const off=Math.abs(base.principalPoint.x-.5)>1e-4||Math.abs(base.principalPoint.y-.5)>1e-4;
  [c1,c2].forEach(c=>{if(c.principalPointMode==='Default'&&off)c.principalPointMode='Manual';else if(c.principalPointMode==='Manual'&&!off)c.principalPointMode='Default';});
  // The cropped image is a part of the sensor.
  const d=s.calibrationSettingsBase.cameraData||{},sen=sensorOf(s);let cameraData=d;
  if(sen&&sen.w&&sen.h){
    cameraData=Object.assign({},d,{presetId:null,presetData:null,customSensorWidth:sen.w*b.w,customSensorHeight:sen.h*b.h});
    // Back to the full photo: give the camera preset back if the sensor was not changed meanwhile.
    if(!original&&fullCamera&&o&&!d.presetId&&Math.abs(d.customSensorWidth-o.sensorW)<1e-6&&Math.abs(d.customSensorHeight-o.sensorH)<1e-6)cameraData=fullCamera;
  }
  const wb=s.globalSettings.workbench||{};
  const next=Object.assign({},s,{image,
    controlPointsStateBase:base,controlPointsState1VP:deep(s.controlPointsState1VP),controlPointsState2VP:deep(s.controlPointsState2VP),
    calibrationSettingsBase:Object.assign({},s.calibrationSettingsBase,{cameraData}),calibrationSettings1VP:c1,calibrationSettings2VP:c2,
    globalSettings:Object.assign({},s.globalSettings,{studioMarks:deep(s.globalSettings.studioMarks||[]),workbench:Object.assign({},wb,{frame:null,measures:deep(wb.measures||[])}),view:null}),
    uiState:Object.assign({},s.uiState,{projectHasUnsavedChanges:true})});
  if(original)cropOriginals[image.url]=Object.assign({},original,{sensorW:cameraData.customSensorWidth,sensorH:cameraData.customSensorHeight});
  restoring=true;
  try{store.dispatch({type:'TAB_RESTORE',state:next});store.dispatch({type:'SET_ORIGIN',position:base.origin});}finally{restoring=false;}
  undoStack.push(before);if(undoStack.length>100)undoStack.shift();redoStack=[];lastDoc=store.getState();histKey=historyKey(lastDoc);
  suggestion=null;
  message(original?I18N.fill(loc('Cropped to {1} × {2} px. Ctrl+Z undoes it.','Recortada a {1} × {2} px. Ctrl+Z lo deshace.'),[image.width,image.height]):loc('Full photo restored.','Foto completa restaurada.'));
  if(activeMode==='crop')cropBegin();else{syncCropPanel();extraDraw();}
  schedule();
  [80,300].forEach(t=>setTimeout(extraDraw,t)); // the new image is laid out once it has loaded
}
by('cropApply').onclick=()=>{if(cropChanged()){const b=cropBox;cropBox={x:0,y:0,w:1,h:1};cropApply(b);}};
by('cropReset').onclick=()=>{if(cropBox){cropBox={x:0,y:0,w:1,h:1};syncCropPanel();extraDraw();}};
by('cropRestore').onclick=()=>{if(cropSource()&&!cropBusy)cropApply(cropLimits());};
by('cropRatio').onchange=()=>{
  if(!cropBox)cropBegin();const rho=cropRatio(),s=state();
  if(rho&&cropBox){const k=s.image.width/(rho*s.image.height);let w=cropBox.w,h=cropBox.h;if(h>w*k)h=w*k;else w=h/k;cropBox={x:cropBox.x+(cropBox.w-w)/2,y:cropBox.y+(cropBox.h-h)/2,w,h};}
  syncCropPanel();extraDraw();
};
// Enter crops, Esc resets the box (a second Esc leaves the tool).
document.addEventListener('keydown',e=>{
  if(activeMode!=='crop'||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)||!by('closeAdvanced').hidden)return;
  if(e.key==='Enter'){e.preventDefault();e.stopPropagation();by('cropApply').click();}
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(cropChanged())by('cropReset').click();else switchMode('cal');}
},true);
function fitView(){if(settings().frame)update({frame:null});const L=activeMode==='crop'&&cropBox?cropLimits():null;setView(L&&!isWhole(L)?L:null);}

by('snapGuide').onclick=()=>setTool(tool==='snap'?'':'snap');
for(const prop of ['center','size'])for(let i=0;i<3;i++){
  const n=by(prop+i);n.onchange=()=>{const v=n.valueAsNumber;if(!isFinite(v)||(prop==='size'&&v<=0)){syncExtras();return;}
    const g=guide(),values=g[prop].slice();values[i]=v;update({guide:Object.assign({},g,{[prop]:values})});};
}
// --- Perspective detection: analyse, show a result card, apply on request --------------------
// suggestion = {busy} while analysing, then {result, auto, swapped} (result null when nothing was found).
function runDetection(){
  const im=document.querySelector('#center-panel img');if(!im||!im.naturalWidth)return null;
  const c=document.createElement('canvas'),k=Math.min(1,720/Math.max(im.naturalWidth,im.naturalHeight));
  c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));const ctx=c.getContext('2d');ctx.drawImage(im,0,0,c.width,c.height);
  try{return window.detectFspyLines(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height,{sensitivity:prefs.sensitivity});}
  catch(e){console.error(e);return null;}
}
function finishDetection(result,auto){
  if(auto&&(!result||result.confidence==='low')){suggestion=null;renderDetect();return;}
  suggestion={result,auto,swapped:false};renderDetect();extraDraw();
  message(result?loc('Review the highlighted line families, then apply them.','Revisa las familias de líneas resaltadas y aplícalas.'):loc('No reliable line families found. Align the guides manually.','No hay familias de líneas fiables. Ajusta las guías a mano.'));
}
function detect(auto){
  if(!prefs.detection||!state().image.url||(suggestion&&suggestion.busy))return;
  const url=state().image.url;suggestion={busy:true};renderDetect();
  requestAnimationFrame(()=>setTimeout(()=>{const result=runDetection();if(state().image.url===url)finishDetection(result,auto);},0));
}
// Families in the order they will fill the first and second vanishing point, each with its target axis.
// Families in the order they fill the first and second vanishing point, each with its target axis.
// Z is the vertical axis: a vertical family goes to the Z slot (or becomes +Z); with two horizontal
// families, a Z slot is changed to the free horizontal axis so that Z stays the implied vertical.
function proposal(){
  const r=suggestion&&suggestion.result;if(!r)return null;
  const s=state().calibrationSettingsBase,axes=[s.firstVanishingPointAxis,s.secondVanishingPointAxis],target=axes.slice();
  let fams=r.families.slice(),zSlot=axes.findIndex(a=>a[0]==='z');
  const v=fams.findIndex(f=>f.vertical),sign=a=>a.indexOf('Negative')>0?'Negative':'Positive';
  if(v>=0){if(zSlot<0){zSlot=1;target[1]='zPositive';}if(v!==zSlot)fams.reverse();}
  else if(zSlot>=0){const other=target[1-zSlot][0];target[zSlot]=(other==='x'?'y':'x')+sign(target[zSlot]);}
  if(suggestion.swapped)fams.reverse();
  return fams.map((f,i)=>Object.assign({},f,{axis:target[i]}));
}
const axisName=a=>(a.indexOf('Negative')>0?'−':'+')+a[0].toUpperCase();
function renderDetect(){
  by('detectCard').hidden=!prefs.detection;
  const busy=!!(suggestion&&suggestion.busy),btn=by('detect');
  btn.disabled=busy||!state().image.url;btn.classList.toggle('busy',busy);
  setText(by('detectLabel'),busy?loc('Analysing image…','Analizando imagen…'):suggestion?loc('Detect again','Volver a detectar'):loc('Detect perspective','Detectar perspectiva'));
  const box=by('detectResult');box.hidden=!suggestion||busy;if(box.hidden)return;
  const r=suggestion.result,fams=proposal(),pill=by('detectConf');
  pill.className='pill '+(r?r.confidence:'none');
  pill.textContent=r?{high:loc('High confidence','Confianza alta'),medium:loc('Medium confidence','Confianza media'),low:loc('Low confidence','Confianza baja')}[r.confidence]:loc('Nothing found','Sin resultado');
  by('detectFov').textContent=r&&r.hfovDeg?loc('Horizontal FOV ','Campo horiz. ')+'≈ '+Math.round(r.hfovDeg)+'°':'';
  const list=by('detectFams');list.textContent='';
  if(fams)fams.forEach(f=>{
    const row=document.createElement('div'),sw=document.createElement('i'),name=document.createElement('b'),n=document.createElement('span');
    row.className='famRow';sw.style.background=colors[f.axis[0]];name.textContent=axisName(f.axis);
    n.textContent=f.count+' '+loc('lines','líneas')+(f.vertical?' · '+loc('vertical','vertical'):'');
    row.appendChild(sw);row.appendChild(name);row.appendChild(n);list.appendChild(row);
  });
  const note=by('detectNote');
  note.textContent=!r?loc('Try a higher sensitivity in Settings, or align the guides manually.','Prueba una sensibilidad mayor en Ajustes o coloca las guías a mano.'):r.confidence==='low'?loc('Few consistent lines. Check the overlay before applying.','Pocas líneas coherentes. Revisa la superposición antes de aplicar.'):fams&&(fams[0].axis!==state().calibrationSettingsBase.firstVanishingPointAxis||fams[1].axis!==state().calibrationSettingsBase.secondVanishingPointAxis)?I18N.fill(loc('Applying sets the axes to {1} so that Z stays vertical.','Al aplicar, los ejes pasan a {1} para que Z siga siendo vertical.'),[axisName(fams[0].axis)+' / '+axisName(fams[1].axis)]):'';
  note.hidden=!note.textContent;
  by('applySuggestion').hidden=by('swapSuggestion').hidden=!r;
}
function zUp(){
  const s=state(),solver=window.studioSolver;if(!solver)return null;
  let cam=null;try{cam=solver.solve2VP(s.calibrationSettingsBase,s.calibrationSettings2VP,s.controlPointsStateBase,s.controlPointsState2VP,s.image,s.globalSettings.studioMarks).cameraParameters;}catch(e){return null;}
  const p0=cam&&space.project(cam,[0,0,0]),p1=p0&&space.project(cam,[0,0,p0.depth*.05]);
  return p0&&p1?p1.y<p0.y:null;
}
function applySuggestion(){
  const fams=proposal();if(!fams)return false;
  const s=state().calibrationSettingsBase;
  store.dispatch({type:'SET_CALIBRATION_MODE',calibrationMode:'TwoVanishingPoints'});store.dispatch({type:'SET_QUAD_MODE_ENABLED',quadModeEnabled:false});
  const setAxis=(i,axis)=>store.dispatch({type:i?'SET_SECOND_VANISHING_POINT_AXIS':'SET_FIRST_VANISHING_POINT_AXIS',axis});
  if(fams[1].axis!==s.secondVanishingPointAxis)setAxis(1,fams[1].axis);
  if(fams[0].axis!==s.firstVanishingPointAxis)setAxis(0,fams[0].axis);
  fams.forEach((f,i)=>f.edges.forEach((pair,j)=>pair.forEach((position,k)=>store.dispatch({type:i?'ADJUST_SECOND_VANISHING_POINT':'ADJUST_FIRST_VANISHING_POINT',lineSegmentIndex:j,controlPointIndex:k,position}))));
  // Keep +Z pointing up in the image: flip the Z family's sign, or the second axis when Z is implied.
  if(zUp()===false){const i=fams[0].axis[0]==='z'?0:1,a=fams[i].axis;setAxis(i,a.indexOf('Negative')>0?a.replace('Negative','Positive'):a.replace('Positive','Negative'));}
  suggestion=null;renderDetect();extraDraw();
  message(loc('Perspective applied. Fine-tune the guide ends if needed.','Perspectiva aplicada. Afina los extremos de las guías si hace falta.'));return true;
}
by('detect').onclick=()=>detect(false);
by('discardSuggestion').onclick=()=>{suggestion=null;renderDetect();extraDraw();message(modeHint(activeMode));};
by('swapSuggestion').onclick=()=>{if(suggestion&&suggestion.result){suggestion.swapped=!suggestion.swapped;renderDetect();extraDraw();}};
by('applySuggestion').onclick=applySuggestion;
window.fspyImageArrived=()=>{
  // Defaults for a new photo (Settings > Calibration). Projects never pass through here.
  const s=state();
  if(s.globalSettings.calibrationMode!==prefs.newMode)store.dispatch({type:'SET_CALIBRATION_MODE',calibrationMode:prefs.newMode});
  if(s.globalSettings.overlay3DGuide!==prefs.newGuide)store.dispatch({type:'SET_OVERLAY_3D_GUIDE',overlay3DGuide:prefs.newGuide});
  if(s.calibrationSettingsBase.referenceDistanceUnit!==prefs.newUnit)store.dispatch({type:'SET_REFERENCE_DISTANCE_UNIT',unit:prefs.newUnit});
  pendingDetection=prefs.detection&&prefs.autoDetect;schedule();
};
// Recent projects (fSpy's Open Recent menu only exists on macOS): kept here, shown on the start screen.
let recentSig=null,lastProjectPath=null;
function recentList(){try{const v=JSON.parse(window.fspyI18n.store.get('fspy.recent')||'[]');return Array.isArray(v)?v.filter(p=>typeof p==='string'):[];}catch(e){return [];}}
function noteRecent(st){
  const p=st.uiState&&st.uiState.projectFilePath,T=window.fspyTabs,t=T?T.list()[T.activeIndex()]:null;
  if(!p||p===lastProjectPath||t&&t.example){lastProjectPath=p||null;return;}
  lastProjectPath=p;const low=p.toLowerCase();
  window.fspyI18n.store.set('fspy.recent',JSON.stringify([p].concat(recentList().filter(x=>x.toLowerCase()!==low)).slice(0,6)));recentSig=null;
}
function renderRecent(){
  const box=by('recent'),list=by('recentList');if(!box||!list)return;
  let exists=p=>true;try{const fsm=require('fs');exists=p=>fsm.existsSync(p);}catch(e){}
  const items=recentList().filter(exists),sig=items.join('|')+uiLang();if(sig===recentSig)return;recentSig=sig;
  list.textContent='';box.hidden=!items.length;
  items.forEach(p=>{
    const b=document.createElement('button'),n=document.createElement('b'),d=document.createElement('span');b.className='recentItem';b.title=p;
    n.textContent=p.split(/[\\/]/).pop();d.textContent=p.split(/[\\/]/).slice(-3,-1).join('/');b.appendChild(n);b.appendChild(d);
    b.onclick=()=>require('electron').ipcRenderer.send('OpenDroppedProjectMessage',{filePath:p});list.appendChild(b);
  });
}
function syncExtras(){
  const st=state(),url=st.image.url;noteRecent(st);if(!url)renderRecent();if(!url)pendingDetection=false;if(observedUrl!==url){observedUrl=url;readExif(url);suggestion=null;tool=url&&(activeMode==='guide'||activeMode==='crop')?activeMode:'';guideCanvas.style.pointerEvents=tool?'auto':'none';}
  const img=document.querySelector('#center-panel img');
  if(pendingDetection&&img&&img.complete&&img.naturalWidth){pendingDetection=false;detect(true);}
  renderDetect();renderMeasureList();
  {const z=zoomPercent(),zb=by('zoomReset');zb.hidden=!z;zb.textContent=z?z+' %':'';}
  by('guideFields').hidden=st.globalSettings.overlay3DGuide==='None';
  for(const prop of ['center','size'])for(let i=0;i<3;i++){const el=by(prop+i);if(document.activeElement!==el)el.value=Number(guide()[prop][i].toFixed(5));}
  {const plane={XYGridFloor:[0,1],YZGridFloor:[1,2],ZXGridFloor:[2,0]}[st.globalSettings.overlay3DGuide];for(let i=0;i<3;i++){const off=!!plane&&plane.indexOf(i)<0;by('size'+i).disabled=off;const host=by('size'+i).parentNode;if(host)host.classList.toggle('off',off);}}
  extraDraw();
}
document.addEventListener('keydown',ev=>{if(ev.key!=='Escape')return;if(!by('closeAdvanced').hidden){closeExtra();return;}if(tool==='measure'){if(measureStart){measureStart=measureHover=null;extraDraw();}return;}setTool('');});
require('electron').ipcRenderer.on('fspy-tools',(event,action)=>{
  if(action==='crop')startCrop();else if(action==='full')fitView();
  else if(/^lang:/.test(action)&&I18N.normalize(action.slice(5)))setLanguage(I18N.normalize(action.slice(5)));
  else if(action==='settings')togglePrefs(true);
  else if(action==='undo')undo();else if(action==='redo')redo();
  else if(action==='shortcuts')showShortcuts(true);
  else if(action==='snapshot')saveViewImage();
  else if(action==='blender')showBlendPop(true);
  else if(action==='updates')checkForUpdate(true);
  else if(action==='whatsnew'&&window.foveaWhatsNew)window.foveaWhatsNew.show();
});
// Saves the canvas as shown (reference, guides, measurements) as a PNG: for notes or the team.
function saveViewImage(target){
  const panel=document.querySelector('#center-panel'),r=panel&&panel.getBoundingClientRect();if(!r||!state().image.url)return Promise.resolve(null);
  const win=remote.getCurrentWindow(),name=(by('docName').textContent||'Fovea').replace(/^● /,'').replace(/\.[a-z0-9]+$/i,'');
  return new Promise(done=>win.capturePage({x:Math.round(r.left),y:Math.round(r.top),width:Math.round(r.width),height:Math.round(r.height)},img=>{
    const write=file=>{
      if(!file)return done(null);
      try{require('fs').writeFileSync(file,img.toPNG());message(loc('View saved: ','Vista guardada: ')+file.split(/[\\/]/).pop());const z=img.getSize();done({file,width:z.width,height:z.height});}
      catch(e){message(loc('Could not save the image.','No se pudo guardar la imagen.'));done(null);}
    };
    if(target)return write(target);
    remote.dialog.showSaveDialog(win,{title:loc('Save view as image','Guardar vista como imagen'),defaultPath:name+' view.png',filters:[{name:'PNG',extensions:['png']}]},write);
  }));
}
require('electron').ipcRenderer.send('fspy-language',uiLang());
// --- Camera data: sensor database, focal length in mm, 35 mm equivalent and photo EXIF ---------
const presetsDb=window.fspyCameraPresets||{};
(function fillPresets(){
  const sel=by('camPreset');if(!sel)return;
  const custom=document.createElement('option');custom.value='';custom.textContent=loc('Custom sensor','Sensor personalizado');sel.appendChild(custom);
  const groups={};
  Object.keys(presetsDb).forEach(id=>{
    const p=presetsDb[id],cat=p.category||'Other';
    if(!groups[cat]){const g=document.createElement('optgroup');g.label=cat;groups[cat]=g;sel.appendChild(g);}
    const o=document.createElement('option');o.value=id;o.textContent=p.displayName+(p.approximate?' ≈':'')+'  ·  '+p.sensorWidth+' × '+p.sensorHeight+' mm';groups[cat].appendChild(o);
  });
})();
function sensorOf(s){
  const d=s.calibrationSettingsBase.cameraData||{},p=d.presetId&&(presetsDb[d.presetId]||d.presetData);
  return p?{w:p.sensorWidth,h:p.sensorHeight,name:p.displayName,preset:d.presetId,approximate:!!p.approximate}:{w:d.customSensorWidth,h:d.customSensorHeight,name:null,preset:null};
}
// Lens figures for a solved camera. The 35 mm equivalent uses the image diagonal, so it does
// not depend on the sensor; the value in mm assumes the photo covers the whole sensor width.
function lensInfo(s,cam){
  if(!cam||!cam.relativeFocalLength)return null;
  const W=cam.imageWidth,H=cam.imageHeight,r=Math.min(W,H)/Math.max(W,H),rel=cam.relativeFocalLength,sen=sensorOf(s);
  const k=Math.sqrt(1+r*r),eq=rel*21.635/k,mm=sen.w&&sen.h?rel*Math.max(sen.w,sen.h)/2:null;
  const sensorRatio=sen.w&&sen.h?Math.max(sen.w,sen.h)/Math.min(sen.w,sen.h):null,imageRatio=1/r;
  const common=(window.fspyCommonFocals||[]).reduce((b,f)=>Math.abs(f-eq)<Math.abs(b-eq)?f:b,1e9);
  return {mm,eq,rel,diagFov:2*Math.atan(k/rel),sensor:sen,mismatch:sensorRatio&&Math.abs(sensorRatio-imageRatio)>.03,
    imageRatio,sensorRatio,common:Math.abs(common-eq)/eq<.07?common:null};
}
const ratioText=x=>{for(const [a,b] of [[3,2],[4,3],[16,9],[1,1],[5,4],[7,5],[21,9],[17,9],[2,1],[1.85,1],[2.39,1]])if(Math.abs(a/b-x)<.015)return a+':'+b;return x.toFixed(2)+':1';};
// Minimal EXIF reader for JPEG: camera, lens, focal length, 35 mm equivalent and focal plane size.
function parseExif(buf){
  const v=new DataView(buf);if(v.byteLength<4||v.getUint16(0)!==0xFFD8)return null;
  let o=2;
  while(o+4<v.byteLength){
    const marker=v.getUint16(o),len=v.getUint16(o+2);
    if(marker===0xFFE1&&v.getUint32(o+4)===0x45786966){
      const t=o+10,le=v.getUint16(t)===0x4949,u16=p=>v.getUint16(t+p,le),u32=p=>v.getUint32(t+p,le);
      const out={};
      const str=(p,n)=>{let s='';for(let i=0;i<n;i++){const c=v.getUint8(t+p+i);if(!c)break;s+=String.fromCharCode(c);}return s.trim();};
      function ifd(p,tags){
        if(p<8||t+p+2>v.byteLength)return;const n=u16(p);
        for(let i=0;i<n;i++){
          const e=p+2+12*i;if(t+e+12>v.byteLength)return;
          const tag=u16(e),type=u16(e+2),count=u32(e+4),name=tags[tag];if(!name)continue;
          const at=type===2?(count>4?u32(e+8):e+8):type===5?u32(e+8):e+8;
          if(type===2)out[name]=str(at,count);
          else if(type===3)out[name]=u16(at);
          else if(type===4)out[name]=u32(at);
          else if(type===5){const d=u32(at+4);out[name]=d?u32(at)/d:0;}
        }
      }
      ifd(u32(4),{0x010F:'make',0x0110:'model',0x0112:'orientation',0x8769:'exifIfd'});
      if(out.exifIfd)ifd(out.exifIfd,{0x920A:'focal',0xA405:'focal35',0xA434:'lens',0xA002:'pixelsX',0xA003:'pixelsY',0xA20E:'planeX',0xA20F:'planeY',0xA210:'planeUnit'});
      delete out.exifIfd;
      const unit={2:25.4,3:10,4:1}[out.planeUnit];
      if(unit&&out.planeX&&out.planeY&&out.pixelsX&&out.pixelsY){out.sensorW=out.pixelsX/out.planeX*unit;out.sensorH=out.pixelsY/out.planeY*unit;}
      if(!out.sensorW&&out.focal&&out.focal35&&out.pixelsX&&out.pixelsY){
        const diag=43.27*out.focal/out.focal35,a=Math.max(out.pixelsX,out.pixelsY)/Math.min(out.pixelsX,out.pixelsY);
        out.sensorH=diag/Math.sqrt(1+a*a);out.sensorW=out.sensorH*a;out.sensorDerived=true;
      }
      if(out.sensorW&&out.sensorH&&out.sensorH>out.sensorW){const w=out.sensorW;out.sensorW=out.sensorH;out.sensorH=w;}
      const make=(out.make||'').replace(/ CORPORATION| Corporation|,? ?Inc\.?| Ltd\.?|NIKON CORPORATION/g,'').trim(),model=out.model||'';
      out.camera=(model.toLowerCase().indexOf(make.toLowerCase().split(' ')[0])===0?model:(make+' '+model)).trim();
      const label=(out.make||'')+' '+model;
      out.presetId=Object.keys(presetsDb).find(id=>presetsDb[id].match&&presetsDb[id].match.test(model))||Object.keys(presetsDb).find(id=>presetsDb[id].match&&presetsDb[id].match.test(label))||null;
      return out.make||out.model||out.focal?out:null;
    }
    if(marker===0xFFDA||len<2)break;o+=2+len;
  }
  return null;
}
let exif={url:null,data:null};
function readExif(url){
  exif={url,data:null};if(!url||typeof fetch!=='function')return;
  fetch(url).then(r=>r.arrayBuffer()).then(buf=>{if(exif.url===url){exif.data=parseExif(buf);autoExifCamera();if(rotatedPhoto(exif.data))message(rotatedText());schedule();}}).catch(()=>{});
}
// A new photo (not a saved project) with camera data and the default sensor takes the photo's
// camera, so the focal length in mm is right from the start. Not recorded as an undo step.
// Photos stored sideways with an EXIF orientation flag (phones in portrait) show unrotated here:
// the calibration still works, but the export won't match the photo as other apps show it.
const rotatedPhoto=e=>!!e&&e.orientation>=5&&e.orientation<=8;
const rotatedText=()=>loc('This photo is stored rotated (EXIF orientation): Fovea shows it as stored. For a camera that matches other apps, rotate and save it in an image editor first.','Esta foto está guardada girada (orientación EXIF): Fovea la muestra tal como está guardada. Para que la cámara coincida con otras aplicaciones, gírala y guárdala antes en un editor de imágenes.');
const exifApplied={};
function autoExifCamera(){
  const e=exif.data,s=state(),c=s.calibrationSettingsBase&&s.calibrationSettingsBase.cameraData,T=window.fspyTabs;
  // Only for the image on screen, and once per image: a sensor the user picks later is kept.
  if(!e||exif.url!==s.image.url||exifApplied[exif.url])return;exifApplied[exif.url]=true;
  if(!c||!(e.presetId||e.sensorW&&e.sensorH)||c.presetId||c.customSensorWidth!==36||c.customSensorHeight!==24)return;
  const t=T?T.list()[T.activeIndex()]:{};if(t&&(t.filePath||t.example))return;
  restoring=true;
  try{
    if(e.presetId&&presetsDb[e.presetId])store.dispatch({type:'SET_CAMERA_PRESET',cameraPresetId:e.presetId});
    else store.dispatch({type:'SET_CAMERA_SENSOR_SIZE',width:Number(e.sensorW.toFixed(2)),height:Number(e.sensorH.toFixed(2))});
  }finally{restoring=false;}
  message(loc('Camera from the photo data: ','Cámara según los datos de la foto: ')+(e.presetId&&presetsDb[e.presetId]?presetsDb[e.presetId].displayName:e.sensorW.toFixed(1)+' × '+e.sensorH.toFixed(1)+' mm'));
}
function useExifCamera(){
  const e=exif.data;if(!e)return;
  if(e.presetId)store.dispatch({type:'SET_CAMERA_PRESET',cameraPresetId:e.presetId});
  else if(e.sensorW&&e.sensorH){store.dispatch({type:'SET_CAMERA_PRESET',cameraPresetId:null});store.dispatch({type:'SET_CAMERA_SENSOR_SIZE',width:Number(e.sensorW.toFixed(2)),height:Number(e.sensorH.toFixed(2))});}
  if(e.focal&&state().globalSettings.calibrationMode==='OneVanishingPoint')store.dispatch({type:'SET_ABSOLUTE_FOCAL_LENGTH_1VP',absoluteFocalLength:Number(e.focal.toFixed(2))});
}
function renderLens(s,cam){
  const metrics=by('metrics');
  const info=lensInfo(s,cam),deg=x=>(x*180/Math.PI).toFixed(2)+'°';
  const rows=cam?[[loc('Horizontal field of view','Campo horizontal'),deg(cam.horizontalFieldOfView)],[loc('Vertical field of view','Campo vertical'),deg(cam.verticalFieldOfView)]]:[];
  if(info){
    rows.push([loc('Diagonal field of view','Campo diagonal'),deg(info.diagFov)]);
    if(info.mm)rows.push([loc('Focal length','Distancia focal'),info.mm.toFixed(1)+' mm']);
    rows.push([loc('35 mm equivalent','Equivalente 35 mm'),info.eq.toFixed(1)+' mm'+(info.common?'  ≈ '+info.common:'')]);
    rows.push([loc('Relative focal length','Focal relativa'),info.rel.toFixed(3)]);
  }
  // Camera placement: a quick sanity check (eye level is about 1.6 m) and handy for staging.
  if(cam&&cam.cameraTransform){
    const C=cam.cameraTransform.rows,dg=x=>(x*180/Math.PI).toFixed(1)+'°';
    rows.push([loc('Camera height','Altura de cámara'),lengthText(C[2][3])]);
    rows.push([loc('Distance to origin','Distancia al origen'),lengthText(Math.hypot(C[0][3],C[1][3],C[2][3]))]);
    rows.push([loc('Tilt','Inclinación'),dg(Math.asin(Math.max(-1,Math.min(1,-C[2][2]))))]);
    rows.push([loc('Roll','Alabeo'),dg(Math.atan2(C[2][0],C[2][1]))]);
  }
  const rowSig=JSON.stringify(rows);if(metrics.fspySig!==rowSig){metrics.fspySig=rowSig;metrics.textContent='';
  rows.forEach(pair=>{const row=document.createElement('div'),k=document.createElement('dt'),v=document.createElement('dd');k.textContent=pair[0];v.textContent=pair[1];row.appendChild(k);row.appendChild(v);metrics.appendChild(row);});}
  const sel=by('camPreset'),sen=sensorOf(s);if(!sel)return;
  if(document.activeElement!==sel)sel.value=sen.preset&&presetsDb[sen.preset]?sen.preset:'';
  for(const [id,val] of [['sensorW',sen.w],['sensorH',sen.h]]){const el=by(id);if(document.activeElement!==el)el.value=val;}
  const note=by('sensorNote');
  setText(note,info&&info.mismatch?I18N.fill(loc('The photo is {1} but the sensor is {2}: it may be cropped, so the value in mm can be off. The 35 mm equivalent is not affected.','La foto es {1} y el sensor {2}: puede estar recortada y el valor en mm desviarse. El equivalente 35 mm no se ve afectado.'),[ratioText(info.imageRatio),ratioText(info.sensorRatio)]):
    sen.approximate?loc('Approximate sensor size, derived from the 35 mm equivalent of the lens.','Tamaño de sensor aproximado, calculado a partir del equivalente 35 mm del objetivo.'):'');
  note.hidden=!note.textContent;
  const card=by('exifCard'),e=exif.url===s.image.url?exif.data:null;card.hidden=!e;if(!e)return;
  card.textContent='';
  const head=document.createElement('div');head.className='exifHead';head.textContent=loc('Photo data (EXIF)','Datos de la foto (EXIF)');card.appendChild(head);
  const line=(text,cls)=>{const p=document.createElement('div');p.textContent=text;if(cls)p.className=cls;card.appendChild(p);return p;};
  if(e.camera)line(e.camera+(e.lens?' · '+e.lens:''),'exifCam');
  if(rotatedPhoto(e))line(rotatedText(),'exifWarn');
  if(e.focal)line(loc('Focal length ','Focal ')+e.focal.toFixed(1)+' mm'+(e.focal35?' · '+loc('35 mm eq. ','eq. 35 mm ')+e.focal35+' mm':''));
  if(e.sensorW)line(loc('Sensor ','Sensor ')+e.sensorW.toFixed(1)+' × '+e.sensorH.toFixed(1)+' mm'+(e.sensorDerived?' ≈':''));
  // Compare like with like: the solved focal length on the photo's own sensor, else 35 mm equivalents.
  const solved=info&&e.focal&&e.sensorW&&e.sensorH?[info.rel*Math.max(e.sensorW,e.sensorH)/2,e.focal,loc('Solved on this sensor ','Resuelta con este sensor ')]:info&&e.focal35?[info.eq,e.focal35,loc('Solved 35 mm eq. ','Resuelto eq. 35 mm ')]:info&&info.mm&&e.focal?[info.mm,e.focal,loc('Solved focal length ','Focal resuelta ')]:null;
  if(solved){
    const d=(solved[0]-solved[1])/solved[1]*100,ok=Math.abs(d)<=6;
    line(solved[2]+solved[0].toFixed(1)+' mm ('+(d>=0?'+':'')+d.toFixed(1)+'%)',ok?'exifOk':'exifWarn');
    if(!ok)line(loc('Differs from the photo: check the guides, or the photo may be cropped.','No coincide con la foto: revisa las guías o puede que esté recortada.'),'exifHint');
  }
  const matched=e.presetId&&presetsDb[e.presetId];
  if(matched||e.sensorW){
    const b=document.createElement('button');b.className='wide';
    {const withFocal=s.globalSettings.calibrationMode==='OneVanishingPoint'&&e.focal;
    b.textContent=matched?I18N.fill(withFocal?loc('Use {1} and focal length','Usar {1} y su focal'):loc('Use {1}','Usar {1}'),[presetsDb[e.presetId].displayName])
      :withFocal?loc('Use this sensor size and focal length','Usar este tamaño de sensor y su focal'):loc('Use this sensor size','Usar este tamaño de sensor');}
    const current=sen.preset===e.presetId&&matched;b.disabled=!!current;b.onclick=useExifCamera;card.appendChild(b);
  }
}
by('camPreset').onchange=()=>store.dispatch({type:'SET_CAMERA_PRESET',cameraPresetId:by('camPreset').value||null});
for(const id of ['sensorW','sensorH'])by(id).onchange=()=>{
  const w=by('sensorW').valueAsNumber,h=by('sensorH').valueAsNumber;if(!(w>0&&h>0)){schedule();return;}
  store.dispatch({type:'SET_CAMERA_PRESET',cameraPresetId:null});store.dispatch({type:'SET_CAMERA_SENSOR_SIZE',width:w,height:h});
};
// --- Measure tool and perspective helpers ------------------------------------------------------
// Image points are kept (not world points), so measurements follow any later calibration change.
// Planes go through the world origin; Z is vertical. Height: first click on the ground, second
// click anywhere along the vertical through that point.
const measureModes={XY:{axis:2,en:'Ground (XY)',es:'Suelo (XY)'},XZ:{axis:1,en:'Wall XZ',es:'Pared XZ'},YZ:{axis:0,en:'Wall YZ',es:'Pared YZ'},Z:{axis:2,en:'Height (Z)',es:'Altura (Z)'}};
let measureMode='XY',measureStart=null,measureHover=null,mouseClient=null,measurePress=null;
// The end of an existing measure under the cursor, if any.
function measureEndAt(ev){
  const r=currentRect();if(!r||!r.width)return null;let best=null,dist=8;
  measures().forEach((m,index)=>['a','b'].forEach(end=>{const q=m[end];if(!q)return;const d=Math.hypot(r.left+q.x*r.width-ev.clientX,r.top+q.y*r.height-ev.clientY);if(d<dist){dist=d;best={index,end,pos:q};}}));
  return best;
}
// Clicks within 8 px of an existing measurement end snap to it, so dimensions can share a corner
// (width, depth and height from one point). Shift (precision) never snaps.
function measureSnap(p,ev,skip){
  const r=currentRect();if(!r||!r.width||ev&&ev.shiftKey)return p;
  let best=null,dist=8;
  measures().forEach((m,i)=>['a','b'].forEach(end=>{const q=m[end];if(!q||skip&&skip.index===i&&skip.end===end)return;const d=Math.hypot((q.x-p.x)*r.width,(q.y-p.y)*r.height);if(d<dist){dist=d;best=q;}}));
  return best?{x:best.x,y:best.y}:p;
}
function rayAt(cam,p){
  const W=cam.imageWidth,H=cam.imageHeight,s=Math.max(W,H),f=1/Math.tan(cam.horizontalFieldOfView/2),pp=cam.principalPoint;
  const a=(pp.x-(p.x-.5)*2*W/s)/f,b=(pp.y-(.5-p.y)*2*H/s)/f,C=cam.cameraTransform.rows,d=[-a,-b,-1];
  return {o:[C[0][3],C[1][3],C[2][3]],d:[0,1,2].map(i=>C[i][0]*d[0]+C[i][1]*d[1]+C[i][2]*d[2])};
}
function onPlane(cam,p,axis){const r=rayAt(cam,p);if(Math.abs(r.d[axis])<1e-9)return null;const t=-r.o[axis]/r.d[axis];return t>0?r.o.map((o,i)=>o+t*r.d[i]):null;}
function onVertical(cam,base,p){
  const r=rayAt(cam,p),w=base.map((v,i)=>v-r.o[i]),b=r.d[2],c=r.d[0]*r.d[0]+r.d[1]*r.d[1]+r.d[2]*r.d[2],dd=w[2],e=r.d[0]*w[0]+r.d[1]*w[1]+r.d[2]*w[2];
  const den=c-b*b;if(den<1e-12)return null;const u=(b*e-c*dd)/den;return [base[0],base[1],base[2]+u];
}
function measureWorld(cam,m){
  if(!cam)return null;
  if(m.mode==='Z'){const a=onPlane(cam,m.a,2);if(!a)return null;const b=onVertical(cam,a,m.b);return b?{a,b,length:Math.abs(b[2]-a[2])}:null;}
  const axis=measureModes[m.mode].axis,a=onPlane(cam,m.a,axis),b=onPlane(cam,m.b,axis);
  return a&&b?{a,b,length:Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])}:null;
}
function unitShort(){const s=state().calibrationSettingsBase;return s.referenceDistanceAxis?({Millimeters:'mm',Centimeters:'cm',Meters:'m',Kilometers:'km',Inches:'in',Feet:'ft',Miles:'mi'}[s.referenceDistanceUnit]||''):'';}
function lengthText(v){if(v===null||v===undefined||!isFinite(v))return '—';const u=unitShort();return (v>=100?v.toFixed(1):v>=10?v.toFixed(2):v.toFixed(3))+(u?' '+u:' u');}
function measures(){return settings().measures||[];}
function setMeasures(list){update({measures:list});}
function drawMeasures(c,px,cam){
  const list=measures().map(m=>Object.assign({},m,{w:measureWorld(cam,m)}));
  if(measureStart&&measureHover)list.push({a:measureStart,b:measureHover,mode:measureMode,preview:true,w:measureWorld(cam,{a:measureStart,b:measureHover,mode:measureMode})});
  c.save();c.font='600 11px Segoe UI, sans-serif';c.textAlign='center';c.textBaseline='middle';
  list.forEach((m,i)=>{
    let A=px(m.a),B=px(m.b);
    if(m.w&&cam){const pa=space.project(cam,m.w.a),pb=space.project(cam,m.w.b);if(pa&&pb){A=px(pa);B=px(pb);}}
    const color=m.preview?'#ffd36b':'#ffe9a8';
    c.lineWidth=3;c.strokeStyle='rgba(0,0,0,.55)';c.beginPath();c.moveTo(A.x,A.y);c.lineTo(B.x,B.y);c.stroke();
    c.lineWidth=1.5;c.strokeStyle=color;if(m.mode==='Z')c.setLineDash([6,3]);c.beginPath();c.moveTo(A.x,A.y);c.lineTo(B.x,B.y);c.stroke();c.setLineDash([]);
    for(const q of [A,B]){c.fillStyle=color;c.beginPath();c.arc(q.x,q.y,3.5,0,Math.PI*2);c.fill();}
    const text=(m.preview?'':'M'+(i+1)+'  ')+lengthText(m.w?m.w.length:null),mx=(A.x+B.x)/2,my=(A.y+B.y)/2,tw=c.measureText(text).width+12;
    c.fillStyle='rgba(20,20,20,.88)';c.fillRect(mx-tw/2,my-10,tw,20);c.strokeStyle=color;c.lineWidth=1;c.strokeRect(mx-tw/2+.5,my-9.5,tw-1,19);
    c.fillStyle='#fff';c.fillText(text,mx,my+.5);
  });
  c.restore();
}
// Vanishing lines through the cursor and the horizon, from the solved camera.
function vanishing(cam,axis){
  const V=cam.viewTransform.rows||cam.viewTransform.matrix,q=[V[0][axis],V[1][axis],V[2][axis]];
  if(Math.abs(q[2])<1e-6)q[2]=q[2]<0?-1e-6:1e-6;
  const W=cam.imageWidth,H=cam.imageHeight,s=Math.max(W,H),f=1/Math.tan(cam.horizontalFieldOfView/2);
  return {x:.5+(cam.principalPoint.x-f*q[0]/q[2])*s/(2*W),y:.5-(cam.principalPoint.y-f*q[1]/q[2])*s/(2*H)};
}
function drawVanishingLines(c,px,cam,view){
  if(!prefs.vpLines||!cam||!mouseClient)return;
  const r=currentRect();if(!r||mouseClient.x<r.left||mouseClient.x>r.right||mouseClient.y<r.top||mouseClient.y>r.bottom)return;
  const cur={x:mouseClient.x-view.left,y:mouseClient.y-view.top},far=4000;
  c.save();c.lineWidth=1;
  const vx=px(vanishing(cam,0)),vy=px(vanishing(cam,1));
  c.setLineDash([2,4]);c.strokeStyle='rgba(255,255,255,.55)';
  const hd={x:vy.x-vx.x,y:vy.y-vx.y},hn=Math.hypot(hd.x,hd.y)||1;
  c.beginPath();c.moveTo(vx.x-hd.x/hn*far*4,vx.y-hd.y/hn*far*4);c.lineTo(vx.x+hd.x/hn*far*4,vx.y+hd.y/hn*far*4);c.stroke();c.setLineDash([]);
  [0,1,2].forEach(axis=>{
    const v=px(vanishing(cam,axis)),dx=cur.x-v.x,dy=cur.y-v.y,n=Math.hypot(dx,dy)||1;
    c.strokeStyle=['rgba(255,132,110,.85)','rgba(139,218,151,.85)','rgba(112,188,255,.85)'][axis];
    c.beginPath();c.moveTo(v.x,v.y);c.lineTo(cur.x+dx/n*far,cur.y+dy/n*far);c.stroke();
  });
  c.restore();
}
function renderMeasureList(){
  // Built aside and swapped in only when it differs, so moving points does not churn the list.
  const real=by('measureList');if(!real)return;const list=document.createElement('div');
  const cam=state().solverResult.cameraParameters;
  measures().forEach((m,i)=>{
    const row=document.createElement('div'),name=document.createElement('b'),kind=document.createElement('span'),val=document.createElement('em'),x=document.createElement('button');
    row.className='measureRow';name.textContent='M'+(i+1);kind.textContent=loc(measureModes[m.mode].en,measureModes[m.mode].es);
    const w=measureWorld(cam,m);val.textContent=lengthText(w?w.length:null);
    x.textContent='×';x.title=loc('Delete','Borrar');x.onclick=()=>setMeasures(measures().filter((_,j)=>j!==i));
    row.appendChild(name);row.appendChild(kind);row.appendChild(val);row.appendChild(x);list.appendChild(row);
  });
  if(list.innerHTML!==real.innerHTML){real.textContent='';while(list.firstChild)real.appendChild(list.firstChild);}
  by('clearMeasures').hidden=!measures().length;by('copyMeasures').hidden=!measures().length;
  by('measureEmpty').hidden=!!measures().length;
  by('measureUnits').hidden=!!state().calibrationSettingsBase.referenceDistanceAxis;
  document.querySelectorAll('[data-measure]').forEach(b=>b.classList.toggle('sel',b.dataset.measure===measureMode));
}
document.querySelectorAll('[data-measure]').forEach(b=>b.onclick=()=>{measureMode=b.dataset.measure;measureStart=null;renderMeasureList();extraDraw();});
by('clearMeasures').onclick=()=>setMeasures([]);
// Copies the list as tab-separated text (name, plane, length) for notes or a spreadsheet.
function measuresText(){
  const cam=state().solverResult.cameraParameters;
  return measures().map((m,i)=>{const w=measureWorld(cam,m);return ['M'+(i+1),loc(measureModes[m.mode].en,measureModes[m.mode].es),lengthText(w?w.length:null)].join('\t');}).join('\n');
}
by('copyMeasures').onclick=()=>{require('electron').clipboard.writeText(measuresText());message(loc('Measurements copied.','Medidas copiadas.'));};
// Reference brightness: a view aid for dark photos. Not saved and not part of the document.
const brightStyle=document.createElement('style');(document.head||document.body).appendChild(brightStyle);
// Painter-style slider fill: the track is lit up to the value through the --p custom property.
window.fspyPaintRanges=function(){try{document.querySelectorAll('input[type=range]').forEach(el=>{if(!el.style||!el.style.setProperty)return;const lo=Number(el.min)||0,hi=Number(el.max)||100,p=hi>lo?(Number(el.value)-lo)/(hi-lo)*100:0;el.style.setProperty('--p',Math.max(0,Math.min(100,p)).toFixed(2)+'%');});}catch(e){}};
document.addEventListener('input',e=>{if(e.target&&e.target.type==='range')window.fspyPaintRanges();},true);
function setBrightness(pct){
  pct=Math.max(50,Math.min(300,Math.round(pct)||100));by('brightness').value=pct;by('brightPct').textContent=pct+' %';
  brightStyle.textContent=pct===100?'':'#center-panel img{filter:brightness('+pct/100+')}';window.fspyPaintRanges();
}
by('brightness').oninput=()=>setBrightness(by('brightness').valueAsNumber);
by('brightness').ondblclick=()=>setBrightness(100);
window.addEventListener('mousemove',ev=>{mouseClient={x:ev.clientX,y:ev.clientY};if(prefs.vpLines)extraDraw();},true);
// --- Tooltips ----------------------------------------------------------------------------------
// In the style of the app instead of the system ones. Elements keep their title (the interface
// translates it); while one is hovered its title moves to data-tip so the system tooltip stays away.
// "Calibrate (V)" shows the key in a key cap, as in the shortcuts sheet.
const tip=document.createElement('div');tip.id='tip';tip.hidden=true;document.body.appendChild(tip);
let tipEl=null,tipTimer=0,tipWatch=null;
function tipRestore(){if(tipEl&&tipEl.dataset.tip!==undefined){if(!tipEl.getAttribute('title'))tipEl.setAttribute('title',tipEl.dataset.tip);delete tipEl.dataset.tip;}}
function tipHide(){clearTimeout(tipTimer);tip.hidden=true;if(tipWatch){tipWatch.disconnect();tipWatch=null;}tipRestore();tipEl=null;}
function tipFill(text){
  const m=/^([\s\S]*\S)\s*\(([^()\s]|[^()]*\+[^()]*|Esc|F\d{1,2})\)$/.exec(text);
  tip.textContent='';const t=document.createElement('span');t.textContent=m?m[1]:text;tip.appendChild(t);
  if(m){const k=document.createElement('kbd');k.textContent=m[2];tip.appendChild(k);}
}
function tipShow(el){
  if(tipEl!==el||!document.body.contains(el)||!el.dataset.tip)return;
  tipFill(el.dataset.tip);tip.hidden=false;
  const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;let x,y;
  if(el.closest('#rail')){x=r.right+8;y=r.top+(r.height-h)/2;}
  else{x=r.left+(r.width-w)/2;y=r.bottom+6;if(y+h>innerHeight-4)y=r.top-h-6;}
  tip.style.left=Math.max(4,Math.min(innerWidth-w-4,x))+'px';tip.style.top=Math.max(4,y)+'px';
}
document.addEventListener('mouseover',e=>{
  const el=e.target&&e.target.closest?e.target.closest('[title],[data-tip]'):null;
  if(el===tipEl)return;tipHide();if(!el||!el.getAttribute('title'))return;
  tipEl=el;el.dataset.tip=el.getAttribute('title');el.removeAttribute('title');
  // Code that updates the title while it is hovered (status bar) updates the tooltip instead.
  tipWatch=new MutationObserver(()=>{const v=el.getAttribute('title');if(v){el.dataset.tip=v;el.removeAttribute('title');if(!tip.hidden)tipShow(el);}});
  tipWatch.observe(el,{attributes:true,attributeFilter:['title']});
  tipTimer=setTimeout(()=>tipShow(el),450);
},true);
document.addEventListener('mouseout',e=>{if(!e.relatedTarget)tipHide();},true);
['mousedown','keydown','wheel'].forEach(t=>document.addEventListener(t,tipHide,true));window.addEventListener('blur',tipHide);
// Keyboard shortcuts overlay (F1, Help menu)
function showShortcuts(open){
  let box=by('shortcuts');
  if(!open){if(box)box.remove();return;}
  if(box)return;
  try{togglePrefs(false);}catch(e){}
  box=document.createElement('div');box.id='shortcuts';
  const card=document.createElement('div');card.className='scCard';box.appendChild(card);
  const head=document.createElement('div');head.className='scHead';head.textContent=loc('Keyboard shortcuts','Atajos de teclado');
  const close=document.createElement('button');close.className='dlgClose';close.textContent='×';close.title=loc('Close (Esc)','Cerrar (Esc)');close.onclick=()=>showShortcuts(false);head.appendChild(close);card.appendChild(head);
  const rows=[[loc('Tools','Herramientas')],['V',loc('Calibrate','Calibrar')],['L',loc('Validate edges','Comprobar aristas')],['C',loc('Crop','Recortar')],['W',loc('Guide: move and resize','Guía: mover y redimensionar')],['M',loc('Measure','Medir')],['I',loc('Camera','Cámara')],['P',loc('Vanishing lines at the cursor','Líneas de fuga en el cursor')],
    [loc('While dragging','Al arrastrar')],[loc('Shift','Mayús'),loc('Precision and magnifier','Precisión y lupa')],['Alt',loc('Resize from the centre','Redimensionar desde el centro')],['Esc',loc('Cancel the current action','Cancelar la acción')],
    [loc('Documents','Documentos')],['Ctrl+N / Ctrl+O',loc('New / open project','Nuevo / abrir proyecto')],['Ctrl+Shift+O',loc('Open image','Abrir imagen')],['Ctrl+S / Ctrl+Shift+S',loc('Save / save as','Guardar / guardar como')],['Ctrl+Tab',loc('Next tab','Pestaña siguiente')],['Ctrl+W',loc('Close tab','Cerrar pestaña')],
    [loc('Edit','Edición')],['Ctrl+Z',loc('Undo','Deshacer')],['Ctrl+Y / Ctrl+Shift+Z',loc('Redo','Rehacer')],[loc('View','Vista')],[loc('Wheel / + −','Rueda / + −'),loc('Zoom at the cursor','Zoom en el cursor')],[loc('Middle button / Space','Botón central / Espacio'),loc('Pan the view (drag)','Desplazar la vista (arrastrando)')],['Ctrl+0',loc('Show full reference','Ver referencia completa')],['Ctrl+,',loc('Settings','Ajustes')],['F1',loc('This list','Esta lista')]];
  const grid=document.createElement('div');grid.className='scGrid';
  rows.forEach(r=>{if(r.length===1){const h=document.createElement('div');h.className='scSec';h.textContent=r[0];grid.appendChild(h);return;}
    const k=document.createElement('kbd'),t=document.createElement('span');k.textContent=r[0];t.textContent=r[1];grid.appendChild(k);grid.appendChild(t);});
  card.appendChild(grid);
  box.onmousedown=e=>{if(e.target===box)showShortcuts(false);};
  document.body.appendChild(box);
}
document.addEventListener('keydown',e=>{
  if(e.key==='F1'){e.preventDefault();showShortcuts(!by('shortcuts'));}
  else if(e.key==='Escape')showShortcuts(false);
  else if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.repeat&&e.key.toLowerCase()==='p'&&!/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)){prefs.vpLines=!prefs.vpLines;savePrefs();by('showVp').checked=prefs.vpLines;extraDraw();}
});
by('showVp').onchange=()=>{prefs.vpLines=by('showVp').checked;savePrefs();extraDraw();};
// --- Undo / redo -----------------------------------------------------------------------------
// Snapshots of the document parts of the store. A drag is one step; quick successive changes
// (a detection being applied, typing) are merged. History restarts with each tab or image.
const docKeys=['controlPointsStateBase','controlPointsState1VP','controlPointsState2VP','calibrationSettingsBase','calibrationSettings1VP','calibrationSettings2VP','globalSettings'];
let undoStack=[],redoStack=[],lastDoc=store.getState(),histKey=null,restoring=false,pointerDown=false,dragRecorded=false,lastChange=0;
const historyKey=s=>(window.fspyTabs?window.fspyTabs.activeId():0)+'|'+(s.image&&s.image.url);
function docChanged(a,b){
  return docKeys.some(k=>{
    if(a[k]===b[k])return false;if(k!=='globalSettings')return true;
    const x=a[k]||{},y=b[k]||{};return Object.keys(Object.assign({},x,y)).some(n=>n!=='view'&&x[n]!==y[n]&&JSON.stringify(x[n])!==JSON.stringify(y[n]));
  });
}
store.subscribe(()=>{
  const s=store.getState(),key=historyKey(s);
  if(key!==histKey){histKey=key;if(!restoring){undoStack=[];redoStack=[];}lastDoc=s;return;}
  if(restoring){lastDoc=s;return;}
  if(docChanged(lastDoc,s)){
    const now=Date.now(),merge=pointerDown?dragRecorded:now-lastChange<250;
    if(!merge){undoStack.push(lastDoc);if(undoStack.length>100)undoStack.shift();redoStack=[];if(pointerDown)dragRecorded=true;}
    lastChange=now;
  }
  lastDoc=s;
});
// Each opened or cropped image lives in a blob: URL that fSpy never revokes, so closed tabs and replaced
// images stayed in memory. Once nothing can show an image again (open tabs, undo, crop originals), it is freed.
const blobsSeen=new Set();let blobSweep=0;
function sweepBlobs(){
  const keep=new Set(),add=st=>{if(st&&st.image&&st.image.url)keep.add(st.image.url);};
  add(store.getState());const T=window.fspyTabs;(T&&T.states?T.states():[]).forEach(add);
  undoStack.concat(redoStack,[lastDoc]).forEach(add);
  for(const k of Object.keys(cropOriginals))if(!keep.has(k))delete cropOriginals[k];
  for(const k of Object.keys(cropOriginals)){const o=cropOriginals[k];if(o&&o.image&&o.image.url)keep.add(o.image.url);}
  for(const u of Array.from(blobsSeen))if(!keep.has(u)){blobsSeen.delete(u);try{URL.revokeObjectURL(u);}catch(e){}}
}
function noteBlob(){
  const u=store.getState().image.url;if(u&&/^blob:/.test(u))blobsSeen.add(u);
  if(typeof clearTimeout==='function'){clearTimeout(blobSweep);blobSweep=setTimeout(sweepBlobs,2000);}
}
{let lastUrl=null;store.subscribe(()=>{const u=store.getState().image.url;if(u!==lastUrl){lastUrl=u;noteBlob();}});
 if(window.fspyTabs&&window.fspyTabs.onChange)window.fspyTabs.onChange(noteBlob);}
window.addEventListener('mousedown',()=>{pointerDown=true;dragRecorded=false;},true);
window.addEventListener('mouseup',()=>{pointerDown=false;},true);
function restoreDoc(target){
  const cur=store.getState(),next=Object.assign({},cur);
  docKeys.forEach(k=>{next[k]=target[k];});
  next.globalSettings=Object.assign({},target.globalSettings,{view:cur.globalSettings.view});
  next.solverResult=target.solverResult;next.image=target.image;
  restoring=true;
  try{store.dispatch({type:'TAB_RESTORE',state:next});store.dispatch({type:'WORKBENCH',fields:{}});}finally{restoring=false;}
  lastDoc=store.getState();suggestion=null;schedule();
}
function undo(){if(!undoStack.length)return false;redoStack.push(store.getState());restoreDoc(undoStack.pop());message(loc('Undone.','Deshecho.'));return true;}
function redo(){if(!redoStack.length)return false;undoStack.push(store.getState());restoreDoc(redoStack.pop());message(loc('Redone.','Rehecho.'));return true;}
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))return;
  const k=e.key.toLowerCase();
  if(k==='z'&&!e.shiftKey){e.preventDefault();undo();}
  else if(k==='y'||(k==='z'&&e.shiftKey)){e.preventDefault();redo();}
});
// --- Zoom and pan (view only: not saved as a change) ------------------------------------------
// The view is a rectangle of the reference (0..1) that the canvas fits.
function baseRect(){if(activeMode==='crop'&&cropBox){const L=cropLimits();if(!isWhole(L))return L;}return settings().frame||{x:0,y:0,w:1,h:1};}
function viewRect(){return state().globalSettings.view||baseRect();}
function setView(rect){store.dispatch({type:'FSPY_VIEW',rect:rect||null});}
function zoomAt(clientX,clientY,factor){
  const r=currentRect();if(!r||!r.width)return;
  const v=viewRect(),b=baseRect(),P={x:(clientX-r.left)/r.width,y:(clientY-r.top)/r.height};
  let w=v.w*factor,h=v.h*factor;
  if(w>=b.w*.999&&h>=b.h*.999){fitView();return;}
  if(w<.004){h*=.004/w;w=.004;}
  setView({x:P.x-(P.x-v.x)*w/v.w,y:P.y-(P.y-v.y)*h/v.h,w,h});
}
function inCanvas(ev){const host=by('center-panel');if(!host||!state().image.url)return false;const r=host.getBoundingClientRect();return ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom;}
window.addEventListener('wheel',ev=>{if(ev.ctrlKey&&!inCanvas(ev)){ev.preventDefault();return;}},{passive:false,capture:true}); // no accidental interface zoom
window.addEventListener('wheel',ev=>{
  if(!inCanvas(ev)||document.body.classList.contains('advanced')||document.body.classList.contains('parameters'))return;
  const base={slow:1.0009,normal:1.0018,fast:1.0032}[prefs.zoomSpeed]||1.0018,dy=Math.max(-300,Math.min(300,ev.deltaY))*(prefs.invertZoom?-1:1);
  ev.preventDefault();zoomAt(ev.clientX,ev.clientY,Math.pow(base,dy));
},{passive:false});
let pan=null,spaceDown=false;
window.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)){e.preventDefault();if(!spaceDown){spaceDown=true;document.body.classList.add('panReady');}}
  else if(!e.ctrlKey&&!e.altKey&&(e.key==='+'||e.key==='-')&&!/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)){
    const host=by('center-panel');if(!host||!state().image.url)return;const r=host.getBoundingClientRect();zoomAt(r.left+r.width/2,r.top+r.height/2,e.key==='+'?.8:1.25);
  }
});
window.addEventListener('keyup',e=>{if(e.code==='Space'){spaceDown=false;document.body.classList.remove('panReady');}});
window.addEventListener('blur',()=>{spaceDown=false;pan=null;document.body.classList.remove('panReady','panning');});
window.addEventListener('mousedown',e=>{
  if(!(e.button===1||(e.button===0&&spaceDown))||!inCanvas(e))return;
  e.preventDefault();e.stopPropagation();pan={x:e.clientX,y:e.clientY,v:viewRect(),r:currentRect()};document.body.classList.add('panning');
},true);
window.addEventListener('mousemove',e=>{
  if(!pan||!pan.r)return;e.stopPropagation();
  setView({x:pan.v.x-(e.clientX-pan.x)/pan.r.width,y:pan.v.y-(e.clientY-pan.y)/pan.r.height,w:pan.v.w,h:pan.v.h});
},true);
window.addEventListener('mouseup',e=>{if(pan){pan=null;document.body.classList.remove('panning');e.stopPropagation();}},true);
function zoomPercent(){const v=state().globalSettings.view;if(!v)return null;return Math.round(baseRect().w/v.w*100);}
by('zoomReset').onclick=()=>fitView();
// --- Title bar: the window is frameless, so the menus and window buttons live here ------------
const win=remote.getCurrentWindow();let openMenu=null,dropEls=[];
const accelText=a=>a?String(a).replace(/Command(Or|or)Control|CmdOrCtrl|Command|Cmd/g,'Ctrl').replace(/Plus/g,'+'):'';
function appMenu(){try{return remote.Menu.getApplicationMenu();}catch(e){return null;}}
function closeMenus(){openMenu=null;dropEls.forEach(d=>d.remove());dropEls=[];document.querySelectorAll('#menubar .mbItem').forEach(b=>b.classList.remove('open'));}
function dropdown(items,x,y,level){
  const box=document.createElement('div');box.className='mbDrop';box.style.left=x+'px';box.style.top=y+'px';
  dropEls.filter(d=>Number(d.dataset.level)>=level).forEach(d=>{d.remove();});dropEls=dropEls.filter(d=>Number(d.dataset.level)<level);
  box.dataset.level=level;
  items.forEach(item=>{
    if(item.visible===false)return;
    if(item.type==='separator'){if(box.lastChild&&box.lastChild.tagName!=='HR')box.appendChild(document.createElement('hr'));return;}
    const row=document.createElement('button'),check=document.createElement('i'),label=document.createElement('span'),key=document.createElement('kbd');
    row.className='mbRow';check.textContent=item.checked?'✓':'';label.textContent=String(item.label||'').replace(/&/g,'');
    key.textContent=item.submenu?'›':accelText(item.accelerator)||item.sublabel||'';row.disabled=item.enabled===false;
    row.appendChild(check);row.appendChild(label);row.appendChild(key);
    row.onmouseenter=()=>{
      dropEls.filter(d=>Number(d.dataset.level)>level).forEach(d=>d.remove());dropEls=dropEls.filter(d=>Number(d.dataset.level)<=level);
      if(item.submenu&&item.enabled!==false){const r=row.getBoundingClientRect();dropdown(item.submenu.items,r.right-2,r.top-4,level+1);}
    };
    row.onclick=()=>{if(item.submenu)return;closeMenus();setTimeout(()=>item.click(item,win),0);};
    box.appendChild(row);
  });
  document.body.appendChild(box);dropEls.push(box);
  const r=box.getBoundingClientRect();if(r.right>innerWidth)box.style.left=Math.max(0,innerWidth-r.width-2)+'px';
  return box;
}
function showMenu(i,anchor){
  const menu=appMenu();if(!menu)return;closeMenus();openMenu=i;anchor.classList.add('open');
  const r=anchor.getBoundingClientRect();dropdown(menu.items[i].submenu?menu.items[i].submenu.items:[],r.left,r.bottom,0);
}
function renderMenubar(){
  const bar=by('menubar'),menu=appMenu();if(!bar)return;bar.textContent='';if(!menu)return;
  menu.items.forEach((item,i)=>{
    if(item.visible===false||!item.submenu)return;
    const b=document.createElement('button');b.className='mbItem';b.textContent=String(item.label||'').replace(/&/g,'');
    b.onmousedown=e=>{e.preventDefault();if(openMenu===i)closeMenus();else showMenu(i,b);};
    b.onmouseenter=()=>{if(openMenu!==null&&openMenu!==i)showMenu(i,b);};
    bar.appendChild(b);
  });
}
document.addEventListener('mousedown',e=>{if(openMenu!==null&&!dropEls.some(d=>d.contains(e.target))&&!(by('menubar')&&by('menubar').contains(e.target)))closeMenus();},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openMenu!==null)closeMenus();});
window.addEventListener('blur',closeMenus);
// The title bar drags the window up to its top edge, which left no strip to resize from: a thin strip
// above it is left out of the drag region while the window is not maximized.
{const tb=by('titlebar');if(tb){const grip=document.createElement('div');grip.id='topGrip';tb.appendChild(grip);}}
function syncWindowButtons(){const max=by('winMax');if(max&&win.isMaximized){const m=win.isMaximized();max.classList.toggle('restore',m);document.body.classList.toggle('winMax',m);}}
document.querySelectorAll('[data-win]').forEach(b=>b.onclick=()=>{
  const a=b.dataset.win;if(a==='min')win.minimize();else if(a==='max'){if(win.isMaximized())win.unmaximize();else win.maximize();}else win.close();
  setTimeout(syncWindowButtons,150);
});
window.addEventListener('resize',syncWindowButtons);
function syncTitle(){const t=by('tbTitle'),name=by('docName').textContent,text=(state().image.url||state().uiState&&state().uiState.projectFilePath?name+'  ·  ':'')+'Fovea';if(t&&t.textContent!==text)t.textContent=text;}
renderMenubar();syncWindowButtons();
// --- Settings popover (gear at the right of the options bar) ---------------------------------
function savePrefs(){window.fspyI18n.store.set('fspy.prefs',JSON.stringify(Object.assign({rev:2},prefs)));}
function setLanguage(lang){
  window.fspyI18n.store.set('fspy.language',lang);applyLanguage();require('electron').ipcRenderer.send('fspy-language',uiLang());
  switchMode(activeMode);renderDetect();buildPrefs();syncWorkspace(state());schedule();setTimeout(renderMenubar,200);renderLink();pollMcp();
}
const ACCENTS={blue:['#2d8ceb','45,140,235'],orange:['#e8873a','232,135,58'],green:['#4caf6a','76,175,106'],purple:['#9a7cf0','154,124,240'],pink:['#e0609a','224,96,154']};
const CANVAS_BG={dark:'#191919',grey:'#3a3a3a',light:'#8c8c8c'};
// After desk.css (linked late in the body), so these values win.
const prefStyle=document.createElement('style');prefStyle.id='prefStyle';document.body.appendChild(prefStyle);
function applyPrefs(){
  const a=ACCENTS[prefs.accent]||ACCENTS.blue;
  prefStyle.textContent='html:root{--accent:'+a[0]+';--lime:'+a[0]+';--accent-soft:rgba('+a[1]+',.2)}#center-panel{background-color:'+(CANVAS_BG[prefs.canvasBg]||CANVAS_BG.dark)+'!important}';
  try{const wf=require('electron').webFrame;if(wf&&wf.getZoomFactor()!==prefs.uiScale)wf.setZoomFactor(prefs.uiScale);}catch(e){}
  document.body.classList.toggle('noKeys',!prefs.shortcuts);if(by('showVp'))by('showVp').checked=prefs.vpLines;
  if(!prefs.detection&&suggestion){suggestion=null;extraDraw();}
  renderDetect();schedule();
}
function setPref(key,value){
  if(key==='language'){if(I18N.CODES.indexOf(value)<0)throw new Error('language must be one of '+I18N.CODES.join(', '));setLanguage(value);return;}
  if(!prefDefaults.hasOwnProperty(key))throw new Error('Unknown setting: '+key+'. Use one of language, '+Object.keys(prefDefaults).join(', '));
  if(typeof value!==typeof prefDefaults[key])throw new Error(key+' must be a '+typeof prefDefaults[key]);
  if(key==='blenderPath'&&value&&!(/blender(-launcher)?\.exe$/i.test(value)&&require('fs').existsSync(value)))throw new Error('blenderPath must be an existing blender.exe (or empty to search automatically)');
  if(key==='sensitivity'&&['conservative','balanced','thorough'].indexOf(value)<0)throw new Error('sensitivity must be conservative, balanced or thorough');
  if(key==='precision'&&!(value>=.02&&value<=1))throw new Error('precision must be between 0.02 and 1');
  if(key==='tolerance'&&!(value>0&&value<=10))throw new Error('tolerance must be between 0 and 10 degrees');
  const oneOf={uiScale:[.9,1,1.1,1.25,1.5],accent:Object.keys(ACCENTS),canvasBg:Object.keys(CANVAS_BG),zoomSpeed:['slow','normal','fast'],loupeZoom:[2,4,8],
    newMode:['TwoVanishingPoints','OneVanishingPoint'],newGuide:['None','Box','XYGridFloor','YZGridFloor','ZXGridFloor'],newUnit:units};
  if(oneOf[key]&&oneOf[key].indexOf(value)<0)throw new Error(key+' must be one of '+oneOf[key].join(', '));
  prefs[key]=value;savePrefs();applyPrefs();buildPrefs();
}
const gear=document.createElement('button');gear.id='prefsBtn';
gear.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/><circle cx="12" cy="12" r="6.6"/></svg>';
by('updState').onclick=()=>offerUpdate();if(typeof setTimeout==='function')setTimeout(()=>{try{checkForUpdate(false);}catch(e){}},8000);
by('linkState').onclick=()=>showBlendPop(true);setTimeout(()=>{renderLink();pollLink();if(typeof setInterval==='function'){const t=setInterval(pollLink,4000);if(t&&t.unref)t.unref();}},0);document.addEventListener('visibilitychange',pollLink);
try{uxTestWindow=require('electron').remote.process.argv.indexOf('--ux-test')>=0;}catch(e){}
by('railBlender').onclick=e=>{e.stopPropagation();showBlendPop(true);};
by('options').appendChild(gear);
// Settings open as a centred dialog over a dimmed window, like the shortcuts sheet.
const prefsShade=document.createElement('div');prefsShade.id='prefsShade';prefsShade.hidden=true;document.body.appendChild(prefsShade);
const pop=document.createElement('div');pop.id='prefsPop';pop.hidden=true;prefsShade.appendChild(pop);
let prefsSection='general';
function buildPrefs(){
  gear.title=loc('Settings (Ctrl+,)','Ajustes (Ctrl+,)');
  pop.textContent='';
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  const head=el('div','popCap',loc('Settings','Ajustes')),close=el('button','dlgClose','×');close.title=loc('Close (Esc)','Cerrar (Esc)');close.onclick=()=>togglePrefs(false);head.appendChild(close);pop.appendChild(head);
  const sections=[
    ['general',loc('General','General')],['canvas',loc('Canvas','Lienzo')],['calibration',loc('Calibration','Calibración')],
    ['detection',loc('Detection','Detección')],['blender','Blender']];
  const body=el('div','prefsBody'),nav=el('nav','prefsNav'),pane=el('div','prefsPane');body.appendChild(nav);body.appendChild(pane);pop.appendChild(body);
  sections.forEach(sec=>{const b=el('button',sec[0]===prefsSection?'sel':'',sec[1]);b.dataset.section=sec[0];b.onclick=()=>{prefsSection=sec[0];buildPrefs();};nav.appendChild(b);});
  const group=title=>pane.appendChild(el('div','popSec',title));
  function check(key,label,help,disabled){
    const row=el('label','popRow check'),box=el('input');box.type='checkbox';box.checked=!!prefs[key];box.disabled=!!disabled;
    box.onchange=()=>setPref(key,box.checked);row.appendChild(box);
    const text=el('span');text.appendChild(el('b','',label));if(help)text.appendChild(el('small','',help));row.appendChild(text);
    if(disabled)row.classList.add('off');pane.appendChild(row);
  }
  function choice(key,label,options,help,disabled){
    const row=el('label','popRow'),text=el('span'),sel=el('select');
    text.appendChild(el('b','',label));if(help)text.appendChild(el('small','',help));
    options.forEach(o=>{const opt=el('option','',o[1]);opt.value=String(o[0]);sel.appendChild(opt);});
    const current=key==='language'?uiLang():prefs[key];sel.value=String(current);sel.disabled=!!disabled;
    sel.onchange=()=>{const o=options.find(x=>String(x[0])===sel.value);setPref(key,o[0]);};
    row.appendChild(text);row.appendChild(sel);if(disabled)row.classList.add('off');pane.appendChild(row);
  }
  const title=sections.find(x=>x[0]===prefsSection);pane.appendChild(el('h4','prefsTitle',title?title[1]:''));
  if(prefsSection==='general'){
    group(loc('Interface','Interfaz'));
    choice('language',loc('Language','Idioma'),I18N.LANGUAGES,loc('Menus, panels and messages.','Menús, paneles y mensajes.'));
    choice('uiScale',loc('Interface scale','Escala de la interfaz'),[[.9,'90 %'],[1,'100 %'],[1.1,'110 %'],[1.25,'125 %'],[1.5,'150 %']],loc('Size of text and controls. Useful on high-resolution screens.','Tamaño del texto y los controles. Útil en pantallas de alta resolución.'));
    choice('accent',loc('Accent colour','Color de acento'),[['blue',loc('Blue','Azul')],['orange',loc('Orange','Naranja')],['green',loc('Green','Verde')],['purple',loc('Purple','Morado')],['pink',loc('Pink','Rosa')]],loc('Selected tools, buttons and highlights.','Herramientas seleccionadas, botones y resaltados.'));
    check('shortcuts',loc('Show shortcut letters on tools','Mostrar letras de atajo en las herramientas'));
    group(loc('Documents','Documentos'));
    check('confirmClose',loc('Confirm before closing unsaved tabs','Confirmar al cerrar pestañas sin guardar'));
    group(loc('Updates','Actualizaciones'));
    check('checkUpdates',loc('Check for updates at start','Buscar actualizaciones al iniciar'),loc('Once a day, from Fovea’s page on GitHub. Nothing about you or your projects is sent.','Una vez al día, en la página de Fovea en GitHub. No se envía nada sobre ti ni tus proyectos.'));
  }else if(prefsSection==='canvas'){
    group(loc('View','Vista'));
    choice('canvasBg',loc('Canvas background','Fondo del lienzo'),[['dark',loc('Dark','Oscuro')],['grey',loc('Grey','Gris')],['light',loc('Light','Claro')]],loc('Colour around the reference image.','Color alrededor de la imagen de referencia.'));
    check('vpLines',loc('Show vanishing lines','Mostrar líneas de fuga'),loc('Lines from the cursor to each vanishing point. P toggles them.','Líneas desde el cursor a cada punto de fuga. P las activa o desactiva.'));
    group(loc('Navigation','Navegación'));
    choice('zoomSpeed',loc('Zoom speed','Velocidad del zoom'),[['slow',loc('Slow','Lenta')],['normal',loc('Normal','Normal')],['fast',loc('Fast','Rápida')]],loc('Mouse wheel and touchpad.','Rueda del ratón y panel táctil.'));
    check('invertZoom',loc('Invert wheel zoom','Invertir el zoom de la rueda'),loc('Wheel up zooms out.','La rueda hacia arriba aleja.'));
    group(loc('Precision','Precisión'));
    choice('precision',loc('Shift precision','Precisión con Mayús'),[[.3,loc('Medium (×0.3)','Media (×0.3)')],[.15,loc('Fine (×0.15)','Fina (×0.15)')],[.05,loc('Extra fine (×0.05)','Muy fina (×0.05)')]],loc('Pointer speed while Shift is held.','Velocidad del puntero mientras pulsas Mayús.'));
    check('magnifier',loc('Show magnifier with Shift','Mostrar lupa con Mayús'));
    choice('loupeZoom',loc('Magnifier zoom','Aumento de la lupa'),[[2,'2×'],[4,'4×'],[8,'8×']],undefined,!prefs.magnifier);
  }else if(prefsSection==='calibration'){
    group(loc('New images','Imágenes nuevas'));
    pane.appendChild(el('p','prefsNote',loc('Starting values when you open a photo. Projects keep their own settings.','Valores iniciales al abrir una foto. Los proyectos conservan sus propios ajustes.')));
    choice('newMode',loc('Vanishing points','Puntos de fuga'),[['TwoVanishingPoints',loc('Two vanishing points','Dos puntos de fuga')],['OneVanishingPoint',loc('One vanishing point','Un punto de fuga')]]);
    choice('newGuide',loc('3D guide','Guía 3D'),[['None',loc('None','Ninguna')],['Box',loc('Box','Caja')],['XYGridFloor',loc('XY plane','Plano XY')],['YZGridFloor',loc('YZ plane','Plano YZ')],['ZXGridFloor',loc('ZX plane','Plano ZX')]]);
    const unitNames={'No unit':loc('No unit','Sin unidad'),Millimeters:loc('Millimeters','Milímetros'),Centimeters:loc('Centimeters','Centímetros'),Meters:loc('Meters','Metros'),Kilometers:loc('Kilometers','Kilómetros'),Inches:loc('Inches','Pulgadas'),Feet:loc('Feet','Pies'),Miles:loc('Miles','Millas')};
    choice('newUnit',loc('Scale unit','Unidad de escala'),units.map(u=>[u,unitNames[u]||u]),loc('Unit of the known distance in Scene scale.','Unidad de la distancia conocida en Escala de escena.'));
    group(loc('Validation','Comprobación'));
    choice('tolerance',loc('Validation tolerance','Tolerancia de comprobación'),[[.5,'0.5°'],[1,'1°'],[2,'2°'],[5,'5°']],loc('Edges within it are marked green.','Las aristas dentro de ella se marcan en verde.'));
  }else if(prefsSection==='detection'){
    group(loc('Perspective detection','Detección de perspectiva'));
    check('detection',loc('Enable automatic detection','Activar la detección automática'),loc('Shows the Detect perspective tool in Calibrate.','Muestra la herramienta Detectar perspectiva en Calibrar.'));
    check('autoDetect',loc('Analyse when an image opens','Analizar al abrir una imagen'),loc('Only proposes results with medium or high confidence.','Solo propone resultados con confianza media o alta.'),!prefs.detection);
    choice('sensitivity',loc('Sensitivity','Sensibilidad'),[['conservative',loc('Conservative','Conservadora')],['balanced',loc('Balanced','Equilibrada')],['thorough',loc('Thorough','Exhaustiva')]],
      {conservative:loc('Long, clean edges only. Fastest.','Solo aristas largas y limpias. Más rápida.'),balanced:loc('Good for most architecture and products.','Adecuada para la mayoría de edificios y productos.'),thorough:loc('Also uses short and faint edges. Slower.','Usa también aristas cortas o tenues. Más lenta.')}[prefs.sensitivity],!prefs.detection);
  }else if(prefsSection==='blender'){
    group(loc('Program','Programa'));
    const row=el('div','popRow path'),text=el('span');text.appendChild(el('b','',loc('Blender for new files','Blender para archivos nuevos')));
    let found=null;try{found=findBlender();}catch(e){}
    text.appendChild(el('small','prefsPath',prefs.blenderPath?prefs.blenderPath:found?loc('Automatic: ','Automático: ')+found.exe:loc('Not found. Choose blender.exe.','No encontrado. Elige blender.exe.')));
    row.appendChild(text);const btns=el('div','prefsBtns'),browse=el('button','',loc('Choose…','Elegir…'));btns.appendChild(browse);
    browse.onclick=()=>{const r=remote.dialog.showOpenDialog(remote.getCurrentWindow(),{title:loc('Choose blender.exe','Elige blender.exe'),filters:[{name:'Blender',extensions:['exe']}],properties:['openFile']});if(r&&r[0]){try{setPref('blenderPath',r[0]);}catch(e){message(e.message);}}};
    if(prefs.blenderPath){const auto=el('button','',loc('Search automatically','Buscar automáticamente'));auto.onclick=()=>setPref('blenderPath','');btns.appendChild(auto);}
    row.appendChild(btns);pane.appendChild(row);
    check('blenderInstall',loc('Install or update the add-on','Instalar o actualizar el complemento'),loc('When Fovea opens a new Blender, it installs its add-on there if needed.','Cuando Fovea abre un Blender nuevo, instala allí su complemento si hace falta.'));
    group(loc('When sending to Blender','Al enviar a Blender'));
    check('blenderBackground',loc('Reference image as camera background','Imagen de referencia como fondo de cámara'));
    check('blenderGuide',loc('Import guide','Importar la guía'),loc('The guide box or grid as a wireframe object, not rendered.','La caja o rejilla guía como objeto de alambre, sin render.'));
    check('blenderSensor',loc('Lens in millimetres','Lente en milímetros'),loc('Uses the camera sensor for a real focal length.','Usa el sensor de la cámara para una focal real.'));
    check('blenderResolution',loc('Set render resolution','Ajustar la resolución de render'),loc('Matches the reference image.','Igual que la imagen de referencia.'));
    check('blenderUnits',loc('Scene units from the scale unit','Unidades de escena según la unidad de escala'));
    check('blenderMeasures',loc('Import measurements','Importar las medidas'),loc('Measure tool lengths as labelled edges, not rendered.','Las medidas de la herramienta Medir como aristas con nombre, sin render.'));
  }
  const foot=el('div','popFoot'),reset=el('button','',loc('Restore defaults','Restaurar valores'));
  reset.title=loc('Every setting except the language','Todos los ajustes menos el idioma');
  reset.onclick=()=>{Object.assign(prefs,prefDefaults);savePrefs();applyPrefs();buildPrefs();};
  foot.appendChild(reset);pop.appendChild(foot);
}
function togglePrefs(open){
  pop.hidden=open===undefined?!pop.hidden:!open;gear.classList.toggle('sel',!pop.hidden);
  prefsShade.hidden=pop.hidden;if(!pop.hidden){showShortcuts(false);buildPrefs();}
}
gear.onclick=e=>{e.stopPropagation();togglePrefs();};
document.addEventListener('mousedown',e=>{if(!pop.hidden&&!pop.contains(e.target)&&e.target!==gear&&!gear.contains(e.target))togglePrefs(false);},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!pop.hidden)togglePrefs(false);});
buildPrefs();applyPrefs();by('showVp').checked=prefs.vpLines;
// UX test surface. uxbridge.js calls these by name, with JSON arguments, only in a --ux-test instance.
const uxTools={calibrate:'cal',validate:'check',frame:'crop',guide:'guide',move_guide:'guide',resize_box:'guide',measure:'measure',camera:'cam'};
window.fspyUx={
  saveView(file){return saveViewImage(String(file));},
  state(){
    const s=state(),g=s.globalSettings,cam=s.solverResult&&s.solverResult.cameraParameters,round=n=>typeof n==='number'?Number(n.toFixed(4)):n;
    const tools=Object.keys(uxTools);
    return {document:by('docName').textContent,imageLoaded:!!s.image.url,imageSize:s.image.url?[s.image.width,s.image.height]:null,
      tool:tools.find(k=>uxTools[k]===activeMode)||activeMode,subTool:tool||null,language:uiLang(),
      calibrationMode:s.calibrationSettingsBase&&s.calibrationSettingsBase.calibrationMode||g.calibrationMode||null,
      overlay3DGuide:g.overlay3DGuide,guide:{center:guide().center.map(round),size:guide().size.map(round)},
      crop:cropSource()?{fullWidth:cropSource().image.width,fullHeight:cropSource().image.height,rect:cropSource().rect}:null,cropBox:activeMode==='crop'?cropBox:null,validationMarks:marks().length,measures:measures().map((m,i)=>{const w=measureWorld(cam,m);return {name:'M'+(i+1),mode:m.mode,length:w?Number(w.length.toFixed(4)):null};}),
      referenceDistance:s.calibrationSettingsBase.referenceDistanceAxis?{axis:s.calibrationSettingsBase.referenceDistanceAxis,length:s.calibrationSettingsBase.referenceDistance,unit:s.calibrationSettingsBase.referenceDistanceUnit}:null,
      camera:cam?{horizontalFieldOfViewDeg:round(cam.horizontalFieldOfView*180/Math.PI),verticalFieldOfViewDeg:round(cam.verticalFieldOfView*180/Math.PI),relativeFocalLength:round(cam.relativeFocalLength),focalLengthMm:lensInfo(s,cam)&&lensInfo(s,cam).mm?round(lensInfo(s,cam).mm):null,focal35mmEquivalent:lensInfo(s,cam)?round(lensInfo(s,cam).eq):null}:null,
      sensor:sensorOf(s),exif:exif.url===s.image.url?exif.data:null,
      solverErrors:(s.solverResult&&s.solverResult.errors||[]).slice(0,5),hint:by('hint').textContent,
      settings:Object.assign({language:uiLang()},prefs),settingsOpen:!pop.hidden,view:state().globalSettings.view||null,zoomPercent:zoomPercent()||100,undoSteps:undoStack.length,redoSteps:redoStack.length,shortcutsOpen:!!by('shortcuts'),detection:this.detection(),
      tabs:window.fspyTabs?window.fspyTabs.list().map(t=>({index:t.index,name:tabLabel(t),active:t.active,unsaved:t.dirty})):null,
      canvas:currentRect()?{width:Math.round(currentRect().width),height:Math.round(currentRect().height)}:null,devicePixelRatio:window.devicePixelRatio};
  },
  detection(){
    if(!suggestion)return null;if(suggestion.busy)return {busy:true};
    const r=suggestion.result,f=proposal();
    return {found:!!r,confidence:r?r.confidence:null,horizontalFieldOfViewDeg:r&&r.hfovDeg?Number(r.hfovDeg.toFixed(1)):null,swapped:!!suggestion.swapped,
      families:f?f.map(x=>({axis:x.axis,lines:x.count,vertical:x.vertical})):[],segmentsFound:r?r.segmentsFound:0};
  },
  detect(a){
    if(!state().image.url)throw new Error('Open a test project first');
    if(!prefs.detection)throw new Error('Perspective detection is disabled in Settings (setting detection)');
    if(activeMode!=='cal')switchMode('cal');
    suggestion=null;const t0=Date.now();finishDetection(runDetection(),false);
    if(a&&a.swap&&suggestion.result){suggestion.swapped=true;renderDetect();extraDraw();}
    const out=Object.assign(this.detection(),{milliseconds:Date.now()-t0});
    if(a&&a.apply){if(!applySuggestion())throw new Error('Nothing was detected, so there is nothing to apply');out.applied=true;}
    return out;
  },
  setView(a){
    if(!a||!a.zoom||a.zoom<=100){setView(null);return this.state().view;}
    const b=baseRect(),c=a.center||[b.x+b.w/2,b.y+b.h/2],k=100/a.zoom;setView({x:c[0]-b.w*k/2,y:c[1]-b.h*k/2,w:b.w*k,h:b.h*k});return this.state().view;
  },
  undo(){return undo();},redo(){return redo();},
  showSettings(a){const o=typeof a==='object'&&a?a:{open:!!a};if(o.section){if(['general','canvas','calibration','detection','blender'].indexOf(o.section)<0)throw new Error('Unknown section');prefsSection=o.section;}togglePrefs(!!o.open);if(!pop.hidden)buildPrefs();return !pop.hidden;},
  measure(a){
    if(!state().solverResult.cameraParameters)throw new Error('No solved camera');
    const pt=v=>{if(!Array.isArray(v)||v.length!==2||!v.every(n=>typeof n==='number'&&n>=0&&n<=1))throw new Error('a and b are [x, y] in 0..1 image coordinates');return {x:v[0],y:v[1]};};
    const mode=a.mode||'XY';if(!measureModes[mode])throw new Error('mode must be XY, XZ, YZ or Z');
    const m={a:pt(a.a),b:pt(a.b),mode};if(a.keep!==false)setMeasures(measures().concat([m]));
    const w=measureWorld(state().solverResult.cameraParameters,m);return {length:w?Number(w.length.toFixed(4)):null,unit:unitShort()||'units',a:w&&w.a.map(n=>Number(n.toFixed(4))),b:w&&w.b.map(n=>Number(n.toFixed(4)))};
  },
  setSetting(a){setPref(a.key,a.value);return Object.assign({language:uiLang()},prefs);},
  setTool(name){
    const mode=uxTools[name];if(!mode)throw new Error('Unknown tool: '+name+'. Use one of '+Object.keys(uxTools).join(', '));
    if(!state().image.url)throw new Error('Open a test project first');
    switchMode(mode);return this.state().tool;
  },
  switchTab(index){
    const T=window.fspyTabs;if(!T||!(index>=0&&index<T.count()))throw new Error('No tab '+index);
    T.activate(index);return this.state().tabs;
  },
  closeTab(a){
    const T=window.fspyTabs,index=a&&a.index!==undefined?a.index:T.activeIndex();
    if(!(index>=0&&index<T.count()))throw new Error('No tab '+index);
    if(T.list()[index].dirty&&!(a&&a.discard))throw new Error('Tab '+index+' has unsaved changes; pass discard:true to drop them');
    T.close(index,true);return this.state().tabs;
  },
  setGuide(fields){
    const g=guide(),next={center:g.center.slice(),size:g.size.slice()};
    for(const prop of ['center','size'])if(fields[prop]!==undefined){
      const v=fields[prop];
      if(!Array.isArray(v)||v.length!==3||!v.every(n=>typeof n==='number'&&isFinite(n)))throw new Error(prop+' must be three finite numbers');
      if(prop==='size'&&!v.every(n=>n>0))throw new Error('size values must be greater than 0');
      next[prop]=v.slice();
    }
    if(fields.kind!==undefined){if(['Box','XYGridFloor','YZGridFloor','ZXGridFloor','None'].indexOf(fields.kind)<0)throw new Error('kind must be Box, XYGridFloor, YZGridFloor, ZXGridFloor or None');store.dispatch({type:'SET_OVERLAY_3D_GUIDE',overlay3DGuide:fields.kind});}
    else if(state().globalSettings.overlay3DGuide==='None')store.dispatch({type:'SET_OVERLAY_3D_GUIDE',overlay3DGuide:'Box'});
    update({guide:next});return this.state().guide;
  }
};

// ---------------------------------------------------------------------------------------------
// File > Send to Blender (Ctrl+B). Two destinations:
//  * a new Blender file: Fovea starts Blender with a small script that loads the bundled add-on
//    (installing it if asked) and imports the project into the startup scene;
//  * an open Blender: the add-on listens on 127.0.0.1 (ports 47310-47319). Fovea asks each one for
//    its file and scenes, and imports into the chosen scene or into a new scene of that file.
// The project travels as an .fspy file: the saved file when it has no pending changes, otherwise a
// snapshot in the user data folder (one per document name, so sending again updates the same
// camera and Blender's Reload reads the latest state).
const BLENDER_PORTS=[0,1,2,3,4,5,6,7,8,9].map(i=>47310+i);
function blenderAsk(port,msg,timeout){
  return new Promise(done=>{
    const net=require('net');let buf='',finished=false,sock=null;
    const end=v=>{if(finished)return;finished=true;try{sock.destroy();}catch(e){}done(v);};
    try{sock=net.connect({host:'127.0.0.1',port},()=>sock.write(JSON.stringify(msg)+'\n'));}catch(e){return end(null);}
    sock.setEncoding('utf8');
    sock.on('data',d=>{buf+=d;const i=buf.indexOf('\n');if(i>=0){let v=null;try{v=JSON.parse(buf.slice(0,i));}catch(e){}end(v);}});
    sock.on('error',()=>end(null));sock.on('close',()=>end(null));
    setTimeout(()=>end(null),timeout||800);
  });
}
function openBlenders(){
  return Promise.all(BLENDER_PORTS.map(p=>blenderAsk(p,{cmd:'hello'},900).then(r=>r&&r.ok&&r.app==='blender'?Object.assign({port:p},r):null)))
    .then(list=>list.filter(Boolean));
}
// Status bar: is a Blender with the Fovea add-on listening? Polled while the window is visible.
let linkBusy=false,linkList=[];
function renderLink(){
  const el=by('linkState');if(!el)return;const n=linkList.length,one=linkList[0];
  const name=one&&(one.file?String(one.file).split(/[\/]/).pop():loc('unsaved file','archivo sin guardar'));
  el.classList.toggle('off',!n);
  by('linkText').textContent=!n?loc('Blender not connected','Blender sin conectar'):n===1?'Blender · '+name:I18N.fill(loc('Blender · {1} open','Blender · {1} abiertos'),[n]);
  el.title=n?loc('Linked to Blender with the Fovea add-on. Click to send the camera (Ctrl+B).','Conectado con Blender y el complemento Fovea. Haz clic para enviar la cámara (Ctrl+B).')
    :loc('No open Blender has the Fovea add-on enabled. Click to send the camera to a new Blender file (Ctrl+B).','Ningún Blender abierto tiene el complemento Fovea activo. Haz clic para enviar la cámara a un archivo nuevo de Blender (Ctrl+B).');
}
// Updates: Fovea's releases on GitHub (Macadrian/Fovea). The check reads the latest release and sends
// nothing about the user or the projects. At start it runs once a day (Settings > General); Help > Check
// for updates runs it at once. Installing downloads Fovea-Setup.exe, checks its SHA-256 (the digest GitHub
// gives for the asset, or a Fovea-Setup.exe.sha256 asset) and runs it with /silent /waitpid /relaunch: it
// installs once every Fovea window has closed and opens Fovea again. FOVEA_UPDATE_URL points at another feed (tests).
const FOVEA_VERSION='1.0.1',UPDATE_FEED='https://api.github.com/repos/Macadrian/Fovea/releases/latest',UPDATE_EVERY=24*3600*1000;
window.foveaVersion=FOVEA_VERSION;  // whatsnew.js
setText(by('version'),'Fovea '+FOVEA_VERSION);
let pendingUpdate=null,updateBusy=false;
function versionParts(v){return String(v||'').replace(/^v/i,'').split(/[.+-]/).slice(0,3).map(n=>parseInt(n,10)||0);}
function newerVersion(a,b){const x=versionParts(a),y=versionParts(b);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i];}return false;}
// GET with redirects (release files are served from another host). opt.file: stream to disk and hash it.
function httpGet(url,opt,hops){
  opt=opt||{};hops=hops||0;
  return new Promise((resolve,reject)=>{
    const URL=require('url'),lib=/^https:/i.test(url)?require('https'):require('http');
    const req=lib.get(Object.assign(URL.parse(url),{headers:Object.assign({'User-Agent':'Fovea-Updater'},opt.headers||{})}),res=>{
      if(res.statusCode>=300&&res.statusCode<400&&res.headers.location&&hops<5){res.resume();resolve(httpGet(URL.resolve(url,res.headers.location),opt,hops+1));return;}
      if(res.statusCode!==200){res.resume();const e=new Error('HTTP '+res.statusCode);e.status=res.statusCode;reject(e);return;}
      const total=Number(res.headers['content-length'])||0,chunks=[],fs=require('fs');
      const out=opt.file?fs.createWriteStream(opt.file):null,hash=out?require('crypto').createHash('sha256'):null;let got=0;
      if(out)out.on('error',reject);
      res.on('data',c=>{got+=c.length;if(out){hash.update(c);out.write(c);}else chunks.push(c);if(opt.progress)opt.progress(got,total);});
      res.on('end',()=>{if(out)out.end(()=>resolve({sha256:hash.digest('hex'),size:got}));else resolve(Buffer.concat(chunks).toString('utf8'));});
      res.on('aborted',()=>reject(new Error('Connection lost')));res.on('error',reject);
    });
    req.setTimeout(opt.timeout||20000,()=>{req.abort();reject(new Error('Timed out'));});
    req.on('error',reject);
  });
}
function renderUpdate(){
  const el=by('updState');if(!el)return;
  el.hidden=!pendingUpdate;if(!pendingUpdate)return;
  if(!updateBusy)setText(by('updText'),loc('Update','Actualización')+' '+pendingUpdate.version);
  el.title=loc('A new version of Fovea is available. Click to install it.','Hay una versión nueva de Fovea. Haz clic para instalarla.');
}
function updateDialog(type,message,detail,buttons){
  return remote.dialog.showMessageBox(remote.getCurrentWindow(),{type,title:'Fovea',message,detail:detail||undefined,buttons:buttons||['OK'],defaultId:0,cancelId:(buttons||['OK']).length-1,noLink:true});
}
function checkForUpdate(manual){
  if(updateBusy)return;
  const saved=window.fspyI18n.store;
  if(!manual){
    if(!prefs.checkUpdates||uxTestWindow)return;
    if(!process.env.FOVEA_UPDATE_URL&&Date.now()-Number(saved.get('fspy.updateCheck')||0)<UPDATE_EVERY)return;
  }
  updateBusy=true;
  const latest=()=>{if(manual)updateDialog('info',loc('You have the latest version.','Tienes la última versión.'),'Fovea '+FOVEA_VERSION);};
  httpGet(process.env.FOVEA_UPDATE_URL||UPDATE_FEED,{headers:{Accept:'application/vnd.github+json'},timeout:15000}).then(text=>{
    saved.set('fspy.updateCheck',String(Date.now()));
    const r=JSON.parse(text),version=String(r.tag_name||'').replace(/^v/i,''),assets=r.assets||[];
    const exe=assets.find(a=>a.name==='Fovea-Setup.exe'),sum=assets.find(a=>a.name==='Fovea-Setup.exe.sha256');
    pendingUpdate=!r.draft&&!r.prerelease&&newerVersion(version,FOVEA_VERSION)?{version,notes:String(r.body||'').trim(),
      page:/^https:\/\/github\.com\//.test(r.html_url||'')?r.html_url:'https://github.com/Macadrian/Fovea/releases',
      url:exe&&exe.browser_download_url,digest:exe&&/^sha256:[0-9a-f]{64}$/i.test(exe.digest||'')?exe.digest.slice(7).toLowerCase():'',sumUrl:sum&&sum.browser_download_url}:null;
    updateBusy=false;renderUpdate();
    if(manual){if(pendingUpdate)offerUpdate();else latest();}
  },e=>{
    updateBusy=false;
    if(e.status===404){saved.set('fspy.updateCheck',String(Date.now()));pendingUpdate=null;renderUpdate();latest();return;}  // nothing released yet
    if(manual)updateDialog('warning',loc('Could not check for updates.','No se ha podido comprobar si hay actualizaciones.'),e.message);
  });
}
function offerUpdate(){
  if(!pendingUpdate||updateBusy)return;
  const notes=pendingUpdate.notes.length>900?pendingUpdate.notes.slice(0,900)+'…':pendingUpdate.notes,canInstall=process.platform==='win32'&&!!pendingUpdate.url;
  const buttons=(canInstall?[loc('Install and restart','Instalar y reiniciar')]:[]).concat([loc('Release notes','Ver novedades'),loc('Later','Más tarde')]);
  const pick=updateDialog('info',loc('A new version of Fovea is available: ','Hay una versión nueva de Fovea: ')+pendingUpdate.version,notes,buttons)+(canInstall?0:1);
  if(pick===0)installUpdate();else if(pick===1)remote.shell.openExternal(pendingUpdate.page);
}
function installUpdate(){
  if(updateBusy||!pendingUpdate||!pendingUpdate.url)return;
  updateBusy=true;
  const fs=require('fs'),path=require('path'),dir=path.join(require('os').tmpdir(),'Fovea-Update-'+pendingUpdate.version.replace(/[^0-9a-z.]/gi,''));
  const file=path.join(dir,'Fovea-Setup.exe');try{fs.mkdirSync(dir);}catch(e){}
  setText(by('updText'),loc('Downloading','Descargando')+'…');
  const expected=pendingUpdate.digest?Promise.resolve(pendingUpdate.digest)
    :pendingUpdate.sumUrl?httpGet(pendingUpdate.sumUrl,{timeout:15000}).then(t=>(String(t).match(/\b[0-9a-f]{64}\b/i)||[''])[0].toLowerCase()):Promise.resolve('');
  expected.then(sum=>{
    if(!sum)throw new Error(loc('The release has no checksum, so it cannot be verified.','La versión publicada no tiene suma de comprobación y no se puede verificar.'));
    return httpGet(pendingUpdate.url,{file,timeout:30000,progress:(got,total)=>setText(by('updText'),loc('Downloading','Descargando')+' '+(total?Math.round(got*100/total)+' %':Math.round(got/1048576)+' MB'))})
      .then(r=>{if(r.sha256!==sum)throw new Error(loc('The download does not match its checksum. Nothing was installed.','La descarga no coincide con su suma de comprobación. No se ha instalado nada.'));});
  }).then(()=>{
    updateDialog('info',loc('The update installs when Fovea closes, and then Fovea opens again.','La actualización se instala al cerrar Fovea, y después Fovea se vuelve a abrir.'),
      loc('If other Fovea windows are open, it waits until you close them.','Si hay otras ventanas de Fovea abiertas, espera a que las cierres.'));
    require('child_process').spawn(file,['/silent','/waitpid='+remote.process.pid,'/relaunch'],{detached:true,stdio:'ignore'}).unref();
    remote.app.quit();
  }).catch(e=>{
    updateBusy=false;renderUpdate();try{fs.unlinkSync(file);}catch(x){}
    updateDialog('warning',loc('The update could not be installed.','No se ha podido instalar la actualización.'),e&&e.message||String(e));
  });
}
// Status bar: is the Fovea MCP server (fspy-ux-mcp.js) running? It leaves a presence file per process.
var uxTestWindow; // set at start-up, before this line runs
function pollMcp(){
  const el=by('mcpState');if(!el)return;
  let live=[];
  if(uxTestWindow)live=[{testWindow:true}];
  else try{
    const fs=require('fs'),path=require('path'),dir=path.join(require('os').tmpdir(),'fspy-ux-mcp');
    (fs.existsSync(dir)?fs.readdirSync(dir):[]).filter(n=>/^\d+\.json$/.test(n)).forEach(n=>{
      const file=path.join(dir,n);let info=null;try{info=JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){}
      let alive=false;try{process.kill(Number(n.slice(0,-5)),0);alive=true;}catch(e){alive=e.code==='EPERM';}
      if(alive&&info)live.push(info);else if(!alive){try{fs.unlinkSync(file);}catch(e){}}
    });
  }catch(e){}
  const on=live.length>0,test=live.some(x=>x.testWindow),who=live.map(x=>x.client).filter(Boolean)[0];
  el.classList.toggle('off',!on);
  by('mcpText').textContent=uxTestWindow?loc('Test MCP','MCP de pruebas'):!on?loc('MCP inactive','MCP inactivo'):test?loc('MCP · test window open','MCP · ventana de prueba abierta'):loc('MCP active','MCP activo');
  el.title=uxTestWindow?loc('This test window is driven by the Fovea MCP server.','Esta ventana de prueba la controla el servidor MCP de Fovea.')
    :on?loc('The Fovea MCP server is running','El servidor MCP de Fovea está en marcha')+(who?' ('+who+')':'')+loc('. It works in its own test window, on copies of the projects; this window is not touched.','. Trabaja en su propia ventana de prueba, sobre copias de los proyectos; esta ventana no se toca.')
    :loc('No Fovea MCP server is running. An assistant such as Claude Code starts it when the project registers fspy-ux-mcp.js.','No hay ningún servidor MCP de Fovea en marcha. Un asistente como Claude Code lo inicia cuando el proyecto registra fspy-ux-mcp.js.');
}
function pollLink(){
  pollMcp();
  if(linkBusy||document.hidden)return;linkBusy=true;
  openBlenders().then(list=>{linkList=list;},()=>{linkList=[];}).then(()=>{linkBusy=false;renderLink();});
}
function versionKey(v){return (String(v||'').match(/\d+/g)||[]).slice(0,3).map(n=>('000'+n).slice(-3)).join('.');}
function findBlender(){
  // The path chosen in the dialog wins; then the newest install under Program Files, Steam, and
  // the program registered for .blend files.
  const fs=require('fs'),path=require('path'),found=[],env=process.env;
  const isFile=p=>{try{return fs.statSync(p).isFile();}catch(e){return false;}};
  if(prefs.blenderPath&&isFile(prefs.blenderPath))return {exe:prefs.blenderPath,version:(prefs.blenderPath.match(/Blender[ _-]?(\d+(?:\.\d+)*)/i)||[])[1]||'',chosen:true};
  [env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432,env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Programs')].filter(Boolean).forEach(root=>{
    const bf=path.join(root,'Blender Foundation');let dirs=[];try{dirs=fs.readdirSync(bf);}catch(e){}
    dirs.forEach(d=>{const exe=path.join(bf,d,'blender.exe');if(isFile(exe))found.push({exe,version:(d.match(/(\d+(?:\.\d+)*)/)||[])[1]||''});});
  });
  [env['ProgramFiles(x86)']||'C:\\Program Files (x86)',env.ProgramFiles||'C:\\Program Files'].forEach(r=>{const exe=path.join(r,'Steam','steamapps','common','Blender','blender.exe');if(isFile(exe))found.push({exe,version:'Steam'});});
  try{
    const out=require('child_process').execSync('reg query "HKCR\\blendfile\\shell\\open\\command" /ve',{encoding:'utf8',timeout:2000,windowsHide:true});
    const m=out.match(/"([^"]*blender[^"]*\.exe)"/i);if(m&&isFile(m[1])&&!found.some(f=>f.exe.toLowerCase()===m[1].toLowerCase()))found.push({exe:m[1],version:(m[1].match(/Blender[ _-]?(\d+(?:\.\d+)*)/i)||[])[1]||''});
  }catch(e){}
  found.sort((a,b)=>versionKey(b.version).localeCompare(versionKey(a.version)));
  return found[0]||null;
}
function sendName(){
  const s=state(),p=s.uiState&&s.uiState.projectFilePath,T=window.fspyTabs,t=T?T.list()[T.activeIndex()]:null;
  const raw=p?p.split(/[\\/]/).pop():(t&&t.imageName)||'Fovea';
  return raw.replace(/\.[a-z0-9]+$/i,'').replace(/[<>:"/\\|?*\x00-\x1f]+/g,'_').trim().slice(0,80)||'Fovea';
}
function projectForBlender(){
  const s=state(),fs=require('fs'),path=require('path');
  if(!s.image.url)throw new Error(loc('Open a reference image first.','Abre primero una imagen de referencia.'));
  if(!s.solverResult.cameraParameters)throw new Error(loc('The camera is not solved yet.','La cámara todavía no está resuelta.'));
  const p=s.uiState&&s.uiState.projectFilePath,dirty=!!(s.uiState&&s.uiState.projectHasUnsavedChanges);
  if(p&&!dirty&&/\.fspy$/i.test(p)&&fs.existsSync(p))return p;
  const F=window.fspyProjectFile;if(!F||!F.getStateToSave)throw new Error('Project writer not available');
  const dir=path.join(remote.app.getPath('userData'),'Blender');try{fs.mkdirSync(dir);}catch(e){}
  const file=path.join(dir,sendName()+'.fspy');
  const json=Buffer.from(JSON.stringify(F.getStateToSave())),img=s.image.data?Buffer.from(s.image.data):null,head=Buffer.alloc(16);
  head.write('fspy',0,'latin1');head.writeUInt32LE(F.PROJECT_FILE_VERSION||1,4);head.writeUInt32LE(json.length,8);head.writeUInt32LE(img?img.length:0,12);
  fs.writeFileSync(file,Buffer.concat(img?[head,json,img]:[head,json]));
  return file;
}
function launchBlender(found,file,install){
  const fs=require('fs'),path=require('path');
  const zip=path.join(process.resourcesPath||'','Fovea-Blender-1.0.1.zip');
  const script=path.join(remote.app.getPath('userData'),'Blender','send_to_new_blender.py');
  try{fs.mkdirSync(path.dirname(script));}catch(e){}
  fs.writeFileSync(script,[
    '# Written by Fovea (File > Send to Blender): import a project into a new Blender file.',
    'import bpy, os, sys',
    'PROJECT = '+JSON.stringify(file),
    'ADDON_ZIP = '+JSON.stringify(zip),
    'INSTALL = '+(install?'True':'False'),
    'import json',
    'OPTIONS = json.loads('+JSON.stringify(JSON.stringify(blenderOptions()))+')',
    'def _ready():',
    '    return hasattr(bpy.types, "FSPY_WORKBENCH_OT_import_project")',
    'def _install():',
    '    try:',
    '        if bpy.app.version >= (4, 2, 0):',
    '            bpy.ops.extensions.package_install_files(filepath=ADDON_ZIP, repo="user_default", enable_on_install=True)',
    '        else:',
    '            import addon_utils',
    '            bpy.ops.preferences.addon_install(filepath=ADDON_ZIP, overwrite=True)',
    '            addon_utils.enable("fspy_workbench", default_set=True)',
    '        bpy.ops.wm.save_userpref()',
    '    except Exception as e:',
    '        print("Fovea: could not install the add-on:", e)',
    'def _fspy_send():',
    '    try:',
    '        if not _ready() and INSTALL and os.path.isfile(ADDON_ZIP):',
    '            _install()',
    '        if not _ready() and os.path.isfile(ADDON_ZIP):',
    '            sys.path.insert(0, ADDON_ZIP)',
    '            import fspy_workbench',
    '            fspy_workbench.register()',
    '        link = next((m for n, m in list(sys.modules.items()) if n.endswith("fspy_workbench.link")), None)',
    '        if link is None and os.path.isfile(ADDON_ZIP):  # an older add-on without the link',
    '            sys.path.insert(0, ADDON_ZIP)',
    '            from fspy_workbench import link',
    '        try:',
    '            print("Fovea:", link.import_into(PROJECT, options=OPTIONS))',
    '        except TypeError:  # an add-on whose import_into takes no options',
    '            print("Fovea:", link.import_into(PROJECT))',
    '    except Exception:',
    '        import traceback',
    '        traceback.print_exc()',
    '    return None',
    'bpy.app.timers.register(_fspy_send, first_interval=0.5)',''].join('\n'));
  const child=require('child_process').spawn(found.exe,['--python',script],{detached:true,stdio:'ignore',windowsHide:false});
  child.unref();
  return {ok:true,launched:found.exe,project:file};
}
// target: 'new' or the port of an open Blender; scene: an existing scene name; newScene: a name.
function blenderOptions(){
  return {import_background_image:prefs.blenderBackground,import_bounds:prefs.blenderGuide,use_sensor:prefs.blenderSensor,
    set_resolution:prefs.blenderResolution,set_units:prefs.blenderUnits,import_measures:prefs.blenderMeasures};
}
function sendToBlender(opts){
  opts=opts||{};
  let file;try{file=projectForBlender();}catch(e){return Promise.reject(e);}
  if(opts.target==='new'){
    const found=findBlender();
    if(!found)return Promise.reject(new Error(loc('Blender was not found. Choose blender.exe in the dialog.','No se ha encontrado Blender. Elige blender.exe en el diálogo.')));
    const r=launchBlender(found,file,opts.install!==false);
    message(loc('Opening Blender with ','Abriendo Blender con ')+sendName()+'…');return Promise.resolve(r);
  }
  const port=Number(opts.target);
  if(BLENDER_PORTS.indexOf(port)<0)return Promise.reject(new Error('Unknown Blender'));
  const msg={cmd:'import',path:file,options:blenderOptions()};if(opts.newScene)msg.new_scene=String(opts.newScene);else if(opts.scene)msg.scene=String(opts.scene);
  return blenderAsk(port,msg,30000).then(r=>{
    if(!r)throw new Error(loc('Blender did not answer. Is it still open?','Blender no responde. ¿Sigue abierto?'));
    if(!r.ok)throw new Error(r.error||'Import failed');
    message(loc('Sent to Blender: scene ','Enviado a Blender: escena ')+r.scene+(r.lens?' · '+r.lens+' mm':''));
    return Object.assign({project:file},r);
  });
}

// The dialog.
const blendPop=document.createElement('div');blendPop.id='blendPop';blendPop.hidden=true;document.body.appendChild(blendPop);
const blendShade=document.createElement('div');blendShade.id='blendShade';blendShade.hidden=true;document.body.appendChild(blendShade);
let blendState={target:null,scene:null,newScene:'',list:[],found:null,busy:false,error:''};
function blendEl(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function fileLabel(b){return b.file?b.file.split(/[\\/]/).pop():loc('Untitled','Sin título');}
function renderBlendPop(){
  const st=blendState,el=blendEl;blendPop.textContent='';
  blendPop.appendChild(el('div','popCap',loc('Send to Blender','Enviar a Blender')));
  const body=el('div','bpBody');blendPop.appendChild(body);
  body.appendChild(el('div','popSec',loc('Destination','Destino')));
  function row(id,title,sub,icon){
    const r=el('button','bpRow'+(st.target===id?' sel':''));r.type='button';
    const i=el('span','bpIcon',icon);r.appendChild(i);const t=el('span','bpText');t.appendChild(el('b','',title));if(sub)t.appendChild(el('small','',sub));r.appendChild(t);
    r.onclick=()=>{st.target=id;st.error='';if(id!=='new'){const b=st.list.find(x=>x.port===id);st.scene=b?b.active:null;}renderBlendPop();};
    body.appendChild(r);
  }
  row('new',loc('New Blender file','Archivo nuevo de Blender'),st.found?('Blender '+(st.found.version||'')+' · '+st.found.exe):loc('Blender not found: choose blender.exe below','No se encuentra Blender: elige blender.exe abajo'),'+');
  st.list.forEach(b=>row(b.port,fileLabel(b)+(b.dirty?' •':''),loc('Open in Blender ','Abierto en Blender ')+b.version+' · '+b.scenes.length+' '+(b.scenes.length===1?loc('scene','escena'):loc('scenes','escenas')),'◆'));
  const scan=el('button','bpLink',st.busy?loc('Looking for open Blender files…','Buscando archivos de Blender abiertos…'):(st.list.length?loc('Refresh','Actualizar'):loc('No open Blender with the Fovea add-on. Refresh','Ningún Blender abierto con el complemento de Fovea. Actualizar')));
  scan.type='button';scan.disabled=st.busy;scan.onclick=()=>scanBlenders();body.appendChild(scan);
  if(st.target==='new'){
    body.appendChild(el('div','popSec',loc('New file','Archivo nuevo')));
    const inst=el('label','popRow check'),box=el('input');box.type='checkbox';box.checked=prefs.blenderInstall;box.onchange=()=>{prefs.blenderInstall=box.checked;savePrefs();};
    inst.appendChild(box);const tx=el('span');tx.appendChild(el('b','',loc('Install the add-on in Blender','Instalar el complemento en Blender')));
    tx.appendChild(el('small','',loc('Keeps the Fovea panel, Reload and Send to Blender in later sessions. Without it, the add-on is loaded only for this session.','Mantiene el panel de Fovea, Recargar y Enviar a Blender en siguientes sesiones. Si no, el complemento solo se carga en esta sesión.')));inst.appendChild(tx);body.appendChild(inst);
    const pick=el('div','bpPick');const choose=el('button','',loc('Choose blender.exe…','Elegir blender.exe…'));choose.type='button';
    choose.onclick=()=>{const r=remote.dialog.showOpenDialog(remote.getCurrentWindow(),{title:'blender.exe',properties:['openFile'],filters:[{name:'Blender',extensions:['exe']}]});const f=r&&r[0];if(f&&/blender(-launcher)?\.exe$/i.test(f)){prefs.blenderPath=f;savePrefs();st.found=findBlender();renderBlendPop();}};
    pick.appendChild(choose);
    if(prefs.blenderPath){const auto=el('button','',loc('Find automatically','Buscar automáticamente'));auto.type='button';auto.onclick=()=>{prefs.blenderPath='';savePrefs();st.found=findBlender();renderBlendPop();};pick.appendChild(auto);}
    body.appendChild(pick);
  }else if(st.target!==null){
    const b=st.list.find(x=>x.port===st.target);
    if(b){
      body.appendChild(el('div','popSec',loc('Scene','Escena')));
      b.scenes.forEach(name=>{const r=el('button','bpRow small'+(st.scene===name?' sel':''));r.type='button';r.appendChild(el('span','bpIcon',st.scene===name?'●':'○'));const t=el('span','bpText');t.appendChild(el('b','',name));if(name===b.active)t.appendChild(el('small','',loc('active scene','escena activa')));r.appendChild(t);r.onclick=()=>{st.scene=name;renderBlendPop();};body.appendChild(r);});
      const nr=el('div','bpRow small bpNew'+(st.scene===null?' sel':''));nr.appendChild(el('span','bpIcon',st.scene===null?'●':'○'));
      const inp=el('input');inp.type='text';inp.value=st.newScene;inp.placeholder=loc('New scene','Escena nueva');
      inp.onfocus=()=>{if(st.scene!==null){st.scene=null;renderBlendPop();const again=blendPop.querySelector('.bpNew input');if(again){again.focus();again.select();}}};
      inp.oninput=()=>{st.newScene=inp.value;};
      nr.onclick=e=>{if(e.target!==inp){st.scene=null;renderBlendPop();}};
      const t=el('span','bpText');t.appendChild(el('b','',loc('New scene in this file','Escena nueva en este archivo')));t.appendChild(inp);nr.appendChild(t);body.appendChild(nr);
    }
  }
  const foot=el('div','popFoot bpFoot');const note=el('span','bpNote'+(st.error?' err':''),st.error||'');foot.appendChild(note);
  const cancel=el('button','',loc('Cancel','Cancelar'));cancel.type='button';cancel.onclick=()=>showBlendPop(false);
  const go=el('button','primary',loc('Send','Enviar'));go.type='button';
  go.disabled=st.busy||st.target===null||(st.target==='new'&&!st.found)||(st.target!=='new'&&st.scene===null&&!st.newScene.trim());
  go.onclick=()=>{
    st.busy=true;st.error='';renderBlendPop();
    sendToBlender({target:st.target,scene:st.scene,newScene:st.scene===null?st.newScene.trim():null,install:prefs.blenderInstall})
      .then(()=>{st.busy=false;showBlendPop(false);},e=>{st.busy=false;st.error=String(e&&e.message||e);renderBlendPop();});
  };
  foot.appendChild(cancel);foot.appendChild(go);blendPop.appendChild(foot);
}
function scanBlenders(){
  blendState.busy=true;renderBlendPop();
  return openBlenders().then(list=>{
    const st=blendState;st.list=list;st.busy=false;
    if(st.target!=='new'&&!list.some(b=>b.port===st.target))st.target=null;
    if(st.target===null){st.target=list.length?list[0].port:'new';if(list.length)st.scene=list[0].active;}
    if(st.target!=='new'){const b=list.find(x=>x.port===st.target);if(b&&st.scene!==null&&b.scenes.indexOf(st.scene)<0)st.scene=b.active;}
    renderBlendPop();return list;
  });
}
function showBlendPop(open){
  blendPop.hidden=blendShade.hidden=!open;
  if(!open)return;
  if(!state().image.url){blendPop.hidden=blendShade.hidden=true;message(loc('Open a reference image first.','Abre primero una imagen de referencia.'));return;}
  blendState=Object.assign(blendState,{found:findBlender(),error:'',newScene:sendName(),busy:false});
  if(blendState.target!=='new'&&typeof blendState.target!=='number')blendState.target=null;
  renderBlendPop();scanBlenders();
}
blendShade.onclick=()=>showBlendPop(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!blendPop.hidden){e.stopPropagation();showBlendPop(false);}},true);
Object.assign(window.fspyUx,{
  rect(sel){const el=document.querySelector(String(sel));if(!el)throw new Error('No element matches '+sel);const r=el.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};},
  perf(opt){const n=Math.max(5,Number(opt&&opt.moves||opt)||60),bare=!!(opt&&opt.bare);window.fspyPerfBare=bare;
    const s0=state(),o=s0.controlPointsStateBase.origin,raf=window.requestAnimationFrame,now=()=>performance.now();
    const t={dispatch:[],language:[],overlay:[],frame:[],refresh:[],extras:[],language2:[],ranges:[]};window.fspyPerfLog=[];
    // Which callers schedule timers and frames during the run, and how long their callbacks take.
    const calls={},oT=window.setTimeout,oR=window.requestAnimationFrame;
    const site=()=>String(new Error().stack).split('\n').slice(3,6).map(l=>l.trim().replace(/^at /,'').replace(/\(?file:.*\/(app\.asar\/)?/,'').replace(/\)$/,'')).join(' < ');
    const wrap=(kind,f)=>{const k=kind+' '+site();return function(){const a=performance.now();try{return f.apply(this,arguments);}finally{const c=calls[k]=calls[k]||{n:0,ms:0};c.n++;c.ms+=performance.now()-a;}};};
    window.setTimeout=function(f,ms){return oT.apply(window,[typeof f==='function'?wrap('timeout'+(ms|0),f):f].concat([].slice.call(arguments,1)));};
    window.requestAnimationFrame=function(f){return oR.call(window,wrap('frame',f));};
    const unwrap=()=>{window.setTimeout=oT;window.requestAnimationFrame=oR;return Object.keys(calls).map(k=>({site:k,n:calls[k].n,ms:Math.round(calls[k].ms*10)/10})).sort((a,b)=>b.ms-a.ms).slice(0,14);};
    const med=a=>{const b=a.slice().sort((x,y)=>x-y);return Math.round(b[Math.floor(b.length/2)]*100)/100;},max=a=>Math.round(Math.max.apply(null,a)*100)/100;
    return new Promise(done=>{let i=0;const step=()=>{
      if(i>=n){window.fspyPerfLog.forEach(r=>{t.refresh.push(r[0]);t.extras.push(r[1]);t.language2.push(r[2]);t.ranges.push(r[3]);});window.fspyPerfLog=null;store.dispatch({type:'SET_ORIGIN',position:o});const out={moves:n};out.callbacks=unwrap();{const S=window.studioSolver,st=state(),ms=[];if(S&&S.solve2VP)for(let k=0;k<20;k++){const a=now();S.solve2VP(st.calibrationSettingsBase,st.calibrationSettings2VP,st.controlPointsStateBase,st.controlPointsState2VP,st.image,st.globalSettings.studioMarks);ms.push(now()-a);}if(ms.length)t.solve2VP=ms;}window.fspyPerfBare=false;schedule();for(const k in t)if(t[k].length)out[k]={median:med(t[k]),max:max(t[k])};return raf(()=>done(out));}
      const a=now();store.dispatch({type:'SET_ORIGIN',position:{x:o.x+.02*Math.sin(i/6),y:o.y+.02*Math.cos(i/6)}});const b=now();
      if(!bare)applyLanguage();const c=now();if(!bare)extraDraw();const d=now();t.dispatch.push(b-a);t.language.push(c-b);t.overlay.push(d-c);
      raf(()=>{t.frame.push(now()-a);i++;step();});};raf(step);});
  },
  dom(sel){const el=document.querySelector(String(sel));if(!el)throw new Error('No element matches '+sel);return el.outerHTML.slice(0,40000);},
  imageRect(){const img=document.querySelector('#center-panel img'),r=img&&img.getBoundingClientRect();if(!r||!r.width)throw new Error('No image is open');return {left:r.left,top:r.top,width:r.width,height:r.height};},
  scaleState(){const s=state();return {tool:tool||activeMode,origin:s.controlPointsStateBase.origin,anchor:s.controlPointsStateBase.referenceDistanceAnchor,handles:s.controlPointsStateBase.referenceDistanceHandleOffsets,handlePositions:(scaleControls()||{pts:[]}).pts.slice(1).map(p=>p.rel)};},
  showPanel(name){closeExtra();if(name==='advanced')extra('advanced');else if(name==='parameters')extra('parameters');else if(name&&name!=='none')throw new Error('panel must be advanced, parameters or none');return {panel:name||'none'};},
  setCalibration(a){
    if(a.vanishingPoints!==undefined){if([1,2].indexOf(a.vanishingPoints)<0)throw new Error('vanishingPoints must be 1 or 2');store.dispatch({type:'SET_CALIBRATION_MODE',calibrationMode:a.vanishingPoints===1?'OneVanishingPoint':'TwoVanishingPoints'});}
    if(a.principalPoint!==undefined){const ok=['Default','Manual','FromThirdVanishingPoint'];if(ok.indexOf(a.principalPoint)<0)throw new Error('principalPoint must be '+ok.join(', '));store.dispatch({type:state().globalSettings.calibrationMode==='OneVanishingPoint'?'SET_PRINCIPAL_POINT_MODE_1VP':'SET_PRINCIPAL_POINT_MODE_2VP',principalPointMode:a.principalPoint});}
    if(a.referenceAxis!==undefined)store.dispatch({type:'SET_REFERENCE_DISTANCE_AXIS',axis:a.referenceAxis||null});
    const s=state();return {mode:s.globalSettings.calibrationMode,referenceAxis:s.calibrationSettingsBase.referenceDistanceAxis,anchor:s.controlPointsStateBase.referenceDistanceAnchor,handles:s.controlPointsStateBase.referenceDistanceHandleOffsets};
  },
  listBlenders(){return openBlenders().then(list=>({open:list.map(b=>({port:b.port,version:b.version,file:b.file,scenes:b.scenes,active:b.active,cameras:b.cameras||[]})),newFile:findBlender()}));},
  sendToBlender(a){a=a||{};return sendToBlender({target:a.target==='new'?'new':Number(a.target),scene:a.scene,newScene:a.newScene,install:a.install!==false});},
  showBlender(open){showBlendPop(!!open);return {open:!blendPop.hidden};}
});

  switchMode('cal');store.subscribe(schedule);window.addEventListener('resize',schedule);
  document.addEventListener('load',schedule,true);schedule();
  // Start screen background: the dark radial gradient bands at 8 bits per channel, so it is
  // painted once per size with triangular dither instead of by CSS.
  (function(){
    if(typeof clearTimeout==='undefined'||typeof document.createElement!=='function')return;const el=by('welcome');if(!el)return;let timer=0,key='';
    const c=document.createElement('canvas');c.className='welcomeBg';el.insertBefore(c,el.firstChild);
    const paint=()=>{
      const r=el.getBoundingClientRect(),d=window.devicePixelRatio||1,w=Math.round(r.width*d),h=Math.round(r.height*d);
      if(!w||!h){later();return;}if(w*h>16e6||key===w+'x'+h)return;key=w+'x'+h;
      c.width=w;c.height=h;const x=c.getContext('2d'),im=x.createImageData(w,h),p=im.data;
      const rx=w/2*Math.SQRT2,ry=h/2*Math.SQRT2,a=0x2a,b=0x19;
      for(let j=0,i=0;j<h;j++){const dy=(j+.5-h/2)/ry;for(let k=0;k<w;k++,i+=4){const dx=(k+.5-w/2)/rx;
        const t=Math.min(1,Math.sqrt(dx*dx+dy*dy)/.75),v=a+(b-a)*t+Math.random()+Math.random()-1,q=v<0?0:v>255?255:Math.round(v);
        p[i]=p[i+1]=p[i+2]=q;p[i+3]=255;}}
      x.putImageData(im,0,0);
    };
    const later=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!el.hidden)paint();},180);};
    window.addEventListener('resize',later);if(typeof MutationObserver!=='undefined')new MutationObserver(later).observe(el,{attributes:true,attributeFilter:['hidden']});later();
  })();
  try{const raf=window.requestAnimationFrame||(f=>setTimeout(f,16));const ready=()=>{const h=document.documentElement;if(h&&h.classList)h.classList.add('fspyReady');try{require('electron').ipcRenderer.send('fspy-ui-ready');}catch(e){}};raf(()=>raf(ready));}catch(e){}
})();






