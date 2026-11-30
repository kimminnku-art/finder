import {analysisWorkspace,type AnalysisResult} from './import-analysis';
import type {ImportedProduct} from './buyma-import';
import type {BatchWorkspace} from './batch-listing';
import {emptyProduct,type Product} from './types';
import {match} from './calculations';
import {buymaUrl} from './buyma-import';
import {kreamProductUrl} from './sheet-import';

export type PhotoResult={saved:number;existing:number;failed:number;total:number;warnings:string[]};
export async function analyzeSheetItem(item:ImportedProduct,previous:AnalysisResult|null,base:BatchWorkspace,api:(action:string,body:unknown)=>Promise<any>,collect:(product:Product,kreamUrl:string)=>Promise<PhotoResult>,options:{deferPhotos?:boolean}={}):Promise<AnalysisResult>{
 if(!item.sheet)throw Error('시트 출처가 없습니다.');
 const linkedUrl=kreamProductUrl(item.sheet.kreamUrl),warnings:string[]=[];
 const d=previous?null:await api('analyze',{url:item.url});
 const p=previous?.workspace.product||d.product as Product;
 if(buymaUrl(p.url)!==item.url)throw Error('BUYMA 분석 결과의 상품 번호가 다릅니다.');
 const workspace=previous?structuredClone(previous.workspace):analysisWorkspace(p,base);
 let found=previous?.candidates||[],linked=false,photoCount=0,photoFailed=0,complete=false;
 warnings.push(...(previous?.warnings.filter(w=>!w.startsWith('시트 연결:'))||d.warnings||[]));
 try{
  if(workspace.candidate?.url&&kreamProductUrl(workspace.candidate.url)!==linkedUrl)throw Error('기존에 연결한 KREAM 상품과 시트 링크가 다릅니다. 기존 연결과 편집 내용을 유지합니다. 분석 작업실에서 링크를 확인하세요.');
  const detail=workspace.candidate?.platform==='kream'?workspace.candidate:(await api('product',{url:linkedUrl})).product as Product;
  if(kreamProductUrl(detail.url)!==linkedUrl)throw Error('KREAM 응답의 상품 번호가 시트 링크와 다릅니다.');
  const comparison=match(p,detail);
  if(comparison.status==='일치하지 않음')throw Error('BUYMA와 KREAM 상품 정보가 다릅니다: '+comparison.reason);
  workspace.candidate=detail;workspace.kurl=linkedUrl;found=[detail];linked=true;
  // Existing edited sizes/prices stay intact. New records use the source BUYMA sizes.
  if(!workspace.rows.length&&detail.sizes.length){workspace.rows=detail.sizes.map(size=>({size,amount:null,kind:'instant-buy',source:'unavailable',sourceUrl:linkedUrl,observedAt:null,note:'구매가 입력 필요'}));workspace.selected=workspace.rows[0].size;}
  if(comparison.status!=='정확히 일치')warnings.push('시트 연결: 지정한 상품 링크입니다. 등록 전 모델·색상을 확인하세요. '+comparison.reason);
 }catch(e){warnings.push('시트 연결: '+(e as Error).message);if(!workspace.candidate){workspace.kurl=linkedUrl;workspace.candidate={...emptyProduct(),url:linkedUrl,provenance:{url:'시트 지정 링크 · 상품 상세 확인 필요'}};}}
 // Detail images carry their own product-ID verification; a metadata outage should not block them.
 const conflicting=warnings.some(w=>/기존에 연결한|상품 정보가 다릅니다|상품 번호가/.test(w));
 if(!conflicting&&!options.deferPhotos)try{const photos=await collect(p,linkedUrl);photoCount=photos.saved+photos.existing;photoFailed=photos.failed;complete=linked&&photos.failed===0&&photos.total>0;warnings.push(...photos.warnings.map(w=>'시트 연결: '+w));}catch(e){warnings.push('시트 연결: 상세 사진 '+(e as Error).message);photoFailed=1;}
 if(!workspace.rows.length)warnings.push('시트 연결: 사이즈를 확인하지 못했습니다. 등록 준비에서 입력하세요.');
 return {workspace,candidates:found,warnings:[...new Set(warnings)],sheet:{kreamUrl:linkedUrl,linked,photoCount,photoFailed,complete,...(options.deferPhotos?{photoState:conflicting?'blocked' as const:'queued' as const}:{})}};
}
