'use strict';

const byId = id => document.getElementById(id);
let downloadUrls = [];

const classifyFace=pico.unpack_cascade(Int8Array.from(atob(facefinderData),c=>c.charCodeAt(0)));

function sampleCrop(photo,source,w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  const ctx=canvas.getContext('2d',{colorSpace:'srgb'});
  ctx.fillStyle='white';
  ctx.fillRect(0,0,w,h);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(photo,source.x,source.y,source.w,source.h,0,0,w,h);
  return ctx.getImageData(0,0,w,h).data;
}

function refinePhotoFaces(base,photo,source) {
  const scale=Math.max(base.w/source.w,Math.min(1,1500/Math.max(source.w,source.h)));
  const w=Math.max(1,Math.round(source.w*scale)), h=Math.max(1,Math.round(source.h*scale));
  const rgba=sampleCrop(photo,source,w,h);
  const pixels=new Uint8Array(w*h);
  for(let i=0;i<pixels.length;i++) pixels[i]=.299*rgba[i*4]+.587*rgba[i*4+1]+.114*rgba[i*4+2];
  const detections=pico.run_cascade({pixels,nrows:h,ncols:w,ldim:w},classifyFace,
    {minsize:16,maxsize:Math.min(w,h),scalefactor:1.12,shiftfactor:.08});
  const faces=pico.cluster_detections(detections,.2).filter(hit=>hit[3]>35)
    .map(([y,x,size])=>({x,y,size})).sort((a,b)=>a.x-b.x);
  return refineFaces(base,rgba,w,h,faces);
}

function readPainting(photo,{source,art,page}) {
  const w=Math.max(1,Math.round(art.w*1.8)), h=Math.max(1,Math.round(art.h*1.8));
  const rgba=sampleCrop(photo,source,w,h);
  const p=makePainting(rgba,w,h,art.w/w,art.h/h);
  return Object.assign(refinePhotoFaces(p,photo,source),{pageW:page.w,pageH:page.h});
}

async function referencePng(p) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(p.w,Math.round(p.pageW/p.mmX));
  canvas.height = Math.max(p.h,Math.round(p.pageH/p.mmY));
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(p.w,p.h);
  for (let i = 0; i < p.labels.length; i++) {
    image.data.set(p.palette[p.labels[i]],i*4);
    image.data[i*4+3] = 255;
  }
  ctx.fillStyle='white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.putImageData(image,Math.round((canvas.width-p.w)/2),Math.round((canvas.height-p.h)/2));
  return new Promise((resolve,reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(Error('Could not save the colour reference.'));
  },'image/png'));
}

function setupShopping(p) {
  const status=byId('copyStatus'), field=byId('manualCopy');
  status.textContent='';
  field.hidden=true;
  field.value='';
  for (const id of ['shop','ai']) {
    const message=paintRequest(p,id);
    byId(id).onclick=async () => {
      field.hidden=true;
      field.value=message;
      try {
        await navigator.clipboard.writeText(message);
        if(field.value===message) status.textContent=id==='shop' ? 'Shop request copied.' : 'AI prompt copied.';
      } catch {
        if(field.value!==message) return;
        status.textContent='Select and copy the text below.';
        field.hidden=false;
        field.select();
      }
    };
  }
}

function displayKit(p,name,blobs) {
  setupShopping(p);
  const old = downloadUrls;
  downloadUrls = blobs.map(b => URL.createObjectURL(b));
  const files = [['outline','canvas.pdf'],['colours','paints.pdf'],['picture','reference.png']];
  byId('faces').hidden=!p.faces;
  if(p.faces) files.push(['faces','face-guide.pdf']);
  files.forEach(([id,suffix],i) => {
    byId(id).href = downloadUrls[i];
    byId(id).download = name+'-'+suffix;
  });
  byId('reference').src = downloadUrls[2];
  byId('editor').hidden=true;
  byId('result').hidden=false;
  byId('edit').hidden=false;
  byId('caption').textContent = `${name} · ${p.pageW} × ${p.pageH} mm · ${p.palette.length} colours · ${p.regions.length} regions`;
  old.forEach(url => URL.revokeObjectURL(url));
}

attachCropEditor();
byId('form').addEventListener('submit',async event => {
  event.preventDefault();
  if(!cropState.photo || byId('editor').hidden || byId('generate').disabled) return;
  const file = byId('photo').files[0];
  const controls = Array.from(byId('form').elements);
  controls.forEach(el => { el.disabled = true; });
  const status = byId('status');
  status.textContent = 'Preparing the canvas…';
  try {
    const layout=currentFrame();
    await new Promise(resolve=>setTimeout(resolve,35));
    const p = readPainting(cropState.photo,layout);
    const blobs = [canvasPdf(p),paintSheet(p),await referencePng(p)];
    if(p.faces) blobs.push(faceGuidePdf(p));
    displayKit(p,file.name.replace(/\.[^.]*$/,''),blobs);
    status.textContent = 'Painting ready.';
  } catch (error) {
    status.textContent = error.name === 'EncodingError' ? 'This browser could not read the image. Try a JPEG or PNG.' : error.message;
  } finally {
    controls.forEach(el => { el.disabled = false; });
  }
});
