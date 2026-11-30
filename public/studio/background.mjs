import {makeCanvas,context} from './engine.mjs';
import {alphaMask} from './composition.mjs';
export function prepareInput(image,model){
 const w=image.width||image.naturalWidth,h=image.height||image.naturalHeight;
 const width=320,height=320;
 const c=makeCanvas(width,height),x=context(c);x.fillStyle='#ffffff';x.fillRect(0,0,width,height);x.drawImage(image,0,0,width,height);
 const pixels=x.getImageData(0,0,width,height).data,plane=width*height,data=new Float32Array(plane*3),mean=[.485,.456,.406],std=[.229,.224,.225];
 let divisor=1;{for(let i=0;i<pixels.length;i+=4)divisor=Math.max(divisor,pixels[i],pixels[i+1],pixels[i+2]);}
 for(let i=0;i<plane;i++)for(let k=0;k<3;k++)data[k*plane+i]=(pixels[i*4+k]/divisor-mean[k])/std[k];
 return {width,height,data};
}
export function removeBackground(image,model,onProgress,signal){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(new DOMException('취소했어요.','AbortError'));return;}
  const worker=new Worker(new URL('./segment-worker.mjs',import.meta.url),{type:'module'});
  let timer,done=false;
  const finish=(err,result)=>{if(done)return;done=true;clearTimeout(timer);worker.terminate();signal?.removeEventListener('abort',cancel);err?reject(err):resolve(result);};
  const cancel=()=>finish(new DOMException('취소했어요.','AbortError'));
  signal?.addEventListener('abort',cancel,{once:true});
  timer=setTimeout(()=>finish(Error('처리 시간이 길어졌어요. 잠시 후 다시 시도하거나 지우기·복원 브러시로 다듬어 주세요.')),120000);
  worker.onerror=()=>finish(Error('배경 제거 도구를 실행하지 못했어요. 최신 Chrome·Safari에서 다시 시도해 주세요.'));
  worker.onmessage=({data:r})=>{if(r.type==='progress')onProgress?.(r.message);else if(r.type==='error')finish(Error('자동 제거를 완료하지 못했어요. 다시 시도하거나 다른 모드를 선택해 주세요.'));else if(r.type==='result'){try{finish(null,alphaMask(new Float32Array(r.values),r.width,r.height,image.width||image.naturalWidth,image.height||image.naturalHeight,true));}catch(e){finish(e);}}};
  try{const input=prepareInput(image,model);worker.postMessage({model,width:input.width,height:input.height,data:input.data.buffer},[input.data.buffer]);}catch(e){finish(e);}
 });
}
