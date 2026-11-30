import {toolbarMarkup} from './toolbar';
import {CARD_SELECTOR,readCard} from './cards';
import {KREAM_CARDS,kreamPage,resolveKreamDetail,readKreamCard,readKreamDetail} from './kream-cards';
import type {ImportedProduct} from '../../../src/core/buyma-import';
declare const chrome:any;
let selected=new Set<string>(),pending=0,locked=false;
const isKream=location.origin==='https://kream.co.kr';
const controls=new Map<Element,{input:HTMLInputElement;host:HTMLElement;product:ImportedProduct}>();
let currentProduct:ImportedProduct|null=null;
let pageProducts:ImportedProduct[]=[];
let lastPath=location.pathname,clientNavigated=false;
let previousDetail:ImportedProduct|null=null;
let pendingDetail:AbortController|null=null;
function trackProductRoute(){
 if(lastPath===location.pathname)return;
 previousDetail=currentProduct;
 lastPath=location.pathname;clientNavigated=true;
 pendingDetail?.abort();
}
const root=document.createElement('div');root.id='pf-buyma-import-toolbar';
const shadow=root.attachShadow({mode:'open'});
shadow.innerHTML=toolbarMarkup;
const el=(id:string)=>shadow.getElementById(id)!;
let noticeTimer:ReturnType<typeof setTimeout>|undefined;
function setPanel(open:boolean) {
 el('panel').hidden=!open;
 el('more').setAttribute('aria-expanded',String(open));
 if(open)el('notice').hidden=true;
}
function status(message:string,announce=true) {
 el('status').textContent=message;
 clearTimeout(noticeTimer);
 const notice=el('notice');
 notice.hidden=!announce||!el('panel').hidden;
 notice.textContent=message;
 if(!notice.hidden)noticeTimer=setTimeout(()=>{notice.hidden=true;},5000);
}
el('more').addEventListener('click',()=>setPanel(el('panel').hidden));
document.addEventListener('pointerdown',event=>{if(!el('panel').hidden&&!event.composedPath().includes(root))setPanel(false);},true);
shadow.addEventListener('keydown',event=>{
 if(event instanceof KeyboardEvent&&event.key==='Escape'&&!el('panel').hidden){setPanel(false);el('more').focus();}
});
function render(){
 const detail=isKream&&kreamPage(location.href)==='detail';
 const detailSelected=detail&&selected.has('kream:'+location.pathname.split('/')[2]);
 el('count').textContent=`선택 ${selected.size}개 / 이 페이지 ${pageProducts.length}개`;
 el('five').textContent=detail?(detailSelected?'✓ 이 상품 담김':'이 상품 담기'):'첫 5개 담기';
 if(detail)el('five').setAttribute('aria-pressed',String(detailSelected));else el('five').removeAttribute('aria-pressed');
 el('send').textContent=selected.size+'개 가져오기';
 el('send').hidden=!!pending;
 for(const {input,product} of controls.values()){input.checked=selected.has(product.id);input.disabled=locked;}
 (el('send') as HTMLButtonElement).disabled=locked||!selected.size||!!pending;
 (el('retry') as HTMLButtonElement).disabled=locked;el('retry').hidden=!pending;
 (el('five') as HTMLButtonElement).disabled=locked||(!detail&&!pageProducts.length);(el('clear') as HTMLButtonElement).disabled=locked||!selected.size;
}
async function request(message:unknown){const r=await chrome.runtime.sendMessage(message);if(!r?.ok)throw new Error(r?.error||'확장 프로그램을 다시 불러온 뒤 상품 페이지를 새로고침하세요.');return r;}
async function sync(announce=false){const s=await request({type:'PF_STATE'});selected=new Set(s.selected.map((p:ImportedProduct)=>p.id));pending=s.pendingCount;render();if(pending)status(`${pending}개 상품 전송 대기 중입니다. 사이트에서 로그인하면 저장됩니다. 창을 닫았다면 다시 보내기를 누르세요.`,announce);else if(s.receipt)status(`${s.receipt.count}개 상품 저장 완료 · 사이트의 ‘가져온 상품’ 탭에서 확인하세요.`,announce);}
async function action(fn:()=>Promise<unknown>,sending=false){if(locked)return;locked=true;render();status('처리 중…',sending);try{await fn();status(sending?'전송 상태를 확인합니다.':'선택 내용을 저장했습니다.',sending);await sync(sending);}catch(e){status((e as Error).message);}finally{locked=false;render();}}
function scan(){
 if(isKream)trackProductRoute();
 const page=isKream?kreamPage(location.href):'list';
 if(!page){root.remove();for(const row of controls.values())row.host.remove();controls.clear();currentProduct=null;pageProducts=[];return;}
 if(!root.isConnected){document.body.append(root);void sync().catch(e=>status(e.message));}
 currentProduct=page==='detail'?readKreamDetail(document,location.href):null;
 const products=new Map<string,ImportedProduct>(),seen=new Set<Element>();
 if(currentProduct)products.set(currentProduct.id,currentProduct);
 const cards=page==='list'?document.querySelectorAll(isKream?KREAM_CARDS:CARD_SELECTOR):[];
 for(const card of cards){
  if(isKream&&card.closest('aside,footer,nav,[class*="recommend"],[class*="style_feed"]'))continue;
  const product=isKream?readKreamCard(card,location.href):readCard(card,location.href);
  if(!product||products.has(product.id))continue;
  products.set(product.id,product);seen.add(card);
  const existing=controls.get(card);
  if(existing&&existing.host.isConnected){existing.product=product;existing.input.setAttribute('aria-label',product.name+' 가져오기');continue;}
  const host=document.createElement('div');host.className='pf-buyma-checkbox';
  const sh=host.attachShadow({mode:'open'});
  sh.innerHTML='<style>:host{display:block;margin-bottom:8px}label{display:flex;align-items:center;gap:7px;padding:8px 10px;border-radius:7px;border:1px solid #bdd3eb;background:#eef5fe;color:#214e7d;font:600 12px Arial,sans-serif;cursor:pointer}input{width:18px;height:18px;accent-color:#2665ac;margin:0}</style><label><input type="checkbox">Product Finder에 담기</label>';
  const input=sh.querySelector('input')!;input.setAttribute('aria-label',product.name+' 가져오기');
  const select=()=>{
   const live=isKream?readKreamCard(card,location.href):readCard(card,location.href);
   if(live)void action(()=>request({type:'PF_SELECT',checked:!selected.has(live.id),items:[live]}));
  };
  if(isKream){
   // Modern KREAM grid cards are themselves links. Cancel the enclosing
   // link activation and toggle through our selection store exactly once.
   host.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();select();});
  }else{
   host.addEventListener('click',e=>e.stopPropagation());
   input.addEventListener('change',select);
  }
  card.prepend(host);controls.set(card,{input,host,product});
 }
 for(const [card,row] of controls)if(!seen.has(card)){row.host.remove();controls.delete(card);}
 pageProducts=[...products.values()];render();
}
el('five').addEventListener('click',()=>{
 scan();
 if(isKream&&kreamPage(location.href)==='detail'){
  const href=location.href,path=location.pathname;
  void action(async()=>{
   let product=currentProduct;
   if(clientNavigated||!product){
    status('현재 상품 정보를 확인하고 있습니다.');
    const controller=new AbortController();
    pendingDetail=controller;
    const timer=setTimeout(()=>controller.abort(),8000);
    try{
     product=await resolveKreamDetail(document,href,previousDetail,controller.signal);
     if(controller.signal.aborted||path!==location.pathname)throw new Error('상품 화면이 변경되었습니다.');
    }
    catch{
     if(path!==location.pathname)throw new Error('다른 상품으로 이동해 담기를 취소했습니다.');
     throw new Error('상품 정보를 확인하지 못했습니다. 잠시 후 ‘이 상품 담기’를 다시 눌러주세요.');
    }finally{clearTimeout(timer);controller.abort();pendingDetail=null;}
   }
   await request({type:'PF_SELECT',checked:!selected.has(product.id),items:[product]});
  });
  return;
 }
 if(!pageProducts.length)return;
 void action(()=>request({type:'PF_SELECT',checked:true,items:pageProducts.slice(0,5)}));
});
el('clear').addEventListener('click',()=>void action(()=>request({type:'PF_CLEAR'})));
el('send').addEventListener('click',()=>void action(()=>request({type:'PF_SEND'}),true));
el('retry').addEventListener('click',()=>void action(()=>request({type:'PF_RETRY'}),true));
chrome.storage.onChanged.addListener(()=>void sync(!!pending).catch(e=>status(e.message)));
scan();
let scanTimer:ReturnType<typeof setTimeout>|undefined;
function scheduleScan(){if(scanTimer)return;scanTimer=setTimeout(()=>{scanTimer=undefined;scan();},200);}
new MutationObserver(scheduleScan).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['href','src','alt','content']});
window.addEventListener('popstate',scheduleScan);
if(isKream){
 const navigation=(window as Window&{navigation?:EventTarget}).navigation;
 navigation?.addEventListener('currententrychange',()=>{trackProductRoute();scheduleScan();});
}
