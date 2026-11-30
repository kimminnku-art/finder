import {makeCanvas,context} from './engine.mjs';
import {composeMask,toFrame} from './composition.mjs';
import {previewSize} from './preview.mjs';

const release=c=>{if(c)c.width=c.height=1;};
export const MASK_MEMORY_PIXELS=64000000;
export class BackgroundDocument{
  constructor(source){
    this.source=source;this.width=source.naturalWidth||source.width;this.height=source.naturalHeight||source.height;
    this.mask=makeCanvas(this.width,this.height);this.history=[];this.fill();
  }
  get canUndo(){return this.history.length>0;}
  // Keep at least one undo, and bound the current mask plus saved masks.
  get historyLimit(){return Math.max(1,Math.min(6,Math.floor(MASK_MEMORY_PIXELS/(this.width*this.height))-1));}
  fill(){const x=context(this.mask);x.fillStyle='#fff';x.fillRect(0,0,this.width,this.height);}
  remember(){const copy=makeCanvas(this.width,this.height);context(copy).drawImage(this.mask,0,0);this.history.push(copy);while(this.history.length>this.historyLimit)release(this.history.shift());}
  replaceMask(mask){if(mask.width!==this.width||mask.height!==this.height)throw Error('배경 제거 결과의 크기가 원본과 다릅니다. 다시 시도해 주세요.');this.remember();release(this.mask);this.mask=mask;}
  undo(){if(!this.canUndo)return;release(this.mask);this.mask=this.history.pop();}
  reset(){this.remember();this.fill();}
  stroke(a,b,size,erase){const x=context(this.mask);x.save();x.globalCompositeOperation=erase?'destination-out':'source-over';x.fillStyle=x.strokeStyle='#fff';x.lineWidth=size;x.lineCap='round';x.lineJoin='round';x.beginPath();x.moveTo(a.x,a.y);x.lineTo(b.x,b.y);x.stroke();x.beginPath();x.arc(b.x,b.y,size/2,0,Math.PI*2);x.fill();x.restore();}
  preview(background=null){return composeMask(this.source,this.mask,background,previewSize(this.width,this.height));}
  async frame(background=null){const out=composeMask(this.source,this.mask,background);try{return await toFrame(out);}finally{release(out);}}
  dispose(){release(this.mask);this.history.forEach(release);this.history=[];this.source=null;}
}
