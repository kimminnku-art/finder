const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','application/zip':'zip'};
// Native pickers may report both user cancellation and a rejected sensitive folder
// as AbortError. Do not claim to know which happened, or start a download implicitly.
export function saveFailure(error,{mode='file',selected=false,completed=0,stopped=false}={}){
  const prefix=completed?`${completed}장은 이미 저장되어 있습니다. `:'';
  if(stopped)return {message:prefix+'저장을 중지했어요. 남은 사진은 다운로드할 수 있습니다.',recover:true};
  if(error?.name==='AbortError'){
    if(mode==='folder'&&!selected)return {message:'폴더 선택이 완료되지 않았어요. ‘이 폴더를 열 수 없음’ 안내를 보셨다면 폴더 접근이 제한된 경우입니다. 아래 버튼으로 폴더 선택 없이 다운로드하세요.',recover:true};
    return {message:prefix+'저장을 취소했어요. 파일은 이 창에 그대로 준비되어 있습니다.',recover:mode!=='zip'};
  }
  if(['NotAllowedError','SecurityError'].includes(error?.name))return {message:prefix+'브라우저가 해당 위치에 대한 직접 저장을 허용하지 않았어요. 아래 다운로드 버튼은 폴더 접근 권한을 요청하지 않습니다.',recover:true};
  if(error?.name==='QuotaExceededError')return {message:prefix+'저장 공간이 부족해요. 여유 공간을 확보하거나 다른 저장 위치를 선택해 주세요.',recover:true};
  return {message:prefix+'파일 저장에 실패했어요. 저장 위치의 여유 공간과 쓰기 권한을 확인하거나 아래 다운로드를 이용하세요.',recover:true};
}
export function remainingDownloads(files,saved){return files.map((_,index)=>index).filter(index=>!saved.has(index));}
export function saveName(value,type){
  const ext=extensions[type]||'png';
  let stem=String(value||'image').normalize('NFC').replace(/\.(png|jpe?g|webp|zip)$/i,'')
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'_').replace(/[. ]+$/g,'').trim();
  if(!stem||/^\.+$/.test(stem))stem='image';
  if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem))stem='_'+stem;
  return Array.from(stem).slice(0,100).join('')+'.'+ext;
}
export function prepareSaveFiles(files){
  if(!files.length)throw Error('저장할 사진이 없어요.');
  const used=new Set();
  return files.map(file=>{
    if(!(file.blob instanceof Blob)||!file.blob.size)throw Error('저장할 파일을 확인해 주세요.');
    const base=saveName(file.name,file.blob.type),dot=base.lastIndexOf('.');let name=base,n=2;
    while(used.has(name.toLocaleLowerCase()))name=base.slice(0,dot)+` (${n++})`+base.slice(dot);
    used.add(name.toLocaleLowerCase());return {...file,name};
  });
}
export async function writeBlob(handle,blob){
  const stream=await handle.createWritable();
  try{await stream.write(blob);await stream.close();}
  catch(error){try{await stream.abort();}catch{}throw error;}
}
// Always create a new child folder; never replace an existing image collection.
export async function newSaveFolder(parent,base){
  for(let n=0;n<1000;n++){
    const name=base+(n?` (${n+1})`:'');
    try{await parent.getDirectoryHandle(name);}
    catch(error){if(error.name==='NotFoundError')return parent.getDirectoryHandle(name,{create:true});throw error;}
  }
  throw Error('새 저장 폴더를 만들지 못했어요. 다른 위치를 선택해 주세요.');
}
export async function writeFiles(folder,files,{signal,completed=new Set(),onSaved=()=>{}}={}){
  for(let i=0;i<files.length;i++){
    if(signal?.aborted)throw new DOMException('저장을 중지했어요.','AbortError');
    if(completed.has(i))continue;
    const {name,blob}=files[i];
    const handle=await folder.getFileHandle(name,{create:true});
    await writeBlob(handle,blob);completed.add(i);onSaved(i);
  }
}
