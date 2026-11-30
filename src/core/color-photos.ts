import type {Product} from './types';
import {collectImportDetailPhotos,type ImportDetailPhotoResult} from './import-detail-photos';
import {BUYMA_PRODUCT_IMAGE_LIMIT} from './buyma-csv';
// @ts-ignore Shared editor engine and IndexedDB store.
import {productPhotoKey,listProductPhotos,makePhoto,addProductPhotos,updateProductPhotos} from '../../public/studio/product-store.mjs';
// @ts-ignore Shared visible-photo partition used by CSV export.
import {partitionProductPhotos} from '../../public/studio/photo-versions.mjs';
// @ts-ignore Shared editor preset reader.
import {readEditPreset,pickBatchOptions} from '../../public/studio/edit-presets.mjs';
// @ts-ignore Shared local image processor; no paid API.
import {BATCH_DEFAULTS,processBatchImage} from '../../public/studio/batch-core.mjs';

export type ColorPhotoProgress={index:number;total:number;name:string;message:string};
export type ColorPhotoRecord={id:string;productKey:string;name:string;blob:Blob;kind:string;sourceUrl?:string;parentId?:string;order:number;selected:boolean;hidden:boolean;colorCoverPreset?:string;[key:string]:unknown};
type EditOptions=Record<string,unknown>;
type PhotoExtra={kind:'edited';parentId:string;sourceUrl:string;order:number;selected:true;colorCoverPreset:string};
export type ColorPhotoDependencies={
 onProgress?:(progress:ColorPhotoProgress)=>void;
 collect?:(product:Product,url:string,options:{signal:AbortSignal})=>Promise<ImportDetailPhotoResult>;
 list?:(key:string)=>Promise<ColorPhotoRecord[]>;
 readPreset?:(slot:'cover')=>EditOptions|null;
 process?:(file:File,options:EditOptions,context:{signal:AbortSignal;onProgress:(message:string)=>void})=>Promise<{blob:Blob;format:string}>;
 make?:(blob:Blob,name:string,key:string,extra:PhotoExtra)=>Promise<ColorPhotoRecord>;
 add?:(photos:ColorPhotoRecord[],options:{deselectIds:string[]})=>Promise<void>;
 update?:(key:string,changes:{id:string;selected:boolean;keepInCurrent?:boolean}[])=>Promise<void>;
};
export type ColorPhotoResult={count:number;edited:boolean;editedCount:number;failed:number;complete:boolean;warnings:string[]};
const queues=new Map<string,Promise<void>>();
function abort(signal:AbortSignal){if(signal.aborted)throw new DOMException('사진 준비를 중지했습니다. 완료한 편집본은 보관됩니다.','AbortError');}
function sourceKey(value:string|undefined){try{const url=new URL(value||'');url.hash='';url.searchParams.delete('type');url.searchParams.sort();return url.href;}catch{return '';}}
function descendsFrom(photo:ColorPhotoRecord,originalIds:Set<string>,records:ColorPhotoRecord[]){
 const seen=new Set<string>();let parent=photo.parentId;
 while(parent&&!seen.has(parent)){if(originalIds.has(parent))return true;seen.add(parent);parent=records.find(p=>p.id===parent)?.parentId;}
 return false;
}

