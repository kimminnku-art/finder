import {describe,expect,it,vi} from 'vitest';
import {handleShopMessage} from '../extensions/unified/supplier-worker';
import {makeOffer,readShopProduct,isShopUrl} from '../extensions/unified/supplier-capture';
import {SITE_ORIGIN} from '../src/core/buyma-import';

const url='https://retailer.example/product/123?variant=2';
const draft={url,shopName:'편집숍',title:'화이트 스니커즈',sku:'SKU-001',color:'화이트',size:'270',priceKrw:96000,shippingKrw:3000,feeKrw:0,inStock:true};

describe('explicit shop capture',()=>{
 it('requires an exact current URL, all option fields, integer KRW components and a stock decision',()=>{
  for(const wrong of [{size:''},{stock:true,inStock:null},{feeKrw:undefined},{priceKrw:0},{shippingKrw:-1},{priceKrw:1.2}]){
   expect(()=>makeOffer({...draft,...wrong},url)).toThrow();
  }
  expect(()=>makeOffer(draft,url+'x')).toThrow();
  expect(isShopUrl('https://kream.co.kr/products/123')).toBe(false);
  expect(isShopUrl('javascript:alert(1)')).toBe(false);
  expect(makeOffer(draft,url)).toMatchObject(draft);
 });
 it('reads a single structured KRW product without assuming shipping, selected stock, or fees',()=>{
  const json={'@type':'Product',name:'White shoes',sku:'ABC',size:'270',color:'White',offers:{'@type':'Offer',price:'96000',priceCurrency:'KRW',availability:'https://schema.org/InStock'}};
  vi.stubGlobal('document',{querySelectorAll:()=>[{textContent:JSON.stringify(json)}],querySelector:()=>null,title:'Shoes'});
  vi.stubGlobal('location',new URL(url));
  try{
   expect(readShopProduct()).toMatchObject({sku:'ABC',color:'White',size:'270',priceKrw:'96000',stock:''});
   json.offers.priceCurrency='JPY';
   expect(readShopProduct().priceKrw).toBe('');
  }finally{vi.unstubAllGlobals();}
 });
 it('binds the pending offer to the registration tab, retains failures and reuses the id on retry',async()=>{
  const registration=SITE_ORIGIN+'/#registration';
  let state:Record<string,any>={};
  const api={storage:{local:{get:async()=>structuredClone(state),set:async(update:object)=>{Object.assign(state,structuredClone(update));}}},
    tabs:{get:async()=>({url}),query:async()=>[{id:5,url:registration}],update:vi.fn().mockRejectedValueOnce(new Error('tab closed')).mockResolvedValue({id:5})}};
  const popup={},site={tab:{id:5}},wrongTab={tab:{id:6}};
  const incoming={type:'PF_SHOP_QUEUE',tabId:9,offer:draft};
  await expect(handleShopMessage(api,incoming,popup,'site')).rejects.toThrow();
  await expect(handleShopMessage(api,incoming,popup,'popup')).rejects.toThrow('tab closed');
  const queued=Object.values(state)[0].offer;
  await expect(handleShopMessage(api,incoming,popup,'popup')).rejects.toThrow('대기');
  await handleShopMessage(api,{type:'PF_SHOP_RETRY'},popup,'popup');
  expect(api.tabs.update).toHaveBeenCalledWith(5,{active:true});
  expect(await handleShopMessage(api,{type:'PF_SHOP_PENDING'},wrongTab,'site')).toMatchObject({offer:null});
  expect(await handleShopMessage(api,{type:'PF_SHOP_PENDING'},site,'site')).toMatchObject({offer:{id:queued.id,size:'270'}});
  await expect(handleShopMessage(api,{type:'PF_SHOP_ACK',id:queued.id},wrongTab,'site')).rejects.toThrow();
  await expect(handleShopMessage(api,{type:'PF_SHOP_ACK',id:'wrong'},site,'site')).rejects.toThrow();
  expect(await handleShopMessage(api,{type:'PF_SHOP_ACK',id:queued.id},site,'site')).toEqual({saved:true});
  expect(await handleShopMessage(api,{type:'PF_SHOP_STATE'},popup,'popup')).toEqual({pending:false});
 });
 it.each([['listing','#batch-listing'],['unpriced','#batch-unpriced']])('returns to the chosen %s queue across retries',async(destination,hash)=>{
  const state:Record<string,unknown>={};
  const api={storage:{local:{get:async()=>structuredClone(state),set:async(update:object)=>{Object.assign(state,structuredClone(update));}}},
   tabs:{get:async()=>({url}),query:async()=>[{id:8,url:SITE_ORIGIN+'/#registration'}],create:vi.fn().mockResolvedValue({id:17})}};
  const incoming={type:'PF_SHOP_QUEUE',tabId:9,destination,offer:draft};
  await expect(handleShopMessage(api,{...incoming,destination:'https://other.example'},{},'popup')).rejects.toThrow();
  await handleShopMessage(api,incoming,{},'popup');
  expect(api.tabs.create).toHaveBeenCalledWith({url:SITE_ORIGIN+'/'+hash,active:true});
  await handleShopMessage(api,{type:'PF_SHOP_RETRY'}, {},'popup');
  expect(await handleShopMessage(api,{type:'PF_SHOP_PENDING'},{tab:{id:17}},'site')).toMatchObject({destination,attempt:2,offer:{size:'270'}});
  expect(await handleShopMessage(api,{type:'PF_SHOP_PENDING'},{tab:{id:8}},'site')).toEqual({offer:null});
 });
});
