import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createContext,runInContext} from 'node:vm';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=process.cwd();
const worker=await import(pathToFileURL(root+'/dist/server/index.js'));
const response=await worker.default.fetch(new Request('https://product-finder.example.chatgpt.site/downloads/product-finder-extension.zip'),{});
const served=Buffer.from(await response.arrayBuffer()),disk=await readFile(root+'/public/downloads/product-finder-extension.zip');
assert.equal(response.headers.get('content-type'),'application/zip');assert.deepEqual(served,disk);assert.equal(served.subarray(0,2).toString(),'PK');
const manifest=JSON.parse(await readFile(root+'/extensions/unified/manifest.json','utf8'));
assert.deepEqual(manifest.permissions,['storage','activeTab','scripting']);assert.equal(manifest.content_scripts.length,5);assert.equal(manifest.version,'2.3.0');
const origin='https://product-finder.example.chatgpt.site',channel='pf-buyma-import-v1';
let listener,timer,acks=0,pending=true,announcements=0,imports=0;
const events=[];
const win={addEventListener:(name,fn)=>{listener=fn;},postMessage:(data,target)=>{assert.equal(target,origin);events.push(data);}};
const context=createContext({window:win,chrome:{runtime:{sendMessage:async message=>{if(message.type==='PF_PENDING')return {ok:true,batch:pending?{id:'transfer-test-001',items:[{}]}:null};if(message.type==='PF_ACK'){acks++;pending=false;return {ok:true};}}}},crypto:{randomUUID:()=> 'nonce-12345678'},setInterval:fn=>{timer=fn;}});
runInContext(await readFile(root+'/../product-finder-extension/buyma-bridge.js','utf8'),context);
// App starts after extension: initial readiness message may have been missed.
events.length=0;listener({source:win,origin,data:{channel,type:'PF_APP_READY'}});
for(let i=0;i<20;i++){await new Promise(r=>setImmediate(r));if(!events.length)break;const m=events.shift();if(m.type==='PF_EXTENSION_READY'){announcements++;listener({source:win,origin,data:{channel,type:'PF_APP_READY'}});}if(m.type==='PF_IMPORT_BATCH'){imports++;listener({source:win,origin,data:{channel,type:'PF_IMPORT_RESULT',nonce:m.nonce,id:m.batch.id,ok:true}});}}
await new Promise(r=>setImmediate(r));assert.equal(announcements,1);assert(acks>=1);assert(imports>=1);assert.equal(events.length,0);const before=imports;await timer();assert.equal(imports,before);
console.log(JSON.stringify({zipBytes:served.length,sha256:createHash('sha256').update(served).digest('hex'),manifest:'narrow scopes verified',bridge:'late app startup, bounded handshake, durable ACK verified'}));