/** Only collected gallery originals are edited sequentially under their own color's photo key. */
export async function prepareColorPhotos(product:Product,cover:boolean,signal:AbortSignal,dependencies:ColorPhotoDependencies={}):Promise<ColorPhotoResult>{
 const key:string=productPhotoKey(product);
 const task=async()=>{
  abort(signal);
  const collect=dependencies.collect??collectImportDetailPhotos,list=dependencies.list??listProductPhotos,readPreset=dependencies.readPreset??readEditPreset,process=dependencies.process??processBatchImage,make=dependencies.make??makePhoto,add=dependencies.add??addProductPhotos,update=dependencies.update??updateProductPhotos;
  const collection=await collect(product,product.url,{signal});abort(signal);
  const result:ColorPhotoResult={count:0,edited:false,editedCount:0,failed:collection.failed,complete:false,warnings:[...collection.warnings]};
  let records:ColorPhotoRecord[]=(await list(key)).filter((p:ColorPhotoRecord)=>p.productKey===key);abort(signal);
  const gallerySources=collection.gallerySourceUrls?new Set(collection.gallerySourceUrls.map(sourceKey)):null;
  // Older imports identified description originals in their collector-owned filenames.
  // Deselect only those originals and their automatic cover edits; retain bytes and manual edits.
  const descriptionIds=new Set(records.filter(p=>p.kind==='original'&&p.id.startsWith('import-detail:')&&
   (p.sourceGroup==='description'||/^kream-\d+-description-\d+\.[a-z0-9]+$/i.test(p.name))&&
   !gallerySources?.has(sourceKey(p.sourceUrl))).map(p=>p.id));
  const excluded=records.filter(p=>p.selected&&(descriptionIds.has(p.id)||
   (p.kind==='edited'&&!!p.colorCoverPreset&&descendsFrom(p,descriptionIds,records))));
  if(excluded.length){
   abort(signal);await update(key,excluded.map(p=>({id:p.id,selected:false})));abort(signal);
   const excludedIds=new Set(excluded.map(p=>p.id));records=records.map(p=>excludedIds.has(p.id)?{...p,selected:false}:p);
   result.warnings.push(`이전에 자동 수집한 상세설명 사진 ${excluded.length}개를 등록 선택에서 제외했습니다. 보관된 사진은 유지됩니다.`);
  }
  // A successful fresh gallery list is authoritative; uploads and style photos stay untouched.
  const originals=records.filter(p=>p.kind==='original'&&p.id.startsWith('import-detail:')&&!p.hidden&&sourceKey(p.sourceUrl)&&
   !descriptionIds.has(p.id)&&(!gallerySources||gallerySources.has(sourceKey(p.sourceUrl)))).sort((a,b)=>a.order-b.order);
  const groups=new Map<string,ColorPhotoRecord[]>();
  for(const photo of originals){const source=sourceKey(photo.sourceUrl);groups.set(source,[...(groups.get(source)||[]),photo]);}
  result.count=groups.size;
  const incompleteList=collection.warnings.some(w=>/목록이 일부만|앞 \d+장까지만/.test(w));
  if(!result.count){result.warnings.push('편집할 상품 상세 사진이 없습니다. 사진 수집 상태를 확인하세요.');return result;}
  if(!cover){result.complete=result.failed===0&&!incompleteList;return result;}
  // Snapshot once: every photo in this run uses the same validated saved preset.
  const options:EditOptions=pickBatchOptions(readPreset('cover')||BATCH_DEFAULTS),signature=JSON.stringify({version:1,options});
  let index=0;
  for(const [source,group] of groups){
   abort(signal);index++;
   const original=group[0],originalIds=new Set(group.map(p=>p.id));
   const edits=records.filter(p=>p.kind==='edited'&&sourceKey(p.sourceUrl)===source&&descendsFrom(p,originalIds,records));
   const currentIds=new Set((partitionProductPhotos(records).current as ColorPhotoRecord[]).map(p=>p.id));
   const completed=edits.find(p=>currentIds.has(p.id)&&p.colorCoverPreset===signature);
   const progress=(message:string)=>dependencies.onProgress?.({index,total:groups.size,name:original.name,message});
   if(completed){result.editedCount++;progress('저장된 대표 사진용 편집본 유지');continue;}
   progress('대표 사진용 설정 적용 중');
   try{
    const output=await process(new File([original.blob],original.name,{type:original.blob.type}),options,{signal,onProgress:progress});abort(signal);
    // The new edit supersedes the previous active result while processing the intact original pixels.
    const previous=edits.filter(p=>currentIds.has(p.id)).at(-1),parent=previous||original;
    const extra:PhotoExtra={kind:'edited',parentId:parent.id,sourceUrl:source,order:parent.order,selected:true,colorCoverPreset:signature};
    const photo=await make(output.blob,original.name.replace(/\.[^.]+$/,'')+'-cover.'+(output.format==='jpeg'?'jpg':output.format),key,extra);abort(signal);
    if(photo.productKey!==key||photo.parentId!==parent.id||photo.kind!=='edited'||photo.blob!==output.blob||photo.colorCoverPreset!==signature)throw Error('편집본의 상품·원본 연결을 확인하지 못했습니다.');
    const deselectIds=[...new Set([...originalIds,parent.id,...edits.filter(p=>p.selected).map(p=>p.id)])];
    await add([photo],{deselectIds});
    records=records.map(p=>deselectIds.includes(p.id)?{...p,selected:false}:p);records.push(photo);
    result.editedCount++;progress('편집본 저장 · 등록에 포함');
   }catch(error){if(signal.aborted)throw error;result.failed++;result.warnings.push(`${original.name}: 대표 사진용 편집 실패 · ${(error as Error).message||'다시 시도하세요.'}`);progress('편집 실패 · 다시 시도 가능');}
  }
  abort(signal);
  // Reserve the fixed notice slot and any unrelated photos already selected by the user.
  records=(await list(key)).filter((p:ColorPhotoRecord)=>p.productKey===key);abort(signal);
  const current=partitionProductPhotos(records).current as ColorPhotoRecord[],winners:ColorPhotoRecord[]=[],successfulOriginals=new Set<string>();
  for(const [source,group] of groups){const ids=new Set(group.map(p=>p.id));const match=current.find(p=>p.kind==='edited'&&p.colorCoverPreset===signature&&sourceKey(p.sourceUrl)===source&&descendsFrom(p,ids,records));if(match){winners.push(match);for(const id of ids)successfulOriginals.add(id);}}
  const target=(photo:ColorPhotoRecord)=>successfulOriginals.has(photo.id)||descendsFrom(photo,successfulOriginals,records);
  const unrelated=current.filter(p=>p.selected&&!target(p)).length,available=Math.max(0,BUYMA_PRODUCT_IMAGE_LIMIT-unrelated);
  const chosen=new Set(winners.slice(0,available).map(p=>p.id));
  try{
   const changes=records.filter(target).map(p=>({id:p.id,selected:chosen.has(p.id),keepInCurrent:false}));
   abort(signal);await update(key,changes);
  }catch(error){if(signal.aborted)throw error;result.failed++;result.warnings.push('등록 사진 선택을 저장하지 못했습니다. '+(error as Error).message);}
  if(winners.length>available)result.warnings.push(`${result.editedCount}장 편집본을 보관하고 앞 ${chosen.size}장만 등록에 포함했습니다. 상품 사진은 최대 ${BUYMA_PRODUCT_IMAGE_LIMIT}장입니다${unrelated?' (기존 선택 사진 '+unrelated+'장 유지)':''}.`);
  if(!chosen.size){result.failed++;result.warnings.push('등록에 포함할 편집본의 자리가 없습니다. 기존 선택 사진을 확인한 뒤 다시 준비하세요.');}
  result.edited=result.editedCount===result.count;
  result.complete=result.failed===0&&result.edited&&!incompleteList;
  return result;
 };
 // Parallel retries for one color must not create duplicate edits; different colors remain independent.
 const previous=queues.get(key)??Promise.resolve(),run=previous.then(task,task),settled=run.then(()=>{},()=>{});
 queues.set(key,settled);void settled.then(()=>{if(queues.get(key)===settled)queues.delete(key);});return run;
}
