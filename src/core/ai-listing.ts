import {buymaTextLength} from './buyma-description';

export const AI_DESCRIPTION_LIMIT=2000;

export interface AiListingInput {
 requestId:string;
 product:{name:string;brands:string[];model:string;color:string;category:string;url:string};
 original:string;
 sources:{title?:string;description:string;sourceUrl:string}[];
 facts:{label:string;value:string;evidence:string;sourceUrl:string}[];
 excludedFacts?:{label:string;value:string}[];
 length:'concise'|'detailed'|'extended';
 request:string;
 titleLimit?:number;
}
export interface AiListingResult {
 titles:string[];
 description:string;
 model:string;
 basis:string;
 searchVolume:'unverified';
}
export interface AiListingStatus {
 enabled:boolean;
 reason:string;
 budgetUsd:number;
 reservedUsd:number;
 remainingRequests:number;
 maxRequests:number;
 expiresAt:string;
 model:string;
}

/** Validate without truncation: preserving an incomplete generated claim is unsafe. */
export function parseAiListingOutput(value:unknown,titleLimit=60):Pick<AiListingResult,'titles'|'description'> {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('작성 결과 형식을 확인하지 못했습니다.');
 const v=value as Record<string,unknown>;
 if(!Array.isArray(v.titles)||v.titles.length!==3||v.titles.some(t=>typeof t!=='string'||!t.trim()||[...t.trim()].length>Math.min(titleLimit,60)||/[\r\n]/.test(t)))throw new Error('상품명 후보의 형식 또는 글자 수를 확인하지 못했습니다.');
 if(typeof v.description!=='string'||!v.description.trim()||buymaTextLength(v.description.trim())>AI_DESCRIPTION_LIMIT)throw new Error('상품 설명이 비어 있거나 설정한 반각 2,000자 한도를 초과했습니다.');
 return {titles:v.titles.map(t=>(t as string).trim()),description:v.description.trim()};
}
