import {SITE_ORIGIN} from '../../src/core/buyma-import';
declare const chrome:any;
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

// Serialized by chrome.scripting, so this function uses only its arguments and DOM.
export function readKreamOptionSheet(path:string,openSheet:boolean){
 if(location.origin!=='https://kream.co.kr'||location.pathname.replace(/\/$/,'')!==path)return {wrongPage:true};
 const cards=Array.from(document.querySelectorAll<HTMLElement>('.layer-detail-size-select-content .select_list .select_option_picker'));
 const rows=cards.filter(card=>card.getClientRects().length).flatMap(card=>{
  const parts=Array.from(card.querySelectorAll('p')).map(p=>(p.innerText||'').trim()).filter(Boolean);
  if(parts.length!==2)return [];
  const [size,label]=parts,price=label.replace(/원$/,'').trim();
  if(size.length>80)return [];
  if(/^구매\s*입찰$/.test(label))return [{size,amount:null as number|null}];
  if(!/^(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)$/.test(price))return [];
  const amount=Number(price.replace(/,/g,''));
  return amount<=100_000_000?[{size,amount}]:[];
 });
 if(rows.length)return {rows};
 if(openSheet){
  const buy=Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.innerText.trim()==='구매하기'&&!b.disabled&&b.getClientRects().length);
  if(buy){buy.click();return {opened:true};}
 }
 return {};
}
let running=false;
async function lookup(url:string){
 const tab=await chrome.tabs.create({url,active:false});
 try{
  const path=new URL(url).pathname;
  let opened=false;
  for(let attempt=0;attempt<35;attempt++){
   const state=await chrome.tabs.get(tab.id);
   if(state.url&&state.url!=='about:blank'&&state.url!==url&&!state.url.startsWith(url+'?'))
    throw Error('KREAM 로그인 또는 상품 접근 상태를 확인하세요.');
   if(state.status==='complete'){
    const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:readKreamOptionSheet,args:[path,!opened]});
    if(result?.result?.rows?.length)return {ok:true,rows:result.result.rows,at:new Date().toISOString(),url};
    if(result?.result?.wrongPage)throw Error('KREAM 상품 페이지를 확인할 수 없습니다.');
    opened ||= !!result?.result?.opened;
   }
   await wait(500);
  }
  throw Error('KREAM 구매 화면에서 사이즈별 가격을 확인하지 못했습니다. 로그인 상태를 확인하세요.');
 }finally{
  // This is a temporary tab created by this lookup, never a user's existing product tab.
  await chrome.tabs.remove(tab.id).catch(()=>{});
 }
}
chrome.runtime.onMessage.addListener((msg:any,sender:any,reply:(r:unknown)=>void)=>{
 if(msg?.type!=='PF_KREAM_RECHECK')return;
 if(sender.id!==chrome.runtime.id||sender.frameId!==0||!sender.tab?.id||!sender.url?.startsWith(SITE_ORIGIN+'/')||!/^https:\/\/kream\.co\.kr\/products\/[1-9]\d{0,11}$/.test(msg.url))return;
 if(running){reply({ok:false,error:'다른 상품의 KREAM 재확인이 진행 중입니다.'});return;}
 running=true;
 void lookup(msg.url).then(reply).catch(e=>reply({ok:false,error:e.message||'KREAM 재확인 실패'})).finally(()=>{running=false;});
 return true;
});
