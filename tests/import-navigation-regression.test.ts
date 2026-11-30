import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {useImportedProducts} from '../src/components/ImportedProducts';
import {IMPORT_CHANNEL,IMPORT_KEY,SELLER_URL,SITE_ORIGIN,readImports,type ImportBatch} from '../src/core/buyma-import';
import {browserStorage} from '../src/core/storage';

// Preserve hook slots across renders and mount the actual effect listener once.
const hooks=vi.hoisted(()=>({cursor:0,slots:[] as unknown[],effects:[] as (()=>void|(()=>void))[],cleanups:[] as (()=>void)[]}));
vi.mock('react',()=>({
 useRef<T>(initial:T){const index=hooks.cursor++;if(!(index in hooks.slots))hooks.slots[index]={current:initial};return hooks.slots[index] as {current:T};},
 useState<T>(initial:T){const index=hooks.cursor++;if(!(index in hooks.slots))hooks.slots[index]=initial;return [hooks.slots[index],(next:T|((previous:T)=>T))=>{hooks.slots[index]=typeof next==='function'?(next as (previous:T)=>T)(hooks.slots[index] as T):next;}];},
 useEffect(effect:()=>void|(()=>void)){const index=hooks.cursor++;if(!(index in hooks.slots)){hooks.slots[index]=true;hooks.effects.push(effect);}},
}));
vi.mock('../src/components/ImportedProductsView',()=>({ImportedProducts:()=>null}));

const batch:ImportBatch={version:1,id:'navigation-batch-001',createdAt:'2026-11-14T00:00:00.000Z',items:[{
 id:'133741481',url:'https://www.buyma.com/item/133741481/',name:'Imported jacket',brand:'Supreme',image:'',priceJpy:55800,
 category:'Jacket',seller:'BUYSEOUL',sourceUrl:SELLER_URL,capturedAt:'2026-11-14T00:00:00.000Z',
}]};
type MessageHandler=(event:{source:unknown;origin:string;data:unknown})=>Promise<void>;
function render(onReceive:()=>void){hooks.cursor=0;const result=useImportedProducts(onReceive);for(const effect of hooks.effects.splice(0)){const cleanup=effect();if(cleanup)hooks.cleanups.push(cleanup);}return result;}

describe('import notifications after workspace navigation',()=>{
 let listeners:Map<string,unknown>,stored:Map<string,string>,setItem:ReturnType<typeof vi.fn>,surface:{addEventListener:ReturnType<typeof vi.fn>;removeEventListener:ReturnType<typeof vi.fn>;postMessage:ReturnType<typeof vi.fn>};
 const event=()=>({source:surface,origin:SITE_ORIGIN,data:{channel:IMPORT_CHANNEL,type:'PF_IMPORT_BATCH',nonce:'transfer-nonce',batch}});
 const acknowledgements=()=>surface.postMessage.mock.calls.filter(([message])=>message.type==='PF_IMPORT_RESULT');
 beforeEach(()=>{
  hooks.cursor=0;hooks.slots.length=0;hooks.effects.length=0;hooks.cleanups.length=0;listeners=new Map();stored=new Map();
  setItem=vi.fn((key:string,value:string)=>{stored.set(key,value);});
  vi.stubGlobal('localStorage',{getItem:(key:string)=>stored.get(key)??null,setItem,removeItem:(key:string)=>stored.delete(key)});
  surface={addEventListener:vi.fn((type:string,listener:unknown)=>{listeners.set(type,listener);}),removeEventListener:vi.fn((type:string)=>{listeners.delete(type);}),postMessage:vi.fn()};
  vi.stubGlobal('window',surface);vi.stubGlobal('location',{origin:SITE_ORIGIN});
  vi.stubGlobal('navigator',{locks:{request:vi.fn(async(_name:string,commit:()=>unknown)=>commit())}});
 });
 afterEach(()=>{for(const cleanup of hooks.cleanups.splice(0))cleanup();vi.unstubAllGlobals();});

 it('uses the current navigation callback through the original listener and acknowledges persisted imports',async()=>{
  const firstNavigation=vi.fn();render(firstNavigation);const listener=listeners.get('message') as MessageHandler;
  const currentNavigation=vi.fn(()=>{expect(readImports(browserStorage).items).toEqual(batch.items);expect(acknowledgements()).toHaveLength(0);});
  render(currentNavigation);
  expect(listeners.get('message')).toBe(listener);
  expect(surface.addEventListener.mock.calls.filter(([type])=>type==='message')).toHaveLength(1);
  await listener(event());
  expect(firstNavigation).not.toHaveBeenCalled();expect(currentNavigation).toHaveBeenCalledOnce();
  expect(JSON.parse(stored.get(IMPORT_KEY)!)).toEqual({version:1,items:batch.items,receipts:[batch.id]});
  expect(acknowledgements()).toEqual([[{channel:IMPORT_CHANNEL,type:'PF_IMPORT_RESULT',nonce:'transfer-nonce',id:batch.id,ok:true},SITE_ORIGIN]]);
  await listener(event());
  expect(currentNavigation).toHaveBeenCalledOnce();expect(setItem).toHaveBeenCalledOnce();
  expect(acknowledgements()).toHaveLength(2);expect(acknowledgements()[1]).toEqual(acknowledgements()[0]);
 });

 it('does not navigate or acknowledge success when import persistence fails',async()=>{
  const firstNavigation=vi.fn();render(firstNavigation);const listener=listeners.get('message') as MessageHandler;
  const currentNavigation=vi.fn();render(currentNavigation);setItem.mockImplementation(()=>{throw new DOMException('full','QuotaExceededError');});
  await listener(event());
  expect(firstNavigation).not.toHaveBeenCalled();expect(currentNavigation).not.toHaveBeenCalled();expect(stored.has(IMPORT_KEY)).toBe(false);
  expect(acknowledgements()).toEqual([[{channel:IMPORT_CHANNEL,type:'PF_IMPORT_RESULT',nonce:'transfer-nonce',id:batch.id,ok:false},SITE_ORIGIN]]);
 });
});
