import {importProduct,importBatch,SITE_ORIGIN,MAX_TRANSFER,type ImportedProduct,type ImportBatch} from '../../../src/core/buyma-import';
import {kreamPage} from './kream-cards';
import {handleShopMessage,shopRequests} from '../../unified/supplier-worker';
declare const chrome:any;
export const EXT_KEY='pf.buyma.selection.v1';
interface State {selected:ImportedProduct[];pending?:{batch:ImportBatch;tabId?:number};receipt?:{count:number;at:string}}
interface Reply {count?:number;selected?:ImportedProduct[];pendingCount?:number;receipt?:State['receipt'];batch?:ImportBatch|null;saved?:boolean;pending?:boolean;queued?:boolean;offer?:unknown}
export function senderKind(sender:any,runtimeId:string){
 if(sender.id!==runtimeId)return '';
 if(sender.tab){if(sender.frameId!==0)return '';try{const u=new URL(sender.url);if(u.origin==='https://www.buyma.com'&&u.pathname.startsWith('/r/'))return 'buyma';if(kreamPage(u.href))return 'kream';if(u.origin===SITE_ORIGIN&&u.pathname==='/')return 'site';}catch{}return '';}
 return sender.url===`chrome-extension://${runtimeId}/popup.html`?'popup':'';
}
export function createHandler(api:any){
 let chain=Promise.resolve();
 const perform=async(message:any,sender:any):Promise<Reply>=>{
  const kind=senderKind(sender,api.runtime.id);if(!kind)throw new Error('허용되지 않은 요청입니다.');
  if(shopRequests.includes(message?.type))return handleShopMessage(api,message,sender,kind);
  const stored=await api.storage.local.get(EXT_KEY);
  const state:State=stored[EXT_KEY]||{selected:[]};
  const save=()=>api.storage.local.set({[EXT_KEY]:state});
  const open=async()=>{
   if(!state.pending)throw new Error('전송 대기 상품이 없습니다.');
   const url=SITE_ORIGIN+'/#buyma-import='+state.pending.batch.id;
   let tab;try{if(state.pending.tabId)tab=await api.tabs.update(state.pending.tabId,{url,active:true});}catch{}
   if(!tab)tab=await api.tabs.create({url,active:true});
   state.pending.tabId=tab.id;await save();return {count:state.pending.batch.items.length};
  };
  switch(message?.type){
   case 'PF_STATE': if(kind==='site')throw new Error('허용되지 않은 요청입니다.');return {selected:state.selected,pendingCount:state.pending?.batch.items.length||0,receipt:state.receipt};
   case 'PF_SELECT': {
    if(!['buyma','kream'].includes(kind)||!Array.isArray(message.items)||message.items.length>MAX_TRANSFER||typeof message.checked!=='boolean')throw new Error('잘못된 선택 요청입니다.');
    const incoming=message.items.map(importProduct) as ImportedProduct[],map=new Map(state.selected.map(p=>[p.id,p]));
    if(incoming.some(p=>(p.source==='kream')!==(kind==='kream')||p.sheet))throw new Error('선택한 상품의 출처가 일치하지 않습니다.');
    if(kind==='kream'){
     // A KREAM client-side navigation can keep the original sender document alive.
     // Validate the selection against Chrome's current top-level tab for that sender.
     const tab=await api.tabs.get(sender.tab.id);
     if(!tab?.url||!kreamPage(tab.url))throw new Error('KREAM 상품 목록이나 상세페이지에서 담아주세요.');
     const page=new URL(tab.url);
     if(incoming.some(p=>new URL(p.sourceUrl).pathname.replace(/\/$/,'')!==page.pathname.replace(/\/$/,'')||
      (kreamPage(page.href)==='detail'&&new URL(p.url).pathname!==page.pathname.replace(/\/$/,''))))throw new Error('현재 KREAM 페이지의 상품을 다시 선택하세요.');
    }
    for(const p of incoming)message.checked?map.set(p.id,p):map.delete(p.id);
    if(map.size>MAX_TRANSFER)throw new Error('한 번에 최대 50개까지 선택할 수 있습니다. 먼저 선택한 상품을 보내세요.');
    state.selected=[...map.values()];await save();return {selected:state.selected};
   }
   case 'PF_CLEAR': if(kind==='site')throw new Error('허용되지 않은 요청입니다.');state.selected=[];await save();return {selected:[]};
   case 'PF_SEND':
    if(kind==='site')throw new Error('허용되지 않은 요청입니다.');
    if(state.pending)throw new Error('전송 대기 상품이 있습니다. ‘대기 상품 다시 보내기’를 눌러 저장을 완료하세요.');
    state.pending={batch:importBatch({version:1,id:crypto.randomUUID(),createdAt:new Date().toISOString(),items:state.selected})};
    await save();return open();
   case 'PF_RETRY': if(kind==='site')throw new Error('허용되지 않은 요청입니다.');return open();
   case 'PF_PENDING':
    if(kind!=='site')throw new Error('허용되지 않은 요청입니다.');
    return {batch:state.pending&&state.pending.tabId===sender.tab.id?state.pending.batch:null};
   case 'PF_ACK': {
    if(kind!=='site'||!state.pending||state.pending.tabId!==sender.tab.id||state.pending.batch.id!==message.id)throw new Error('저장 확인이 일치하지 않습니다.');
    const ids=new Set(state.pending.batch.items.map(p=>p.id));state.selected=state.selected.filter(p=>!ids.has(p.id));
    state.receipt={count:ids.size,at:new Date().toISOString()};delete state.pending;await save();return {saved:true};
   }
   default:throw new Error('알 수 없는 요청입니다.');
  }
 };
 return (message:any,sender:any)=>{const result=chain.then(()=>perform(message,sender));chain=result.then(()=>{},()=>{});return result;};
}
if(typeof chrome!=='undefined'){
 const handle=createHandler(chrome);
 const requests=new Set(['PF_STATE','PF_SELECT','PF_CLEAR','PF_SEND','PF_RETRY','PF_PENDING','PF_ACK',...shopRequests]);
 chrome.runtime.onMessage.addListener((m:any,s:any,reply:any)=>{if(!requests.has(m?.type))return;handle(m,s).then(data=>reply({ok:true,...data}),error=>reply({ok:false,error:error.message}));return true;});
}
