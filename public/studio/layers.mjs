import {cropRect} from './crop-geometry.mjs';
import {drawFrame,hitsFrame} from './frame-layer.mjs';
import {LIMITS,validateSize,makeCanvas,context,decode,canvasBlob,importFile} from './engine.mjs';
import {TEXT_DEFAULTS,DEFAULT_TEXT_COLOR,layoutText,drawText} from './typography.mjs';

export const STUDIO_LIMITS={pixels:LIMITS.pixels,layers:8,history:12,memoryPixels:28000000};
const copyCanvas=c=>{const n=makeCanvas(c.width,c.height);context(n).drawImage(c,0,0);return n;};
const copyLayer=l=>({...l});
export function selectionRect(a,b,w,h){const x=Math.max(0,Math.min(a.x,b.x,w)),y=Math.max(0,Math.min(a.y,b.y,h));return {x:Math.round(x),y:Math.round(y),width:Math.max(0,Math.min(w-Math.round(x),Math.round(Math.abs(a.x-b.x)))),height:Math.max(0,Math.min(h-Math.round(y),Math.round(Math.abs(a.y-b.y))))};}
export function pointFromClient(clientX,clientY,rect,w,h){return {x:Math.max(0,Math.min(w,(clientX-rect.left)*w/rect.width)),y:Math.max(0,Math.min(h,(clientY-rect.top)*h/rect.height))};}
export function resizeBox(start,corner,point,minScale=.01,maxScale=100){
  const east=corner.includes('e'),south=corner.includes('s'),anchorX=east?start.x:start.x+start.width,anchorY=south?start.y:start.y+start.height;
  const dx=(point.x-anchorX)*(east?1:-1),dy=(point.y-anchorY)*(south?1:-1),denom=start.width**2+start.height**2;
  const scale=Math.max(Math.min(minScale,maxScale),Math.min(maxScale,(dx*start.width+dy*start.height)/Math.max(1,denom)));
  const width=start.width*scale,height=start.height*scale;
  return {x:east?anchorX:anchorX-width,y:south?anchorY:anchorY-height,width,height,scale,anchorX,anchorY};
}
export function blurPixels(bytes,w,h,radius){
  const r=Math.max(1,Math.min(32,Math.round(radius))),size=2*r+1,n=bytes.length,a=new Uint8ClampedArray(n),b=new Uint8ClampedArray(n);
  for(let p=0;p<n;p+=4){const alpha=bytes[p+3]/255;a[p]=bytes[p]*alpha;a[p+1]=bytes[p+1]*alpha;a[p+2]=bytes[p+2]*alpha;a[p+3]=bytes[p+3];}
  for(let y=0;y<h;y++)for(let k=0;k<4;k++){let sum=0;for(let j=-r;j<=r;j++)sum+=a[(y*w+Math.max(0,Math.min(w-1,j)))*4+k];for(let x=0;x<w;x++){b[(y*w+x)*4+k]=sum/size;sum+=a[(y*w+Math.min(w-1,x+r+1))*4+k]-a[(y*w+Math.max(0,x-r))*4+k];}}
  for(let x=0;x<w;x++)for(let k=0;k<4;k++){let sum=0;for(let j=-r;j<=r;j++)sum+=b[(Math.max(0,Math.min(h-1,j))*w+x)*4+k];for(let y=0;y<h;y++){a[(y*w+x)*4+k]=sum/size;sum+=b[(Math.min(h-1,y+r+1)*w+x)*4+k]-b[(Math.max(0,y-r)*w+x)*4+k];}}
  for(let p=0;p<n;p+=4){const alpha=a[p+3]/255;for(let k=0;k<3;k++)bytes[p+k]=alpha?Math.min(255,a[p+k]/alpha):0;bytes[p+3]=a[p+3];}
  return bytes;
}

