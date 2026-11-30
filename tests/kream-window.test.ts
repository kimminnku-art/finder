import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const code=readFileSync(new URL('../extensions/kream-studio/background.js',import.meta.url),'utf8');
const url='https://kream.co.kr/social/products/628473/details?sort=newest';
const token='11111111-1111-4111-8111-111111111111';
const newToken='22222222-2222-4222-8222-222222222222';
const flush=async()=>{for(let i=0;i<16;i++)await new Promise<void>(resolve=>setImmediate(resolve));};

function setup(options:{saved?:Record<string,unknown>;tab?:Record<string,any>;window?:Record<string,any>;createError?:boolean;omitTabs?:boolean}={}){
 let connect:any,collect:any,disconnect:any;
 const sent:any[]=[],created:any[]=[],tabUpdates:any[]=[],windowUpdates:any[]=[],tabCreates:any[]=[],messages:any[]=[];
 const storage:Record<string,any>=options.saved?{[token]:options.saved}:{};
 const tabs=new Map<number,any>();if(options.tab)tabs.set(options.tab.id,options.tab);
 let disconnected=false;
 const chrome={
  runtime:{onMessage:{addListener:()=>{}},onConnect:{addListener:(fn:any)=>{connect=fn;}}},
  storage:{session:{get:async(key:string)=>({[key]:storage[key]}),set:async(values:any)=>Object.assign(storage,values)}},
  windows:{
   create:async(data:any)=>{created.push(data);if(options.createError)throw Error('window creation failed');const tab=data.tabId?tabs.get(data.tabId):{id:31,url:data.url};tab.windowId=71;tab.active=true;tabs.set(tab.id,tab);return {id:71,type:'popup',state:'normal',...(options.omitTabs?{}:{tabs:[tab]})};},
   get:async(id:number)=>options.window??{id,type:'normal',state:'normal'},
   update:async(id:number,data:any)=>{windowUpdates.push({id,...data});return {id,...data};},
  },
  tabs:{
   create:async(data:any)=>{tabCreates.push(data);return {id:999,...data};},
   get:async(id:number)=>{const tab=tabs.get(id);if(!tab)throw Error('closed');return tab;},
   query:async(query:any)=>[...tabs.values()].filter(t=>t.windowId===query.windowId),
   update:async(id:number,data:any)=>{tabUpdates.push({id,...data});Object.assign(tabs.get(id)??{},data);return tabs.get(id);},
   sendMessage:async(id:number,data:any)=>{messages.push({id,...data});if(data.action==='ping')return {ready:true,productId:'628473'};if(data.action==='collect')return {productId:'628473',photos:[],loadedPosts:20};return {ok:true};},
  },
 };
 runInNewContext(code,{chrome,URL,crypto:{randomUUID:()=>newToken},setTimeout,clearTimeout});
 const port={name:'image-studio-kream',sender:{url:'https://product-finder.example.chatgpt.site/studio/editor.html',frameId:3,tab:{id:10}},postMessage:(m:any)=>sent.push(m),disconnect:()=>{disconnected=true;},onDisconnect:{addListener:(fn:any)=>{disconnect=fn;}},onMessage:{addListener:(fn:any)=>{collect=fn;}}};
 connect(port);
 return {sent,created,tabUpdates,windowUpdates,tabCreates,messages,storage,port,connect,disconnected:()=>disconnected,disconnect:()=>disconnect(),run:async(extra:any={})=>{collect({action:'collect',url,all:true,...extra});await flush();},cancel:()=>collect({action:'cancel'})};
}

