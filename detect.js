'use strict';
// Perspective detection for Fspy.
// 1. Line segments: Gaussian blur, gradient, LSD-style region growing on level-line angle and a
//    rectangle fit (length, width, density checks).
// 2. Vanishing points: length-weighted RANSAC on segment pairs, least-squares refinement, and an
//    orthogonality constraint between the two directions (plausible focal length, principal point
//    at the image centre). The third orthogonal direction is scored only to grade confidence.
// 3. Output: per family, two inlier segments far apart, re-aimed so that they cross exactly at the
//    refined vanishing point, plus all inliers for display, the confidence and the estimated FOV.
// window.detectFspyLines(rgba,w,h,options) -> result | null. Coordinates in results are relative
// (0..1) to the analysed image.
window.detectFspyLines=function(pixels,w,h,options){
  const opt=Object.assign({sensitivity:'balanced'},options||{});
  const tune={conservative:{grad:1.35,len:.045,angle:1.6},balanced:{grad:1,len:.03,angle:2.2},thorough:{grad:.72,len:.02,angle:2.8}}[opt.sensitivity]||{grad:1,len:.03,angle:2.2};
  const N=w*h;if(w<16||h<16)return null;
  // --- grey + separable [1 4 6 4 1] blur ---------------------------------------------------
  let grey=new Float32Array(N),tmp=new Float32Array(N);
  for(let i=0;i<N;i++)grey[i]=(.299*pixels[4*i]+.587*pixels[4*i+1]+.114*pixels[4*i+2])*pixels[4*i+3]/255;
  const k=[1,4,6,4,1];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,t=0;for(let j=-2;j<=2;j++){const xx=x+j;if(xx<0||xx>=w)continue;s+=k[j+2]*grey[y*w+xx];t+=k[j+2];}tmp[y*w+x]=s/t;}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,t=0;for(let j=-2;j<=2;j++){const yy=y+j;if(yy<0||yy>=h)continue;s+=k[j+2]*tmp[yy*w+x];t+=k[j+2];}grey[y*w+x]=s/t;}
  // --- gradient (Sobel) ----------------------------------------------------------------------
  const mag=new Float32Array(N),ang=new Float32Array(N);let maxMag=0;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x,a=grey[i-w-1],b=grey[i-w],c=grey[i-w+1],d=grey[i-1],f=grey[i+1],g=grey[i+w-1],hh=grey[i+w],ii=grey[i+w+1];
    const gx=(c+2*f+ii-a-2*d-g)/8,gy=(g+2*hh+ii-a-2*b-c)/8,m=Math.hypot(gx,gy);
    mag[i]=m;ang[i]=Math.atan2(gx,-gy);if(m>maxMag)maxMag=m; // level-line angle (along the edge)
  }
  if(maxMag<1)return null;
  // Adaptive threshold: 75th percentile of non-flat gradients, never below a noise floor.
  const hist=new Uint32Array(256);let count=0;
  for(let i=0;i<N;i++)if(mag[i]>.5){hist[Math.min(255,Math.floor(mag[i]))]++;count++;}
  let acc=0,p75=0;for(let b=0;b<256;b++){acc+=hist[b];if(acc>=count*.75){p75=b;break;}}
  const thr=Math.max(2.2,p75*.85)*tune.grad;
  // --- region growing ------------------------------------------------------------------------
  const order=[];for(let i=0;i<N;i++)if(mag[i]>thr)order.push(i);
  order.sort((a,b)=>mag[b]-mag[a]);
  const used=new Uint8Array(N),tol=22.5*Math.PI/180,minLen=Math.max(10,tune.len*Math.max(w,h)),segs=[];
  const nb=[-w-1,-w,-w+1,-1,1,w-1,w,w+1];
  const diff=(a,b)=>{let d=Math.abs(a-b)%(2*Math.PI);return d>Math.PI?2*Math.PI-d:d;};
  for(const seed of order){
    if(used[seed])continue;
    const region=[seed];used[seed]=1;let sc=Math.cos(ang[seed]),ss=Math.sin(ang[seed]),theta=ang[seed];
    for(let r=0;r<region.length;r++){
      const p=region[r],px=p%w;
      for(const o of nb){
        const q=p+o,qx=q%w;if(q<0||q>=N||used[q]||Math.abs(qx-px)>1||mag[q]<=thr)continue;
        if(diff(ang[q],theta)>tol)continue;
        used[q]=1;region.push(q);sc+=Math.cos(ang[q]);ss+=Math.sin(ang[q]);theta=Math.atan2(ss,sc);
      }
    }
    if(region.length<minLen*.8)continue;
    // Rectangle fit: weighted centroid, principal direction, extent along and across.
    let W=0,cx=0,cy=0;for(const p of region){const m=mag[p];W+=m;cx+=m*(p%w);cy+=m*Math.floor(p/w);}cx/=W;cy/=W;
    let sxx=0,syy=0,sxy=0;for(const p of region){const m=mag[p],dx=p%w-cx,dy=Math.floor(p/w)-cy;sxx+=m*dx*dx;syy+=m*dy*dy;sxy+=m*dx*dy;}
    const dirA=.5*Math.atan2(2*sxy,sxx-syy),ux=Math.cos(dirA),uy=Math.sin(dirA);
    let tmin=1e9,tmax=-1e9,across=[];
    for(const p of region){const dx=p%w-cx,dy=Math.floor(p/w)-cy,t=dx*ux+dy*uy;if(t<tmin)tmin=t;if(t>tmax)tmax=t;across.push(Math.abs(-dx*uy+dy*ux));}
    const len=tmax-tmin;if(len<minLen)continue;
    across.sort((a,b)=>a-b);const width=Math.max(1,2*across[Math.floor(across.length*.9)]);
    if(len/width<5||region.length/(len*width)<.45)continue;
    // The fitted axis must agree with the edge orientation of the pixels.
    if(Math.abs(Math.cos(dirA-theta))<Math.cos(12*Math.PI/180))continue;
    segs.push({a:{x:cx+ux*tmin,y:cy+uy*tmin},b:{x:cx+ux*tmax,y:cy+uy*tmax},len});
  }
  if(opt.segmentsOnly)return segs;
  if(segs.length<6)return null;
  // --- normalised geometry -------------------------------------------------------------------
  const F=Math.max(w,h)/2,ox=w/2,oy=h/2;
  for(const s of segs){
    const ax=(s.a.x-ox)/F,ay=(s.a.y-oy)/F,bx=(s.b.x-ox)/F,by=(s.b.y-oy)/F;
    let l=[ay-by,bx-ax,ax*by-bx*ay];const n=Math.hypot(l[0],l[1]);l=l.map(v=>v/n);
    s.l=l;s.m={x:(ax+bx)/2,y:(ay+by)/2};s.d={x:(bx-ax)/(s.len/F),y:(by-ay)/(s.len/F)};s.half=s.len/F/2;
    s.tolA=Math.max(tune.angle*Math.PI/180,Math.atan(1.2/(s.len/2))); // short segments get more slack
  }
  segs.sort((a,b)=>b.len-a.len);const S=segs.slice(0,700);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=v=>{const n=Math.hypot(v[0],v[1],v[2]);return n>0?v.map(x=>x/n):null;};
  const isFinite3=v=>Math.abs(v[2])>1e-6*Math.hypot(v[0],v[1]);
  function error(s,v){
    let dx,dy;
    if(isFinite3(v)){dx=v[0]/v[2]-s.m.x;dy=v[1]/v[2]-s.m.y;const dist=Math.hypot(dx,dy);if(dist<s.half*1.05)return Infinity;}
    else{dx=v[0];dy=v[1];}
    const c=Math.abs(s.d.x*dx+s.d.y*dy)/Math.hypot(dx,dy);return Math.acos(Math.min(1,c));
  }
  function support(v,pool,scale){
    let score=0;const inl=[],k=scale||1;
    for(const s of pool){const e=error(s,v)/k;if(e<s.tolA){score+=s.len*(1-(e/s.tolA)*(e/s.tolA));inl.push(s);}}
    return {score,inl};
  }
  function refine(v,pool,scale){
    for(let it=0;it<3;it++){
      const inl=support(v,pool,scale).inl;if(inl.length<2)return v;
      const M=[[0,0,0],[0,0,0],[0,0,0]];
      for(const s of inl)for(let i=0;i<3;i++)for(let j=0;j<3;j++)M[i][j]+=s.len*s.l[i]*s.l[j];
      const next=smallestEigen(M);if(!next)return v;v=next;
    }
    return v;
  }
  function smallestEigen(A){ // Jacobi on a symmetric 3x3
    const a=A.map(r=>r.slice()),V=[[1,0,0],[0,1,0],[0,0,1]];
    for(let sweep=0;sweep<30;sweep++){
      let off=0;for(let p=0;p<3;p++)for(let q=p+1;q<3;q++)off+=a[p][q]*a[p][q];if(off<1e-18)break;
      for(let p=0;p<3;p++)for(let q=p+1;q<3;q++){
        if(Math.abs(a[p][q])<1e-20)continue;
        const t0=(a[q][q]-a[p][p])/(2*a[p][q]),t=Math.sign(t0||1)/(Math.abs(t0)+Math.sqrt(t0*t0+1)),c=1/Math.sqrt(t*t+1),s=t*c;
        for(let k2=0;k2<3;k2++){const x=a[k2][p],y=a[k2][q];a[k2][p]=c*x-s*y;a[k2][q]=s*x+c*y;}
        for(let k2=0;k2<3;k2++){const x=a[p][k2],y=a[q][k2];a[p][k2]=c*x-s*y;a[q][k2]=s*x+c*y;}
        for(let k2=0;k2<3;k2++){const x=V[k2][p],y=V[k2][q];V[k2][p]=c*x-s*y;V[k2][q]=s*x+c*y;}
      }
    }
    let best=0;for(let i=1;i<3;i++)if(a[i][i]<a[best][best])best=i;
    return unit([V[0][best],V[1][best],V[2][best]]);
  }
  // Seeded, length-weighted sampling keeps results reproducible.
  let seed=12345;const rand=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
  function sampler(pool){const cum=[];let t=0;for(const s of pool){t+=s.len;cum.push(t);}
    return ()=>{const r=rand()*t;let lo=0,hi=cum.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(cum[mid]<r)lo=mid+1;else hi=mid;}return pool[lo];};}
  function hypotheses(pool,n,accept){
    const pick=sampler(pool),out=[];
    for(let i=0;i<n;i++){
      const a=pick(),b=pick();if(a===b)continue;
      if(Math.abs(a.d.x*b.d.y-a.d.y*b.d.x)<Math.sin(.5*Math.PI/180)&&Math.abs(a.l[2]-b.l[2]*Math.sign(a.l[0]*b.l[0]+a.l[1]*b.l[1]))<.01)continue; // same line
      const v=unit(cross(a.l,b.l));if(!v||(accept&&!accept(v)))continue;
      out.push(Object.assign({v},support(v,pool)));
    }
    return out.sort((x,y)=>y.score-x.score);
  }
  const halfW=(w/2)/F,fMin=halfW/Math.tan(62*Math.PI/180),fMax=halfW/Math.tan(5*Math.PI/180);
  function focal(v1,v2){ // f^2 from orthogonality with the principal point at the centre
    if(!isFinite3(v1)||!isFinite3(v2))return null;
    const f2=-(v1[0]*v2[0]+v1[1]*v2[1])/(v1[2]*v2[2]);return f2>0?Math.sqrt(f2):-1;
  }
  function compatible(v1,v2){
    const f=focal(v1,v2);
    if(f===null){ // one direction at infinity: the other must lie on the perpendicular through the centre
      if(!isFinite3(v1)&&!isFinite3(v2))return false;
      const inf=isFinite3(v1)?v2:v1,fin=isFinite3(v1)?v1:v2,px=fin[0]/fin[2],py=fin[1]/fin[2];
      return Math.abs(inf[0]*px+inf[1]*py)/Math.hypot(inf[0],inf[1])<.08*Math.max(1,Math.hypot(px,py));
    }
    return f>=fMin&&f<=fMax;
  }
  const first=hypotheses(S,700);
  const tops=[];
  for(const h1 of first){if(tops.length>=8)break;if(h1.inl.length<3)break;
    if(tops.some(t=>t.inl.filter(s=>h1.inl.includes(s)).length>.5*Math.min(t.inl.length,h1.inl.length)))continue;tops.push(h1);}
  let best=null;
  for(const h1 of tops){
    const v1=refine(h1.v,S),s1=support(v1,S);if(s1.inl.length<3)continue;
    const rest=S.filter(s=>!s1.inl.includes(s));if(rest.length<3)continue;
    const second=hypotheses(rest,500,v=>compatible(v1,v));
    const picks=[];
    for(const h2 of second){if(picks.length>=5)break;if(picks.some(t=>t.inl.filter(s=>h2.inl.includes(s)).length>.5*Math.min(t.inl.length,h2.inl.length)))continue;picks.push(h2);}
    for(const h2 of picks){
      const v2=refine(h2.v,rest);if(!compatible(v1,v2))continue;
      const s2=support(v2,rest);if(s2.inl.length<3)continue;
      // Third direction from the two rays; its support grades the result.
      const f=focal(v1,v2);let s3={score:0,inl:[]},v3=null;
      if(f>0){const r1=[v1[0],v1[1],f*v1[2]],r2=[v2[0],v2[1],f*v2[2]],r3=cross(r1,r2);v3=unit([r3[0],r3[1],r3[2]/f]);
        if(v3)s3=support(v3,S.filter(s=>!s1.inl.includes(s)&&!s2.inl.includes(s)));}
      const total=s1.score+s2.score+s3.score;
      if(!best||total>best.total)best={total,v1,v2,v3,f,s1,s2,s3,rest};
    }
  }
  if(!best)return null;
  { // final pass with a tighter tolerance, keeping the pair orthogonal
    const v1=refine(best.v1,S,.6),v2=refine(best.v2,best.rest,.6);
    if(compatible(v1,v2)){const f=focal(v1,v2);best.v1=v1;best.v2=v2;best.f=f;best.s1=support(v1,S);best.s2=support(v2,best.rest);}
  }
  // --- choose and aim two guide segments per family -------------------------------------------
  const toRel=p=>({x:(p.x*F+ox)/w,y:(p.y*F+oy)/h});
  function family(v,inl){
    const finite=isFinite3(v),vp=finite?{x:v[0]/v[2],y:v[1]/v[2]}:null;
    // Direction of each inlier as seen from the VP (or offset across the bundle when at infinity).
    const key=s=>finite?Math.atan2(s.m.y-vp.y,s.m.x-vp.x):(-s.m.x*v[1]+s.m.y*v[0])/Math.hypot(v[0],v[1]);
    const strong=inl.slice().sort((a,b)=>b.len-a.len).slice(0,Math.max(4,Math.ceil(inl.length*.5)));
    let pair=null,spread=-1;
    for(let i=0;i<strong.length;i++)for(let j=i+1;j<strong.length;j++){
      let d=Math.abs(key(strong[i])-key(strong[j]));if(finite&&d>Math.PI)d=2*Math.PI-d;
      const value=d*Math.sqrt(strong[i].len*strong[j].len);if(value>spread){spread=value;pair=[strong[i],strong[j]];}
    }
    const aim=s=>{ // line through the VP and the segment midpoint; keep the segment's extent
      let ux,uy;if(finite){ux=s.m.x-vp.x;uy=s.m.y-vp.y;}else{ux=v[0];uy=v[1];}
      const n=Math.hypot(ux,uy);ux/=n;uy/=n;
      return [toRel({x:s.m.x-ux*s.half,y:s.m.y-uy*s.half}),toRel({x:s.m.x+ux*s.half,y:s.m.y+uy*s.half})];
    };
    const dir=finite?{x:pair[0].m.x-vp.x,y:pair[0].m.y-vp.y}:{x:v[0],y:v[1]};
    const vertical=Math.abs(dir.y)>Math.abs(dir.x)*1.7;
    return {edges:pair.map(aim),vp:vp?toRel(vp):null,count:inl.length,segments:inl.map(s=>[toRel(s.m.x!==undefined?{x:(s.a.x-ox)/F,y:(s.a.y-oy)/F}:s.a),toRel({x:(s.b.x-ox)/F,y:(s.b.y-oy)/F})]),vertical};
  }
  const families=[family(best.v1,best.s1.inl),family(best.v2,best.s2.inl)];
  // Leftmost vanishing point first; a vertical family goes second.
  const xOf=f=>f.vp?f.vp.x:(f.edges[0][1].x>f.edges[0][0].x?9:-9);
  families.sort((a,b)=>(a.vertical-b.vertical)||(xOf(a)-xOf(b)));
  const n1=best.s1.inl.length,n2=best.s2.inl.length,n3=best.s3.inl.length;
  const hfov=best.f>0?2*Math.atan(halfW/best.f)*180/Math.PI:null;
  const plausible=hfov&&hfov>20&&hfov<100,confidence=Math.min(n1,n2)>=8&&n3>=4&&plausible?'high':Math.min(n1,n2)>=5&&(n3>=2||plausible)?'medium':'low';
  return {families,confidence,hfovDeg:hfov,third:n3,segmentsFound:segs.length};
};
