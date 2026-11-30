import {importProduct,type ImportedProduct} from '../../../src/core/buyma-import';
export const CARD_SELECTOR='#n_ResultList li.product';
export function readCard(card:Element,sourceUrl:string,now=new Date().toISOString()):ImportedProduct|null {
 const link=card.querySelector('.product_name a[href*="/item/"]')||card.querySelector('.product_img a[href*="/item/"]');
 if(!link)return null;
 const url=link.getAttribute('href')||'',match=url.match(/\/item\/(\d{5,12})(?:\/|$)/);if(!match)return null;
 const raw=card.querySelector('.Price_Txt')?.textContent?.normalize('NFKC')||'';
 const amount=raw.match(/[¥￥]\s*([\d,]+)/)?.[1]?.replace(/,/g,'');
 const img=card.querySelector('.product_img img');
 try{return importProduct({id:match[1],url,name:link.textContent?.trim()||img?.getAttribute('alt')||'',brand:card.querySelector('.brandname-text')?.textContent?.trim()||link.getAttribute('brand_name')||'',category:link.getAttribute('category')||'',priceJpy:amount?Number(amount):null,image:img?.getAttribute('data-src')||img?.getAttribute('src')||'',seller:card.querySelector('.product_Buyer a')?.textContent?.trim()||'',sourceUrl,capturedAt:now});}catch{return null;}
}
