'use strict';
// All measurements are made in a width/height independent image plane.
function studioFit(original, marks, settings, controls, width, height) {
  const scale = Math.max(width, height);
  const convert = p => ({x:(2*p.x-1)*width/scale, y:(1-2*p.y)*height/scale});
  const axisNames = [settings.firstVanishingPointAxis, settings.secondVanishingPointAxis];
  return original.map((fallback, i) => {
    const extra = (marks || []).filter(m => m.used && m.axis === axisNames[i][0]);
    if (!extra.length) return fallback;
    const pairs = controls[i].lineSegments.concat(extra.map(m => [m.a,m.b]));
    let xx=0, xy=0, yy=0, xc=0, yc=0;
    pairs.forEach(pair => {
      const a=convert(pair[0]), b=convert(pair[1]);
      const nx=a.y-b.y, ny=b.x-a.x, c=nx*a.x+ny*a.y;
      // The squared segment length weights the squared perpendicular error.
      xx+=nx*nx; xy+=nx*ny; yy+=ny*ny; xc+=nx*c; yc+=ny*c;
    });
    const det=xx*yy-xy*xy;
    if (det <= 1e-12*(xx+yy)*(xx+yy)) return fallback;
    return {x:(yy*xc-xy*yc)/det,y:(xx*yc-xy*xc)/det};
  });
}
window.studioFit=studioFit;
