import {makeCanvas,context,canvasBlob} from './engine.mjs';

export const LAYOUTS=[
 {id:'feature',name:'큰 사진 + 2장',cells:[[0,0,.6,1],[.6,0,.4,.5],[.6,.5,.4,.5]]},
 {id:'pair',name:'좌우 2장',cells:[[0,0,.5,1],[.5,0,.5,1]]},
 {id:'stack',name:'위아래 2장',cells:[[0,0,1,.5],[0,.5,1,.5]]},
 {id:'grid',name:'격자 4장',cells:[[0,0,.5,.5],[.5,0,.5,.5],[0,.5,.5,.5],[.5,.5,.5,.5]]},
 {id:'banner',name:'로고 칸 + 3장',cells:[[0,0,.6,.22],[0,.22,.6,.78],[.6,0,.4,.5],[.6,.5,.4,.5]]},
];
export function layoutRects(layout,width,height,border,gap){
 const spec=LAYOUTS.find(x=>x.id===layout);if(!spec)throw Error('배치 형식을 선택해 주세요.');
 const w=width-2*border,h=height-2*border;
 return spec.cells.map(([x,y,cw,ch])=>{const l=border+x*w+(x?gap/2:0),t=border+y*h+(y?gap/2:0),r=border+(x+cw)*w-(x+cw<.999?gap/2:0),b=border+(y+ch)*h-(y+ch<.999?gap/2:0);if(r-l<4||b-t<4)throw Error('테두리와 간격을 조금 줄여 주세요.');return {x:l,y:t,width:r-l,height:b-t};});
}
export function imagePlacement(image,rect,slot={}){
 const iw=image.width||image.naturalWidth,ih=image.height||image.naturalHeight;
 const fit=slot.fit==='contain'?'contain':'cover',base=fit==='cover'?Math.max(rect.width/iw,rect.height/ih):Math.min(rect.width/iw,rect.height/ih),scale=base*(slot.zoom||1),w=iw*scale,h=ih*scale;
 const px=Math.max(0,Math.min(1,slot.panX??.5)),py=Math.max(0,Math.min(1,slot.panY??.5));
 return {x:rect.x+(rect.width-w)*px,y:rect.y+(rect.height-h)*py,width:w,height:h};
}
export function composeCollage({width,height,layout,border,gap,color,slots},placeholders=false){
 const c=makeCanvas(width,height),x=context(c);x.fillStyle=color;x.fillRect(0,0,width,height);
 const rects=layoutRects(layout,width,height,border,gap);
 rects.forEach((r,i)=>{x.save();x.beginPath();x.rect(r.x,r.y,r.width,r.height);x.clip();const s=slots[i];
  if(s?.image){const p=imagePlacement(s.image,r,s);x.drawImage(s.image,p.x,p.y,p.width,p.height);}
  else if(placeholders){x.fillStyle='#e9ede7';x.fillRect(r.x,r.y,r.width,r.height);x.fillStyle='#647467';x.textAlign='center';x.textBaseline='middle';x.font=`600 ${Math.max(15,width*.035)}px system-ui`;x.fillText(`${i+1}`,r.x+r.width/2,r.y+r.height/2);}
  x.restore();
 });return c;
}
export function frameImage(image,size,color){
 const w=image.width||image.naturalWidth,h=image.height||image.naturalHeight;
 if(!Number.isInteger(size)||size<0||size>500)throw Error('테두리는 0~500px로 입력해 주세요.');
 const c=makeCanvas(w+size*2,h+size*2),x=context(c);x.fillStyle=color;x.fillRect(0,0,c.width,c.height);x.clearRect(size,size,w,h);x.drawImage(image,size,size,w,h);return c;
}
export function composeMask(image,mask,background=null,size=null){
 const w=size?.width??(image.naturalWidth||image.width),h=size?.height??(image.naturalHeight||image.height),c=makeCanvas(w,h),x=context(c);x.drawImage(image,0,0,w,h);x.globalCompositeOperation='destination-in';x.drawImage(mask,0,0,w,h);x.globalCompositeOperation='source-over';
 if(background){x.globalCompositeOperation='destination-over';x.fillStyle=background;x.fillRect(0,0,w,h);x.globalCompositeOperation='source-over';}return c;
}
export function alphaMask(values,width,height,outWidth,outHeight,normalize=false){
 const c=makeCanvas(width,height),x=context(c),p=x.createImageData(width,height);let min=0,max=1;if(normalize){min=Infinity;max=-Infinity;for(const v of values){min=Math.min(min,v);max=Math.max(max,v);}}
 const range=max-min;for(let i=0;i<width*height;i++){const v=range>1e-6?(values[i]-min)/range:0;p.data[i*4]=p.data[i*4+1]=p.data[i*4+2]=255;p.data[i*4+3]=Math.round(Math.max(0,Math.min(1,v))*255);}x.putImageData(p,0,0);
 const out=makeCanvas(outWidth,outHeight);context(out).drawImage(c,0,0,outWidth,outHeight);c.width=c.height=1;return out;
}
export async function toFrame(canvas){return {blob:await canvasBlob(canvas),width:canvas.width,height:canvas.height};}
