import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {writeFile} from 'node:fs/promises';
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2026-10-01'}));
const results=[];
try {
 const home=await mf.dispatchFetch('https://example.test/');results.push({check:'Worker HTML',status:home.status,pass:(await home.text()).includes('Product Finder')});
 for(const [action,body] of [['analyze',{url:'https://127.0.0.1/item/1/'}],['analyze',{url:'https://www.buyma.com/item/137718102/?cp=35'}],['product',{url:'https://kream.co.kr/products/1068133'}],['weight',{brand:'Salomon',model:'LD0274200'}]]){
 const start=Date.now();const r=await mf.dispatchFetch('https://example.test/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();const item={action,input:body,status:r.status,elapsedMs:Date.now()-start,response:data};results.push(item);console.log(JSON.stringify(item));
 }
}finally{await mf.dispose();await writeFile('docs/runtime-check.json',JSON.stringify({checkedAt:new Date().toISOString(),results},null,2));}
