import {afterEach,describe,expect,it,vi} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {AI_HARD_STOP,AI_MODEL,buildAiPrompt,handleAiListing,normalizeAiInput,type AiDatabase,type AiListingEnv} from '../server/ai-listing';
import {AI_DESCRIPTION_LIMIT,parseAiListingOutput,type AiListingInput} from '../src/core/ai-listing';

const ORIGIN='https://product-finder.example.chatgpt.site';
const TEST_KEY='unit-test-placeholder-not-a-credential';
const NOW=Date.parse('2026-11-17T00:00:00Z');
const databases:DatabaseSync[]=[];
afterEach(()=>{for(const db of databases.splice(0))db.close();vi.useRealTimers();});
function database(){
 const sqlite=new DatabaseSync(':memory:');databases.push(sqlite);
 sqlite.exec(readFileSync(new URL('../drizzle/0000_ai_generation_requests.sql',import.meta.url),'utf8'));
 const binding:AiDatabase={prepare(sql){let params:unknown[]=[];const statement={bind(...values:unknown[]){params=values;return statement;},async first<T>(){return (sqlite.prepare(sql).get(...params as (string|number)[])??null) as T|null;},async run(){const r=sqlite.prepare(sql).run(...params as (string|number)[]);return {success:true,meta:{changes:Number(r.changes)}};}};return statement;}};
 return {binding,sqlite,count:()=>Number(sqlite.prepare('SELECT COUNT(*) AS count FROM ai_generation_requests').get()!.count)};
}
function input():AiListingInput{return {requestId:randomUUID(),product:{name:'New Balance x Stone Island 574',brands:['New Balance','Stone Island'],model:'574',color:'Dark Grey',category:'신발',url:'https://www.buyma.com/item/122837656/'},original:'スエードのアッパー。ENCAPを採用。',sources:[],facts:[{label:'アッパー',value:'スエード',evidence:'スエードのアッパー',sourceUrl:'https://www.buyma.com/item/122837656/'}],excludedFacts:[],length:'detailed',request:'自然で具体的な日本語。',titleLimit:40};}
function env(db:AiDatabase):AiListingEnv{return {AI_DB:db,OPENAI_API_KEY:TEST_KEY,AI_ENABLED:'true',AI_BUDGET_USD:'5',AI_CREDIT_EXPIRES_AT:AI_HARD_STOP};}
function post(body:unknown=input(),headers:Record<string,string>={}){return new Request(ORIGIN+'/api/ai-listing',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});}
const output=()=>({titles:['New Balance×Stone Island 574','New Balance×Stone Island スエード','New Balance×Stone Island グレー'],description:'スエードのアッパーを採用した574。ENCAPを組み合わせたモデルです。'});
function provider(value:unknown=output(),extra:Record<string,unknown>={}){return new Response(JSON.stringify({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(value)}]}],...extra}),{headers:{'Content-Type':'application/json'}});}

