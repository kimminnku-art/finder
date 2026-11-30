import '../../unified/kream-recheck-bridge';
import {IMPORT_CHANNEL,SITE_ORIGIN} from '../../../src/core/buyma-import';
declare const chrome:any;
const nonce=crypto.randomUUID();let current='',busy=false,ready=false,stopped=false;
let currentOffer='', offerBusy=false, failedOffer='', offerAttempt='';
async function deliverOffer(){
 if(!ready||offerBusy)return;
 offerBusy=true;
 try{
  const r=await chrome.runtime.sendMessage({type:'PF_SHOP_PENDING'});
  if(r?.ok && r.offer && r.offer.id+':'+r.attempt!==failedOffer){
   currentOffer=r.offer.id;
   offerAttempt=currentOffer+':'+r.attempt;
   window.postMessage({channel:IMPORT_CHANNEL,type:'PF_SUPPLIER_OFFER',nonce,offer:r.offer,destination:r.destination},SITE_ORIGIN);
  }
 }catch{}finally{offerBusy=false;}
}
async function deliver(){if(busy||!ready||stopped)return;busy=true;try{const r=await chrome.runtime.sendMessage({type:'PF_PENDING'});if(r?.ok&&r.batch){current=r.batch.id;window.postMessage({channel:IMPORT_CHANNEL,type:'PF_IMPORT_BATCH',nonce,batch:r.batch},SITE_ORIGIN);}}catch{}finally{busy=false;}}
window.addEventListener('message',event=>{
 if(event.source!==window||event.origin!==SITE_ORIGIN||event.data?.channel!==IMPORT_CHANNEL)return;
 const m=event.data;
 if(m.type==='PF_SUPPLIER_OFFER_RESULT' && currentOffer && m.nonce===nonce && m.id===currentOffer){
  if(m.ok===true)void chrome.runtime.sendMessage({type:'PF_SHOP_ACK',id:currentOffer}).then((r:any)=>{if(r?.ok)currentOffer='';}).catch(()=>{});
  else if(m.ok===false)failedOffer=offerAttempt;
 }
 if(m.type==='PF_APP_READY'){const first=!ready;ready=true;stopped=false;if(first)window.postMessage({channel:IMPORT_CHANNEL,type:'PF_EXTENSION_READY'},SITE_ORIGIN);void deliver();}
 if(m.type==='PF_IMPORT_RESULT'&&m.nonce===nonce&&m.id===current){
  if(m.ok)void chrome.runtime.sendMessage({type:'PF_ACK',id:current}).then((r:any)=>{if(r?.ok){current='';stopped=true;}}).catch(()=>{});
  else stopped=true; // Keep the pending batch; user can fix storage and retry explicitly.
 }
});
window.postMessage({channel:IMPORT_CHANNEL,type:'PF_EXTENSION_READY'},SITE_ORIGIN);
setInterval(()=>{void deliver();void deliverOffer();},2000);
