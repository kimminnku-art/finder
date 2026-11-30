import {importProduct,isKreamListPath,isKreamRankingPage,type ImportedProduct} from '../../../src/core/buyma-import';

const DETAIL=/^\/products\/([1-9]\d{0,11})\/?$/;
const OTHER_TAB=/\/(?:style|styles|social|profiles?|users?)(?:\/|$)/i;
export function kreamPage(url:string){
 try {
  const u=new URL(url);
  if(u.origin!=='https://kream.co.kr'||u.username||u.password)return null;
  if(DETAIL.test(u.pathname))return 'detail';
  if(isKreamRankingPage(u))return 'list';
  const tab=u.searchParams.get('tab')||'';
  if(isKreamListPath(u.pathname)&&!OTHER_TAB.test(u.pathname)&&!/^(?:style|social|profile|user)s?$/i.test(tab))return 'list';
 }catch{}
 return null;
}
export const KREAM_CARDS='a.product_card[href], .product_card a.product_card_link[href], .product_item a.item_inner[href], a.home-ranking-product-item[href]';
const clean=(s:string|null|undefined)=>(s||'').replace(/\s+/g,' ').trim();
const value=(scope:ParentNode,selector:string)=>clean(scope.querySelector(selector)?.textContent);
function won(scope:ParentNode|null){
 if(!scope)return null;
 const matches=[...scope.querySelectorAll('p,span,strong,em')].filter(el=>!el.closest('del,s')&&!el.children.length)
  .map(el=>clean(el.textContent)).filter(s=>/^[\d,]+\s*원$/.test(s));
 const raw=matches[0]||clean(scope.textContent);
 return /^[\d,]+\s*원$/.test(raw)?Number(raw.replace(/[,원\s]/g,'')):null;
}
function snapshot(url:URL,sourceUrl:string,name:string,brand:string,image:string,priceKrw:number|null){
 const id=url.pathname.match(DETAIL)?.[1];
 if(url.origin!=='https://kream.co.kr'||url.username||url.password||!id||!name)return null;
 try{return importProduct({source:'kream',id,url:url.origin+'/products/'+id,sourceUrl,name,brand,image,priceKrw,priceJpy:null,seller:'',category:'',capturedAt:new Date().toISOString()});}catch{return null;}
}
export function readKreamCard(link:Element,sourceUrl:string){
 if(kreamPage(sourceUrl)!=='list')return null;
 const href=link.getAttribute('href');if(!href)return null;
 let url:URL;try{url=new URL(href,sourceUrl);}catch{return null;}
 const image=link.querySelector<HTMLImageElement>('.thumbnail img,.product img,img');
 const name=value(link,'.text-product-name,.layout_list_vertical .text_body p.text-element:not(.semibold),.product_info_area .name,.info_box .name')||clean(image?.alt);
 const brand=value(link,'.layout_list_vertical .text_body p.semibold,.brand-text,.brand-name,.product_brand .brand');
 return snapshot(url,sourceUrl,name,brand,image?.currentSrc||image?.getAttribute('data-src')||image?.src||'',won(link.querySelector('.text-price,.price-info-container,.price .amount')));
}
export function readKreamDetail(doc:Document,sourceUrl:string,verify?:{previous:ImportedProduct|null}){
 if(kreamPage(sourceUrl)!=='detail')return null;
 const url=new URL(sourceUrl);
 const meta=(property:string)=>clean(doc.querySelector('meta[property="'+property+'"]')?.getAttribute('content'));
 const path=url.pathname.replace(/\/$/,'');
 const references=[meta('og:url'),doc.querySelector('link[rel="canonical"]')?.getAttribute('href')].filter(Boolean);
 const matchesPath=references.some(ref=>{
  try{const identity=new URL(ref!,sourceUrl);return identity.origin===url.origin&&identity.pathname.replace(/\/$/,'')===path;}catch{return false;}
 });
 // The visible similar-products link tracks the current color even when the head metadata lags.
 const similarPath='/products/image-search/'+path.split('/')[2];
 const hasCurrentSimilarLink=!!verify&&!!doc.querySelector(`a[href="${similarPath}"],a[href="${url.origin+similarPath}"]`);
 if(verify&&!hasCurrentSimilarLink&&doc.querySelector('a[href^="/products/image-search/"],a[href^="https://kream.co.kr/products/image-search/"]'))return null;
 if(!matchesPath&&!hasCurrentSimilarLink&&(verify||references.length))return null;
 // KREAM's main gallery labels the first image “한글명(English name) - 1”.
 // Ignore thumbnails belonging to linked recommendations or social posts.
 const gallery=[...doc.querySelectorAll<HTMLImageElement>('img[alt$=" - 1"]')].find(img=>!img.closest('a.product_card,[class*="recommend"],a[href*="/social/"]'));
 const photoName=clean(gallery?.alt).replace(/\s+-\s+1$/,'');
 const title=meta('og:title').replace(/(?:\s*정품 안심 거래)?\s*\|\s*KREAM\s*$/i,'').trim();
 const visibleTitle=value(doc,'.main_title_box .sub_title,.product_detail .product_title');
 const galleryImage=gallery?.currentSrc||gallery?.src||'';
 if(verify){
  const previous=verify.previous;
  const newGallery=!!previous&&!!photoName&&!!galleryImage&&photoName!==previous.name&&galleryImage!==previous.image;
  const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu,'');
  const names=[photoName,...photoName.split(/[()（）]/)].map(normalize).filter(Boolean);
  const agreesWithGallery=[title,visibleTitle].some(s=>s&&names.includes(normalize(s)));
  if(previous&&photoName===previous.name&&galleryImage===previous.image)return null;
  if(!newGallery&&!agreesWithGallery)return null;
 }
 const name=photoName||title||visibleTitle;
 if(!name||/^KREAM$|^크림$/i.test(name))return null;
 return snapshot(url,sourceUrl,name,value(doc,'.main_title_box a.brand,.product_info a[href^="/brands/"]'),galleryImage||meta('og:image'),won(doc.querySelector('.detail_price .amount')));
}

