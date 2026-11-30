/** Canonical KREAM reference URL. An applied external supplier is stored separately by size. */
export function normalizePurchaseUrl(value:unknown):string{
 if(value===undefined||value==='')return '';
 if(typeof value!=='string'||value.length>2000||/[\u0000-\u001f\u007f]/.test(value))throw Error('구매처 URL은 KREAM 상품 상세 주소로 입력하세요.');
 const text=value.trim();if(!text)return '';
 let url:URL;try{url=new URL(text);}catch{throw Error('구매처 URL은 KREAM 상품 상세 주소로 입력하세요.');}
 const id=url.pathname.match(/^\/products\/([1-9]\d{0,11})\/?$/)?.[1];
 if(url.protocol!=='https:'||!['kream.co.kr','www.kream.co.kr'].includes(url.hostname)||url.port||url.username||url.password||!id)throw Error('구매처 URL은 https://kream.co.kr/products/상품번호 형식이어야 합니다.');
 return 'https://kream.co.kr/products/'+id;
}

export function validShopPurchaseUrl(value:string):boolean{
 if(value.length>2048||/[\s\u0000-\u001f\u007f]/.test(value))return false;
 try{
  const u=new URL(value);
  return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.')&&
   !/(?:^|\.)(?:buyma\.com|kream\.co\.kr|localhost|local|internal)$/.test(u.hostname)&&!/^([0-9.]+)$/.test(u.hostname);
 }catch{return false;}
}

export function linkedPurchaseUrl(source:{product:{url:string};kurl?:string;candidate?:{url:string}|null}):string{
 // A color clone's own KREAM identity wins over an inherited parent link.
 try{const own=normalizePurchaseUrl(source.product.url);if(own)return own;}catch{/* BUYMA reference product. */}
 if(source.kurl?.trim()){
  // Keep an invalid explicitly linked URL visible to CSV validation. Do not
  // silently substitute another product from the candidate field.
  try{return normalizePurchaseUrl(source.kurl);}catch{return source.kurl;}
 }
 try{return normalizePurchaseUrl(source.candidate?.url);}catch{/* Unconfirmed/reference candidate. */}
 return '';
}
