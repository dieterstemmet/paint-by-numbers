'use strict';

const cropState={photo:null, zoom:1, cx:.5, cy:.5};
let gesture=null;

function currentFrame() {
  const [short,long]=byId('size').value.split(',').map(Number);
  const {photo,zoom,cx,cy}=cropState;
  const page=paperSize(short,long,byId('orientation').value,photo.naturalWidth,photo.naturalHeight);
  return framing(photo.naturalWidth,photo.naturalHeight,page,zoom,cx,cy);
}

function drawFrame() {
  const {page,frame,cx,cy}=currentFrame();
  Object.assign(cropState,{cx,cy});
  byId('stage').style.setProperty('--ratio',page.w/page.h);
  Object.assign(byId('frame').style,{left:frame.x*100+'%',top:frame.y*100+'%',
    width:frame.size*100+'%',height:frame.size*100+'%'});
  byId('zoom').value=cropState.zoom;
  byId('zoom').setAttribute('aria-valuetext',Math.round(cropState.zoom*100)+' percent');
}

function openEditor() {
  if(!cropState.photo) return;
  byId('editor').hidden=false;
  byId('result').hidden=true;
  byId('status').textContent='';
  drawFrame();
}

async function loadCropPhoto() {
  const file=byId('photo').files[0];
  cropState.photo=null;
  gesture=null;
  byId('editor').hidden=true;
  byId('result').hidden=true;
  byId('status').textContent=file ? 'Opening photo…' : 'Choose a photo to start.';
  if(!file) return;
  const url=URL.createObjectURL(file), photo=new Image();
  try {
    photo.src=url;
    await photo.decode();
    if(file!==byId('photo').files[0]) return;
    photo.alt='';
    byId('sourcePhoto').replaceChildren(photo);
    Object.assign(cropState,{photo,zoom:1,cx:.5,cy:.5});
    openEditor();
  } catch {
    if(file===byId('photo').files[0]) byId('status').textContent='This browser could not read the image. Try a JPEG or PNG.';
  } finally {
    URL.revokeObjectURL(url);
  }
}

function beginDrag(event) {
  if(event.button!==0 || gesture || byId('generate').disabled) return;
  const frame=byId('frame');
  frame.focus({preventScroll:true});
  frame.setPointerCapture(event.pointerId);
  gesture={id:event.pointerId, x:event.clientX, y:event.clientY, corner:event.target.dataset.corner,
    layout:currentFrame(), bounds:byId('stage').getBoundingClientRect()};
  event.preventDefault();
}

function dragFrame(event) {
  if(gesture?.id!==event.pointerId) return;
  const {corner,layout,bounds}=gesture;
  let dx=(event.clientX-gesture.x)/bounds.width, dy=(event.clientY-gesture.y)/bounds.height;
  if(corner) {
    const signX=corner.endsWith('e') ? 1 : -1, signY=corner.startsWith('s') ? 1 : -1;
    const size=clamp(layout.frame.size+(signX*dx+signY*dy)/2,1/Number(byId('zoom').max),1);
    cropState.zoom=1/size;
    dx=signX*(size-layout.frame.size)/2;
    dy=signY*(size-layout.frame.size)/2;
  }
  cropState.cx=layout.cx+dx/layout.image.w;
  cropState.cy=layout.cy+dy/layout.image.h;
  drawFrame();
}

function nudgeFrame(event) {
  const directions={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
  const delta=directions[event.key];
  if(!delta || byId('generate').disabled) return;
  event.preventDefault();
  const {image,frame}=currentFrame(), step=frame.size*(event.shiftKey ? .1 : .01);
  cropState.cx+=step*delta[0]/image.w;
  cropState.cy+=step*delta[1]/image.h;
  drawFrame();
}

function attachCropEditor() {
  byId('photo').addEventListener('change',loadCropPhoto);
  for(const id of ['size','orientation','edit']) {
    byId(id).addEventListener(id==='edit'?'click':'change',openEditor);
  }
  byId('zoom').addEventListener('input',()=>{
    cropState.zoom=Number(byId('zoom').value);
    drawFrame();
  });
  byId('fit').addEventListener('click',()=>{
    Object.assign(cropState,{zoom:1,cx:.5,cy:.5});
    drawFrame();
  });
  const frame=byId('frame');
  frame.addEventListener('pointerdown',beginDrag);
  frame.addEventListener('pointermove',dragFrame);
  frame.addEventListener('lostpointercapture',()=>{gesture=null;});
  frame.addEventListener('keydown',nudgeFrame);
}