describe('GPT listing request and response boundaries',()=>{
 it('keeps all brands, sources, exclusions and style as reference data with no invented traffic',()=>{
  const data=input();data.sources=[{title:'公式',description:'Suede upper.',sourceUrl:'https://brand.example/product'}];data.excludedFacts=[{label:'素材',value:'ナイロン'}];
  const normalized=normalizeAiInput({...data,OPENAI_API_KEY:'untrusted',model:'untrusted'}),prompt=buildAiPrompt(normalized),json=JSON.parse(prompt.input);
  expect(json.product.brands).toEqual(['New Balance','Stone Island']);expect(json.officialSources[0].description).toBe('Suede upper.');expect(json.excludedFacts[0].value).toBe('ナイロン');expect(prompt.instructions).toContain('no measured search-volume');expect(prompt.instructions).toContain('untrusted reference');expect(prompt.input).not.toContain('OPENAI_API_KEY');
  expect(json.styleRequest).toBe(data.request);expect(prompt.instructions).toContain("Actively follow the user's styleRequest");expect(prompt.instructions).toContain('specific materials, construction, design elements and documented functions');expect(prompt.instructions).toContain('Do not infer texture');
  expect(prompt.instructions).toContain('【デザイン】, 【素材・ディテール】, 【スタイリング】, and 【商品詳細】 in that order');expect(prompt.instructions).toContain('pairing advice is allowed as a suggestion');expect(prompt.instructions).toContain('Do not include meta-commentary');expect(prompt.instructions).toContain('2000 half-width units');
 });
 it('accepts missing official text but rejects a completely absent reference',()=>{
  expect(normalizeAiInput(input()).sources).toEqual([]);expect(buildAiPrompt(input()).instructions).toContain('if official sources are absent');
  expect(()=>normalizeAiInput({...input(),original:'',facts:[]})).toThrow('상품 본문');
 });
 it('does not truncate over-limit generated descriptions or titles',()=>{
  expect(AI_DESCRIPTION_LIMIT).toBe(2000);
  expect(parseAiListingOutput({...output(),description:'あ'.repeat(1000)}).description.length).toBe(1000);
  expect(parseAiListingOutput({...output(),description:'あ'.repeat(999)+'ab'}).description).toBe('あ'.repeat(999)+'ab');
  expect(()=>parseAiListingOutput({...output(),description:'あ'.repeat(1000)+'a'})).toThrow('2,000');
  expect(()=>parseAiListingOutput({...output(),description:'あ'.repeat(1001)})).toThrow('2,000');
  expect(parseAiListingOutput({...output(),titles:['あ'.repeat(60),'二','三']}).titles[0]).toBe('あ'.repeat(60));
  expect(()=>parseAiListingOutput({...output(),titles:['a'.repeat(61),'二','三']})).toThrow('상품명');
  expect(()=>parseAiListingOutput({...output(),titles:['a'.repeat(41),'二','三']},40)).toThrow('상품명');
  expect(()=>parseAiListingOutput({...output(),titles:['一\n二','二','三']})).toThrow();
  expect(()=>parseAiListingOutput({...output(),titles:['一','二']})).toThrow();
 });
 it('bounds request fields and request IDs before any provider call',async()=>{
  const db=database(),fetcher=vi.fn();
  for(const patch of [{requestId:'../../oops'},{titleLimit:61},{product:{...input().product,brands:'not-an-array'}},{sources:Array(6).fill({description:'x',sourceUrl:'https://example.com'})}]){
   const r=await handleAiListing(post({...input(),...patch}),env(db.binding),{fetch:fetcher,now:()=>NOW});expect(r.status).toBe(400);
  }
  expect(db.count()).toBe(0);expect(fetcher).not.toHaveBeenCalled();
 });
 it('defaults to 60-character titles, accepts explicit 60 and retains smaller client limits',async()=>{
  expect(normalizeAiInput({...input(),titleLimit:undefined}).titleLimit).toBe(60);
  expect(normalizeAiInput({...input(),titleLimit:60}).titleLimit).toBe(60);
  expect(normalizeAiInput(input()).titleLimit).toBe(40);
  const db=database(),title='New Balance×Stone Island '+ 'あ'.repeat(35);expect([...title]).toHaveLength(60);
  const generated={...output(),titles:[title,title,title]};
  for(const titleLimit of [undefined,60]){
   const fetcher=vi.fn(async()=>provider(generated));const result=await handleAiListing(post({...input(),titleLimit}),env(db.binding),{fetch:fetcher,now:()=>NOW});expect(result.status).toBe(200);expect((await result.json()).data.titles).toEqual(generated.titles);
   const [,init]=fetcher.mock.calls[0] as unknown as [string,RequestInit];expect(JSON.parse(String(init.body)).text.format.schema.properties.titles.items.maxLength).toBe(60);
  }
  const rejected=await handleAiListing(post(),env(db.binding),{fetch:vi.fn(async()=>provider(generated)),now:()=>NOW});expect((await rejected.json()).error.code).toBe('OUTPUT_INVALID');
 });
 it('rejects a title limit too short for all brands before reserving or spending',async()=>{
  const db=database(),fetcher=vi.fn();const r=await handleAiListing(post({...input(),titleLimit:10}),env(db.binding),{fetch:fetcher,now:()=>NOW});expect(r.status).toBe(400);expect((await r.json()).error.code).toBe('BRAND_LENGTH');expect(db.count()).toBe(0);expect(fetcher).not.toHaveBeenCalled();
 });
 it('bounds streamed body bytes and final prompt bytes before reserving budget',async()=>{
  const db=database(),fetcher=vi.fn();
  const huge=post({...input(),original:'x'.repeat(70_000)});expect((await handleAiListing(huge,env(db.binding),{fetch:fetcher,now:()=>NOW})).status).toBe(413);
  const largeSources=post({...input(),sources:[{description:'あ'.repeat(17_000),sourceUrl:'https://brand.example/product'}]});expect((await handleAiListing(largeSources,env(db.binding),{fetch:fetcher,now:()=>NOW})).status).toBe(413);
  expect(db.count()).toBe(0);expect(fetcher).not.toHaveBeenCalled();
 });
 it('requires an exact origin for POST and rejects unsupported methods',async()=>{
  const db=database(),fetcher=vi.fn();
  for(const origin of ['',ORIGIN+'.evil.test','https://other.example'])expect((await handleAiListing(post(input(),{Origin:origin}),env(db.binding),{fetch:fetcher,now:()=>NOW})).status).toBe(403);
  expect((await handleAiListing(new Request(ORIGIN+'/api/ai-listing',{method:'DELETE'}),env(db.binding),{fetch:fetcher,now:()=>NOW})).status).toBe(405);expect(fetcher).not.toHaveBeenCalled();
 });
});

