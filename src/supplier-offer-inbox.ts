import {useEffect,useState} from 'react';
import {IMPORT_CHANNEL,SITE_ORIGIN} from './core/buyma-import';
import type {BatchQueue} from './core/batch-listing';

export interface SupplierOffer {
 id:string;url:string;shopName:string;title:string;sku:string;color:string;size:string;
 priceKrw:number;shippingKrw:number;feeKrw:number;inStock:boolean;capturedAt:string;
}
const PREFIX='pf.supplier-offer.v1.';
const UPDATED='pf:supplier-offer-saved';
const ARRIVED='pf:supplier-offer-arrived';
let queueArrival:{queue:BatchQueue;offer:SupplierOffer}|undefined;

export function useSupplierQueueArrival(queue:BatchQueue,onArrival:(offer:SupplierOffer)=>void){
 useEffect(()=>{
  const deliver=()=>{
   if(queueArrival?.queue!==queue)return;
   const {offer}=queueArrival;
   queueArrival=undefined;
   onArrival(offer);
  };
  window.addEventListener(ARRIVED,deliver);
  deliver();
  return ()=>window.removeEventListener(ARRIVED,deliver);
 },[queue,onArrival]);
}
export function isSupplierOffer(raw:unknown):raw is SupplierOffer {
 if(!raw||typeof raw!=='object')return false;
 const o=raw as Record<string,unknown>;
 for(const [key,max] of Object.entries({id:36,url:2048,shopName:200,title:600,sku:150,color:150,size:80,capturedAt:40})){
  const s=o[key];if(typeof s!=='string'||!s.trim()||s.length>max||/[\u0000-\u001f\u007f]/.test(s))return false;
 }
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(o.id)))return false;
 try{const u=new URL(String(o.url));if(u.protocol!=='https:'||u.username||u.password)return false;}catch{return false;}
 return typeof o.inStock==='boolean'&&Number.isFinite(Date.parse(String(o.capturedAt)))&&
  [o.priceKrw,o.shippingKrw,o.feeKrw].every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=100_000_000)&&Number(o.priceKrw)>0;
}
export function storeSupplierOffer(storage:Storage,offer:unknown){
 if(!isSupplierOffer(offer))throw Error('구매처 상품 정보·사이즈·금액을 확인하세요.');
 const key=PREFIX+offer.id, value=JSON.stringify(offer),current=storage.getItem(key);
 if(current!==null){if(current!==value)throw Error('가격 담기 번호가 중복되었습니다.');return;}
 storage.setItem(key,value);
}
export function useSupplierOfferReceiver(){
 useEffect(()=>{
  let lastDelivery='';
  function receive(e:MessageEvent){
   const m=e.data;
   if(location.origin!==SITE_ORIGIN||e.source!==window||e.origin!==location.origin||m?.channel!==IMPORT_CHANNEL||m.type!=='PF_SUPPLIER_OFFER'||typeof m.nonce!=='string'||!m.nonce||m.nonce.length>80)return;
   let ok=false;
   try{
    storeSupplierOffer(localStorage,m.offer);
    ok=true;
    if(lastDelivery!==m.offer.id){
     lastDelivery=m.offer.id;
     window.dispatchEvent(new Event(UPDATED));
     if(m.destination==='listing'||m.destination==='unpriced'){
      queueArrival={queue:m.destination,offer:m.offer};
      window.dispatchEvent(new Event(ARRIVED));
     }
    }
   }catch{/* Failed persistence must leave the extension's pending offer intact. */}
   window.postMessage({channel:IMPORT_CHANNEL,type:'PF_SUPPLIER_OFFER_RESULT',id:m.offer?.id,nonce:m.nonce,ok},location.origin);
  }
  window.addEventListener('message',receive);
  return ()=>window.removeEventListener('message',receive);
 },[]);
}
export function readSupplierOffers(){
 const result:SupplierOffer[]=[];
 for(let i=0;i<localStorage.length;i++){
  const key=localStorage.key(i);if(!key?.startsWith(PREFIX))continue;
  try{const o:unknown=JSON.parse(localStorage.getItem(key)||'null');if(isSupplierOffer(o)&&key===PREFIX+o.id)result.push(o);}catch{/* Ignore isolated unreadable records. */}
 }
 return result.sort((a,b)=>Date.parse(b.capturedAt)-Date.parse(a.capturedAt));
}
export function useSupplierOffers(){
 const [offers,setOffers]=useState(readSupplierOffers);
 useEffect(()=>{
  const refresh=()=>setOffers(readSupplierOffers());
  const synced=(e:StorageEvent)=>{if(e.key===null||e.key.startsWith(PREFIX))refresh();};
  window.addEventListener(UPDATED,refresh);window.addEventListener('storage',synced);refresh();
  return ()=>{window.removeEventListener(UPDATED,refresh);window.removeEventListener('storage',synced);};
 },[]);
 return offers;
}