describe('KREAM collection in a separate window',()=>{
 it('opens an inactive popup, saves its session, and never switches the user back on completion',async()=>{
  const w=setup();await w.run();
  expect(w.created).toEqual([{url,type:'popup',focused:false,width:1000,height:800}]);
  expect(w.tabCreates).toEqual([]);
  expect(w.storage[newToken]).toMatchObject({editorTabId:10,tabId:31,windowId:71,url});
  expect(w.sent.some(m=>m.type==='result')).toBe(true);
  expect(w.tabUpdates.some(m=>m.id===10)).toBe(false);
  expect(w.windowUpdates.some(m=>m.focused===true)).toBe(false);
 });

 it('finds the new collection tab if windows.create omits tabs',async()=>{
  const w=setup({omitTabs:true});await w.run();
  expect(w.storage[newToken]?.tabId).toBe(31);
  expect(w.sent.some(m=>m.type==='result')).toBe(true);
 });

 it('reuses the matching popup and keeps the active user window untouched',async()=>{
  const w=setup({saved:{editorTabId:10,tabId:22,windowId:61,url},tab:{id:22,windowId:61,url,active:false},window:{id:61,type:'popup',state:'normal'}});await w.run({session:token});
  expect(w.created).toEqual([]);
  expect(w.tabUpdates).toContainEqual({id:22,active:true});
  expect(w.tabUpdates.some(m=>m.id===10)).toBe(false);
  expect(w.windowUpdates.some(m=>m.focused===true)).toBe(false);
  expect(w.sent.find(m=>m.type==='session')?.session).toBe(token);
 });

 it('moves an old saved collection tab into its own popup without losing its session',async()=>{
  const w=setup({saved:{editorTabId:10,tabId:22,url},tab:{id:22,windowId:1,url,active:true},window:{id:1,type:'normal',state:'normal'}});await w.run({session:token});
  expect(w.created).toEqual([{tabId:22,type:'popup',focused:false,width:1000,height:800}]);
  expect(w.storage[token]).toMatchObject({tabId:22,windowId:71,url});
  expect(w.sent.find(m=>m.type==='session')?.session).toBe(token);
 });

 it('restores a minimized collection popup without requesting focus',async()=>{
  const w=setup({saved:{editorTabId:10,tabId:22,windowId:61,url},tab:{id:22,windowId:61,url},window:{id:61,type:'popup',state:'minimized'}});await w.run({session:token});
  expect(w.created).toEqual([]);
  expect(w.windowUpdates).toContainEqual({id:61,state:'normal'});
  expect(w.windowUpdates.some(m=>m.focused===true)).toBe(false);
 });

 it.each(['closed','changed','other-editor'])('creates a fresh window for a %s saved session instead of moving an unrelated tab',async reason=>{
  const w=setup({saved:{editorTabId:reason==='other-editor'?11:10,tabId:22,windowId:61,url},...(reason==='closed'?{}:{tab:{id:22,windowId:61,url:reason==='changed'?'https://kream.co.kr/social/products/999/details?sort=newest':url}})});await w.run({session:token});
  expect(w.created).toHaveLength(1);expect(w.created[0]).toMatchObject({url,focused:false});expect(w.created[0]).not.toHaveProperty('tabId');
 });

 it('reports a window creation error without silently opening a tab',async()=>{
  const w=setup({createError:true});await w.run();
  expect(w.sent.some(m=>m.type==='error')).toBe(true);
  expect(w.sent.some(m=>m.type==='result')).toBe(false);
  expect(w.tabCreates).toEqual([]);
 });

 it('keeps source and editor validation before creating any window',async()=>{
  const w=setup();await w.run({url:'https://unapproved.test/social/products/628473/details'});expect(w.created).toEqual([]);expect(w.sent.some(m=>m.type==='error')).toBe(true);
  w.connect({...w.port,sender:{url:'https://unapproved.test/editor',frameId:0,tab:{id:10}}});expect(w.disconnected()).toBe(true);expect(w.created).toEqual([]);
 });

 it('forwards cancel and disconnect only to its collection tab',async()=>{
  const w=setup();await w.run();w.cancel();w.disconnect();await flush();
  expect(w.messages.filter(m=>m.action==='cancel').map(m=>m.id)).toEqual([31,31]);
  expect(w.tabUpdates.some(m=>m.id===10)).toBe(false);
 });
});
