'use strict';

const pointsPerMm = 72 / 25.4;
const fixed = n => Number(n.toFixed(3));

function pdfText(x,y,size,value) {
  const escaped = String(value).replaceAll('\\','\\\\').replaceAll('(','\\(').replaceAll(')','\\)');
  return `BT /F1 ${size} Tf 1 0 0 1 ${fixed(x)} ${fixed(y)} Tm (${escaped}) Tj ET\n`;
}

// All objects and page commands are ASCII, so string offsets are byte offsets.
function singlePagePdf(width,height,commands) {
  return pagesPdf(width,height,[commands]);
}

function pagesPdf(width,height,pages) {
  const kids=pages.map((_,i)=>(4+2*i)+' 0 R').join(' ');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  pages.forEach((commands,i)=>objects.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fixed(width)} ${fixed(height)}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5+2*i} 0 R >>`,
    `<< /Length ${commands.length} >>\nstream\n${commands}endstream`));
  let data = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((obj,i) => {
    offsets.push(data.length);
    data += `${i+1} 0 obj\n${obj}\nendobj\n`;
  });
  const start = data.length;
  data += 'xref\n0 '+offsets.length+'\n0000000000 65535 f \n';
  for (const offset of offsets.slice(1)) data += String(offset).padStart(10,'0')+' 00000 n \n';
  data += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new Blob([data],{type:'application/pdf'});
}

function outlinePaths(p) {
  const {labels,w} = p, junctions = new Map();
  function connect(start,end,midpoint) {
    for (const corner of [start,end]) {
      if (!junctions.has(corner)) junctions.set(corner,[]);
      junctions.get(corner).push(midpoint);
    }
  }
  for (let i = 0; i < labels.length; i++) {
    const x = i % w, y = Math.floor(i/w), corner = x+' '+y;
    if (x && labels[i-1] !== labels[i]) connect(corner,x+' '+(y+1),x+' '+(y+.5));
    if (y && labels[i-w] !== labels[i]) connect(corner,(x+1)+' '+y,(x+.5)+' '+y);
  }
  const lines = [];
  for (const [corner,ends] of junctions) {
    if (ends.length === 2) lines.push(ends[0]+' m '+ends[1]+' l');
    else for (const end of ends) lines.push(corner+' m '+end+' l');
  }
  return lines.join('\n');
}

function canvasInk(p) {
  const sx = p.mmX*pointsPerMm, sy = p.mmY*pointsPerMm;
  const width = p.pageW*pointsPerMm, height = p.pageH*pointsPerMm;
  const left = (width-p.w*sx)/2, top = (height+p.h*sy)/2;
  let ink = `q ${fixed(sx)} 0 0 -${fixed(sy)} ${fixed(left)} ${fixed(top)} cm\n`;
  const strokeMm=Math.min(.16,.32*p.mmX);
  ink += `0.63 G 1 J ${fixed(strokeMm/p.mmX)} w 0 0 ${p.w} ${p.h} re S\n`;
  ink += outlinePaths(p)+'\nS Q\n0.43 g\n';
  for (const r of p.regions) {
    const number = String(r.color+1);
    const size = Math.min(6, fixed(r.side*Math.min(sx,sy)*.65));
    ink += pdfText(left+r.x*sx-number.length*.556*size/2,top-r.y*sy-size*.36,size,number);
  }
  return ink;
}

function canvasPdf(p) {
  return singlePagePdf(p.pageW*pointsPerMm,p.pageH*pointsPerMm,canvasInk(p));
}

function faceGuidePdf(p) {
  const pages=p.faces.map((box,index)=>{
    const {x,y,w,h}=box, labels=new Uint8Array(w*h);
    for(let row=0;row<h;row++) {
      const i=(y+row)*p.w+x;
      labels.set(p.labels.subarray(i,i+w),row*w);
    }
    const {ids,regions}=components(labels,w);
    measureRegions(ids,regions,w);
    const scale=Math.min(185/(w*p.mmX),215/(h*p.mmY));
    const ink=canvasInk({labels,w,h,regions,mmX:p.mmX*scale,mmY:p.mmY*scale,pageW:210,pageH:277});
    return pdfText(36,796,18,`Face ${index+1} of ${p.faces.length}`)+
      pdfText(36,772,10,`Centre on the artwork: ${Math.round(100*(x+w/2)/p.w)}% from the left, ${Math.round(100*(y+h/2)/p.h)}% from the top.`)+
      pdfText(36,756,10,'Use the numbered canvas for placement and the paint sheet for colours.')+ink;
  });
  return pagesPdf(210*pointsPerMm,297*pointsPerMm,pages);
}

function paintRows(p) {
  return p.palette.map((rgb,i) => ({
    rgb,
    hex: '#'+rgb.map(v => v.toString(16).padStart(2,'0')).join('').toUpperCase(),
    area: (p.counts[i]*p.mmX*p.mmY/100).toFixed(1)
  }));
}

function paintRequest(p,target) {
  const brief = target === 'ai'
    ? 'Ask me for my location and budget first. Find nearby or online art suppliers that deliver here. Match each number to the closest artist acrylic. Give brand, colour code, pack size, price and a product link where verified. Flag uncertain matches and unverified stock. Group numbers that can share a tube.'
    : 'Hi! Can you match these colours with artist acrylics you stock or mix? Please quote the smallest suitable sizes, price and pickup or delivery options. Label each paint with its number and flag any approximate matches.';
  const rows = paintRows(p).map(({rgb,hex,area},i) =>
    `${i+1}. ${hex} | sRGB ${rgb.join(', ')} | ${area} cm²`);
  return [brief, '', `Painting size: ${p.pageW} x ${p.pageH} mm`,
    'Each area is the surface to cover in one coat. Colours are digital targets.', ...rows].join('\n');
}

function paintSheet(p) {
  const mm = pointsPerMm, height = 297*mm;
  let ink = pdfText(40,height-54,24,'Paint colours');
  ink += pdfText(40,height-81,11,`Canvas ${p.pageW/10} x ${p.pageH/10} cm   /   ${p.palette.length} colours   /   ${p.regions.length} regions`);
  ink += pdfText(40,height-103,10,'Take this sheet to an art supply shop. Ask for the closest artist acrylics in small tubes or pots.');
  ink += pdfText(40,height-118,10,'Use the sRGB values as targets. Printed swatches can vary. Check a dried sample on your painting surface.');
  ink += pdfText(40,height-133,10,'Area shows coverage for one coat. Write down each paint code or mix and number the pots to match.');
  const columns = [40,94,187,274,362,432];
  ['No.','Swatch','sRGB','HEX','Area (cm2)','Paint code / mix'].forEach((s,i) => {
    ink += pdfText(columns[i],height-159,10,s);
  });
  paintRows(p).forEach(({rgb,hex,area},i) => {
    const spacing = Math.min(38, (height-228)/Math.max(1,p.palette.length-1));
    const y = height-193-i*spacing;
    ink += pdfText(columns[0],y,12,i+1);
    ink += `q ${rgb.map(v => fixed(v/255)).join(' ')} rg .8 G .4 w 94 ${fixed(y-5)} 57 20 re B Q\n`;
    ink += pdfText(columns[2],y,10,rgb.join(', '));
    ink += pdfText(columns[3],y,10,hex);
    ink += pdfText(columns[4],y,10,area);
    ink += `.80 G .45 w 432 ${fixed(y-4)} m 555 ${fixed(y-4)} l S\n`;
  });
  return singlePagePdf(210*mm,height,ink);
}

if (typeof module !== 'undefined') module.exports = {canvasPdf,paintSheet,paintRequest};
