import data from '../data/buyma-categories.json';
import {cleanSizeLabel,normalizeSizeName} from './size-rows';
export const buymaCategories=data.categories;
export const buymaReferenceSizes=(categoryId:string):{id:string;name:string}[]=>(data.sizes as Record<string,{id:string;name:string}[]>)[categoryId]||[];
export const buymaCategoryLabel=(id:string)=>{const c=buymaCategories.find(c=>c.id===id);return c?c.path+' / '+c.name:'';};
export function recommendedReferenceSize(categoryId:string,size:string){
 const options=buymaReferenceSizes(categoryId),key=normalizeSizeName(cleanSizeLabel(size)).replace(/\s*\(US\s*\d{1,2}(?:\.5)?\)$/,'');
 // BUYMA requires the numeric unspecified code when this category has no size master.
 if(!options.length&&buymaCategories.some(c=>c.id===categoryId))return '0';
 const exact=options.find(o=>normalizeSizeName(o.name)===key);if(exact)return exact.id;
 if(/^(?:XXXS|XXS|XS|2XS|3XS)$/.test(key))return options.find(o=>o.name==='XS以下')?.id||'';
 if(/^(?:XL|XXL|XXXL|[2-9]XL)$/.test(key))return options.find(o=>o.name==='XL以上')?.id||'';
 if(/^(?:FREE|ONE SIZE|ONESIZE)$/.test(key))return options.find(o=>/^(?:指定なし|FREE|ONE SIZE)$/.test(o.name))?.id||'';
 // A bare 1/2/3 clothing label is never treated as a reference-size ID.
 if(options.some(o=>o.name.includes('cm'))&&/^\d+(?:\.\d+)?\s*(?:CM|MM)?$/.test(key)){
  const n=Number.parseFloat(key),cm=key.endsWith('MM')||(!key.endsWith('CM')&&n>=100)?n/10:n;
  return options.find(o=>{const m=o.name.match(/^(\d+(?:\.\d+)?)cm(以下|以上)?$/);return m&&(m[2]==='以下'?cm<=Number(m[1]):m[2]==='以上'?cm>=Number(m[1]):cm===Number(m[1]));})?.id||'';
 }
 return '';
}
export function csvCategoryMatches(query:string){
 const aliases:Record<string,string>={'남성':'メンズ','여성':'レディース','후드':'フーディ','재킷':'ジャケット','자켓':'ジャケット','운동화':'スニーカー','스니커즈':'スニーカー','가방':'バッグ','티셔츠':'Tシャツ','바지':'パンツ','모자':'帽子'};
 const term=(aliases[query.trim()]||query).normalize('NFKC').toLowerCase().trim();
 return term?buymaCategories.filter(c=>(c.id+' '+c.path+' '+c.name).normalize('NFKC').toLowerCase().includes(term)):buymaCategories;
}
