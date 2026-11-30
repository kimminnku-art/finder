export function automaticLogoCutout(imageData,{signal,onProgress=()=>{}}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(new DOMException('취소했어요.','AbortError'));return;}
  const worker=new Worker(new URL('./logo-matte-worker.mjs',import.meta.url),{type:'module'});let done=false;
  const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);worker.terminate();signal?.removeEventListener('abort',cancel);error?reject(error):resolve(result);};
  const cancel=()=>finish(new DOMException('취소했어요.','AbortError'));const timer=setTimeout(()=>finish(Error('자동 누끼 처리 시간이 길어졌어요. 이전 결과는 유지됩니다. 다시 시도해 주세요.')),120000);
  signal?.addEventListener('abort',cancel,{once:true});worker.onerror=()=>finish(Error('자동 누끼 도구를 실행하지 못했어요. 새로고침 후 다시 시도해 주세요.'));
  worker.onmessage=({data})=>{if(data.type==='progress')onProgress(data.message);else if(data.type==='error')finish(Error(data.message));else if(data.type==='result')finish(null,{...data,pixels:new Uint8ClampedArray(data.pixels)});};
  try{worker.postMessage({pixels:imageData.data.buffer,width:imageData.width,height:imageData.height},[imageData.data.buffer]);}catch(e){finish(e);}
 });
}
