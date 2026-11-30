import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const base=new URL('../extensions/kream-studio/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',base),'utf8'));
const bridge=readFileSync(new URL('editor-bridge.js',base),'utf8');
const legacy='https://image-studio.example.chatgpt.site',finder='https://product-finder.example.chatgpt.site';

describe('Image Studio connector 1.1.0',()=>{
 it('keeps the approved hosts and injects the bridge into the embedded editor',()=>{
  expect(manifest.version).toBe('1.1.0');expect(manifest.permissions).toEqual(['storage']);
  expect(manifest.host_permissions).toEqual(['https://kream.co.kr/*',legacy+'/*',finder+'/*']);
  expect(manifest.content_scripts[0].all_frames).toBe(true);
  expect(manifest.content_scripts[0].matches).toContain(finder+'/studio/editor*');
  expect(readFileSync(new URL('README.txt',base),'utf8')).toContain('연결 '+manifest.version);
 });

 it.each([[finder,'/studio/editor.html'],[finder,'/studio/editor'],[legacy,'/editor']])('handshakes in %s%s and ignores a different frame or origin',(origin,pathname)=>{
  let handler:((event:unknown)=>void)|undefined;const sent:unknown[]=[];
  const window={addEventListener:(_type:string,fn:typeof handler)=>{handler=fn},postMessage:(data:unknown,target:string)=>sent.push({data,target})};
  runInNewContext(bridge,{window,location:{origin,pathname},chrome:{runtime:{getManifest:()=>manifest}}});
  const data={channel:'image-studio-kream-v1',from:'editor',id:'test-job',action:'hello'};
  handler?.({source:{},origin,data});handler?.({source:window,origin:'https://unapproved.test',data});expect(sent).toEqual([]);
  handler?.({source:window,origin,data});expect(sent).toEqual([{target:origin,data:{channel:data.channel,from:'extension',id:data.id,type:'result',data:{version:manifest.version}}}]);
 });

 it('does not register a bridge on another host or page',()=>{
  for(const [origin,pathname] of [['https://unapproved.test','/studio/editor.html'],[finder,'/'],[legacy,'/logo-transfer.html']]){
   let registered=false;runInNewContext(bridge,{location:{origin,pathname},window:{addEventListener:()=>{registered=true}}});expect(registered).toBe(false);
  }
 });
});
