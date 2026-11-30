import {SITE_ORIGIN,SELLER_URL} from '../../../src/core/buyma-import';
declare const chrome:any;
const info=document.getElementById('info')!;
async function request(type:string){const r=await chrome.runtime.sendMessage({type});if(!r?.ok)throw new Error(r?.error||'확장 프로그램을 다시 불러오세요.');return r;}
async function refresh(){try{const r=await request('PF_STATE');info.textContent=`선택 ${r.selected.length}개 · 전송 대기 ${r.pendingCount}개`+(r.receipt?` · 최근 ${r.receipt.count}개 저장 완료`:'');(document.getElementById('send') as HTMLButtonElement).disabled=!r.selected.length||!!r.pendingCount;(document.getElementById('retry') as HTMLButtonElement).disabled=!r.pendingCount;}catch(e){info.textContent=(e as Error).message;}}
for(const [id,type]of [['send','PF_SEND'],['retry','PF_RETRY']])document.getElementById(id)!.addEventListener('click',async()=>{try{await request(type);await refresh();}catch(e){info.textContent=(e as Error).message;}});
document.getElementById('site')!.addEventListener('click',()=>chrome.tabs.create({url:SITE_ORIGIN+'/#buyma-import'}));
document.getElementById('seller')!.addEventListener('click',()=>chrome.tabs.create({url:SELLER_URL}));
document.getElementById('export')!.addEventListener('click',async()=>{try{const r=await request('PF_STATE');if(!r.selected.length)throw new Error('먼저 BUYMA 또는 KREAM에서 상품을 선택하세요.');const blob=new Blob([JSON.stringify({version:1,id:crypto.randomUUID(),createdAt:new Date().toISOString(),items:r.selected},null,2)],{type:'application/json'});const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='product-finder-products.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);}catch(e){info.textContent=(e as Error).message;}});
void refresh();
