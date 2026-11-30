import {detectBrands} from '../../src/core/brands';
import {extractResearch} from './research';
import {load} from 'cheerio/slim';
import {emptyProduct,type Product} from '../../src/core/types';
import {inferCategory} from '../../src/core/category';
const str=(x:unknown):string=>typeof x==='string'?x:'';
export function parseProduct(html:string,url:string,platform:string):Product{
 const $=load(html);let items:any[]=[];const breadcrumbs:string[]=[];
 function visit(o:any){if(!o||typeof o!=='object')return;if(Array.isArray(o)){o.forEach(visit);return;}const types=[o['@type']].flat();if(types.some(t=>['Product','ProductGroup'].includes(t)))items.push(o);if(types.includes('BreadcrumbList')&&Array.isArray(o.itemListElement))breadcrumbs.push(...[...o.itemListElement].sort((a,b)=>(Number(b.position)||0)-(Number(a.position)||0)).map(b=>str(b.name)||str(b.item?.name)).filter(Boolean));if(o['@graph'])visit(o['@graph']);}
 $('script[type="application/ld+json"]').each((_,e)=>{try{visit(JSON.parse($(e).text()))}catch{}});
 const p=items.find(p=>p['@type']==='ProductGroup')||items[0]||{};
 const meta=(n:string)=>$(`meta[property="${n}"]`).attr('content')||'';
 const text=$('body').text().replace(/\s+/g,' ');
 const original=meta('og:title')||str(p.name)||$('title').text();
 const desc=meta('og:description')||str(p.description);
 let model='';$('dl').each((_,el)=>{if(/ブランド品番/.test($(el).find('dt').text()))model=$(el).find('dd').text().replace(/\s+/g,' ').trim()});
 model=model||str(p.mpn)||str(p.model)||(platform==='kream'?str(p.sku):'')||(text.match(/(?:모델번호|品番|モデル番号)\s*[:：]?\s*([A-Z0-9][A-Z0-9._-]{3,35})/i)?.[1]||'');
 const brand=typeof p.brand==='object'?str(p.brand?.name):str(p.brand);
 const sizes=Array.from(new Set<string>((p.hasVariant||[]).map((v:any)=>str(v.size)).filter(Boolean)));
 const name=(desc.match(/商品名[:：]\s*([^\n★]+)/)?.[1]||original).replace(/【BUYMA】/g,'').replace(/★(?:送料・関税込|送料込|関税込)★/g,' ').replace(/★/g,' ').replace(/\s+/g,' ').trim();
 const color=str(p.color)||str(p.hasVariant?.[0]?.color)||desc.match(/(?:色|カラー)[:：]\s*([^\n★]+)/)?.[1]?.trim()||text.match(/색상\s+(.+?)(?=\s+(?:계좌|발매|사이즈|혜택))/)?.[1]||'';
 const categoryTexts=(Array.isArray(p.category)?p.category:[p.category]).flatMap((c:unknown)=>(str(c)||str(c&&typeof c==='object'&&'name' in c?c.name:'')).split(/\s*(?:>|›|\/|→)\s*/).reverse()).filter(Boolean);
 const visibleBreadcrumbs=$('[itemtype*="BreadcrumbList"] [itemprop="name"],nav[aria-label="breadcrumb"] a,nav[aria-label="Breadcrumb"] a,.breadcrumb a,.breadcrumbs a').map((_,el)=>$(el).text().trim()).get().reverse();
 const classification=inferCategory({categoryTexts,breadcrumbs:[...breadcrumbs,...visibleBreadcrumbs],titles:[name,original]});const category=classification.category;
 const image=meta('og:image')||str(Array.isArray(p.image)?p.image[0]:p.image);
 const result:Product={...emptyProduct(),platform,url,brand:brand||desc.match(/ブランド[:：]\s*([^\n★]+)/)?.[1]?.trim()||'',name,originalName:original,model,color,category,image:/^https:\/\//.test(image)?image:'',sizes,fetchedAt:new Date().toISOString()};
 result.brands=detectBrands(p.brand||result.brand,original+' '+name);result.brand=result.brands.map(b=>b.name).join(' × ');
 for(const k of ['brand','name','originalName','model','color','category','image','sizes'])if((result as any)[k]?.length)result.provenance[k]='공개 페이지';
 result.provenance.category=classification.source;
 if(platform==='buyma'||platform==='kream')result.research=extractResearch(html,url,platform);
 result.listingId=url.match(/\/(?:item|products)\/(\d+)/)?.[1]||'';result.englishName=/^[A-Za-z]/.test(name)?name:'';result.koreanName=/[가-힣]/.test(name)?name:'';result.sku=str(p.mpn)||model;
 return result;
}
export function parseBuyma(html:string,url:string){
 const p=parseProduct(html,url,'buyma');
 // Search hints are not verified manufacturer identifiers. Restrict inference to the seller's product comment.
 const $=load(html);const comment=$('.item_main_tabcontent_inner').text();
 // Use only this product's category block, never navigation or related products.
 $('#s_cate dd a[href]').each((_,el)=>{try{const u=new URL($(el).attr('href')||'',url),id=u.pathname.match(/^\/r\/-C(\d+)\/$/)?.[1];if(id&&['www.buyma.com','buyma.com'].includes(u.hostname)){p.buymaCategoryId=id;p.provenance.buymaCategoryId='BUYMA 원본 카테고리 · '+$(el).text().trim();}}catch{}});
 if(/ferragamo/i.test(p.brand)){const hints=[...comment.matchAll(/\b(\d{2})\s*([A-Z]\d{3})[ -]+(\d{6,7})\b/g)].map(m=>m[1]+m[2]+' '+m[3]);p.searchHints=[...new Set(hints)];}

 // BUYMA master_size is a broad bucket. Prefer the seller's actual option names.
 const exact:string[]=[];for(const m of html.matchAll(/"size_name"\s*:\s*("(?:\\.|[^"\\])*")/g)){try{const s=JSON.parse(m[1]).replace(/\s*[（(].*$/,'').trim();if(s&&s.length<40)exact.push(s);}catch{}}
 if(exact.length){p.sizes=[...new Set(exact)];p.provenance.sizes='공개 페이지 · 실제 옵션명 (재고 보장 아님)';}return p;
}
export function parseKream(html:string,url:string){const p=parseProduct(html,url,'kream');const $=load(html); $('script[type="application/ld+json"]').each((_,e)=>{try{const data=JSON.parse($(e).text());if(data['@type']==='Product'&&typeof data.name==='string'&&/[A-Za-z]/.test(data.name))p.originalName=data.name;}catch{}});const t=$('body').text().replace(/\s+/g,' ');if(!p.brand&&/Salomon/.test(p.name))p.brand='Salomon';
 // Only a size chart or explicitly structured variant is treated as size evidence; reviews are excluded.
 $('table').each((_,el)=>{const table=$(el).text();if(/총장|어깨|사이즈/.test(table))p.sizes.push(...(table.match(/\b(?:XXS|XS|S|M|L|XL|XXL|XXXL)\b/g)||[]))});
 p.sizes=[...new Set(p.sizes)];if(!p.model)p.model=t.match(/모델번호\s*([A-Z0-9_-]+)/i)?.[1]||'';return p;}
export function candidateUrls(html:string){const $=load(html);const found:string[]=[];$('a[href]').each((_,e)=>{try{const u=new URL($(e).attr('href')||'','https://kream.co.kr');if(u.protocol==='https:'&&['kream.co.kr','www.kream.co.kr'].includes(u.hostname)&&/^\/products\/\d+\/?$/.test(u.pathname))found.push('https://kream.co.kr'+u.pathname.replace(/\/$/,''));}catch{}});return [...new Set(found)].slice(0,5);}
