import {isShopUrl,readShopProduct} from './supplier-capture';
declare const chrome:any;

const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const form=el<HTMLFormElement>('shop-form'), status=el('shop-status');
const capture=el<HTMLButtonElement>('shop-capture'), retry=el<HTMLButtonElement>('shop-retry');
const fields=['shopName','title','sku','color','size','priceKrw','shippingKrw','feeKrw','stock'] as const;
const input=(name:typeof fields[number])=>el<HTMLInputElement>('shop-'+name);
const destination=el<HTMLSelectElement>('shop-destination');
const submit=el<HTMLButtonElement>('shop-submit');
destination.addEventListener('change',()=>{
  submit.textContent=destination.value==='registration'?'등록 준비에서 비교':destination.selectedOptions[0].text+' 후보에 담고 비교';
});
let tabId:number|undefined, sourceUrl='';

async function message(payload:Record<string,unknown>){
  const reply=await chrome.runtime.sendMessage(payload);
  if(!reply?.ok)throw new Error(reply?.error||'확장을 새로고침한 뒤 다시 시도하세요.');
  return reply;
}
async function pendingState(){
  try{const r=await message({type:'PF_SHOP_STATE'});retry.hidden=!r.pending;capture.disabled=r.pending;}
  catch(e){status.textContent=(e as Error).message;}
}
function total(){
  const values=(['priceKrw','shippingKrw','feeKrw'] as const).map(name=>input(name).value);
  const amounts=values.map(Number);
  const valid=values.every(value=>value!=='')&&amounts.every(v=>Number.isSafeInteger(v)&&v>=0)&&amounts[0]>0;
  el('shop-total').textContent=valid?(amounts.reduce((a,b)=>a+b,0)).toLocaleString('ko-KR')+'원':'금액 확인 필요';
}
capture.addEventListener('click',async()=>{
  form.hidden=true;
  capture.disabled=true;
  try{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(!tab?.id||!isShopUrl(tab.url))throw new Error('원화로 판매하는 편집숍의 상품 페이지에서 열어주세요.');
    const [injection]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:readShopProduct});
    const data=injection?.result;
    if(!data||data.url!==tab.url)throw new Error('페이지가 변경됐습니다. 상품 페이지에서 다시 담아주세요.');
    if(data.currency && data.currency!=='KRW')throw new Error('현재 원화(KRW) 상품가를 비교할 수 있습니다.');
    tabId=tab.id;sourceUrl=data.url;
    for(const name of fields)input(name).value=String(data[name]??'');
    el('shop-url').textContent=sourceUrl;
    total();form.hidden=false;status.textContent='선택한 옵션의 실제 결제 금액과 재고를 확인하세요.';
    input('sku').focus();
  }catch(e){status.textContent=(e as Error).message;}
  finally{capture.disabled=false;}
});
form.addEventListener('input',total);
form.addEventListener('submit',async(event)=>{
  event.preventDefault();
  if(!form.reportValidity()||!tabId)return;
  submit.disabled=true;
  try{
    const offer={url:sourceUrl,shopName:input('shopName').value,title:input('title').value,sku:input('sku').value,
      color:input('color').value,size:input('size').value,priceKrw:Number(input('priceKrw').value),
      shippingKrw:Number(input('shippingKrw').value),feeKrw:Number(input('feeKrw').value),inStock:input('stock').value==='yes'};
    await message({type:'PF_SHOP_QUEUE',tabId,offer,destination:destination.value});
    form.hidden=true;status.textContent=destination.selectedOptions[0].text+'에서 후보를 비교하고 적용할 사이즈를 선택하세요.';
  }catch(e){status.textContent=(e as Error).message;}
  finally{submit.disabled=false;await pendingState();}
});
retry.addEventListener('click',async()=>{
  retry.disabled=true;
  try{await message({type:'PF_SHOP_RETRY'});status.textContent='선택한 비교 화면에 가격을 다시 보냈습니다.';}
  catch(e){status.textContent=(e as Error).message;}
  finally{retry.disabled=false;await pendingState();}
});
void pendingState();
