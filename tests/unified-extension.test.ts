import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {createContext,runInContext,runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import {unzipSync,strFromU8} from 'fflate';

const base=new URL('../',import.meta.url);
const finder='https://product-finder.example.chatgpt.site';
const legacy='https://image-studio.example.chatgpt.site';
const seller='https://www.buyma.com/r/-B11979211O1/';
const extensionId='unified-extension-id';
const extKey='pf.buyma.selection.v1';
const product={id:'133741481',url:'https://www.buyma.com/item/133741481/',name:'상품',brand:'Supreme',category:'',image:'',priceJpy:55800,seller:'BUYSEOUL',sourceUrl:seller,capturedAt:'2026-11-14T00:00:00.000Z'};
let files:Record<string,Uint8Array>;
let temporaryRoot='',packageRoot='';
const text=(name:string)=>strFromU8(files[name]);
const flush=async()=>{for(let i=0;i<12;i++)await new Promise<void>(resolve=>setImmediate(resolve));};

beforeAll(async()=>{
 const buildModule=new URL('../scripts/build-extension.mjs',import.meta.url).href;
 temporaryRoot=await mkdtemp(join(tmpdir(),'pf-unified-extension-'));packageRoot=join(temporaryRoot,'site');
 files=(await (await import(/* @vite-ignore */ buildModule)).buildUnifiedExtension({destinationRoot:packageRoot})).files;
});

afterAll(async()=>{
 if(temporaryRoot&&resolve(temporaryRoot).startsWith(resolve(tmpdir())+sep)&&basename(temporaryRoot).startsWith('pf-unified-extension-'))await rm(temporaryRoot,{recursive:true,force:true});
});

describe('unified extension package',()=>{
 it('preserves existing host scopes and grants on-click page access',()=>{
  const manifest=JSON.parse(text('manifest.json'));
  const buyma=JSON.parse(readFileSync(new URL('extensions/buyma-importer/manifest.json',base),'utf8'));
  const kream=JSON.parse(readFileSync(new URL('extensions/kream-studio/manifest.json',base),'utf8'));
  expect(manifest.name).toBe('Product Finder · BUYMA·KREAM 통합');expect(manifest.version).toBe('2.3.0');
  expect(manifest.permissions).toEqual([...new Set([...buyma.permissions,...kream.permissions,'activeTab','scripting'])]);
  expect(manifest.host_permissions).toEqual(kream.host_permissions);
  const scopes=(m:any)=>m.content_scripts.map((s:any)=>({matches:s.matches,run_at:s.run_at,all_frames:s.all_frames??false}));
  const kreamProducts={matches:['https://kream.co.kr/','https://kream.co.kr/?*','https://kream.co.kr/search*','https://kream.co.kr/brand*','https://kream.co.kr/products/*'],run_at:'document_idle',all_frames:false};
  expect(scopes(manifest)).toEqual([scopes(buyma)[0],kreamProducts,scopes(buyma)[1],...scopes(kream)]);
  expect(manifest.action.default_popup).toBe('popup.html');
  for(const name of [manifest.background.service_worker,manifest.action.default_popup,...manifest.content_scripts.flatMap((s:any)=>s.js)])expect(files[name],name).toBeDefined();
  expect(text('background.js')).toContain("importScripts('buyma-background.js', 'kream-background.js')");
  expect(text('popup.html')).toContain('unified-popup.js');expect(text('popup.html')).toContain('unified-popup.css');
 });

 it('ships the same complete package through all three download paths',()=>{
  const paths=['public/downloads/product-finder-extension.zip','public/downloads/product-finder-buyma-extension.zip','public/studio/kream-connector.zip'];
  const archives=paths.map(path=>readFileSync(join(packageRoot,path)));
  expect(archives[1]).toEqual(archives[0]);expect(archives[2]).toEqual(archives[0]);
  const packaged=unzipSync(archives[0]);expect(Object.keys(packaged).sort()).toEqual(Object.keys(files).sort());
  for(const [name,bytes]of Object.entries(files))expect(packaged[name],name).toEqual(bytes);
  expect(text('README.txt')).toContain('기존 확장 ID');expect(text('README.txt')).toContain('토글로 끕니다');
 });

 it('preserves the KREAM collector and bridge bytes',()=>{
  for(const name of ['collector-core.js','collector.js','editor-bridge.js'])expect(text('kream-'+name)).toBe(readFileSync(new URL('extensions/kream-studio/'+name,base),'utf8'));
 });

 it('opens the integrated editor and retains BUYMA popup actions',async()=>{
  const handlers=new Map<string,()=>void>();const opened:any[]=[];const nodes=new Map<string,any>();
  const document={getElementById:(id:string)=>{if(!nodes.has(id))nodes.set(id,{textContent:'',disabled:false,addEventListener:(_event:string,fn:()=>void)=>handlers.set(id,fn)});return nodes.get(id);}};
  runInNewContext(text('unified-popup.js'),{document,chrome:{runtime:{sendMessage:async()=>({ok:true,selected:[],pendingCount:0})},tabs:{create:(data:any)=>opened.push(data)}}});
  await flush();expect([...handlers.keys()].sort()).toEqual(['editor','export','kream','retry','seller','send','shop-capture','shop-destination','shop-form','shop-retry','site']);
  handlers.get('editor')!();handlers.get('seller')!();handlers.get('site')!();handlers.get('kream')!();
  expect(opened).toEqual([{url:finder+'/#image-studio'},{url:seller},{url:finder+'/#buyma-import'},{url:'https://kream.co.kr/search'}]);
 });
 it('transfers only the option and KRW amounts confirmed in the popup',async()=>{
  const nodes=new Map<string,any>(),requests:any[]=[];
  const get=(id:string)=>{
   if(!nodes.has(id)){
    const events:Record<string,Function>={};
    nodes.set(id,{value:'',hidden:true,disabled:false,events,focus(){},reportValidity:()=>true,
     addEventListener:(type:string,fn:Function)=>{events[type]=fn;}});
   }
   return nodes.get(id);
  };
  const shop={id:37,url:'https://shop.example/item/123?variant=270'};
  const details={url:shop.url,title:'스니커즈',shopName:'편집숍',sku:'ABC-111',color:'화이트',size:'270',priceKrw:'96000',currency:'KRW',stock:''};
  const chrome={runtime:{sendMessage:async(m:any)=>{requests.push(m);return {ok:true,selected:[],pending:false};}},tabs:{query:async()=>[shop]},
   scripting:{executeScript:async(data:any)=>{expect(data.target.tabId).toBe(shop.id);return [{result:details}];}}};
  runInNewContext(text('unified-popup.js'),{document:{getElementById:get},chrome,URL});
  await flush();await get('shop-capture').events.click();
  expect(get('shop-form').hidden).toBe(false);expect(get('shop-shippingKrw').value).toBe('');
  expect(requests.some(m=>m.type==='PF_SHOP_QUEUE')).toBe(false);
  get('shop-shippingKrw').value='3000';get('shop-feeKrw').value='0';get('shop-stock').value='yes';
  get('shop-destination').value='unpriced';get('shop-destination').selectedOptions=[{text:'미계산 상품'}];
  get('shop-destination').events.change();expect(get('shop-submit').textContent).toBe('미계산 상품 후보에 담고 비교');
  get('shop-form').events.input();expect(get('shop-total').textContent).toBe('99,000원');
  await get('shop-form').events.submit({preventDefault(){}});
  expect(requests.find(m=>m.type==='PF_SHOP_QUEUE')).toMatchObject({tabId:37,destination:'unpriced',offer:{url:shop.url,sku:'ABC-111',size:'270',inStock:true,priceKrw:96000,shippingKrw:3000,feeKrw:0}});
 });
});

function worker(){
 const messageListeners:any[]=[],connectListeners:any[]=[],opened:any[]=[];
 let local:any={[extKey]:{selected:[structuredClone(product)]}},session:any={};let nextTab=9;
 let finishCollect:((data:any)=>void)|undefined;
 const chrome={
  runtime:{id:extensionId,onMessage:{addListener:(fn:any)=>messageListeners.push(fn)},onConnect:{addListener:(fn:any)=>connectListeners.push(fn)}},
  storage:{local:{get:async()=>structuredClone(local),set:async(v:any)=>{local=structuredClone({...local,...v});}},session:{get:async()=>structuredClone(session),set:async(v:any)=>{session=structuredClone({...session,...v});}}},
  windows:{create:async(data:any)=>{const tab={id:++nextTab,url:data.url,windowId:100,active:true};opened.push(tab);return {id:100,type:'popup',state:'normal',tabs:[tab]};},get:async(id:number)=>({id,type:'popup',state:'normal'}),update:async(id:number,data:any)=>({id,...data})},
  tabs:{query:async()=>opened,create:async(data:any)=>{const tab={...data,id:++nextTab};opened.push(tab);return tab;},update:async(id:number,data:any)=>({id,...data}),get:async(id:number)=>opened.find(tab=>tab.id===id),sendMessage:async(_id:number,m:any)=>{if(m.action==='ping')return {ready:true,productId:'628473'};if(m.action==='collect')return new Promise(resolve=>{finishCollect=resolve;});return {ok:true};}},
 };
 const context=createContext({chrome,URL,crypto:{randomUUID},setTimeout,clearTimeout});
 context.importScripts=(...names:string[])=>{for(const name of names)runInContext(text(name),context,{filename:name});};
 runInContext(text('background.js'),context,{filename:'background.js'});
 const dispatch=async(m:any,sender:any)=>{const replies:any[]=[];const retained=messageListeners.map(fn=>fn(m,sender,(r:any)=>replies.push(r)));await flush();return {replies,retained};};
 return {dispatch,connectListeners,opened,state:()=>local[extKey],finish:(data:any)=>finishCollect!(data),count:messageListeners.length};
}

describe('real bundled service-worker listeners',()=>{
 const popup={id:extensionId,url:`chrome-extension://${extensionId}/popup.html`};
 const site={id:extensionId,frameId:0,url:finder+'/',tab:{id:10}};
 it('sends selected KREAM and BUYMA products together, rejects mismatched sources and wrong frames',async()=>{
  const w=worker(),sourceUrl='https://kream.co.kr/search',kream={...product,id:product.id,source:'kream',url:'https://kream.co.kr/products/'+product.id,sourceUrl,priceJpy:null,priceKrw:94000,seller:''},sender={id:extensionId,frameId:0,url:sourceUrl,tab:{id:3}};
  const sourceTab={id:3,url:sourceUrl};
  w.opened.push(sourceTab);
  for(const [item,from] of [[product,sender],[kream,{...sender,url:seller}],[kream,{...sender,frameId:1}],[kream,{...sender,url:'https://kream.co.kr/social/products/36/details'}],[kream,{...sender,url:'https://kream.co.kr/products/36'}]]){
   sourceTab.url=from.url;
   expect((await w.dispatch({type:'PF_SELECT',items:[item],checked:true},from)).replies[0].ok).toBe(false);
  }
  sourceTab.url=sourceUrl;
  expect((await w.dispatch({type:'PF_SELECT',items:[kream],checked:true},sender)).replies[0].ok).toBe(true);
  await w.dispatch({type:'PF_SEND'},popup);
  const batch=(await w.dispatch({type:'PF_PENDING'},site)).replies[0].batch;
  expect(batch.items.map((p:any)=>p.id)).toEqual([product.id,'kream:'+product.id]);expect(batch.items[1].priceKrw).toBe(94000);
  expect((await w.dispatch({type:'PF_ACK',id:batch.id},site)).replies[0].saved).toBe(true);
  expect(w.state().selected).toEqual([]);
 });
 it('does not claim another protocol or an unknown PF request',async()=>{
  const w=worker();expect(w.count).toBe(3);
  for(const message of [{channel:'image-studio-kream',action:'progress',productId:'628473'},{type:'PF_UNSUPPORTED'},{channel:'unrelated'}]){
   const r=await w.dispatch(message,{id:extensionId,tab:{id:11}});expect(r.retained).toEqual([undefined,undefined,undefined]);expect(r.replies).toEqual([]);
  }
  const state=await w.dispatch({type:'PF_STATE'},popup);expect(state.retained).toEqual([true,undefined,undefined]);expect(state.replies).toHaveLength(1);expect(state.replies[0].selected).toEqual([product]);
  expect((await w.dispatch({type:'PF_STATE'},{...popup,id:'wrong-extension'})).replies[0].ok).toBe(false);
 });

 it('keeps BUYMA pending data while KREAM collects, relays progress, and clears only after its own ACK',async()=>{
  const w=worker();await w.dispatch({type:'PF_SEND'},popup);const batch=w.state().pending.batch;
  expect(w.state().selected).toEqual([product]);expect(w.opened[0].url).toBe(finder+'/#buyma-import='+batch.id);
  const sent:any[]=[];let collect:((data:any)=>void)|undefined;let disconnected=false;
  w.connectListeners[0]({name:'image-studio-kream',sender:{id:extensionId,url:finder+'/studio/editor.html',frameId:3,tab:{id:10}},postMessage:(data:any)=>sent.push(data),disconnect:()=>{disconnected=true;},onDisconnect:{addListener:()=>{}},onMessage:{addListener:(fn:any)=>{collect=fn;}}});
  expect(disconnected).toBe(false);collect!({action:'collect',url:'https://kream.co.kr/social/products/628473/details',all:false});await flush();
  expect(w.opened[1].url).toBe('https://kream.co.kr/social/products/628473/details?sort=newest');
  const progress={channel:'image-studio-kream',action:'progress',productId:'628473',loadedPosts:20,totalPosts:27,photos:44};
  const response=await w.dispatch(progress,{id:extensionId,tab:{id:11}});expect(response.replies).toEqual([]);expect(response.retained).toEqual([undefined,undefined,undefined]);
  expect(sent.some(m=>m.type==='progress'&&m.data.photos===44)).toBe(true);
  expect((await w.dispatch({type:'PF_PENDING'},site)).replies[0].batch.id).toBe(batch.id);
  expect((await w.dispatch({type:'PF_ACK',id:'wrong'},site)).replies[0].ok).toBe(false);expect(w.state().selected).toHaveLength(1);
  w.finish({productId:'628473',photos:[],posts:20});await flush();expect(sent.some(m=>m.type==='result'&&m.data.productId==='628473')).toBe(true);
  expect((await w.dispatch({type:'PF_ACK',id:batch.id},site)).replies[0].saved).toBe(true);expect(w.state().selected).toEqual([]);expect(w.state().pending).toBeUndefined();
 });

 it('keeps the existing KREAM editor-origin rejection',()=>{
  const w=worker();let disconnected=false;
  w.connectListeners[0]({name:'image-studio-kream',sender:{url:'https://unapproved.test/editor',frameId:0,tab:{id:1}},disconnect:()=>{disconnected=true;}});
  expect(disconnected).toBe(true);
 });
});

describe('bundled page protocols',()=>{
 it('delivers a shop offer to the site and acknowledges its matching saved result',async()=>{
  const sent:any[]=[],requests:any[]=[],listeners:any[]=[],timers:any[]=[];
  const window={addEventListener:(_event:string,fn:any)=>listeners.push(fn),postMessage:(data:any,target:string)=>sent.push({data,target})};
  const offer={id:'test-offer'},nonce='offer-nonce',channel='pf-buyma-import-v1';
  const message=(data:any,origin=finder)=>listeners.forEach(fn=>fn({source:window,origin,data:{channel,...data}}));
  runInNewContext(text('buyma-bridge.js'),{window,crypto:{randomUUID:()=>nonce},setInterval:(fn:any)=>timers.push(fn),chrome:{runtime:{sendMessage:async(m:any)=>{
   requests.push(m);return m.type==='PF_SHOP_PENDING'?{ok:true,offer,attempt:1,destination:'listing'}:{ok:true};
  }}}});
  message({type:'PF_APP_READY'});timers.forEach(fn=>fn());await flush();
  expect(sent.some(v=>v.target===finder&&v.data.type==='PF_SUPPLIER_OFFER'&&v.data.nonce===nonce&&v.data.offer.id===offer.id&&v.data.destination==='listing')).toBe(true);
  const receipt={type:'PF_SUPPLIER_OFFER_RESULT',id:offer.id,nonce,ok:true};
  message(receipt,'https://unknown.example');message({...receipt,nonce:'wrong'});message({...receipt,ok:false});await flush();
  expect(requests.some(m=>m.type==='PF_SHOP_ACK')).toBe(false);
  message(receipt);await flush();expect(requests.at(-1)).toEqual({type:'PF_SHOP_ACK',id:offer.id});
 });
 it('handshakes BUYMA and delivers the pending batch with its nonce',async()=>{
  const sent:any[]=[];let handler:any;
  const window={addEventListener:(_event:string,fn:any)=>{handler=fn;},postMessage:(data:any,target:string)=>sent.push({data,target})};
  const calls:any[]=[];const batch={id:'unified-batch-001',items:[product]};
  runInNewContext(text('buyma-bridge.js'),{window,crypto:{randomUUID:()=> 'unified-nonce'},setInterval:()=>{},chrome:{runtime:{sendMessage:async(m:any)=>{calls.push(m);return m.type==='PF_PENDING'?{ok:true,batch}:{ok:true};}}}});
  const ready={channel:'pf-buyma-import-v1',type:'PF_APP_READY'};
  handler({source:{},origin:finder,data:ready});expect(calls).toEqual([]);
  handler({source:window,origin:finder,data:ready});await flush();
  expect(sent.some(m=>m.target===finder&&m.data.type==='PF_IMPORT_BATCH'&&m.data.nonce==='unified-nonce'&&m.data.batch.id===batch.id)).toBe(true);
  handler({source:window,origin:finder,data:{channel:ready.channel,type:'PF_IMPORT_RESULT',nonce:'wrong',id:batch.id,ok:true}});await flush();expect(calls.some(m=>m.type==='PF_ACK')).toBe(false);
  handler({source:window,origin:finder,data:{channel:ready.channel,type:'PF_IMPORT_RESULT',nonce:'unified-nonce',id:batch.id,ok:true}});await flush();expect(calls.at(-1)).toEqual({type:'PF_ACK',id:batch.id});
 });

 it.each([[finder,'/studio/editor.html'],[legacy,'/editor']])('handshakes KREAM in %s%s with the unified version',(origin,pathname)=>{
  const sent:any[]=[];let handler:any;const window={addEventListener:(_event:string,fn:any)=>{handler=fn;},postMessage:(data:any,target:string)=>sent.push({data,target})};
  runInNewContext(text('kream-editor-bridge.js'),{window,location:{origin,pathname},chrome:{runtime:{getManifest:()=>JSON.parse(text('manifest.json'))}}});
  const data={channel:'image-studio-kream-v1',from:'editor',id:'unified-job',action:'hello'};
  handler({source:window,origin:'https://unapproved.test',data});expect(sent).toEqual([]);
  handler({source:window,origin,data});expect(sent).toEqual([{target:origin,data:{channel:data.channel,from:'extension',id:data.id,type:'result',data:{version:'2.3.0'}}}]);
 });
});
