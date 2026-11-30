import {withKreamPriceRow} from './supplier-cost';
import type {Price} from './types';
import {sizeKey,sizeBaseKey,usSizeVariant,cleanSizeLabel,normalizeSizeName,pantsSizeKey,type SizeRowChange} from './size-rows';
export {sizeKey} from './size-rows';
export type OcrBox={x0:number;y0:number;x1:number;y1:number};
export type OcrWord={text:string;confidence:number;bbox:OcrBox;conflict?:boolean;cardId?:string};
export type ImagePrice={id:string;size:string;target:string;matchedSize?:string;amount:number;availability?:'available'|'out-of-stock';position?:{x:number;y:number};confidence:number;selected:boolean;note:string};
const clean=(s:string)=>s.normalize('NFKC').trim().toUpperCase();
const womenShoeNumber=(s:string)=>{const m=clean(s).match(/^W\s*(\d{2,3}(?:\.5)?)\s*(?:CM|MM)?$/);if(!m)return null;const n=Number(m[1]);return n>=20&&n<=35||n>=200&&n<=350?n:null;};
export function matchImageSize(size:string,existing:string[]):{target:string;matchedSize?:string;note:string}{
 const mapped=(original:string,note='')=>({target:cleanSizeLabel(original),matchedSize:original,note:[note,original!==cleanSizeLabel(original)?'추가요금 문구 제외':''].filter(Boolean).join(' · ')});
 const key=sizeKey(size),exact=existing.filter(s=>sizeKey(s)===key);if(exact.length===1)return mapped(exact[0]);
 const women=womenShoeNumber(sizeBaseKey(size)),prefix=women!==null?'W':'',number=(s:string)=>prefix?womenShoeNumber(sizeBaseKey(s)):Number(sizeBaseKey(s));
 const n=women??Number(sizeBaseKey(size)),variant=usSizeVariant(size),asCm=(value:number)=>value>=200&&value<=350?value/10:value;
 const shoe=n>=200&&n<=350||n>=20&&n<=35;
 const sameLength=shoe?existing.filter(s=>{const v=number(s);return v!==null&&asCm(v)===asCm(n);}):[];
 const compatible=sameLength.filter(s=>usSizeVariant(s)===variant);
 if(compatible.length===1)return mapped(compatible[0],`${size} → ${cleanSizeLabel(compatible[0])} 매칭`);
 if(variant){
  const cm=existing.some(s=>{const v=number(s);return v!==null&&v>=20&&v<=35;});
  return {target:`${prefix}${cm?asCm(n):n} (US ${variant})`,note:compatible.length>1?'동일 US 사이즈 후보가 여러 개입니다. 적용할 행을 확인하세요.':sameLength.length?'US 옵션을 구분하여 새 행으로 추가 · US 표기 없는 기존 행은 유지':'US 옵션을 구분하여 새 사이즈로 추가'};
 }
 if(sameLength.length)return {target:key,note:'동일 길이의 사이즈 후보가 여러 개이거나 US 옵션이 있습니다. 적용할 행을 확인하세요.'};
 return {target:key,note:exact.length>1?'동일 사이즈 후보가 여러 개입니다. 적용할 행을 확인하세요.':'새 사이즈로 추가'};
}
export function parseAmount(s:string){const value=clean(s).replace(/^(?:₩|￦|KRW)\s*/,'').replace(/\s*(?:원|KRW)$/,'');if(!/^(?:\d{1,3}(?:[, .]\d{3})+|\d{4,8})$/.test(value))return null;const n=Number(value.replace(/[, .]/g,''));return n>=1000&&n<=99999999?n:null;}
export const isPurchaseBid=(text:string)=>text.normalize('NFKC').replace(/\s+/g,'').trim()==='구매입찰';
function isSize(s:string){return /^(?:ONE\s*SIZE|FREE|XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|[1-5]X|\d{1,3}(?:\.5)?(?:\s*(?:CM|MM))?)$/.test(clean(s))&&(Number.parseFloat(s)<400||Number.isNaN(Number.parseFloat(s)));}
export function ocrSize(text:string){
 const value=clean(text),withoutIcon=value.replace(/^[+⚡#†]+\s*/,'');
 const pants=pantsSizeKey(withoutIcon);if(pants)return pants;
 const women=withoutIcon.match(/^(W\s*\d{2,3}(?:\.5)?\s*(?:CM|MM)?)(?:\s*[([]?\s*US\s*(\d{1,2}(?:\.5)?)\s*[)\]]?)?$/);
 if(women){const n=womenShoeNumber(women[1]);return n===null?null:`W${n}${women[2]?` (US ${women[2]})`:''}`;}
 const compound=withoutIcon.match(/^(\d{2,3}(?:\.5)?)\s*(?:CM|MM)?\s*[([]?\s*US\s*(\d{1,2}(?:\.5)?)\s*[)\]]?$/);
 if(compound&&Number(compound[1])<400)return `${compound[1]} (US ${compound[2]})`;
 return isSize(withoutIcon)?withoutIcon:null;
}
export const priceImageScale=(width:number,height:number)=>Math.min(4,2600/Math.max(width,height));
export function mergeOcrPasses(passes:{words:OcrWord[];scale:number}[]):OcrWord[]{
 const result:OcrWord[]=[];
 const key=(w:OcrWord)=>{const size=ocrSize(w.text),price=parseAmount(w.text);return size!==null?'size:'+size:price!==null?'value:'+price:isPurchaseBid(w.text)?'value:bid':'';};
 const overlaps=(a:OcrBox,b:OcrBox)=>{
  const area=Math.max(0,Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0))*Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0));
  const minimum=Math.min((a.x1-a.x0)*(a.y1-a.y0),(b.x1-b.x0)*(b.y1-b.y0));return minimum>0&&area/minimum>.6;
 };
 for(const pass of passes)for(const original of pass.words){
  if(!key(original)||!Number.isFinite(pass.scale)||pass.scale<=0)continue;
  const b=original.bbox,w={...original,bbox:{x0:b.x0/pass.scale,y0:b.y0/pass.scale,x1:b.x1/pass.scale,y1:b.y1/pass.scale}};
  const same=result.findIndex(x=>key(x)===key(w)&&overlaps(x.bbox,w.bbox));
  if(same>=0){if(w.confidence>result[same].confidence)result[same]={...w,conflict:result[same].conflict||w.conflict};continue;}
  for(const x of result)if(key(x).split(':')[0]===key(w).split(':')[0]&&overlaps(x.bbox,w.bbox)){x.conflict=true;w.conflict=true;}
  result.push(w);
 }
 return result;
}
export function imagePrices(words:OcrWord[],existing:string[]):ImagePrice[]{
 const valid=words.filter(w=>w.text.trim()&&Number.isFinite(w.bbox.x0)&&Number.isFinite(w.bbox.y0));
 const sizes=valid.filter(w=>ocrSize(w.text)!==null),prices=valid.map(w=>({...w,amount:isPurchaseBid(w.text)?0:parseAmount(w.text),unavailable:isPurchaseBid(w.text)})).filter(w=>w.amount!==null);
 const candidates:{size:OcrWord;price:typeof prices[number];score:number}[]=[];
 for(const price of prices)for(const size of sizes){
  if((price.cardId||size.cardId)&&price.cardId!==size.cardId)continue;
  const a=size.bbox,b=price.bbox,h=Math.max(8,a.y1-a.y0,b.y1-b.y0),dx=Math.abs((a.x0+a.x1-b.x0-b.x1)/2),dy=b.y0-a.y1;
  const below=dy>=-h*.2&&dy<=Math.min(100,h*3.5)&&dx<=Math.max(35,(b.x1-b.x0)*.65);
  const beside=!price.unavailable&&Math.abs((a.y0+a.y1-b.y0-b.y1)/2)<h*.55&&b.x0>a.x1&&b.x0-a.x1<500;
  if(below||beside)candidates.push({size,price,score:below?dy+dx*.8:50+(b.x0-a.x1)*.25});
 }
 candidates.sort((a,b)=>a.score-b.score);const usedPrices=new Set<OcrWord>(),usedSizes=new Set<OcrWord>();const pairs:typeof candidates=[];
 for(const c of candidates){if(usedPrices.has(c.price)||usedSizes.has(c.size))continue;usedPrices.add(c.price);usedSizes.add(c.size);pairs.push(c);}
 // Keep preview rows in the image's reading order, even when confidence differs.
 pairs.sort((a,b)=>{const x=a.size.bbox,y=b.size.bbox;return Math.abs(x.y0-y.y0)<Math.min(x.y1-x.y0,y.y1-y.y0)*.6?x.x0-y.x0:x.y0-y.y0;});
 const result:ImagePrice[]=pairs.map((c,i)=>{const size=ocrSize(c.size.text)!,mapped=matchImageSize(size,existing),confidence=Math.min(c.size.confidence,c.price.confidence),conflict=c.size.conflict||c.price.conflict;return {id:String(i),size,target:mapped.target,matchedSize:mapped.matchedSize,amount:c.price.amount!,availability:c.price.unavailable?'out-of-stock':'available',position:{x:c.price.bbox.x0,y:c.price.bbox.y0},confidence,selected:confidence>=65&&!mapped.note.includes('여러')&&!conflict,note:[mapped.note,c.price.unavailable?'구매입찰 · 재고 없음':'',size!==clean(c.size.text)?'사이즈 앞 배송 아이콘 보정':'',conflict?'두 번 읽은 숫자가 다릅니다. 원본을 확인하세요.':'',confidence<65?'인식이 불확실합니다. 숫자를 확인하세요.':''].filter(Boolean).join(' · ')};});
 return resolveImageSizeConflicts(result);
}
// The red-card pass is authoritative for prices; the full Korean pass supplies explicit bidding-only sizes.
export function mergeCardImagePrices(cards:ImagePrice[],full:ImagePrice[]){
 const rows=[...cards,...full.filter(r=>r.availability==='out-of-stock')];
 rows.sort((a,b)=>{const x=a.position,y=b.position;if(!x||!y)return 0;return Math.abs(x.y-y.y)<12?x.x-y.x:x.y-y.y;});
 return resolveImageSizeConflicts(rows.map((r,i)=>({...r,id:String(i)})));
}
export function resolveImageSizeConflicts(result:ImagePrice[]){
 const duplicates=new Set(result.filter((r,i)=>r.target&&result.some((x,j)=>j!==i&&sizeKey(r.target)===sizeKey(x.target))).map(r=>sizeKey(r.target)));
 return result.map(r=>duplicates.has(sizeKey(r.target))?{...r,selected:false,note:'동일 사이즈가 중복 인식됐습니다. 사용할 행 하나를 선택하세요.'}:r);
}
export function applyImagePrices(rows:Price[],input:ImagePrice[],sourceUrl:string,fileName:string,at:string){
 return imagePriceChange(rows,input,sourceUrl,fileName,at).rows;
}
export function imagePriceChange(rows:Price[],input:ImagePrice[],sourceUrl:string,fileName:string,at:string):SizeRowChange{
 const chosen=input.filter(r=>r.selected);if(!chosen.length)throw new Error('적용할 사이즈를 선택하세요.');
 const keys=new Set<string>();for(const r of chosen){const key=sizeKey(r.target);if(!key||keys.has(key))throw new Error('적용할 사이즈가 비어 있거나 중복됩니다.');if(r.availability!=='out-of-stock'&&(!Number.isSafeInteger(r.amount)||r.amount<=0))throw new Error('구매가는 0보다 큰 원화 정수로 입력하세요.');keys.add(key);}
 const used=new Set<string>(),renames:Record<string,string>=Object.create(null);
 const result=chosen.map(item=>{
  const exact=rows.filter(r=>normalizeSizeName(r.size)===normalizeSizeName(item.target));
  const matches=exact.length?exact:rows.filter(r=>sizeKey(r.size)===sizeKey(item.target));
  if(matches.length>1)throw new Error('기존 표에 같은 사이즈가 중복되어 있습니다. 먼저 정리하세요.');
  const original=matches[0]||rows.find(r=>r.size===item.matchedSize);
  if(original&&used.has(original.size))throw new Error('같은 기존 사이즈에 여러 행이 연결됩니다. 적용할 사이즈를 확인하세요.');
  if(original){used.add(original.size);if(original.size!==item.target.trim())renames[original.size]=item.target.trim();}
  const fresh:Price={size:item.target.trim(),amount:item.availability==='out-of-stock'?null:item.amount,availability:item.availability==='out-of-stock'?'out-of-stock':'available',kind:'instant-buy',source:'image',sourceUrl,observedAt:at,note:(item.availability==='out-of-stock'?'구매입찰 · 재고 없음 · ':'')+'가격표 이미지: '+fileName};
  return original?.supplierOffer?withKreamPriceRow(original,fresh):fresh;
 });
 return {rows:[...result,...rows.filter(r=>!used.has(r.size)).map(r=>({...r}))],renames};
}
