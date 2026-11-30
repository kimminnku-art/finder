import {handleWebPhotos} from './studio/web-photos';
import {handlePhoto} from './studio/image';
import {handleAiListing,type AiListingEnv} from './ai-listing';
import {publishListingImage,type ListingImageEnv} from './listing-images';
import {readResearchSheet} from './adapters/research-sheet';
// @ts-ignore shared Image Studio server module
import {handleKream} from './studio/kream.mjs';
import {searchReviews} from './adapters/review-search';
import {exchangeRate} from './adapters/exchange';
import {brandLogos,styleResearch} from './adapters/naver-media';
import {officialDescription,discoverOfficial} from './adapters/official-description';
import {naverSearch,type NaverEnv} from './adapters/naver';
import {searchSuppliers,validSupplierRequest} from './adapters/supplier-search';
import {limited,type RateBinding} from './rate-limit';
import {officialResearch,reviewResearch} from './adapters/research';
import {sourceAdapters,marketplaces} from './adapters';
import {validateUrl,FetchError,publicHtml} from './safe-fetch';
import {load} from 'cheerio/slim';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
export async function handleApi(request:Request,env:NaverEnv & ListingImageEnv & AiListingEnv & {RATE_LIMITER?:RateBinding}={}):Promise<Response>{
 if(new URL(request.url).pathname==='/api/ai-listing')return handleAiListing(request,env);
 if(new URL(request.url).pathname==='/api/listing-images')return publishListingImage(request,env);
 const route=new URL(request.url);if(route.pathname.startsWith('/api/studio/')){const origin=request.headers.get('origin');if(origin&&origin!==route.origin)return new Response('Forbidden',{status:403});if(request.method!=='GET')return new Response('Method not allowed',{status:405});if(route.pathname==='/api/studio/image')return handlePhoto(request);if(route.pathname==='/api/studio/web-photos')return handleWebPhotos(request);if(route.pathname==='/api/studio/kream')return handleKream(request);return new Response('Not found',{status:404});}
 const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers});
 if(request.method!=='POST')return json({ok:false,error:{code:'METHOD',message:'POST 요청만 지원합니다.'}},405);
 const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:{code:'ORIGIN',message:'다른 사이트의 요청은 허용되지 않습니다.'}},403);
 if(await limited(request,env.RATE_LIMITER))return json({ok:false,error:{code:'RATE_LIMIT',message:'분당 요청 한도를 초과했습니다. 잠시 후 다시 시도하세요.'}},429);
 try{if(Number(request.headers.get('content-length'))>12000)throw new FetchError('BODY_LIMIT','요청이 너무 큽니다.');const reader=request.body?.getReader();let raw='',size=0;if(reader){const decoder=new TextDecoder();try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>12000)throw new FetchError('BODY_LIMIT','요청이 너무 큽니다.');raw+=decoder.decode(x.value,{stream:true});}}finally{await reader.cancel();}}
 let b:any;try{b=JSON.parse(raw)}catch{throw new FetchError('JSON','올바른 JSON 요청이 아닙니다.');}if(!b||typeof b!=='object')throw new FetchError('JSON','요청 형식 오류');
 const action=new URL(request.url).pathname.split('/').pop();const market=marketplaces[b.platform||'kream'];
 if(action==='exchange-rate')return json({ok:true,data:await exchangeRate()});
 if(action==='supplier-search'){
  if(!validSupplierRequest(b))throw new FetchError('QUERY','검색할 상품과 사이즈별 현재 원가를 확인하세요.');
  return json({ok:true,...await searchSuppliers(b,env)});
 }
 if(action==='research-sheet')return json({ok:true,data:await readResearchSheet({url:b.url,startRow:b.startRow,count:b.count})});
 if(action==='discover-official'||action==='review-search'){const p=b.product;if(!p||['brand','name','originalName','model','color','url'].some(k=>typeof p[k]!=='string'||p[k].length>1000)||p.brands!==undefined&&(!Array.isArray(p.brands)||p.brands.length>10||p.brands.some((v:any)=>!v||typeof v.name!=='string'||v.name.length>80)))throw new FetchError('QUERY','상품 정보 형식이 올바르지 않습니다.');return json({ok:true,data:action==='discover-official'?await discoverOfficial(p,env):await searchReviews(p,env)});}
 if(action==='logos'){if(!Array.isArray(b.brands)||!b.brands.length||b.brands.length>10||b.brands.some((v:unknown)=>typeof v!=='string'||!v.trim()||v.length>80))throw new FetchError('QUERY','브랜드를 1~10개 입력하세요.');return json({ok:true,data:await brandLogos(b.brands,env)});}
 if(action==='style'){if(typeof b.query!=='string'||b.query.length>180||[b.productUrl,b.postUrl].some(v=>v!==undefined&&(typeof v!=='string'||v.length>1000)))throw new FetchError('QUERY','STYLE 검색어와 주소를 확인하세요.');return json({ok:true,data:await styleResearch(b,env)});}
 if(action==='official-source')return json({ok:true,data:await officialDescription(String(b.url||''))});
 if(action==='official')return json({ok:true,data:await officialResearch(String(b.brand||''),String(b.model||''),b.url)});
 if(action==='reviews')return json({ok:true,data:await reviewResearch(String(b.url||''))});
 if(action==='analyze'){const u=validateUrl(String(b.url||''));const a=sourceAdapters.find(x=>x.supports(u));if(!a)throw new FetchError('UNSUPPORTED','현재 BUYMA 상품 URL만 분석합니다.');const p=await a.analyze(u.href);if(!p.name)throw new FetchError('NO_PRODUCT','상품 정보를 찾지 못했습니다. 수동 입력을 이용하세요.');return json({ok:true,product:p,warnings:!p.model?['모델번호를 찾지 못했습니다. 직접 입력하세요.']:[]});}
 if(!market)throw new FetchError('PLATFORM','지원하지 않는 검색 플랫폼');
 if(action==='search'){const query=String(b.query||'').trim();if(!query||query.length>150)throw new FetchError('QUERY','상품명 또는 모델번호를 150자 이내로 입력하세요.');const alternatives=b.alternatives??[];if(!Array.isArray(alternatives)||alternatives.length>3||alternatives.some((q:unknown)=>typeof q!=='string'||!q.trim()||q.length>150))throw new FetchError('QUERY','대체 검색어는 150자 이내로 최대 3개 입력하세요.');const data=await naverSearch(query,env,fetch,alternatives);return json({ok:true,...data,checkedAt:new Date().toISOString()});}
 if(action==='product'){const product=await market.product(String(b.url||''));return json({ok:true,product,...await market.prices(product)});}
 if(action==='weight'){const model=String(b.model||'').toLowerCase();if(b.brand?.toLowerCase()!=='salomon'||!/^ld\d{7}$/.test(model))throw new FetchError('WEIGHT_UNAVAILABLE','이 브랜드·모델의 공식 무게 연동은 아직 없습니다. 추정값 또는 실측값을 입력하세요.');const url='https://salomon.co.kr/products/'+model;const $=load(await publicHtml(url));const t=$('body').text().replace(/\s+/g,' ');const m=t.match(/(XS|S|M|L|XL|XXL)\s*사이즈\s*기준\s*(\d+(?:\.\d+)?)\s*g/i);if(!m)throw new FetchError('WEIGHT_UNAVAILABLE','공식 페이지에서 사이즈별 무게를 확인하지 못했습니다.');return json({ok:true,weight:{grams:Number(m[2]),size:m[1],source:url,checkedAt:new Date().toISOString()}});}
 return json({ok:false,error:{code:'NOT_FOUND',message:'존재하지 않는 API'}},404);
 }catch(e){return json({ok:false,error:{code:e instanceof FetchError?e.code:'SERVER',message:e instanceof FetchError?e.message:'처리 중 오류가 발생했습니다. 수동 입력을 이용하세요.'}},e instanceof FetchError&&['INVALID_URL','UNSUPPORTED_URL','INVALID_PATH','JSON','QUERY','BODY_LIMIT'].includes(e.code)?400:502);}
}
