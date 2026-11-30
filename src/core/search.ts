import {brandNames} from './brands';
import type {Product} from './types';

const clean = (s:string) => s.normalize('NFKC')
 .replace(/【[^】]*】/g,' ').replace(/正規品|送料|関税込|人気|国内発送/g,' ')
 .replace(/[^\p{L}\p{N} ._-]/gu,' ').replace(/\s+/g,' ').trim();
const unique = (values:string[]) => {
 const seen = new Set<string>();
 return values.map(s=>s.trim().slice(0,150)).filter(s=>{
  const key=s.toLocaleLowerCase();
  if(!s||seen.has(key))return false;
  seen.add(key);return true;
 });
};
const codeVariants = (s:string) => [s,s.replace(/\s+/g,'-')];

export function searchQueries(p:Product):string[]{
 const brand=brandNames(p).join(' ');
 const named=clean(p.name).replace(new RegExp('^'+p.brand.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*','i'),'');
 const codes=[...(p.searchHints||[]),...(/\d/.test(p.model)?[p.model]:[])].map(clean).filter(Boolean);
 return unique([
  ...(brandNames(p).length>1&&/^\d{1,4}$/.test(p.model)?[[brand,named].filter(Boolean).join(' '),[brand,p.model,p.color].filter(Boolean).join(' ')]:[]),
  ...codes.flatMap(code=>[[brand,code].filter(Boolean).join(' '),...codeVariants(code)]),
  [brand,named].filter(Boolean).join(' '),named,
  [brand,p.model,p.color].filter(Boolean).join(' ')
 ].map(clean)).slice(0,4);
}

// At most three requests, even if the client supplies more alternatives.
export function searchPlan(query:string,alternatives:string[]=[]):string[]{
 const codes=(query.match(/\b(?=[a-z0-9]*[a-z])(?=[a-z0-9]*\d)[a-z0-9]{4,}(?:[-\s]+\d{3,})?\b/gi)||[])
  .filter(s=>s.replace(/[^a-z0-9]/gi,'').length>=6);
 return unique([query,...alternatives,...codes.flatMap(codeVariants),query+' 크림']).slice(0,3);
}

const compact=(s:string)=>s.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function searchRelevance(p:Product,query:string){
 const terms=unique(query.replace(/site:\S+/gi,' ').split(/[^\p{L}\p{N}]+/u)).filter(s=>s.length>=2&&!/^(크림|kream)$/i.test(s));
 const title=compact(p.name),snippet=compact(p.searchEvidence?.snippet||'');
 const matchedTerms=terms.filter(term=>title.includes(compact(term))||snippet.includes(compact(term)));
 const identifiers=terms.filter(term=>/\d/.test(term));
 const score=terms.reduce((sum,term)=>sum+(title.includes(compact(term))?2:snippet.includes(compact(term))?1:0)*(/\d/.test(term)?8:2),0);
 // This is a stopping/ranking heuristic, never an identity verdict.
 const strong=(terms.length>1&&terms.every(term=>title.includes(compact(term))))||
  (identifiers.some(term=>term.length>=6)&&identifiers.every(term=>title.includes(compact(term))));
 const relevant=identifiers.length?identifiers.every(term=>matchedTerms.includes(term)):matchedTerms.length>0;
 return {score,matchedTerms,strong,relevant};
}

export function rankSearchCandidates(candidates:Product[],query:string):Product[]{
 return candidates.map((product,index)=>({product,index,...searchRelevance(product,query)}))
  .filter(result=>result.relevant||!!result.product.searchEvidence?.query)
  .sort((a,b)=>b.score-a.score||a.index-b.index)
  .slice(0,10).map(({product,matchedTerms})=>({...product,searchEvidence:{...product.searchEvidence,snippet:product.searchEvidence?.snippet||'',matchedTerms}}));
}