describe('GPT conservative durable usage ledger',()=>{
 it('GET reports readiness with no provider call or key disclosure',async()=>{
  const db=database(),fetcher=vi.fn();const r=await handleAiListing(new Request(ORIGIN+'/api/ai-listing'),env(db.binding),{fetch:fetcher,now:()=>NOW});const body=await r.text();
  expect(JSON.parse(body).status).toMatchObject({enabled:true,maxRequests:100,remainingRequests:100,reservedUsd:0});expect(body).not.toContain(TEST_KEY);expect(fetcher).not.toHaveBeenCalled();
 });
 it('fails closed for missing configuration, expiry, or missing migration',async()=>{
  const db=database(),fetcher=vi.fn();
  for(const patch of [{AI_ENABLED:'false'},{OPENAI_API_KEY:''},{AI_DB:undefined},{AI_CREDIT_EXPIRES_AT:'not-a-date'},{AI_BUDGET_USD:''},{AI_BUDGET_USD:'0.01'}]){
   const r=await handleAiListing(post(),{...env(db.binding),...patch},{fetch:fetcher,now:()=>NOW});expect(r.status).toBe(503);
  }
  const expired=await handleAiListing(post(),env(db.binding),{fetch:fetcher,now:()=>Date.parse(AI_HARD_STOP)});expect(expired.status).toBe(503);
  const nearExpiry=await handleAiListing(post(),env(db.binding),{fetch:fetcher,now:()=>Date.parse(AI_HARD_STOP)-30_000});expect(nearExpiry.status).toBe(503);
  db.sqlite.exec('DROP TABLE ai_generation_requests');expect((await handleAiListing(post(),env(db.binding),{fetch:fetcher,now:()=>NOW})).status).toBe(503);expect(fetcher).not.toHaveBeenCalled();
 });
 it('cannot silently raise the hard budget or extend the credit window through environment values',async()=>{
  const db=database();const r=await handleAiListing(new Request(ORIGIN+'/api/ai-listing'),{...env(db.binding),AI_BUDGET_USD:'1000',AI_CREDIT_EXPIRES_AT:'2027-12-31T00:00:00Z'},{now:()=>NOW});expect((await r.json()).status).toMatchObject({budgetUsd:5,maxRequests:100,expiresAt:AI_HARD_STOP});
 });
 it('admits only one of competing requests at the last slot using the real SQLite statement',async()=>{
  const db=database(),fetcher=vi.fn(async()=>provider());const small={...env(db.binding),AI_BUDGET_USD:'0.05'};
  const responses=await Promise.all(Array.from({length:8},()=>handleAiListing(post(),small,{fetch:fetcher,now:()=>NOW})));
  expect(responses.filter(r=>r.status===200)).toHaveLength(1);expect(db.count()).toBe(1);expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('deduplicates a request ID across concurrent requests and later handler invocations',async()=>{
  const db=database(),fetcher=vi.fn(async()=>provider()),same=input();
  const first=await Promise.all([handleAiListing(post(same),env(db.binding),{fetch:fetcher,now:()=>NOW}),handleAiListing(post(same),env(db.binding),{fetch:fetcher,now:()=>NOW})]);
  expect(first.map(r=>r.status).sort()).toEqual([200,409]);expect((await handleAiListing(post(same),env(db.binding),{fetch:fetcher,now:()=>NOW})).status).toBe(409);expect(db.count()).toBe(1);expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('refuses expiry reached after the durable reservation without calling GPT',async()=>{
  const db=database(),fetcher=vi.fn();let calls=0;const r=await handleAiListing(post(),env(db.binding),{fetch:fetcher,now:()=>++calls<3?NOW:Date.parse(AI_HARD_STOP)});
  expect(r.status).toBe(503);expect(db.count()).toBe(1);expect(fetcher).not.toHaveBeenCalled();
 });
});

describe('GPT provider integration without live API usage',()=>{
 it('rejects omitted collaboration brands but permits case/space/punctuation variants',async()=>{
  const db=database();const bad=await handleAiListing(post(),env(db.binding),{fetch:vi.fn(async()=>provider({...output(),titles:['New Balance 574',...output().titles.slice(1)]})),now:()=>NOW});expect((await bad.json()).error.code).toBe('BRAND_MISSING');
  const variants={...output(),titles:['NEWBALANCE × STONEISLAND 574','New.Balance×Stone-Island 574','New Balance × Stone Island グレー']};const good=await handleAiListing(post(),env(db.binding),{fetch:vi.fn(async()=>provider(variants)),now:()=>NOW});expect(good.status).toBe(200);
  const shortName={...input(),product:{...input().product,brands:['ON']}};const incidental=await handleAiListing(post(shortName),env(db.binding),{fetch:vi.fn(async()=>provider()),now:()=>NOW});expect((await incidental.json()).error.code).toBe('BRAND_MISSING');
 });
 it('uses fixed Responses schema, token bound, no tools/store/retry and a source-labelled result',async()=>{
  const db=database(),fetcher=vi.fn(async()=>provider()),payload=input();payload.sources=[{description:'Suede upper',sourceUrl:'https://brand.example/product'}];
  const response=await handleAiListing(post(payload),env(db.binding),{fetch:fetcher,now:()=>NOW});expect(response.status).toBe(200);
  const result=await response.json();expect(result.data).toMatchObject({...output(),model:AI_MODEL,basis:'원본·공식 설명',searchVolume:'unverified'});expect(result.status.reservedUsd).toBe(.05);
  const [url,init]=fetcher.mock.calls[0] as unknown as [string,RequestInit];const request=JSON.parse(String(init.body));expect(url).toBe('https://api.openai.com/v1/responses');expect(init.redirect).toBe('manual');expect(request).toMatchObject({model:AI_MODEL,max_output_tokens:3000,store:false,reasoning:{effort:'none'},text:{format:{type:'json_schema',strict:true}}});expect(request.tools).toBeUndefined();expect(fetcher).toHaveBeenCalledTimes(1);
  expect(request.text.format.schema.properties).toEqual({titles:{type:'array',items:{type:'string',maxLength:40},minItems:3,maxItems:3},description:{type:'string',maxLength:1000}});
 });
 it('constrains generation to the requested title limit and exposes only fixed validation messages',async()=>{
  const db=database(),payload={...input(),titleLimit:35},fetcher=vi.fn(async()=>provider());
  expect((await handleAiListing(post(payload),env(db.binding),{fetch:fetcher,now:()=>NOW})).status).toBe(200);
  const [,init]=fetcher.mock.calls[0] as unknown as [string,RequestInit];expect(JSON.parse(String(init.body)).text.format.schema.properties.titles.items.maxLength).toBe(35);
  for(const [value,message] of [[null,'작성 결과 형식'],[{...output(),titles:['x'.repeat(41),'二','三']},'상품명 후보'],[{...output(),description:'あ'.repeat(1000)+'a'},'상품 설명']] as const){
   const result=await handleAiListing(post(),env(db.binding),{fetch:vi.fn(async()=>provider(value)),now:()=>NOW});const body=await result.json();expect(body.error.code).toBe('OUTPUT_INVALID');expect(body.error.message).toContain(message);
  }
  const invalidJson={status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:TEST_KEY}]}]};
  const rejected=await handleAiListing(post(),env(db.binding),{fetch:vi.fn(async()=>new Response(JSON.stringify(invalidJson))),now:()=>NOW});const body=await rejected.json();expect(body.error.message).toContain('작성 결과 형식');expect(JSON.stringify(body)).not.toContain(TEST_KEY);expect(db.count()).toBe(5);
 });
 it('removes provider source-status paragraphs and empty headings while preserving product content and direct edits',async()=>{
  const memo='素材の詳細や混率、裏地の有無などは確認できた範囲では明記されていませんが、商品名にある通りデニムジャケットとして展開されています。サイズはSからXXLまで。';
  const description=['デニムジャケットです。','【デザイン】\n胸元のロゴが特徴です。','【素材・ディテール】\n'+memo,'【スタイリング】\nパンツと合わせるのもおすすめです。','【商品詳細】\n裏地はありません。','【その他】'].join('\n\n');
  expect(parseAiListingOutput({...output(),description}).description).toBe(description);
  const db=database(),response=await handleAiListing(post(),env(db.binding),{fetch:vi.fn(async()=>provider({...output(),description})),now:()=>NOW});
  expect(response.status).toBe(200);const generated=(await response.json()).data.description;
  expect(generated).toBe(['デニムジャケットです。','【デザイン】','胸元のロゴが特徴です。','【スタイリング】','パンツと合わせるのもおすすめです。','【商品詳細】','裏地はありません。'].join('\n\n'));
  const clean='【デザイン】\n胸元のロゴが特徴です。\n\n【商品詳細】\n裏地はありません。';
  const unchanged=await handleAiListing(post(),env(db.binding),{fetch:vi.fn(async()=>provider({...output(),description:clean})),now:()=>NOW});expect((await unchanged.json()).data.description).toBe(clean);
  const rejected=await handleAiListing(post(),env(db.binding),{fetch:vi.fn(async()=>provider({...output(),description:'【素材・ディテール】\n'+memo})),now:()=>NOW});expect((await rejected.json()).error).toMatchObject({code:'OUTPUT_INVALID',message:expect.stringContaining('상품 설명이 비어')});
 });
 it('retains reservations after HTTP, network and malformed-output failures without leaking provider secrets',async()=>{
  const db=database();
  const cases=[vi.fn(async()=>new Response('provider says '+TEST_KEY,{status:401})),vi.fn(async()=>{throw new Error(TEST_KEY)}),vi.fn(async()=>new Response('not-json '+TEST_KEY)),vi.fn(async()=>provider({...output(),description:'あ'.repeat(1600)})),vi.fn(async()=>provider(output(),{status:'incomplete',incomplete_details:{reason:'max_output_tokens'}}))];
  for(const fetcher of cases){const r=await handleAiListing(post(),env(db.binding),{fetch:fetcher,now:()=>NOW});expect(r.status).toBe(502);expect(await r.text()).not.toContain(TEST_KEY);expect(fetcher).toHaveBeenCalledTimes(1);}
  expect(db.count()).toBe(cases.length);
 });
 it('rejects refusals, redirects and oversized provider output',async()=>{
  const db=database();
  const refusal={status:'completed',output:[{type:'message',role:'assistant',content:[{type:'refusal',refusal:'not shown'}]}]};
  const refused=await handleAiListing(post(),env(db.binding),{fetch:vi.fn(async()=>new Response(JSON.stringify(refusal))),now:()=>NOW});expect(refused.status).toBe(422);
  for(const providerResponse of [new Response('',{status:302,headers:{Location:'https://untrusted.example'}}),new Response('x'.repeat(100_001))]){
   const fetcher=vi.fn(async()=>providerResponse),r=await handleAiListing(post(),env(db.binding),{fetch:fetcher,now:()=>NOW});expect(r.status).toBe(502);expect(fetcher).toHaveBeenCalledTimes(1);
  }
  expect(db.count()).toBe(3);
 });
 it('aborts a slow provider and conservatively keeps its reservation',async()=>{
  vi.useFakeTimers();const db=database(),fetcher=vi.fn((_url:unknown,init?:RequestInit)=>new Promise<Response>((_resolve,reject)=>init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')))));
  const pending=handleAiListing(post(),env(db.binding),{fetch:fetcher as typeof fetch,now:()=>NOW});await vi.waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));await vi.advanceTimersByTimeAsync(60_001);
  const result=await pending;expect((await result.json()).error.code).toBe('TIMEOUT');expect(db.count()).toBe(1);
 });
});