export class LayerDocument{
  constructor(w,h){validateSize(w,h);this.width=w;this.height=h;this.basePixels=w*h;this.layers=[];this.selectedId=null;this.selection=null;this.history=[];this.historyIndex=-1;this.cleanId=null;this.sequence=0;}
  static async fromFrame(frame){const d=new LayerDocument(frame.width,frame.height),i=await decode(frame.url),c=makeCanvas(d.width,d.height);context(c).drawImage(i,0,0);d.layers=[d.newLayer('raster','사진',{boxMove:true,canvas:c,width:c.width,height:c.height})];d.selectedId=d.layers[0].id;d.record('시작');d.markClean();return d;}
  newLayer(type,name,extra={}){return {id:'layer-'+(++this.sequence),type,name,x:0,y:0,width:this.width,height:this.height,visible:true,opacity:1,blend:'source-over',...extra};}
  get active(){return this.layers.find(l=>l.id===this.selectedId);}
  get dirty(){return this.history[this.historyIndex]?.id!==this.cleanId;}
  get canUndo(){return this.historyIndex>0;}get canRedo(){return this.historyIndex<this.history.length-1;}
  snapshot(){return {width:this.width,height:this.height,layers:this.layers.map(copyLayer),selectedId:this.selectedId,selection:this.selection?{...this.selection}:null};}
  restore(s){this.width=s.width??this.width;this.height=s.height??this.height;this.layers=s.layers.map(copyLayer);this.selectedId=s.selectedId;this.selection=s.selection?{...s.selection}:null;}
  record(label){this.history=this.history.slice(0,this.historyIndex+1);this.history.push({...this.snapshot(),label,id:++this.sequence});this.historyIndex=this.history.length-1;this.trimHistory();}
  markClean(){this.cleanId=this.history[this.historyIndex]?.id;}
  uniquePixels(states){const seen=new Set();let pixels=0;for(const s of states)for(const l of s.layers)if(l.canvas&&!seen.has(l.canvas)){seen.add(l.canvas);pixels+=l.canvas.width*l.canvas.height;}return pixels;}
  get activePixelBudget(){return Math.max(STUDIO_LIMITS.memoryPixels/2,Math.max(this.basePixels,this.width*this.height)*2+4000000);}
  get historyPixelBudget(){return this.activePixelBudget*2;}
  checkAllocation(pixels){if(this.uniquePixels([this.snapshot()])+pixels>this.activePixelBudget)throw Error('레이어 메모리가 가득 찼어요. 사용하지 않는 사진·브러시 레이어를 삭제해 주세요.');}
  trimHistory(){while(this.history.length>STUDIO_LIMITS.history+1||(this.history.length>1&&this.uniquePixels(this.history)>this.historyPixelBudget)){this.history.shift();this.historyIndex--;}}
  transaction(label,fn){const before=this.snapshot();try{fn();if(this.uniquePixels([this.snapshot()])>this.activePixelBudget)throw Error('레이어 메모리가 가득 찼어요. 레이어를 줄이거나 더 작은 사진을 사용해 주세요.');this.record(label);}catch(e){this.restore(before);throw e;}}
  undo(){if(this.canUndo)this.restore(this.history[--this.historyIndex]);}
  redo(){if(this.canRedo)this.restore(this.history[++this.historyIndex]);}
  select(id){if(this.layers.some(l=>l.id===id))this.selectedId=id;}
  add(layer){if(this.layers.length>=STUDIO_LIMITS.layers)throw Error('레이어는 최대 8개까지 사용할 수 있어요.');this.layers.push(layer);this.selectedId=layer.id;return layer;}
  addPaint(){this.checkAllocation(this.width*this.height);return this.add(this.newLayer('raster','빈 레이어 '+this.layers.length,{canvas:makeCanvas(this.width,this.height)}));}
  async addImage(file,options={}){if(this.layers.length>=STUDIO_LIMITS.layers)throw Error('레이어는 최대 8개까지 사용할 수 있어요.');const f=await importFile(file),url=URL.createObjectURL(f.blob);try{const image=await decode(url),ratio=Math.min(1,2000/Math.max(image.naturalWidth,image.naturalHeight)),w=Math.max(1,Math.round(image.naturalWidth*ratio)),h=Math.max(1,Math.round(image.naturalHeight*ratio)),c=makeCanvas(w,h);context(c).drawImage(image,0,0,w,h);const scale=Math.min(1,this.width*(options.fit??.7)/w,this.height*(options.fit??.7)/h),width=w*scale,height=h*scale;this.transaction(options.name?'로고 삽입':'이미지 삽입',()=>this.add(this.newLayer('raster',(options.name||file.name).slice(0,40),{boxMove:true,logoMetadata:options.metadata,logoLibraryId:options.logoLibraryId,canvas:c,width,height,x:(this.width-width)/2,y:(this.height-height)/2})));}finally{URL.revokeObjectURL(url);}}
  addText(text,size,color=DEFAULT_TEXT_COLOR,style={}){const l=this.newLayer('text',text.slice(0,18)||'텍스트',{...TEXT_DEFAULTS,...style,text,size,color,bold:true,x:Math.round(this.width*.1),y:Math.round(this.height*.12)});this.measureText(l);return this.add(l);}
  measureText(l){const layout=layoutText(context(makeCanvas(1,1)),l);if(layout.boundsWidth>8192||layout.boundsHeight>8192)throw Error('텍스트가 너무 커요. 글자 크기나 줄바꿈 너비를 줄여 주세요.');l.textLayout=layout;l.width=layout.boundsWidth;l.height=layout.boundsHeight;}
  updateLayer(props){const l=this.active;if(!l)throw Error('레이어를 먼저 선택해 주세요.');Object.assign(l,props);if(l.type==='text')this.measureText(l);}
  hitTestMove(p,{through=false}={}){const l=this.active,hit=this.hitTest(p);if(hit&&this.layers.indexOf(hit)>this.layers.indexOf(l))return hit;if(!through&&l?.boxMove&&l.type==='raster'&&l.visible&&l.opacity>0&&p.x>=l.x&&p.y>=l.y&&p.x<=l.x+l.width&&p.y<=l.y+l.height)return l;return hit;}
  cropCanvas(rect){const r=cropRect(rect,this.width,this.height);this.width=r.width;this.height=r.height;for(const l of this.layers){l.x-=r.x;l.y-=r.y;}this.selection=null;}
  cropActive(rect){const l=this.active;if(l?.type!=='raster')throw Error('자를 이미지 레이어를 선택해 주세요.');const r=cropRect(rect,l.canvas.width,l.canvas.height),sx=l.width/l.canvas.width,sy=l.height/l.canvas.height,c=makeCanvas(r.width,r.height);context(c).drawImage(l.canvas,r.x,r.y,r.width,r.height,0,0,r.width,r.height);Object.assign(l,{canvas:c,x:l.x+r.x*sx,y:l.y+r.y*sy,width:r.width*sx,height:r.height*sy});this.selection=null;}
  hitTest(p){for(const l of [...this.layers].reverse()){if(!l.visible||l.opacity<=0||p.x<l.x||p.y<l.y||p.x>l.x+l.width||p.y>l.y+l.height)continue;if(l.type==='shape'&&l.shape==='frame'&&!hitsFrame(l,p))continue;if(l.type==='raster'){const x=Math.min(l.canvas.width-1,Math.floor((p.x-l.x)*l.canvas.width/l.width)),y=Math.min(l.canvas.height-1,Math.floor((p.y-l.y)*l.canvas.height/l.height));if(context(l.canvas).getImageData(x,y,1,1).data[3]<8)continue;}return l;}return null;}
  resizeActive(start,corner,point){const l=this.active;if(!l)return;const min=l.type==='text'?6/start.size:Math.max(1/start.width,1/start.height),max=Math.min(LIMITS.edge/start.width,LIMITS.edge/start.height,l.type==='text'?1000/start.size:100);const box=resizeBox(start,corner,point,min,max);
    if(l.type==='text'){l.size=Math.max(6,Math.min(1000,Math.round(start.size*box.scale*10)/10));l.wrapWidth=(start.wrapWidth||0)*l.size/start.size;this.measureText(l);}else{l.width=box.width;l.height=box.height;}
    l.x=corner.includes('e')?box.anchorX:box.anchorX-l.width;l.y=corner.includes('s')?box.anchorY:box.anchorY-l.height;
  }
  reorder(direction){const i=this.layers.findIndex(l=>l.id===this.selectedId),j=i+direction;if(i<0||j<0||j>=this.layers.length)return;[this.layers[i],this.layers[j]]=[this.layers[j],this.layers[i]];}
  remove(){if(!this.active)return;if(this.layers.length===1)throw Error('마지막 레이어는 삭제할 수 없어요.');const i=this.layers.findIndex(l=>l.id===this.selectedId);this.layers.splice(i,1);this.selectedId=this.layers[Math.max(0,i-1)].id;}
  duplicate(){const l=this.active;if(!l)return;if(l.canvas)this.checkAllocation(l.canvas.width*l.canvas.height);this.add({...l,id:'layer-'+(++this.sequence),name:l.name+' 복사',x:l.x+12,y:l.y+12,canvas:l.canvas?copyCanvas(l.canvas):undefined});}
  draw(c,excludeId=null,size=this){if(c.width!==size.width)c.width=size.width;if(c.height!==size.height)c.height=size.height;const x=context(c);x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,c.width,c.height);x.save();x.scale(c.width/this.width,c.height/this.height);for(const l of this.layers){if(!l.visible||l.opacity<=0||(l.id===excludeId&&l.type!=='text'))continue;x.save();x.globalAlpha=l.opacity;x.globalCompositeOperation=l.blend;x.translate(l.x,l.y);if(l.type==='raster')x.drawImage(l.canvas,0,0,l.width,l.height);if(l.type==='text')drawText(x,l,{hideText:l.id===excludeId});if(l.type==='shape'&&l.shape==='frame')drawFrame(x,l);else if(l.type==='shape'){x.fillStyle=l.color;x.beginPath();if(l.shape==='ellipse')x.ellipse(l.width/2,l.height/2,l.width/2,l.height/2,0,0,Math.PI*2);else x.rect(0,0,l.width,l.height);x.fill();}x.restore();}x.restore();return c;}
  beginRaster(){const l=this.active;if(!l||l.type!=='raster')throw Error('브러시·지우개·부분 효과는 사진 또는 빈 레이어를 선택해 주세요.');if(!l.visible)throw Error('숨겨진 레이어입니다. 눈 버튼으로 표시해 주세요.');l.canvas=copyCanvas(l.canvas);return l;}
  clip(ctx,l){const s=this.selection;if(s){ctx.beginPath();ctx.rect(s.x-l.x,s.y-l.y,s.width,s.height);ctx.clip();}}
  stroke(from,to,{size,color,erase=false}){const l=this.active,x=context(l.canvas);x.save();x.scale(l.canvas.width/l.width,l.canvas.height/l.height);this.clip(x,l);x.globalCompositeOperation=erase?'destination-out':'source-over';x.strokeStyle=color;x.fillStyle=color;x.lineWidth=size;x.lineCap='round';x.lineJoin='round';x.beginPath();x.moveTo(from.x-l.x,from.y-l.y);x.lineTo(to.x-l.x,to.y-l.y);x.stroke();if(from.x===to.x&&from.y===to.y){x.beginPath();x.arc(from.x-l.x,from.y-l.y,size/2,0,Math.PI*2);x.fill();}x.restore();}
  rasterSelection(){const l=this.active;if(!this.selection)throw Error('영역 선택 도구로 사각형을 먼저 그려 주세요.');if(!l||l.type!=='raster')throw Error('부분 효과는 사진 또는 브러시 레이어를 선택해 주세요.');const s=this.selection,sx=l.canvas.width/l.width,sy=l.canvas.height/l.height,x=Math.max(0,Math.floor((s.x-l.x)*sx)),y=Math.max(0,Math.floor((s.y-l.y)*sy)),right=Math.min(l.canvas.width,Math.ceil((s.x+s.width-l.x)*sx)),bottom=Math.min(l.canvas.height,Math.ceil((s.y+s.height-l.y)*sy));if(right<=x||bottom<=y)throw Error('선택 영역이 현재 레이어와 겹치지 않아요.');return {x,y,width:right-x,height:bottom-y};}
  effect(kind,value,color){const rect=this.rasterSelection(),l=this.beginRaster(),x=context(l.canvas);if(kind==='fill'){x.fillStyle=color;x.fillRect(rect.x,rect.y,rect.width,rect.height);}else if(kind==='clear'){x.clearRect(rect.x,rect.y,rect.width,rect.height);}else if(kind==='blur'){const d=x.getImageData(rect.x,rect.y,rect.width,rect.height);blurPixels(d.data,rect.width,rect.height,value);x.putImageData(d,rect.x,rect.y);}else if(kind==='mosaic'){const n=makeCanvas(Math.max(1,Math.ceil(rect.width/value)),Math.max(1,Math.ceil(rect.height/value)));context(n).drawImage(l.canvas,rect.x,rect.y,rect.width,rect.height,0,0,n.width,n.height);x.save();x.imageSmoothingEnabled=false;x.clearRect(rect.x,rect.y,rect.width,rect.height);x.drawImage(n,0,0,n.width,n.height,rect.x,rect.y,rect.width,rect.height);x.restore();}}
  async frame(){const c=this.draw(makeCanvas(this.width,this.height));try{return {blob:await canvasBlob(c),width:this.width,height:this.height};}finally{c.width=c.height=1;}}
}