// A client-side route can change before the old gallery and metadata are replaced.
// On those routes, read the public document for the clicked product itself.
export async function loadKreamDetailForSelection(sourceUrl:string,signal:AbortSignal){
 if(kreamPage(sourceUrl)!=='detail')throw new Error('KREAM 상품 상세 주소를 확인하세요.');
 const url=new URL(sourceUrl);
 const productUrl=url.origin+url.pathname.replace(/\/$/,'');
 const response=await fetch(productUrl,{signal,credentials:'same-origin',redirect:'error',headers:{Accept:'text/html'}});
 if(response.ok&&response.url===productUrl){
  const doc=new DOMParser().parseFromString(await response.text(),'text/html');
  const product=readKreamDetail(doc,productUrl);
  if(product)return product;
 }
 throw new Error('이 상품의 정보를 아직 확인할 수 없습니다. 잠시 후 ‘이 상품 담기’를 다시 눌러주세요.');
}

export async function resolveKreamDetail(doc:Document,sourceUrl:string,previous:ImportedProduct|null,signal:AbortSignal){
 let fetched:ImportedProduct|null=null;
 // Give the visible gallery time to settle before requesting the product document.
 // If the document request fails, the live page can still finish rendering.
 for(let poll=0;!signal.aborted;poll++){
  const live=readKreamDetail(doc,sourceUrl,{previous});
  if(live)return live;
  if(fetched)return fetched;
  if(poll===2)void loadKreamDetailForSelection(sourceUrl,signal).then(p=>{fetched=p;}).catch(()=>{});
  await new Promise(resolve=>setTimeout(resolve,120));
 }
 throw new Error('상품 정보 확인이 중단되었습니다.');
}
