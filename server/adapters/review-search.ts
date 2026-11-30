import {load} from 'cheerio/slim';
import {naverMediaRequest} from './naver-media';
import type {NaverEnv} from './naver';
import {imageId,safeImageUrl,type ProductImage} from '../../src/core/research';
import {productEvidence,productQuery,type ProductContext} from '../../src/core/product-context';
export interface ReviewSearchData{identity?:string;images:ProductImage[];posts:{title:string;url:string;snippet:string}[];query:string;warnings:string[];checkedAt:string;status:string}
const clean=(v:unknown)=>typeof v==='string'?load(v).text().replace(/\s+/g,' ').trim():'';
export function reviewImageCandidates(items:any[],p:ProductContext,query:string){const seen=new Set<string>();return items.flatMap((item):ProductImage[]=>{const src=safeImageUrl(item.link),title=clean(item.title),match=productEvidence(p,title);if(!src||seen.has(src)||!match.modelMatched||(!match.sku&&!match.allBrands))return [];seen.add(src);return [{id:imageId('web-review'+src),productId:p.model,platform:'네이버 후기 이미지 검색',type:'web-review',caption:title,originalUrl:src,thumbnailUrl:safeImageUrl(item.thumbnail)||src,sourcePageUrl:'https://search.naver.com/search.naver?where=image&query='+encodeURIComponent(query),width:Number(item.sizewidth)||null,height:Number(item.sizeheight)||null,order:seen.size,accessStatus:'unverified',usagePermissionStatus:'unknown',checkedAt:new Date().toISOString(),matchStatus:match.colorMatched?'상품명·색상 텍스트 일치 · 실제 구매 후기 여부 미확인':'상품명 텍스트 일치 · 색상·실제 후기 여부 미확인'}];}).slice(0,24);}
export async function searchReviews(p:ProductContext,env:NaverEnv,search=(kind:'image'|'blog'|'webkr',query:string)=>naverMediaRequest(kind,query,env)):Promise<ReviewSearchData>{
 const query=productQuery(p),warnings:string[]=[],posts:ReviewSearchData['posts']=[];const queries=[query+' 후기',query+' review',query+' 후기'];
 const results=await Promise.allSettled([search('image',queries[0]),search('image',queries[1]),search('blog',queries[2])]);let images:ProductImage[]=[];
 results.forEach((r,i)=>{if(r.status==='rejected'){warnings.push((i===2?'후기 글 검색':'후기 이미지 검색')+': '+(r.reason as Error).message);return;}if(i<2)images.push(...reviewImageCandidates(r.value,p,queries[i]));else for(const row of r.value){const title=clean(row.title),snippet=clean(row.description),url=safeImageUrl(row.link),match=productEvidence(p,title+' '+snippet);if(url&&match.modelMatched&&(match.sku||match.allBrands))posts.push({title,url,snippet:snippet.slice(0,300)});}});
 images=[...new Map(images.map(i=>[i.originalUrl,i])).values()].slice(0,24).map((i,index)=>({...i,order:index+1}));
 return {images,posts:posts.slice(0,10),query,warnings,checkedAt:new Date().toISOString(),status:images.length?`해당 상품 검색어로 후기 이미지 후보 ${images.length}개 수집`:'상품명과 일치하는 후기 이미지가 없습니다. Google·네이버 검색 링크에서 확인하세요.'};
}
