'use strict';

function linearChannel(byte) {
  const s = byte / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function oklab(rgb) {
  const [r,g,b] = rgb.map(linearChannel);
  const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b);
  const m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b);
  const s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
  return [.2104542553*l + .793617785*m - .0040720468*s,
    1.9779984951*l - 2.428592205*m + .4505937099*s,
    .0259040371*l + .7827717662*m - .808675766*s];
}

function distance(a,b) {
  return (a[0]-b[0])**2 + 2.5*((a[1]-b[1])**2 + (a[2]-b[2])**2);
}

function histogram(rgba) {
  const bins = new Map();
  const pixels = new Uint16Array(rgba.length / 4);
  for (let i = 0; i < pixels.length; i++) {
    const j = i * 4;
    const key = ((rgba[j] >> 3) << 10) | ((rgba[j+1] >> 3) << 5) | (rgba[j+2] >> 3);
    pixels[i] = key;
    if (!bins.has(key)) bins.set(key, {key, sum:[0,0,0], count:0});
    const bin = bins.get(key);
    bin.count++;
    for (let c = 0; c < 3; c++) bin.sum[c] += rgba[j+c];
  }
  const samples = Array.from(bins.values());
  for (const bin of samples) bin.lab = oklab(bin.sum.map(v => v / bin.count));
  return {pixels, samples};
}

function assignBins(bins, centers) {
  for (const bin of bins) {
    bin.error = Infinity;
    for (const [i,center] of centers.entries()) {
      const d = distance(bin.lab, center);
      if (d < bin.error) { bin.error = d; bin.color = i; }
    }
  }
}

// Average nearby similar pixels before assigning paints. Strong changes such as
// a dark shirt against timber should remain boundaries even on a busy photograph.
function smoothTexture(rgba,w,h) {
  const result = rgba.slice();
  const range = Float64Array.from({length: 3*255**2+1}, (_,d) => Math.exp(-d/(2*30**2)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = 4*(y*w+x);
      let red=0, green=0, blue=0, total=0;
      for (let yy=Math.max(0,y-2); yy<=Math.min(h-1,y+2); yy++) {
        for (let xx=Math.max(0,x-2); xx<=Math.min(w-1,x+2); xx++) {
          const j=4*(yy*w+xx);
          const d=(rgba[i]-rgba[j])**2+(rgba[i+1]-rgba[j+1])**2+(rgba[i+2]-rgba[j+2])**2;
          const weight=range[d]/(1+.20*((x-xx)**2+(y-yy)**2));
          red+=weight*rgba[j]; green+=weight*rgba[j+1]; blue+=weight*rgba[j+2]; total+=weight;
        }
      }
      result[i]=Math.round(red/total);
      result[i+1]=Math.round(green/total);
      result[i+2]=Math.round(blue/total);
    }
  }
  return result;
}

function quantize(rgba) {
  const {pixels,samples} = histogram(rgba);
  const centers = [samples.reduce((a,b) => a.count > b.count ? a : b).lab];
  while (centers.length < Math.min(24, samples.length)) {
    assignBins(samples, centers);
    const score = bin => bin.error * Math.sqrt(bin.count);
    const next = samples.reduce((a,b) => score(a) > score(b) ? a : b);
    centers.push(next.lab);
  }
  for (let pass = 0; pass < 8; pass++) {
    assignBins(samples, centers);
    const sums = centers.map(() => [0,0,0,0]);
    for (const bin of samples) {
      const s = sums[bin.color];
      for (let c = 0; c < 3; c++) s[c] += bin.lab[c] * bin.count;
      s[3] += bin.count;
    }
    sums.forEach((s,i) => { if (s[3]) centers[i] = s.slice(0,3).map(v => v/s[3]); });
  }
  assignBins(samples, centers);
  const lookup = new Uint8Array(32768);
  for (const bin of samples) lookup[bin.key] = bin.color;
  return {labels:Uint8Array.from(pixels, key => lookup[key]), centers};
}

