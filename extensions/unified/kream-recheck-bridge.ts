import {IMPORT_CHANNEL,SITE_ORIGIN} from '../../src/core/buyma-import';
declare const chrome:any;
window.addEventListener('message',event=>{
 const m=event.data;
 if(event.source!==window||event.origin!==SITE_ORIGIN||m?.channel!==IMPORT_CHANNEL||m.type!=='PF_KREAM_RECHECK'||typeof m.id!=='string'||m.id.length>80||!/^https:\/\/kream\.co\.kr\/products\/[1-9]\d{0,11}$/.test(m.url))return;
 const post=(type:string,result?:unknown)=>window.postMessage({channel:IMPORT_CHANNEL,type,id:m.id,url:m.url,result},SITE_ORIGIN);
 post('PF_KREAM_RECHECK_STARTED');
 void chrome.runtime.sendMessage({type:m.type,url:m.url}).then((result:unknown)=>post('PF_KREAM_RECHECK_RESULT',result)).catch(()=>post('PF_KREAM_RECHECK_RESULT',{ok:false,error:'통합 확장을 새로고침한 뒤 다시 시도하세요.'}));
});
