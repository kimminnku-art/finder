import {prepareSaveFiles,saveName,writeBlob,newSaveFolder,writeFiles,saveFailure,remainingDownloads} from './save-core.mjs';
import {makeZip} from './zip.mjs';

const size=bytes=>bytes>=1048576?(bytes/1048576).toFixed(1)+' MB':(bytes/1024).toFixed(1)+' KB';
export function saveFiles(input,{title='사진 저장',archiveName='image-studio.zip',onSaved=()=>{}}={}){
  const files=prepareSaveFiles(input),single=files.length===1,saved=new Set(),requested=new Set(),folderDone=new Set(),urls=[];
  let busy=false,controller=null,folder=null,zipBlob=null;
  const dialog=document.createElement('dialog');dialog.className='file-save-dialog';dialog.setAttribute('aria-label',title);
  const picker=typeof window.showSaveFilePicker==='function',directory=typeof window.showDirectoryPicker==='function';
  dialog.innerHTML=`<header class="file-save-heading"><div><span class="eyebrow">SAVE YOUR WORK</span><h2></h2></div><button type="button" class="icon-btn" data-close aria-label="저장 창 닫기">✕</button></header>
    <p class="file-save-intro"></p><label class="file-save-name" ${single?'':'hidden'}>파일 이름<input data-name maxlength="120" autocomplete="off" spellcheck="false"><small>확장자는 선택한 파일 형식에 맞춰 유지됩니다.</small></label>
    <div class="file-save-list" role="list" aria-label="저장할 파일"></div>
    <div class="file-save-options" ${single?'hidden':''}>
      <button type="button" data-download-all class="file-save-option"><strong>사진별 다운로드 <span>추천</span></strong><small>압축 없이 각각 저장 · 폴더 접근 권한 요청 없음</small></button>
      <button type="button" data-zip class="file-save-option"><strong>ZIP으로 묶어 저장</strong><small>파일 하나로 받기 · 사용하려면 압축 해제</small></button>
    </div>
    <details class="file-save-advanced" ${!single&&directory?'':'hidden'}><summary>다른 폴더에 직접 저장 (선택)</summary><p>별도의 사진 보관 폴더를 선택하세요. 선택한 위치에 새 ImageStudio 폴더를 만듭니다. 다운로드 폴더 등에 ‘이 폴더를 열 수 없음’이 나오면 취소한 뒤 ‘사진별 다운로드’를 이용하세요.</p><button type="button" data-folder class="secondary">사진 보관 폴더 선택…</button></details>
    <p class="file-save-help"></p><p class="file-save-status" role="status" aria-live="polite"></p>
    <div class="file-save-recovery" hidden><button type="button" data-recover class="primary">폴더 선택 없이 다운로드</button><small>브라우저에 설정된 다운로드 위치에 저장합니다. 보통 내 PC의 다운로드 폴더이며, 저장 위치 확인 설정에 따라 파일별 저장창이 열릴 수 있어요.</small></div>
    <footer class="file-save-footer"><button type="button" data-stop class="secondary" hidden>저장 중지</button><button type="button" data-save class="secondary" ${single&&picker?'':'hidden'}>다른 이름·위치 선택…</button><button type="button" data-fallback class="primary" ${single?'':'hidden'}>이 이름으로 다운로드</button><button type="button" data-done class="secondary">닫기</button></footer>`;
  document.body.append(dialog);const q=s=>dialog.querySelector(s),status=q('.file-save-status');
  q('h2').textContent=title;
  q('.file-save-intro').textContent=single?'파일 이름을 정하고 저장하세요.':`${files.length}장 · ${size(files.reduce((n,f)=>n+f.blob.size,0))} · 저장 방법을 선택하세요.`;
  q('[data-name]').value=files[0].name;
  q('.file-save-help').textContent='브라우저에 설정된 다운로드 위치에 저장합니다. 보통 내 PC의 다운로드 폴더이며, 위치 확인 설정을 켜면 파일별 저장창이 열려요.'+(single?' 입력한 파일명으로 저장합니다.':' 여러 파일 다운로드 허용을 요청하면 허용해 주세요. 누락된 사진은 목록의 ‘한 장 저장’으로 받을 수 있습니다.');
  const rows=files.map((file,index)=>{
    const row=document.createElement('div');row.className='file-save-row';row.setAttribute('role','listitem');
    const url=URL.createObjectURL(file.blob);urls.push(url);
    if(file.blob.type.startsWith('image/')){const img=document.createElement('img');img.src=url;img.alt='';row.append(img);}else{const icon=document.createElement('span');icon.className='file-save-zip';icon.textContent='ZIP';row.append(icon);}
    const meta=document.createElement('div'),name=document.createElement('strong'),note=document.createElement('small');name.textContent=file.name;note.textContent=size(file.blob.size);meta.append(name,note);row.append(meta);
    if(!single){const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='한 장 저장';button.setAttribute('aria-label',file.name+' 다른 이름으로 저장');button.onclick=async()=>{setBusy(true);try{await saveFiles([file],{title:'한 장 저장',onSaved:(_,method)=>mark(index,method)});}finally{setBusy(false);}};row.append(button);}
    q('.file-save-list').append(row);return {name,note};
  });
  function mark(index,method){if(method==='file'||method==='folder')saved.add(index);else requested.add(index);rows[index].note.textContent=size(files[index].blob.size)+(saved.has(index)?' · 저장 완료':' · 다운로드 요청');onSaved(index,method);}
  function setBusy(value){busy=value;for(const b of dialog.querySelectorAll('button'))b.disabled=value;q('[data-name]').disabled=value;q('[data-stop]').hidden=!value||!controller;q('[data-stop]').disabled=false;}
  function reportError(error,mode='file'){const feedback=saveFailure(error,{mode,selected:!!folder,completed:folderDone.size,stopped:!!controller?.signal.aborted});status.textContent=feedback.message;q('.file-save-recovery').hidden=!feedback.recover;}
  function clearRecovery(){q('.file-save-recovery').hidden=true;}
  function download(index){const a=document.createElement('a');a.href=urls[index];a.download=single?saveName(q('[data-name]').value,files[index].blob.type):files[index].name;document.body.append(a);a.click();a.remove();mark(index,'download');}
  function normalDownload(){clearRecovery();download(0);status.textContent='다운로드를 요청했어요. 브라우저의 다운로드 목록을 확인해 주세요.';}
  q('[data-name]').oninput=()=>rows[0].name.textContent=saveName(q('[data-name]').value,files[0].blob.type);
  q('[data-save]').onclick=async()=>{
    if(!picker){normalDownload();return;}
    clearRecovery();setBusy(true);
    try{
      // The picker must run directly in this click, before any image encoding or ZIP work.
      const name=saveName(q('[data-name]').value,files[0].blob.type),extension=name.slice(name.lastIndexOf('.'));
      const handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:extension.slice(1).toUpperCase(),accept:{[files[0].blob.type]:[extension]}}]});
      await writeBlob(handle,files[0].blob);mark(0,'file');status.textContent=`‘${handle.name}’ 저장 완료`;
    }catch(error){reportError(error);}finally{setBusy(false);}
  };
  q('[data-fallback]').onclick=normalDownload;
  q('[data-folder]').onclick=async()=>{
    clearRecovery();controller=new AbortController();setBusy(true);
    try{
      if(!folder){const parent=await window.showDirectoryPicker({id:'image-studio-photos',startIn:'pictures',mode:'readwrite'});folder=await newSaveFolder(parent,'ImageStudio-'+new Date().toISOString().replace(/[:.]/g,'-'));}
      status.textContent='폴더에 사진 저장 중…';
      await writeFiles(folder,files,{signal:controller.signal,completed:folderDone,onSaved:index=>{mark(index,'folder');status.textContent=`폴더에 저장 중 · ${folderDone.size} / ${files.length}`;}});
      status.textContent=`${files.length}장 저장 완료 · ${folder.name} 폴더`;
    }catch(error){reportError(error,'folder');}finally{controller=null;setBusy(false);}
  };
  async function downloadAll(){
    clearRecovery();const pending=remainingDownloads(files,saved);if(!pending.length){status.textContent='모든 사진의 저장이 이미 완료되었습니다.';return;}
    controller=new AbortController();setBusy(true);let count=0;
    try{for(const index of pending){if(controller.signal.aborted)break;download(index);count++;await new Promise(resolve=>setTimeout(resolve,250));}
      status.textContent=(controller.signal.aborted?'중지했어요. ':'')+count+'장 다운로드를 요청했어요. 브라우저의 다운로드 목록을 확인하고, 빠진 사진은 ‘한 장 저장’을 눌러 주세요.'+(saved.size?' 이미 저장 완료된 사진은 제외했습니다.':'');
    }catch(error){reportError(error,'download');}finally{controller=null;setBusy(false);}
  }
  q('[data-download-all]').onclick=downloadAll;
  q('[data-recover]').onclick=()=>single?normalDownload():downloadAll();
  q('[data-zip]').onclick=async()=>{
    clearRecovery();controller=new AbortController();setBusy(true);
    try{if(!zipBlob)zipBlob=await makeZip(files,{signal:controller.signal,onProgress:(n,total)=>status.textContent=`ZIP 준비 중 · ${n} / ${total}`});
      if(controller.signal.aborted)return;
      await saveFiles([{name:archiveName,blob:zipBlob}],{title:'ZIP 파일 저장',onSaved:(_,method)=>files.forEach((f,i)=>mark(i,method))});
      status.textContent='ZIP 저장 창을 닫았어요. 다운로드로 저장했다면 브라우저 목록에서 확인해 주세요.';
    }catch(error){reportError(error,'zip');}finally{controller=null;setBusy(false);}
  };
  q('[data-stop]').onclick=()=>{controller?.abort();q('[data-stop]').disabled=true;status.textContent='현재 파일 처리가 끝나면 중지합니다.';};
  q('[data-close]').onclick=q('[data-done]').onclick=()=>{if(!busy)dialog.close();};
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  // Downloads can still be consuming their object URL after the dialog has closed.
  const result=new Promise(resolve=>dialog.addEventListener('close',()=>{dialog.remove();setTimeout(()=>urls.forEach(url=>URL.revokeObjectURL(url)),60000);resolve({saved:[...saved],requested:[...requested]});},{once:true}));
  dialog.showModal();return result;
}
