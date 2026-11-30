import {descriptionDraft,factsFromSources,type DescriptionLength,type ListingFact} from './listing';
import type {Product} from './types';
import type {Specification} from './research';

export function writingBasis(original:string,sources:{description:string}[]){
 return sources.length?(original.trim()?'상품 본문 + 선택한 공식 설명 기준':'선택한 공식 설명 + 상품 정보 기준'):original.trim()?'상품 본문 기준 · 공식 설명 미확인':'상품 정보 기준 · 본문·공식 설명 없음';
}
export function shouldWriteDescription(currentBody:string,replace:boolean,bodyAtStart:string){
 // A background response must never overwrite text edited while it was pending.
 return currentBody===bodyAtStart&&(replace||!currentBody.trim());
}
export function composeListing(p:Product,original:string,sources:{description:string;sourceUrl:string}[],specs:Specification[],options:{model:string;length:DescriptionLength;extra:string;currentBody:string;replace:boolean;bodyAtStart:string}){
 const usable=sources.filter(s=>s.description.trim());
 const facts=factsFromSources(p,original,usable,usable.length?specs:specs.filter(s=>s.source!=='official'));
 for(const [i,line] of options.extra.split('\n').filter(s=>s.trim()).entries())facts.push({key:'custom-'+i,label:'仕様',value:line.trim().slice(0,180),source:'manual',sourceUrl:p.url,evidence:line,selected:true} as ListingFact);
 const wrote=shouldWriteDescription(options.currentBody,options.replace,options.bodyAtStart);
 return {facts,wrote,body:wrote?descriptionDraft(p,options.model,facts,options.length):options.currentBody,basis:writingBasis(original,usable)};
}
