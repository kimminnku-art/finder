import {load} from 'cheerio/slim';
import {imageId,safeImageUrl,type ProductImage,type ProductReview,type ResearchData,type Specification} from '../../src/core/research';
import {publicHtml,FetchError,validateUrl} from '../safe-fetch';
const clean=(v:unknown)=>typeof v==='string'?v.replace(/\s+/g,' ').trim():'';
function nodes(html:string){const $=load(html);const result:any[]=[];function walk(v:any,depth=0){if(!v||depth>6)return;if(Array.isArray(v)){v.forEach(x=>walk(x,depth+1));return;}if(typeof v!=='object')return;if(['Product','ProductGroup','Organization','Review'].includes(v['@type']))result.push(v);for(const k of ['@graph','hasVariant','review'])if(v[k])walk(v[k],depth+1)}$('script[type="application/ld+json"]').each((_,e)=>{try{walk(JSON.parse($(e).text()))}catch{}});return result;}
export function extractResearch(html:string,url:string,platform:'buyma'|'kream'|'official'):ResearchData{
 const $=load(html),data=nodes(html);const allProducts=data.filter(v=>['Product','ProductGroup'].includes(v['@type']));const root=allProducts.find(v=>clean(v.url).replace(/\/$/,'')===url.replace(/\/$/,''))||allProducts[0];const products=root?[root,...(Array.isArray(root.hasVariant)?root.hasVariant:[])]:[];const now=new Date().toISOString();const images:ProductImage[]=[];const seen=new Map<string,ProductImage>();const productId=url.match(/\/(?:item|products)\/([^/?]+)/)?.[1]||url;
 function add(raw:unknown,type:ProductImage['type'],source=url,width:number|null=null,height:number|null=null){const value=typeof raw==='object'&&raw?((raw as any).url||(raw as any).contentUrl):raw;const src=safeImageUrl(clean(value),url);if(!src)return;const u=new URL(src);let identity=src;
 if(platform==='buyma'){if(u.hostname!=='cdn-images.buyma.com'||!u.pathname.includes('/imgdata/item/'))return;const id=productId.padStart(10,'0');if(!u.pathname.includes('/'+id+'/'))return;identity=u.origin+u.pathname.replace(/\/[^/]+$/,'');}
 if(type==='kream'&&!/\.(?:pstatic\.net|kream\.co\.kr)$/.test(u.hostname))return;
 const old=seen.get(identity);if(old){if(/\/org\./.test(src))old.originalUrl=src;return;}
 const item:ProductImage={id:imageId(type+identity),productId,platform,type,originalUrl:src,thumbnailUrl:src,sourcePageUrl:source,width,height,order:images.length+1,accessStatus:'unverified',usagePermissionStatus:'unknown',checkedAt:now};images.push(item);seen.set(identity,item);
 }
 const type=platform==='buyma'?'buyma':'kream';
 if(platform!=='official'){
 for(const p of products){for(const image of Array.isArray(p.image)?p.image:p.image?[p.image]:[])add(image,type)}
 add($('meta[property="og:image"]').attr('content'),type);
 const selector=platform==='buyma'?'img[src*="cdn-images.buyma.com/imgdata/item/"]':'.product_images img, .product_image img, .product_detail img, [data-testid="product-images"] img';
 $(selector).each((_,el)=>{if($(el).closest('[class*=recommend],[class*=review],aside,header,footer').length)return;add($(el).attr('data-src')||$(el).attr('src'),type,url,Number($(el).attr('width'))||null,Number($(el).attr('height'))||null)});
 }
 if(platform==='official'){
 for(const o of data.filter(v=>v['@type']==='Organization'))if(o.logo)add(o.logo,'brand-logo');
 $('header img, .header img, [class*=logo] img').each((_,e)=>{const src=$(e).attr('src')||'';if(/salomon/i.test(src)&&/logo/i.test(src))add(src,'brand-logo')});
 $('#product-info img[alt]').each((_,e)=>{if(/사이즈|관리/.test($(e).attr('alt')||''))add($(e).attr('src'),'official')});
 }
 const specifications:Specification[]=[];const aliases:Record<string,[string,string]>={'소재':['material','소재'],'素材':['material','소재'],'material':['material','소재'],'핏':['fit','핏'],'fit':['fit','핏'],'충전재':['fill','충전재'],'제조국':['country','제조국'],'제조년월':['manufactureDate','제조년월'],'취급시 주의사항':['care','관리 방법'],'원산지':['country','제조국'],'색상':['color','색상'],'color':['color','색상'],'모델번호':['model','모델번호'],'브랜드':['brand','브랜드']};
 const put=(label:string,value:string)=>{const info=aliases[label.toLowerCase()]||(/사이즈 기준/.test(label)?['weight','제품 무게']:null);if(!info||!value||value.length>1500||specifications.some(s=>s.key===info[0]&&s.value===value))return;specifications.push({key:info[0],label:info[1],value,source:platform,sourceUrl:url,checkedAt:now,verifiedStatus:'source-confirmed',...(/사이즈 기준/.test(label)?{referenceSize:label.replace(/\s*사이즈 기준/,'')}:{} )})};
 $('table tr').each((_,e)=>{const cells=$(e).children('td,th').map((_,c)=>clean($(c).text())).get();if(cells.length===2)put(cells[0],cells[1]);});
 $('dl').each((_,e)=>{put(clean($(e).find('dt').first().text()),clean($(e).find('dd').first().text()))});
 for(const p of products){for(const k of ['material','color'])if(typeof p[k]==='string')put(k,p[k]);}
 $('table').each((_,el)=>{const table=$(el);if(/총장|어깨너비|가슴단면/.test(table.text())){const value=table.find('tr').map((_,r)=>$(r).children('td,th').map((_,c)=>clean($(c).text())).get().join(' | ')).get().join('\n');if(value.length<6000)specifications.push({key:'sizeChart',label:'사이즈별 실측 (원문 단위 확인)',value,source:platform,sourceUrl:url,checkedAt:now,verifiedStatus:'source-confirmed'});}});
 const descriptionText=(html:unknown)=>{if(typeof html!=='string')return '';const fragment=load(html);fragment('script,style,nav,aside').remove();fragment('br').replaceWith('\n');fragment('p,li,div').append('\n');return fragment.root().text().replace(/[ \t]+/g,' ').replace(/\n\s*\n+/g,'\n').trim();};
 const comment=platform==='buyma'?descriptionText($('.item_main_tabcontent_inner').first().html()||''):'';
 const description=comment||descriptionText(products[0]?.description)||descriptionText($('meta[property="og:description"]').attr('content'));
 const reviews:ProductReview[]=[];
 if(platform==='kream')for(const r of data.filter(v=>v['@type']==='Review')){const link=clean(r.url);let reviewUrl='';try{const u=new URL(link,url);if(u.origin===new URL(url).origin&&link)reviewUrl=u.href}catch{}if(!reviewUrl)continue;const start=images.length;for(const image of Array.isArray(r.image)?r.image:r.image?[r.image]:[])add(image,'review',reviewUrl);const rating=Number(r.reviewRating?.ratingValue);reviews.push({id:imageId(reviewUrl),productId,platform:'kream',reviewUrl,rating:Number.isFinite(rating)&&rating>0&&rating<=5?rating:null,purchasedSize:clean(r.purchasedSize),wearingSize:clean(r.wearingSize),createdAt:clean(r.datePublished),imageIds:images.slice(start).map(i=>i.id)});}
 return {images:images.slice(0,100),reviews,specifications,description:description.slice(0,12000),sourceUrl:url,checkedAt:now,status:'공개 페이지 분석 · 이용 권한 별도 확인'};
}
export async function officialResearch(brand:string,model:string,url?:string){if(brand.trim().toLowerCase()!=='salomon'||!/^ld\d{7}$/i.test(model))throw new FetchError('OFFICIAL_UNSUPPORTED','현재 공식 사이트 자동 연동은 Salomon LD 모델을 지원합니다. 사양·로고를 직접 입력할 수 있습니다.');const expected='https://salomon.co.kr/products/'+model.toLowerCase();if(url&&url.replace(/\/$/,'').toLowerCase()!==expected)throw new FetchError('MODEL_MISMATCH','입력한 공식 URL과 모델번호가 다릅니다.');const html=await publicHtml(expected);const $=load(html);const canonical=$('link[rel="canonical"]').attr('href');if(!canonical||canonical.replace(/\/$/,'').toLowerCase()!==expected)throw new FetchError('MODEL_UNVERIFIED','공식 페이지의 정규 URL과 모델번호를 확인하지 못했습니다.');const result=extractResearch(html,expected,'official');result.specifications.unshift({key:'model',label:'모델번호 (공식 URL 기준)',value:model.toUpperCase(),source:'official',sourceUrl:expected,checkedAt:result.checkedAt,verifiedStatus:'source-confirmed'});return result;}
export async function reviewResearch(url:string){const u=validateUrl(url);if(!/^(www\.)?kream\.co\.kr$/.test(u.hostname)||!/^\/products\/\d+\/reviews\/?$/.test(u.pathname))throw new FetchError('INVALID_REVIEW','KREAM 상품 리뷰 URL만 지원합니다.');const data=extractResearch(await publicHtml(u.href),u.href,'kream');data.images=data.images.filter(i=>i.type==='review');data.status=data.reviews.length?'공개 구조화 리뷰 확인 · 이미지 표시 권한 확인 필요':'공개 구조화 리뷰 없음 · 원문 페이지를 이용하세요.';return data;}
