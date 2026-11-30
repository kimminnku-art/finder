import {fetchKreamImage} from './kream-transfer.mjs';
import {importFile} from './engine.mjs';
import {BATCH_LIMITS} from './batch-core.mjs';
import {imageURL} from './kream-source.mjs';
import {webImageURL} from './web-photo-source.mjs';

// Keep provenance on the actual File, never on its (non-unique) filename.
const sources=new WeakMap();
export const getKreamFileSource=file=>sources.get(file)||'';
export const isKreamEditFile=file=>sources.has(file);
const check=({signal,isCurrent=()=>true})=>{if(signal?.aborted||!isCurrent())throw new DOMException('사진 가져오기를 취소했어요.','AbortError');};
function sourceUrl(src){
 try{const origin=globalThis.location?.origin||'https://product-finder.invalid',url=new URL(src,origin);
  if(url.origin!==origin||url.username||url.password)return '';
  return url.pathname==='/api/studio/kream'?(imageURL(url.searchParams.get('image'))||''):url.pathname==='/api/studio/web-photos'?(webImageURL(url.searchParams.get('image'))||''):'';
 }catch{return '';}
}
export function validateKreamBatchAddition(existing,incoming){
 const total=existing.length+incoming.length;
 if(total>BATCH_LIMITS.files)throw Error(`기존 일괄 사진 ${existing.length}장과 선택 사진 ${incoming.length}장을 합치면 ${total}장입니다. 합계 20장까지 가능하니 일괄 목록에서 사진을 빼거나 선택을 줄여 주세요.`);
 if([...existing,...incoming].reduce((sum,file)=>sum+file.size,0)>BATCH_LIMITS.inputBytes)throw Error('기존 일괄 사진과 선택한 원본의 합계가 256MB를 넘어요. 목록이나 선택을 줄여 주세요.');
 return total;
}
export function selectionImageError(error,photo,index){
 if(error?.name==='AbortError')return error;
 const number=photo.displayNumber||photo.index+1||index+1;
 return Object.assign(new Error(`목록 ${number}번 사진${photo.postId?' · 게시물 '+photo.postId+(photo.imageNumber?'의 '+photo.imageNumber+'번':''):''}: ${error?.message||'원본을 읽지 못했어요. 이 사진을 제외하거나 원본 페이지에서 확인해 주세요.'}`),{photo:{...photo},selectionIndex:index,code:error?.code});
}
export async function editKreamSelection(photos,{downloadId='',fetchImage=fetchKreamImage,validateFile=importFile,openSingle,openBatch,onProgress=()=>{},signal,isCurrent=()=>true}={}){
 const selection=Array.from(photos,photo=>({...photo})),guard={signal,isCurrent};check(guard);
 if(!selection.length)throw Error('편집할 사진을 선택해 주세요.');
 if(selection.length>BATCH_LIMITS.files)throw Error('바로 편집은 한 번에 20장까지 가능합니다. 선택을 줄여 주세요.');
 const files=[];let bytes=0;
 for(const [index,photo] of selection.entries()){
  check(guard);onProgress(index+1,selection.length);
  try{
  const blob=await fetchImage(photo.src,{signal});check(guard);
  bytes+=blob.size;if(bytes>BATCH_LIMITS.inputBytes)throw Error('선택한 원본의 합계가 256MB를 넘어요. 사진 수를 줄여 주세요.');
  const type=blob.type.split(';')[0].trim().toLowerCase();if(!['image/jpeg','image/png','image/webp'].includes(type))throw Error('JPG, PNG, WebP 원본만 편집할 수 있어요.');
  const stem=`${downloadId.startsWith('web-')?'':'kream-'}${photo.postId||downloadId||'photo'}${photo.group?'-'+photo.group:''}-${String(photo.imageNumber||photo.index+1||index+1).padStart(2,'0')}`.replace(/[^\p{L}\p{N}_. -]/gu,'_').slice(0,120);
  const file=new File([blob],`${stem}.${type==='image/jpeg'?'jpg':type.split('/')[1]}`,{type});
  sources.set(file,sourceUrl(photo.src));files.push(file);
  // Validate all batch inputs before changing its existing list. No re-encoding.
  if(selection.length>1){await validateFile(file);check(guard);}
  }catch(error){throw selectionImageError(error,photo,index);}
 }
 check(guard);const open=files.length===1?openSingle:openBatch;
 if(typeof open!=='function')throw Error('편집기를 열지 못했어요. 다시 시도해 주세요.');
 try{const accepted=await open(files.length===1?files[0]:files,guard);check(guard);return accepted===true;}catch(error){if(files.length===1)throw selectionImageError(error,selection[0],0);throw error;}
}
export async function openKreamSingleFile(file,{signal,isCurrent=()=>true,isBusy=()=>false,hasCurrent=()=>false,confirmReplace=()=>confirm('현재 개별 사진을 선택한 사진으로 바꿀까요? 저장하지 않은 개별 편집은 사라집니다.'),prepare=importFile,commit,lock=()=>{}}={}){
 const guard={signal,isCurrent};check(guard);
 if(isBusy())throw Error('현재 편집 작업이 끝난 뒤 다시 시도해 주세요.');
 if(hasCurrent()&&!confirmReplace())return false;
 check(guard);lock(true);
 try{const frame=await prepare(file);check(guard);await commit(frame,file);return true;}finally{lock(false);}
}