// Four-connected flood fills keep pieces that only touch at a corner separate.
function components(labels,w) {
  const ids = new Int32Array(labels.length).fill(-1);
  const queue = new Int32Array(labels.length);
  const regions = [];
  for (let start = 0; start < labels.length; start++) {
    if (ids[start] >= 0) continue;
    const id = regions.length, color = labels[start];
    let end = 1;
    ids[start] = id;
    queue[0] = start;
    function visit(i) {
      if (ids[i] !== -1 || labels[i] !== color) return;
      ids[i] = id;
      queue[end++] = i;
    }
    for (let k = 0; k < end; k++) {
      const i = queue[k];
      if (i % w) visit(i-1);
      if ((i+1) % w) visit(i+1);
      visit(i-w);
      visit(i+w);
    }
    regions.push({id,color,area:end,side:0,x:0,y:0,neighbors:new Map()});
  }
  return {ids,regions};
}

function sharedEdge(a,b) {
  if (a === b) return;
  a.neighbors.set(b.id,(a.neighbors.get(b.id) || 0)+1);
  b.neighbors.set(a.id,(b.neighbors.get(a.id) || 0)+1);
}

// Find the largest fully interior square for each label, including the canvas edge.
function measureRegions(ids,regions,w) {
  const sides = new Uint16Array(ids.length);
  for (let i = 0; i < ids.length; i++) {
    const r = regions[ids[i]], x = i % w, y = Math.floor(i / w);
    if (x) sharedEdge(r,regions[ids[i-1]]);
    if (y) sharedEdge(r,regions[ids[i-w]]);
    const interior = x && [i-1,i-w,i-w-1].every(index => ids[index] === r.id);
    const side = interior ? 1 + Math.min(sides[i-1],sides[i-w],sides[i-w-1]) : 1;
    sides[i] = side;
    if (side <= r.side) continue;
    r.side = side;
    r.x = x+1-side/2;
    r.y = y+1-side/2;
  }
}

function mergeTarget(r, regions, centers, locked) {
  let best, bestScore = -1;
  for (const [id,border] of r.neighbors) {
    if (locked.has(id)) continue;
    const other = regions[id];
    const score = Math.sqrt(border) / (.0008 + distance(centers[r.color],centers[other.color]));
    if (score > bestScore) { bestScore = score; best = other; }
  }
  return best;
}

function simplify(labels,w,centers,minSide,fineDetail=false) {
  for (;;) {
    const {ids,regions} = components(labels,w);
    measureRegions(ids,regions,w);
    const small = regions.filter(r => r.side < minSide || (fineDetail && r.area <= 3)).sort((a,b) => a.area-b.area);
    const keep = new Set(), removed = new Set();
    for (const r of small) {
      if (keep.has(r.id)) continue;
      const target = mergeTarget(r,regions,centers,removed);
      if (!target) continue;
      if (fineDetail && r.area <= 3 && distance(centers[r.color],centers[target.color]) > .003) continue;
      r.color = target.color;
      keep.add(target.id);
      removed.add(r.id);
    }
    if (!removed.size) return regions;
    for (let i = 0; i < labels.length; i++) labels[i] = regions[ids[i]].color;
  }
}

function makePainting(rgba,w,h,mmX,mmY) {
  const {labels,centers} = quantize(smoothTexture(rgba,w,h));
  const minSide = Math.ceil(2.7 / Math.min(mmX,mmY));
  if (Math.min(w,h) < minSide) throw Error('The image is too narrow for numbers at this canvas size. Crop the image or choose a larger canvas.');
  const regions = simplify(labels,w,centers,minSide);
  const sums = centers.map(() => [0,0,0,0]);
  labels.forEach((label,i) => {
    const s = sums[label];
    for (let c = 0; c < 3; c++) s[c] += rgba[i*4+c];
    s[3]++;
  });
  const used = sums.map((s,i) => i).filter(i => sums[i][3]).sort((a,b) => sums[b][3]-sums[a][3]);
  const remap = new Map(used.map((v,i) => [v,i]));
  const palette = used.map(i => sums[i].slice(0,3).map(v => Math.round(v/sums[i][3])));
  for (const r of regions) r.color = remap.get(r.color);
  return {w,h,mmX,mmY,labels:labels.map(i => remap.get(i)),regions,palette,counts:used.map(i => sums[i][3])};
}

