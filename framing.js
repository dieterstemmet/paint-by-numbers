'use strict';

function paperSize(short,long,orientation,width,height) {
  const landscape=orientation==='landscape' || (orientation==='auto' && width>height);
  return landscape ? {w:long,h:short} : {w:short,h:long};
}

function clamp(value,low,high) {
  return Math.max(low,Math.min(high,value));
}

// The editor shows the whole photograph on a sheet. Its crop frame and
// the export both use these bounds, measured in the original photo's pixels.
function framing(width,height,page,zoom,focusX,focusY) {
  const fit=Math.min(page.w/width,page.h/height);
  const scale=fit*zoom;
  const w=Math.min(width,page.w/scale), h=Math.min(height,page.h/scale);
  const x=clamp(width*focusX-w/2,0,width-w), y=clamp(height*focusY-h/2,0,height-h);
  const imageW=width*fit/page.w, imageH=height*fit/page.h;
  const image={x:(1-imageW)/2,y:(1-imageH)/2,w:imageW,h:imageH};
  const cx=(x+w/2)/width, cy=(y+h/2)/height;
  const size=1/zoom;
  return {page,image,source:{x,y,w,h},art:{w:w*scale,h:h*scale},cx,cy,
    frame:{x:image.x+cx*imageW-size/2,y:image.y+cy*imageH-size/2,size}};
}

if(typeof module!=='undefined') module.exports={paperSize,framing};
