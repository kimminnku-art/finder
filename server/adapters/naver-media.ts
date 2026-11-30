import {load} from 'cheerio/slim';
import {FetchError,publicHtml} from '../safe-fetch';
import {imageId,safeImageUrl,type ProductImage} from '../../src/core/research';
import {canonicalBrand,manualBrands} from '../../src/core/brands';
import {stylePageUrl,extractStyleHtml} from './style-parser';
import type {NaverEnv} from './naver';
const clean=(v:unknown)=>typeof v==='string'?load(v).text().replace(/\s+/g,' ').trim().slice(0,400):'';
export async function naverMediaRequest(kind:'image'|'webkr'|'blog',query:string,env:NaverEnv,fetcher:typeof fetch=fetch){
 const id=env.NAVER_CLIENT_ID?.trim(),secret=env.NAVER_CLIENT_SECRET?.trim();
 if(!id||!secret)throw new FetchError('NAVER_NOT_CONFIGURED','네이버 API 인증정보가 서버에 없습니다.');
 const url=new URL(`https://naverapihub.apigw.ntruss.com/search/v1/${kind}`);url.searchParams.set('query',query);url.searchParams.set('display','30');url.searchParams.set('sort','sim');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetcher(url,{redirect:'manual',headers:{'X-NCP-APIGW-API-KEY-ID':id,'X-NCP-APIGW-API-KEY':secret,Accept:'application/json'},signal:controller.signal});
  if(!r.ok){await r.body?.cancel();throw new FetchError(`NAVER_${r.status}`,r.status===401||r.status===403?'네이버 API 인증 또는 이미지 검색 권한을 확인하세요.':r.status===429?'네이버 API 호출 한도에 도달했습니다.':`네이버 검색 응답 오류 (${r.status})`);}
  const reader=r.body?.getReader();if(!reader)throw new FetchError('NAVER_RESPONSE','응답이 비어 있습니다.');
  let size=0,text='';const decoder=new TextDecoder();try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1000000)throw new FetchError('NAVER_RESPONSE','검색 응답 크기 제한 초과');text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}finally{await reader.cancel();}
  let data:any;try{data=JSON.parse(text);}catch{throw new FetchError('NAVER_RESPONSE','검색 응답 형식 오류');}if(!Array.isArray(data?.items))throw new FetchError('NAVER_RESPONSE','검색 결과 배열이 없습니다.');return data.items.slice(0,30);
 }catch(e){if(e instanceof FetchError)throw e;throw new FetchError(controller.signal.aborted?'NAVER_TIMEOUT':'NAVER_NETWORK','네이버 검색 요청을 완료하지 못했습니다.');}finally{clearTimeout(timer);}
}
export function searchImageCandidates(items:unknown[],query:string,type:'style'|'brand-logo',brand=''):ProductImage[]{
 const sourcePageUrl='https://search.naver.com/search.naver?where=image&query='+encodeURIComponent(query),seen=new Set<string>();
 return items.flatMap((item:any)=>{const src=safeImageUrl(item?.link);if(!src||seen.has(src))return [];const u=new URL(src);if(type==='style'&&(u.hostname!=='kream-phinf.pstatic.net'||!/^p_/i.test(u.pathname.split('/').pop()||'')))return [];seen.add(src);
  return [{id:imageId(type+brand+src),productId:'',platform:type==='style'?'네이버 STYLE 이미지 후보':'네이버 로고 후보',type,brand,caption:clean(item.title),originalUrl:src,thumbnailUrl:safeImageUrl(item.thumbnail)||src,sourcePageUrl,width:Number(item.sizewidth)||null,height:Number(item.sizeheight)||null,order:seen.size,accessStatus:'unverified' as const,usagePermissionStatus:'unknown' as const,checkedAt:new Date().toISOString(),matchStatus:type==='style'?'게시물·상품 연결 미확인':'공식 로고 여부 미확인'}];
 }).slice(0,type==='style'?20:8);
}
export async function brandLogos(names:string[],env:NaverEnv,fetcher:typeof fetch=fetch){
 const brands=manualBrands(names.join(',')).map(b=>b.name);const groups:{brand:string;images:ProductImage[];error?:string}[]=[];
 for(let offset=0;offset<brands.length;offset+=3){const batch=await Promise.all(brands.slice(offset,offset+3).map(async brand=>{const query=brand+' logo';try{return {brand,images:searchImageCandidates(await naverMediaRequest('image',query,env,fetcher),query,'brand-logo',brand)};}catch(e){return {brand,images:[],error:(e as Error).message};}}));groups.push(...batch);}
 return {groups,images:groups.flatMap(g=>g.images),checkedAt:new Date().toISOString(),status:'브랜드별 네이버 이미지 검색 · 공식 출처와 사용 가능 여부는 별도 확인'};
}
export async function styleResearch(input:{productUrl?:string;postUrl?:string;query:string},env:NaverEnv,fetcher:typeof fetch=fetch,htmlReader=publicHtml){
 const productUrl=input.productUrl||'',id=productUrl.match(/^https:\/\/(?:www\.)?kream\.co\.kr\/products\/(\d+)\/?$/)?.[1];
 const source=input.postUrl?stylePageUrl(input.postUrl):id?`https://kream.co.kr/social/products/${id}?sort=featured`:'';
 if(input.postUrl&&!source)throw new FetchError('INVALID_STYLE','KREAM STYLE 게시물 주소를 확인하세요.');
 const warnings:string[]=[],images:ProductImage[]=[],posts:string[]=[];
 if(source)try{const result=extractStyleHtml(await htmlReader(source),source,productUrl);images.push(...result.images);posts.push(...result.posts);if(!result.images.length)warnings.push(result.status);}catch(e){warnings.push('KREAM 직접 조회: '+(e as Error).message);}
 if(images.length)return {images,posts,warnings,sourceUrl:source,checkedAt:new Date().toISOString(),status:'공개 STYLE 페이지 이미지 수집'};
 if(!input.query)return {images,posts,warnings,sourceUrl:source,checkedAt:new Date().toISOString(),status:'자동 수집 불가 · STYLE 페이지 HTML 가져오기를 이용하세요.'};
 const query=input.query.slice(0,180)+' 크림 스타일';
 const results=await Promise.allSettled([naverMediaRequest('webkr',query,env,fetcher),naverMediaRequest('image',query,env,fetcher)]);
 if(results[0].status==='fulfilled')for(const item of results[0].value){const link=stylePageUrl(item?.link||'');if(link&&new URL(link).pathname.includes('/posts/'))posts.push(link);}else warnings.push('게시물 검색: '+results[0].reason.message);
 if(results[1].status==='fulfilled')images.push(...searchImageCandidates(results[1].value,query,'style'));else warnings.push('이미지 검색: '+results[1].reason.message);
 warnings.push('검색 색인의 이미지는 STYLE 게시물 및 해당 상품과의 연결이 미확인입니다. KREAM 게시물의 상품 태그를 확인하세요.');
 return {images,posts:[...new Set(posts)],warnings,sourceUrl:source,checkedAt:new Date().toISOString(),status:images.length?'네이버 색인에서 찾은 STYLE 이미지 후보':'이미지 자동 수집 불가 · 원문 또는 STYLE 페이지 HTML 가져오기를 이용하세요.'};
}