function facePatch(face,w,h,rgba) {
  const rx=face.size*.67, ry=face.size*.82;
  const x=Math.max(0,Math.floor(face.x-rx)), y=Math.max(0,Math.floor(face.y-ry));
  const width=Math.min(w,Math.ceil(face.x+rx))-x, height=Math.min(h,Math.ceil(face.y+ry))-y;
  const data=new Uint8ClampedArray(width*height*4), mask=new Uint8Array(width*height);
  for (let row=0;row<height;row++) {
    const start=4*((row+y)*w+x);
    data.set(rgba.subarray(start,start+width*4),row*width*4);
    for (let col=0;col<width;col++) {
      mask[row*width+col]=((x+col+.5-face.x)/rx)**2+((y+row+.5-face.y)/ry)**2<=1;
    }
  }
  return {x,y,w:width,h:height,data,mask,size:face.size};
}

function facialPalette(base,patches) {
  const samples=patches.flatMap(p => histogram(p.data).samples);
  const palette=base.slice(), centers=palette.map(oklab);
  // Spend extra mixes on observed facial colours that the scene paints miss.
  for(let k=0;k<6;k++) {
    assignBins(samples,centers);
    const score=b=>b.error*Math.sqrt(b.count);
    const next=samples.reduce((a,b)=>score(a)>score(b)?a:b);
    if(next.error<.0003) break;
    const rgb=next.sum.map(v=>Math.round(v/next.count));
    palette.push(rgb);
    centers.push(oklab(rgb));
  }
  return {palette,centers};
}

function paintFace(patch,centers,labels,stride,pixelMm) {
  const {samples,pixels}=histogram(patch.data);
  assignBins(samples,centers);
  const lookup=new Uint8Array(32768);
  for(const bin of samples) lookup[bin.key]=bin.color;
  const local=Uint8Array.from(pixels,key=>lookup[key]);
  const minSide=Math.max(1,Math.min(Math.ceil(2.7/pixelMm),Math.round(patch.size/46)));
  simplify(local,patch.w,centers,minSide,true);
  for(let i=0;i<local.length;i++) {
    if(patch.mask[i]) labels[(patch.y+Math.floor(i/patch.w))*stride+patch.x+i%patch.w]=local[i];
  }
}

function refineFaces(base,rgba,w,h,faces) {
  if(!faces.length) return base;
  const patches=faces.map(face=>facePatch(face,w,h,rgba));
  const {palette,centers}=facialPalette(base.palette,patches);
  const mmX=base.mmX*base.w/w, mmY=base.mmY*base.h/h;
  const labels=new Uint8Array(w*h);
  for(let y=0;y<h;y++) {
    const row=Math.floor((y+.5)*base.h/h)*base.w;
    for(let x=0;x<w;x++) labels[y*w+x]=base.labels[row+Math.floor((x+.5)*base.w/w)];
  }
  for(const patch of patches) paintFace(patch,centers,labels,w,Math.min(mmX,mmY));
  const counts=palette.map(()=>0);
  for(const label of labels) counts[label]++;
  const used=palette.map((_,i)=>i).filter(i=>counts[i]);
  const remap=new Uint8Array(palette.length);
  used.forEach((old,i)=>{remap[old]=i;});
  for(let i=0;i<labels.length;i++) labels[i]=remap[labels[i]];
  const {ids,regions}=components(labels,w);
  measureRegions(ids,regions,w);
  return {w,h,mmX,mmY,labels,regions,palette:used.map(i=>palette[i]),counts:used.map(i=>counts[i]),
    faces:patches.map(({x,y,w,h})=>({x,y,w,h}))};
}

if (typeof module !== 'undefined') module.exports = {makePainting,refineFaces};
