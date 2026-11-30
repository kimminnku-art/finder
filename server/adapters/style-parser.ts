import {load} from 'cheerio/slim';
import {imageId,safeImageUrl,type ProductImage} from '../../src/core/research';
export function stylePageUrl(value:string){try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!['kream.co.kr','www.kream.co.kr'].includes(u.hostname)||!/^\/social\/(?:posts\/\d+|products\/\d+(?:\/details)?)\/?$/.test(u.pathname))return '';u.hash='';return u.href;}catch{return '';}}
export function extractStyleHtml(html:string,sourceUrl:string,productUrl=''){
 const source=stylePageUrl(sourceUrl);if(!source)throw new Error('KREAM STYLE 게시물 또는 상품별 STYLE 주소를 입력하세요.');
 const $=load(html),postId=new URL(source).pathname.match(/\/posts\/(\d+)/)?.[1];
 const productId=productUrl.match(/\/products\/(\d+)/)?.[1]||'';
 const now=new Date().toISOString(),images:ProductImage[]=[],seen=new Set<string>();
 const add=(raw:string,postUrl:string,relation:string)=>{const src=safeImageUrl(raw,source);if(!src)return;const u=new URL(src);if(!/(?:^|\.)kream-phinf\.pstatic\.net$/.test(u.hostname)&&!/(?:^|\.)kream\.co\.kr$/.test(u.hostname))return;if(seen.has(src))return;seen.add(src);images.push({id:imageId('style'+postUrl+src),productId,platform:'KREAM STYLE',type:'style',originalUrl:src,thumbnailUrl:src,sourcePageUrl:postUrl,width:null,height:null,order:images.length+1,accessStatus:'unverified',usagePermissionStatus:'unknown',checkedAt:now,matchStatus:relation});};
 const postLinks=new Set<string>();
 if(postId){
  const exact=$(`#p${postId}, [data-post-id="${postId}"]`).first();
  const tags=(scope:any)=>scope.find('a[href]').toArray().some((el:any)=>{try{return new URL($(el).attr('href')||'',source).pathname===`/products/${productId}`;}catch{return false;}});
  const relation=productId&&exact.length&&tags(exact)?'상품 태그 확인':'상품 연결 미확인';
  if(exact.length)exact.find('.social_img img, img.social_img, [data-testid="style-image"]').each((_,el)=>{if($(el).closest('[class*=recommend],[class*=profile],[class*=product]').length)return;add($(el).attr('data-src')||$(el).attr('src')||'',source,relation);});
  $('script[type="application/ld+json"]').each((_,el)=>{try{const data=JSON.parse($(el).text());for(const p of Array.isArray(data)?data:data['@graph']||[data])if(p['@type']==='SocialMediaPosting'&&stylePageUrl(p.url||source)===source){for(const image of Array.isArray(p.image)?p.image:[p.image])if(image)add(typeof image==='string'?image:image.url||image.contentUrl,source,relation);}}catch{}});
  if(!images.length){const canonical=$('link[rel="canonical"]').attr('href')||$('meta[property="og:url"]').attr('content');if(canonical&&stylePageUrl(canonical)===source)add($('meta[property="og:image"]').attr('content')||'',source,'게시물 대표 이미지 · 상품 연결 미확인');}
 }else{
  $('a[href]').each((_,el)=>{const href=$(el).attr('href')||'';let post='';try{post=stylePageUrl(new URL(href,source).href);}catch{}if(!post||!new URL(post).pathname.includes('/posts/'))return;postLinks.add(post);$(el).find('.social_img img, img').each((_,img)=>{if($(img).closest('[class*=profile],[class*=user_box],[class*=product]').length||/프로필|profile/i.test($(img).attr('alt')||''))return;add($(img).attr('data-src')||$(img).attr('src')||'',post,'상품별 STYLE 목록 · 착용 상품 확인 필요');});});
 }
 return {images:images.slice(0,60),posts:[...postLinks].slice(0,20),checkedAt:now,sourceUrl:source,status:images.length?'STYLE 이미지 수집 완료':'현재 HTML에서 STYLE 이미지를 확인하지 못했습니다.'};
}
