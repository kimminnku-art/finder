export async function fetchKreamImage(src,{signal,fetcher=fetch}={}){
 const timer=AbortSignal.timeout(30000),combined=signal?AbortSignal.any([signal,timer]):timer;
 const response=await fetcher(src,{signal:combined});
 if(!response.ok){let message='사진 서버가 응답하지 않았어요.';try{message=(await response.json()).error||message;}catch{}throw Error(message);}
 const type=response.headers.get('content-type')||'';
 if(!/^image\/(jpeg|png|webp)(;|$)/i.test(type)){await response.body?.cancel();throw Error('지원하지 않는 이미지 형식입니다.');}
 const max=20*1024*1024;if(Number(response.headers.get('content-length'))>max){await response.body?.cancel();throw Error('사진 한 장이 20MB를 넘어요.');}
 const reader=response.body.getReader(),parts=[];let bytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>max)throw Error('사진 한 장이 20MB를 넘어요.');parts.push(value);}}catch(e){await reader.cancel();throw e;}
 return new Blob(parts,{type});
}
