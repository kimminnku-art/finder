import {describe,it,expect} from 'vitest';
import {load} from 'cheerio/slim';
import {readFileSync} from 'node:fs';
import {importBatch,importProduct,receiveImport,readImports,buymaUrl,IMPORT_KEY,SITE_ORIGIN,SELLER_URL,type ImportedProduct} from '../src/core/buyma-import';
import {readCard,CARD_SELECTOR} from '../extensions/buyma-importer/src/cards';
import {createHandler,EXT_KEY,senderKind} from '../extensions/buyma-importer/src/background';
const now='2026-11-13T05:00:00.000Z';
const item=(id='133741481'):ImportedProduct=>({id,url:`https://www.buyma.com/item/${id}/`,name:'【Supreme x Umbro】Rhinestone Track Jacket Black - 26SS',brand:'Supreme',category:'メンズ/アウター・ジャケット',image:'https://cdn-images.buyma.com/imgdata/item/a.jpg',priceJpy:55800,seller:'BUYSEOUL',sourceUrl:SELLER_URL,capturedAt:now});
const batch=(items=[item()],id='batch-test-001')=>({version:1,id,createdAt:now,items});
function storage(){const m=new Map<string,unknown>();return {read:<T>(k:string,f:T):T=>(m.get(k)??f) as T,write:(k:string,v:unknown)=>{m.set(k,structuredClone(v));return true;},remove:(k:string)=>{m.delete(k);}};}
describe('BUYMA import data',()=>{
 it('canonicalizes item links and strips tracking',()=>expect(buymaUrl('/item/133741481/?cp=35')).toBe(item().url));
 it.each(['http://www.buyma.com/item/133741481/','https://buyma.com.evil.test/item/133741481/','https://user@www.buyma.com/item/133741481/','https://www.buyma.com/my/','javascript:alert(1)'])('rejects nonpublic or unsafe URL %s',url=>expect(()=>buymaUrl(url)).toThrow());
 it('accepts Unicode titles without changing brand or reference price',()=>expect(importBatch(batch()).items[0]).toEqual(item()));
 it('drops non BUYMA image URLs',()=>expect(importProduct({...item(),image:'https://evil.test/pixel'}).image).toBe(''));
 it.each([0,-1,NaN,100_000_001,'55800'])('rejects invalid price %s',priceJpy=>expect(()=>importProduct({...item(),priceJpy})).toThrow());
 it('allows missing price, rejects missing name and mismatched id',()=>{expect(importProduct({...item(),priceJpy:null}).priceJpy).toBeNull();expect(()=>importProduct({...item(),name:''})).toThrow();expect(()=>importProduct({...item(),id:'33333333'})).toThrow();});
 it('rejects duplicates and oversized batches',()=>{expect(()=>importBatch(batch([item(),item()]))).toThrow();expect(()=>importBatch(batch(Array.from({length:51},(_,i)=>item(String(100000+i)))))).toThrow();});
 it('deduplicates repeated transfer and updates existing product once',()=>{const s=storage();expect(receiveImport(s,batch()).added).toBe(1);expect(receiveImport(s,batch()).repeated).toBe(true);expect(receiveImport(s,batch([{...item(),priceJpy:60000}],'batch-test-002')).updated).toBe(1);expect(readImports(s).items).toHaveLength(1);expect(readImports(s).items[0].priceJpy).toBe(60000);});
 it('does not overwrite newer reference data with old imports',()=>{const s=storage();receiveImport(s,batch([{...item(),capturedAt:'2026-11-14T00:00:00Z',priceJpy:70000}]));receiveImport(s,batch([item()],'batch-test-002'));expect(readImports(s).items[0].priceJpy).toBe(70000);});
 it('does not acknowledge persistence failure',()=>{const s=storage();s.write=()=>false;expect(()=>receiveImport(s,batch())).toThrow(/저장/);});
 it('does not replace corrupt storage',()=>{const s=storage();s.write(IMPORT_KEY,{version:1,items:'broken'});expect(()=>receiveImport(s,batch())).toThrow();expect(s.read<any>(IMPORT_KEY,null).items).toBe('broken');});
 it('preserves unrelated workspace data',()=>{const s=storage();s.write('pf.workspace.v1',{price:45000});receiveImport(s,batch());expect(s.read('pf.workspace.v1',null)).toEqual({price:45000});});
 it('enforces capacity without dropping older items',()=>{const s=storage();s.write(IMPORT_KEY,{version:1,items:Array.from({length:500},(_,i)=>item(String(100000+i))),receipts:[]});expect(()=>receiveImport(s,batch())).toThrow(/500/);expect(readImports(s).items).toHaveLength(500);});
});
describe('KREAM 공개 상품 가져오기',()=>{
 const kream={...item('12831'),id:'12831',source:'kream' as const,url:'https://kream.co.kr/products/12831?base_product_id=36',name:'나이키 에어포스 1 로우 화이트',
  sourceUrl:'https://kream.co.kr/search?keyword=nike',image:'https://kream-phinf.pstatic.net/public/product.png',seller:'',priceJpy:null,priceKrw:94000};
 it('같은 숫자 ID의 BUYMA 상품과 KREAM 상품을 따로 저장하고 재전송을 중복 처리하지 않는다',()=>{
  const s=storage(),received=receiveImport(s,batch([item('12831'),kream]));
  expect(received.added).toBe(2);expect(readImports(s).items.map(p=>p.id)).toEqual(['12831','kream:12831']);
  expect(received.store.items[1]).toMatchObject({source:'kream',priceJpy:null,priceKrw:94000,image:kream.image,url:'https://kream.co.kr/products/12831',sourceUrl:'https://kream.co.kr/search'});
  expect(receiveImport(s,batch([item('12831'),kream])).repeated).toBe(true);
  receiveImport(s,batch([{...kream,id:'kream:12831',sourceUrl:'https://kream.co.kr/products/12831',priceKrw:92000}],'batch-test-002'));
  expect(readImports(s).items.map(p=>[p.priceJpy,p.priceKrw])).toEqual([[55800,undefined],[null,92000]]);
 });
 it('다른 상품·호스트·비공개 경로·서로 다른 통화는 거부한다',()=>{
  for(const delta of [{id:'36'},{id:'0',url:'https://kream.co.kr/products/0'},{sourceUrl:'https://kream.co.kr/products/36'},{sourceUrl:'https://kream.co.kr/my'},{sourceUrl:'https://kream.co.kr@invalid.example/search'},{url:item().url},{source:'other'},{priceJpy:5000},{priceKrw:-10},{sheet:{}}]){
   expect(()=>importProduct({...kream,...delta})).toThrow();
  }
  expect(importProduct({...kream,image:'https://cdn-images.buyma.com/photo.jpg',priceKrw:null})).toMatchObject({image:'',priceKrw:null});
 });
 it('브랜드 목록·짧은 상품번호와 해당 색상 상세 주소를 지원한다',()=>{
  for(const sourceUrl of ['https://kream.co.kr/brands/Nike','https://kream.co.kr/products/36?base_product_id=12831']){
   expect(importProduct({...kream,id:'36',url:'https://kream.co.kr/products/36?base_product_id=12831',sourceUrl})).toMatchObject({id:'kream:36',url:'https://kream.co.kr/products/36'});
  }
 });
});
describe('actual seller list DOM fixture',()=>{
 const $=load(readFileSync(new URL('./fixtures/buyma-seller-cards.html',import.meta.url),'utf8'));
 function element(node:any):Element{const el=$(node);return {getAttribute:(name:string)=>el.attr(name)??null,get textContent(){return el.text();},querySelector:(s:string)=>{const found=el.find(s).first();return found.length?element(found[0]):null;}} as unknown as Element;}
 it('reads all five visible product cards with exact prices',()=>{const results=$(CARD_SELECTOR).toArray().map(n=>readCard(element(n),SELLER_URL,now));expect(results).toHaveLength(5);expect(results.every(Boolean)).toBe(true);expect(results.map(p=>p!.priceJpy)).toEqual([55800,209800,51800,117800,54800]);expect(results[0]?.name).toBe(item().name);expect(results[0]?.seller).toBe('BUYSEOUL');expect(results[0]?.image).toContain('800853298/210.jpg');});
 it('does not mistake a crossed-out price for current price',()=>{const el=load('<li><div class="product_name"><a href="/item/133741481/">商品</a></div><div class="product_price"><del>¥90,000</del><span class="Price_Txt">¥55,800</span></div></li>');function e(n:any):Element{const x=el(n);return {getAttribute:(s:string)=>x.attr(s)??null,get textContent(){return x.text();},querySelector:(s:string)=>{const f=x.find(s).first();return f.length?e(f[0]):null;}} as unknown as Element;}expect(readCard(e(el('li')[0]),SELLER_URL,now)?.priceJpy).toBe(55800);});
});
describe('extension transfer lifecycle',()=>{
 const buyma={id:'extension-id',frameId:0,url:SELLER_URL,tab:{id:1}},site={id:'extension-id',frameId:0,url:SITE_ORIGIN+'/',tab:{id:10}};
 function setup(currentKreamUrl=()=>'https://kream.co.kr/?tab=home_ranking_v2'){let data:any={};let tab=9;const api={runtime:{id:'extension-id'},storage:{local:{get:async()=>structuredClone(data),set:async(v:any)=>{data=structuredClone({...data,...v});}}},tabs:{get:async(id:number)=>({id,url:currentKreamUrl()}),create:async()=>({id:++tab}),update:async(id:number)=>({id})}};return {handle:createHandler(api),api,state:()=>data[EXT_KEY]};}
 it('유사상품으로 이동한 탭의 새 색상만 담고 이미 담은 두 상품을 유지한다',async()=>{
  const detail=(id:string)=>{
   const url='https://kream.co.kr/products/'+id;
   return {...item(),id,source:'kream',url,sourceUrl:url,name:'색상 '+id,priceJpy:null,priceKrw:101000};
  };
  const first=detail('12001'),second=detail('12002'),similar=detail('12003');
  let currentUrl=first.url;
  const {handle,state}=setup(()=>currentUrl);
  const sender={...buyma,url:first.url,tab:{id:1,url:first.url}};
  const select=(product:ReturnType<typeof detail>)=>handle({type:'PF_SELECT',checked:true,items:[product]},sender);
  await select(first);
  currentUrl=second.url;
  await select(second);
  currentUrl=similar.url+'?base_product_id=12001';
  await expect(select(first)).rejects.toThrow();
  await select(similar);
  expect(state().selected.map((p:ImportedProduct)=>p.id)).toEqual(['kream:12001','kream:12002','kream:12003']);
  currentUrl='https://kream.co.kr/my';
  await expect(select(similar)).rejects.toThrow();
 });
 it('랭킹에서 선택한 첫 5개 상품과 랭킹 출처가 사이트 저장 후에도 유지된다',async()=>{
  const ranking='https://kream.co.kr/?tab=home_ranking_v2';
  const sender={...buyma,url:ranking+'&utm_source=fixture'};
  const items=Array.from({length:5},(_,i)=>{
   const id=String(12300+i);
   return {...item(),source:'kream' as const,id,url:'https://kream.co.kr/products/'+id,sourceUrl:sender.url,
    seller:'',name:'랭킹 상품 '+(i+1),priceJpy:null,priceKrw:90000+i*1000};
  });
  const {handle}=setup();
  await handle({type:'PF_SELECT',checked:true,items},sender);
  expect((await handle({type:'PF_SEND'},sender)).count).toBe(5);
  const {batch:pending}=await handle({type:'PF_PENDING'},site);
  const catalog=storage();
  expect(receiveImport(catalog,pending).added).toBe(5);
  expect(readImports(catalog).items).toMatchObject(items.map(product=>({
   id:'kream:'+product.id,url:product.url,sourceUrl:ranking,priceKrw:product.priceKrw,priceJpy:null,name:product.name
  })));
  expect(await handle({type:'PF_ACK',id:pending?.id},site)).toEqual({saved:true});
 });
 it.each(['style','profile','home_ranking_v2_extra'])('지원하지 않는 홈 탭 %s에서는 선택과 출처 저장을 허용하지 않는다',tab=>{
  const url='https://kream.co.kr/?tab='+tab;
  expect(senderKind({...buyma,url},buyma.id)).toBe('');
  expect(()=>importProduct({...item(),source:'kream',id:'36',url:'https://kream.co.kr/products/36',sourceUrl:url,priceJpy:null,priceKrw:null})).toThrow();
 });
 it('persists selection, queues transfer, binds receiver, and clears only after ack',async()=>{const s=setup();await s.handle({type:'PF_SELECT',checked:true,items:[item()]},buyma);await s.handle({type:'PF_SEND'},buyma);expect(s.state().selected).toHaveLength(1);const p=await s.handle({type:'PF_PENDING'},site);expect(p.batch?.items).toHaveLength(1);expect((await s.handle({type:'PF_PENDING'},{...site,tab:{id:11}})).batch).toBeNull();await expect(s.handle({type:'PF_ACK',id:'wrong'},site)).rejects.toThrow();await s.handle({type:'PF_ACK',id:p.batch?.id},site);expect(s.state().selected).toHaveLength(0);expect(s.state().pending).toBeUndefined();});
 it('can retry the same batch after a worker restart / login',async()=>{const s=setup();await s.handle({type:'PF_SELECT',checked:true,items:[item()]},buyma);await s.handle({type:'PF_SEND'},buyma);const id=s.state().pending.batch.id;const resumed=createHandler(s.api);await resumed({type:'PF_RETRY'},buyma);expect(s.state().pending.batch.id).toBe(id);expect(s.state().selected).toHaveLength(1);});
 it('saves pending batch even when opening a tab fails',async()=>{const s=setup();s.api.tabs.create=async()=>{throw new Error('tab failure');};await s.handle({type:'PF_SELECT',checked:true,items:[item()]},buyma);await expect(s.handle({type:'PF_SEND'},buyma)).rejects.toThrow();expect(s.state().pending.batch.items).toHaveLength(1);});
 it('serializes simultaneous selection updates',async()=>{const s=setup();await Promise.all([s.handle({type:'PF_SELECT',checked:true,items:[item('111111')]},buyma),s.handle({type:'PF_SELECT',checked:true,items:[item('222222')]},buyma)]);expect(s.state().selected).toHaveLength(2);});
 it('rejects wrong origin, frame, extension and site selection requests',async()=>{for(const bad of [{...buyma,url:'https://evil.test/'},{...buyma,frameId:1},{...buyma,id:'different'}])expect(senderKind(bad,'extension-id')).toBe('');const s=setup();await expect(s.handle({type:'PF_SELECT',checked:true,items:[item()]},site)).rejects.toThrow();});
 it('does not replace an unacknowledged batch',async()=>{const s=setup();await s.handle({type:'PF_SELECT',checked:true,items:[item()]},buyma);await s.handle({type:'PF_SEND'},buyma);await expect(s.handle({type:'PF_SEND'},buyma)).rejects.toThrow(/대기/);});
 it('restricts selection to fifty and deselects precisely',async()=>{const s=setup();await s.handle({type:'PF_SELECT',checked:true,items:Array.from({length:50},(_,i)=>item(String(100000+i)))},buyma);await expect(s.handle({type:'PF_SELECT',checked:true,items:[item()]},buyma)).rejects.toThrow(/50/);await s.handle({type:'PF_SELECT',checked:false,items:[item('100001')]},buyma);expect(s.state().selected).toHaveLength(49);});
});
