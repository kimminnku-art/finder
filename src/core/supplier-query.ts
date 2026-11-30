import {brandNames} from './brands';
import type {Product} from './types';

export function supplierSearchText(value?:string){
 const words=value?.normalize('NFKC').match(/[\p{Script=Latin}\p{Script=Hangul}0-9]+(?:[-'’./&+][\p{Script=Latin}\p{Script=Hangul}0-9]+)*/gu);
 return words?.join(' ')??'';
}

export function supplierSearchTerms(product:Pick<Product,'sku'|'model'|'koreanName'|'englishName'|'name'|'originalName'|'brand'|'brands'|'color'>){
 const brands=brandNames(product).map(supplierSearchText).filter(Boolean);
 const fields=[product.sku,product.model,product.koreanName,product.englishName,product.name,product.originalName];
 const identity=(fields.map(supplierSearchText).find(term=>term&&!brands.some(brand=>brand.toLowerCase()===term.toLowerCase()))??'').slice(0,120).trim();
 if(!identity)return {identity:'',query:''};
 const terms=[identity];
 for(const term of [...brands,supplierSearchText(product.color)]){
  if(term&&!terms.join(' ').toLowerCase().includes(term.toLowerCase())&&[...terms,term,'구매'].join(' ').length<=160)terms.push(term);
 }
 return {identity,query:[...terms,'구매'].join(' ')};
}
