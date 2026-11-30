import * as ort from './vendor/ort/ort.wasm.min.mjs';
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
ort.env.wasm.wasmPaths=new URL('./vendor/ort/',import.meta.url).href;
ort.env.logLevel='error';
self.onmessage=async({data:job})=>{
 let session;
 try{
  const path='u2netp.onnx';
  self.postMessage({type:'progress',message:'배경 제거 도구를 불러오는 중…'});
  const response=await fetch(new URL('./models/'+path,import.meta.url));if(!response.ok)throw Error('모델 파일을 불러오지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.');
  const bytes=await response.arrayBuffer();
  session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
  self.postMessage({type:'progress',message:'사진에서 피사체를 찾는 중… 잠시 기다려 주세요.'});
  const input=new ort.Tensor('float32',new Float32Array(job.data),[1,3,job.height,job.width]);
  const outputs=await session.run({[session.inputNames[0]]:input}),out=outputs[session.outputNames[0]];
  const values=new Float32Array(out.data);self.postMessage({type:'result',values:values.buffer,width:out.dims.at(-1),height:out.dims.at(-2)},[values.buffer]);
 }catch(e){self.postMessage({type:'error',message:typeof e?.message==='string'?e.message:String(e)});}finally{if(session)await session.release();}
};
