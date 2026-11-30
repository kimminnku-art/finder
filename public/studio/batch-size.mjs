import {validateSize,canvasBlob} from './engine.mjs';

export function batchGeometry(sourceWidth,sourceHeight,{resizeMode,width,height,fit}){
  let w=sourceWidth,h=sourceHeight;
  if(resizeMode==='box'){w=width;h=height;}
  else if(resizeMode==='width'){w=width;h=Math.max(1,Math.round(sourceHeight*width/sourceWidth));}
  validateSize(w,h);
  const scale=(fit==='cover'&&resizeMode==='box'?Math.max:Math.min)(w/sourceWidth,h/sourceHeight);
  return {width:w,height:h,drawWidth:sourceWidth*scale,drawHeight:sourceHeight*scale,x:(w-sourceWidth*scale)/2,y:(h-sourceHeight*scale)/2};
}
const abort=signal=>{if(signal?.aborted)throw new DOMException('중지했어요.','AbortError');};
export async function encodeBatch(canvas,options,{signal,onProgress=()=>{}}={}){
  const mime='image/'+options.format,maxQuality=options.quality/100,limit=options.maxKB*1024;
  const encode=async q=>{abort(signal);const blob=await canvasBlob(canvas,mime,q);abort(signal);return blob;};
  let blob=await encode(maxQuality);if(!limit||blob.size<=limit)return {blob,quality:maxQuality};
  const failure=()=>Error(`${options.maxKB.toLocaleString()}KB 이하로 저장하지 못했어요. 목표 용량을 높이거나 해상도를 줄여 주세요.${options.format==='png'?' PNG는 JPG·WebP로 바꾸면 용량을 줄일 수 있어요.':''}`);
  if(options.format==='png')throw failure();
  onProgress('목표 용량에 맞춰 압축 중');let low=Math.min(.1,maxQuality),high=maxQuality,best=await encode(low),bestQuality=low;
  if(best.size>limit)throw failure();
  // Keep the highest tested quality that actually meets the byte limit; never silently resize.
  for(let i=0;i<7;i++){const mid=(low+high)/2,candidate=await encode(mid);if(candidate.size<=limit){best=candidate;bestQuality=mid;low=mid;}else high=mid;}
  return {blob:best,quality:bestQuality};
}
