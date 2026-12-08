'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const w={};for(const f of ['space.js','detect.js'])vm.runInNewContext(fs.readFileSync(__dirname+'/'+f,'utf8'),{window:w});
const b=fs.readFileSync('fixture-box.fspy'),s=JSON.parse(b.toString('utf8',16,16+b.readUInt32LE(8))),cam=s.cameraParameters,check=JSON.parse(fs.readFileSync('fixture-projection.json'));
const p=w.spaceTools.project(cam,check.world);
assert(Math.hypot(p.x-check.image[0],p.y-check.image[1])<1e-5);
assert.equal(w.spaceTools.geometry('Box',s.globalSettings.workbench.guide).edges.length,12);
assert.equal(w.spaceTools.geometry('XYGridFloor').pts.length,81);
const bounds=w.spaceTools.frame({x:.15,y:.2,w:.4,h:.5},1000,500,800,500,10);
assert(Math.abs(bounds.xMin+.35*(bounds.xMax-bounds.xMin)-400)<1e-6);
const pix=fs.readFileSync('example-small.rgba');
const proposed=w.detectFspyLines(pix,360,pix.length/1440);
console.log('Photo example:',proposed?'two suggested families':'insufficient support');
assert.equal(w.detectFspyLines(new Uint8Array(200*160*4),200,160),null);
console.log('PASS: Blender vertex projection, box edges, grid vertices, cropping and blank reference.');
const W=320,H=240,raster=new Uint8ClampedArray(W*H*4);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  let distance=20;
  for(const van of [-180,560])for(const slope of [.22,.32,.44,.59]){
    const m=van<0?slope:-slope;
    distance=Math.min(distance,Math.abs(m*(x-van)+35-y)/Math.hypot(1,m));
  }
  const i=4*(y*W+x);raster[i]=raster[i+1]=raster[i+2]=255*Math.max(0,1-distance/2);raster[i+3]=255;
}
assert(w.detectFspyLines(raster,W,H),'expected a proposal on synthetic perspective grid');
console.log('PASS: candidate families on a synthetic perspective grid.');
