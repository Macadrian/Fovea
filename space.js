'use strict';
(function(root){
  const defaults={center:[0,0,0],size:[2,2,2]};
  function project(cam,p){
    const rows=cam.viewTransform.rows||cam.viewTransform.matrix;
    const q=rows.slice(0,3).map(r=>r[3]+p.reduce((v,x,i)=>v+x*r[i],0));
    if(q[2]>=-0.000001)return null;
    const s=Math.max(cam.imageWidth,cam.imageHeight),f=1/Math.tan(cam.horizontalFieldOfView/2);
    return {x:.5+(cam.principalPoint.x-f*q[0]/q[2])*s/(2*cam.imageWidth),
            y:.5-(cam.principalPoint.y-f*q[1]/q[2])*s/(2*cam.imageHeight),depth:-q[2]};
  }
  function geometry(kind,settings){
    const g=settings||defaults,pts=[],edges=[];
    function add(coords){pts.push(coords.map((x,i)=>g.center[i]+x*g.size[i]));}
    if(kind==='Box'){
      for(let n=0;n<8;n++)add([0,1,2].map(i=>((n>>i)&1)-.5));
      for(let n=0;n<8;n++)for(let i=0;i<3;i++)if(!(n&(1<<i)))edges.push([n,n+(1<<i)]);
    }else if(kind!=='None'){
      const plane={XYGridFloor:[0,1],YZGridFloor:[1,2],ZXGridFloor:[2,0]}[kind];
      if(plane)for(let j=0;j<=8;j++)for(let i=0;i<=8;i++){
        const v=[0,0,0];v[plane[0]]=i/8-.5;v[plane[1]]=j/8-.5;add(v);
        const n=pts.length-1;if(i)edges.push([n-1,n]);if(j)edges.push([n-9,n]);
      }
    }
    return {pts,edges};
  }
  function frame(r,w,h,W,H,pad){
    const scale=Math.min((W-2*pad)/(r.w*w),(H-2*pad)/(r.h*h));
    const x=(W-r.w*w*scale)/2-r.x*w*scale,y=(H-r.h*h*scale)/2-r.y*h*scale;
    return {xMin:x,yMin:y,xMax:x+w*scale,yMax:y+h*scale};
  }
  function axisDrag(cam,world,axis,dx,dy,w,h){
    // Solve the perspective projection along a 3D axis for the desired pixel offset.
    const source=project(cam,world),rows=cam.viewTransform.rows||cam.viewTransform.matrix;
    if(!source)return null;
    const half=.5*Math.max(cam.imageWidth,cam.imageHeight),sx=half*w/cam.imageWidth,sy=half*h/cam.imageHeight,focal=1/Math.tan(cam.horizontalFieldOfView/2);
    const depthRate=-rows[2][axis],cx=(source.x-.5)*w-cam.principalPoint.x*sx;
    const cy=(source.y-.5)*h+cam.principalPoint.y*sy;
    const ax=sx*focal*rows[0][axis]-cx*depthRate,ay=-sy*focal*rows[1][axis]-cy*depthRate;
    const norm=ax*ax+ay*ay;if(norm<1e-8)return null;
    const t=(dx*ax+dy*ay)/norm,denom=1-t*depthRate;
    return denom>.001?t*source.depth/denom:null;
  }
  // Changing the world origin or the axis assignment moves the world frame, not the photo.
  // Keep the guide where it is in camera space: map its centre and size into the new frame
  // (a translation, or a signed axis permutation) and remap a grid plane to the new axes.
  const frameActions={SET_ORIGIN:1,SET_FIRST_VANISHING_POINT_AXIS:1,SET_SECOND_VANISHING_POINT_AXIS:1};
  // Changing the scale reference rescales the world about the origin (the camera moves away or
  // closer): scale the guide with it so it stays on the same pixels, like the 2D lines.
  const scaleActions={SET_REFERENCE_DISTANCE_ANCHOR:1,ADJUST_REFERENCE_DISTANCE_HANDLE:1,SET_REFERENCE_DISTANCE_AXIS:1,SET_REFERENCE_DISTANCE:1,SET_REFERENCE_DISTANCE_UNIT:1};
  const planes={XYGridFloor:[0,1],YZGridFloor:[1,2],ZXGridFloor:[2,0]};
  // Scale reference: the two handles slide along the image line from the anchor towards the
  // reference axis' vanishing point. Keep them on the photo and before that vanishing point, so a
  // handle can never end up somewhere it cannot be grabbed again.
  const referenceActions={SET_REFERENCE_DISTANCE_ANCHOR:1,ADJUST_REFERENCE_DISTANCE_HANDLE:1,SET_REFERENCE_DISTANCE_AXIS:1};
  function referenceRange(cam,axis,anchor,image){
    if(!cam||!axis||!anchor||!image||!image.width||!image.height)return null;
    const idx=cam.vanishingPointAxes.findIndex(q=>q[0]===axis[0]);if(idx<0)return null;
    const w=image.width,h=image.height,m=Math.max(w,h),vp=cam.vanishingPoints[idx];
    const rel={x:.5+vp.x*m/(2*w),y:.5-vp.y*m/(2*h)},dx=rel.x-anchor.x,dy=rel.y-anchor.y,d=Math.hypot(dx,dy);
    if(!(d>1e-9))return null;
    const u=[dx/d,dy/d],a=[anchor.x,anchor.y],pad=.01;let lo=-Infinity,hi=d*.97;
    for(let i=0;i<2;i++){
      if(Math.abs(u[i])<1e-9){if(a[i]<pad||a[i]>1-pad)return null;continue;}
      const t1=(pad-a[i])/u[i],t2=(1-pad-a[i])/u[i];lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));
    }
    return lo<hi?[lo,hi]:null;
  }
  function clampReference(prev,next,action){
    if(!referenceActions[action.type]||!next.controlPointsStateBase)return next;
    const base=next.controlPointsStateBase,cam=prev.solverResult&&prev.solverResult.cameraParameters;
    const range=referenceRange(cam,next.calibrationSettingsBase.referenceDistanceAxis,base.referenceDistanceAnchor,next.image);
    if(!range)return next;
    const off=base.referenceDistanceHandleOffsets.map(t=>Math.max(range[0],Math.min(range[1],t)));
    if(off[0]===base.referenceDistanceHandleOffsets[0]&&off[1]===base.referenceDistanceHandleOffsets[1])return next;
    return Object.assign({},next,{controlPointsStateBase:Object.assign({},base,{referenceDistanceHandleOffsets:off})});
  }
  function reduceOrigin(reduce,prev,action,solver){
    if(action.type==='TAB_RESTORE')return action.state;
    if(action.type==='SET_REFERENCE_DISTANCE_ANCHOR'&&action.position)
      action=Object.assign({},action,{position:{x:Math.max(0,Math.min(1,action.position.x)),y:Math.max(0,Math.min(1,action.position.y))}});
    const next=prev?clampReference(prev,reduce(prev,action),action):reduce(prev,action);
    const scaling=!!scaleActions[action.type];
    if(!frameActions[action.type]&&!scaling||!prev||!solver||!prev.image.width)return next;
    const work=prev.globalSettings.workbench||{},kind=prev.globalSettings.overlay3DGuide;
    if(!work.guide&&kind==='None')return next;
    function solve(s){
      const b=s.calibrationSettingsBase,c=s.controlPointsStateBase;
      return (s.globalSettings.calibrationMode==='TwoVanishingPoints'?
        solver.solve2VP(b,s.calibrationSettings2VP,c,s.controlPointsState2VP,s.image,s.globalSettings.studioMarks):
        solver.solve1VP(b,s.calibrationSettings1VP,c,s.controlPointsState1VP,s.image));
    }
    // A two-step change (e.g. swapping X and Y with the two dropdowns) passes through an invalid
    // assignment: keep the last valid view transform and map from it once the frame solves again.
    const newResult=solve(next),oldCamera=solve(prev).cameraParameters,newCamera=newResult.cameraParameters;
    const V=oldCamera?oldCamera.viewTransform.rows||oldCamera.viewTransform.matrix:work.frameView;
    if(!V)return next;
    if(!newCamera)return oldCamera?Object.assign({},next,{globalSettings:Object.assign({},next.globalSettings,{workbench:Object.assign({},work,{frameView:V})})}):next;
    const C=newCamera.cameraTransform.rows,N=newCamera.viewTransform.rows||newCamera.viewTransform.matrix;
    const len=R=>Math.hypot(R[0][3],R[1][3],R[2][3]);
    const k=scaling&&oldCamera&&len(V)>1e-9?len(N)/len(V):1;
    if(scaling&&Math.abs(k-1)<1e-12)return next;
    const M=[0,1,2].map(i=>[0,1,2,3].map(j=>[0,1,2,3].reduce((s,q)=>s+C[i][q]*V[q][j]*(q<3?k:1),0)));
    const g=work.guide||defaults;
    M.forEach(r=>{for(let j=0;j<3;j++)if(Math.abs(r[j]-Math.round(r[j]))<1e-6)r[j]=Math.round(r[j]);});
    const center=[0,1,2].map(i=>M[i][3]+g.center.reduce((s,x,j)=>s+M[i][j]*x,0));
    const size=[0,1,2].map(i=>g.size.reduce((s,x,j)=>s+Math.abs(M[i][j])*x,0));
    const target=j=>[0,1,2].reduce((best,i)=>Math.abs(M[i][j])>Math.abs(M[best][j])?i:best,0);
    let overlay=next.globalSettings.overlay3DGuide;
    if(planes[kind]){const p=planes[kind].map(target);overlay=Object.keys(planes).find(k=>planes[k].indexOf(p[0])>=0&&planes[k].indexOf(p[1])>=0)||kind;}
    // Store the new solve now: fSpy recalculates on a timer, and drawing the remapped guide
    // with the previous camera for one frame makes it jump and come back.
    return Object.assign({},next,{solverResult:newResult,globalSettings:Object.assign({},next.globalSettings,{overlay3DGuide:overlay,workbench:Object.assign({},work,{guide:{center,size},frameView:null})})});
  }
  root.spaceTools={defaults,project,geometry,frame,axisDrag,reduceOrigin,referenceRange};
})(window);


