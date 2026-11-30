import {useEffect,useRef,useState} from 'react';
import {browserStorage} from '../core/storage';
import {IMPORT_CHANNEL,IMPORT_KEY,readImports,receiveImport,type ImportedProduct} from '../core/buyma-import';

export function useImportedProducts(onReceive:()=>void){
 const onReceiveRef=useRef(onReceive);onReceiveRef.current=onReceive;
 const [items,setItems]=useState<ImportedProduct[]>([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[connected,setConnected]=useState(false);
 function refresh(){try{setItems(readImports(browserStorage).items);setError('');}catch(e){setError((e as Error).message);}}
 async function receive(raw:unknown){
  const commit=()=>{const r=receiveImport(browserStorage,raw);setItems(r.store.items);setError('');if(!r.repeated)setNotice(`${r.added}개 추가 · ${r.updated}개 기존 상품 확인 완료`);return r;};
  try{return navigator.locks?await navigator.locks.request('pf-buyma-import',commit):commit();}catch(e){setError((e as Error).message);throw e;}
 }
 useEffect(()=>{
  refresh();const ready=()=>window.postMessage({channel:IMPORT_CHANNEL,type:'PF_APP_READY'},location.origin);
  const listener=async(event:MessageEvent)=>{
   if(event.source!==window||event.origin!==location.origin||event.data?.channel!==IMPORT_CHANNEL)return;
   const m=event.data;
   if(m.type==='PF_EXTENSION_READY'){setConnected(true);if(!m.batch)ready();return;}
   if(m.type!=='PF_IMPORT_BATCH'||typeof m.nonce!=='string'||m.nonce.length>80)return;
   try{const result=await receive(m.batch);if(!result.repeated)onReceiveRef.current();window.postMessage({channel:IMPORT_CHANNEL,type:'PF_IMPORT_RESULT',nonce:m.nonce,id:m.batch.id,ok:true},location.origin);}
   catch(e){window.postMessage({channel:IMPORT_CHANNEL,type:'PF_IMPORT_RESULT',nonce:m.nonce,id:m.batch?.id,ok:false},location.origin);}
  };
  const sync=(e:StorageEvent)=>{if(e.key===IMPORT_KEY)refresh();};
  window.addEventListener('message',listener);window.addEventListener('storage',sync);ready();
  return()=>{window.removeEventListener('message',listener);window.removeEventListener('storage',sync);};
 },[]);
 return {items,error,notice,connected,receive,refresh,setError,setNotice};
}
export {ImportedProducts} from './ImportedProductsView';
