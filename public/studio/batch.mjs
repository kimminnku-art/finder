import {isExperimentEnabled,subscribeExperiments} from './experimental.mjs';
import {readEditPreset,saveEditPreset,deleteEditPreset,EDIT_PRESET_NAMES} from './edit-presets.mjs';
import {BatchJob,BATCH_DEFAULTS,batchOptions,batchFilename} from './batch-core.mjs';
import {saveFiles} from './file-save.mjs';
import {isKreamEditFile,validateKreamBatchAddition} from './kream-edit.mjs';

export function mountBatch({isBusy,onChange=()=>{}}){
  const job=new BatchJob(),urls=new Map(),selected=new Set();let controller=null,packing=false,previewUrl=null;
  const dialog=document.createElement('dialog');dialog.id='batchDialog';dialog.className='batch-dialog';dialog.setAttribute('aria-labelledby','batchTitle');
  dialog.innerHTML=`<header class="batch-header"><div><span class="eyebrow">BATCH STUDIO</span><h2 id="batchTitle">여러 장, 크기를 한 번에.</h2><p>해상도와 파일 용량을 맞추고, 한 번에 저장하세요.</p></div><button id="batchClose" class="icon-btn" aria-label="일괄 편집 닫기">✕</button></header>
    <div class="batch-layout"><section class="batch-settings" aria-label="공통 편집 설정"><h3>모든 사진에 적용할 설정</h3><fieldset id="batchSettings"><legend class="sr-only">편집 옵션</legend>
      <div class="batch-resize"><label>해상도 적용<select id="batchResizeMode"><option value="box">같은 가로·세로 크기</option><option value="width">가로 크기 통일 · 비율 유지</option><option value="original">각 원본 해상도 유지</option></select></label><div class="batch-fields" id="batchResizeFields"><label>가로 · px<input id="batchWidth" type="number" min="1" max="16384" value="1200"></label><label id="batchHeightField">세로 · px<input id="batchHeight" type="number" min="1" max="16384" value="1200"></label></div><label id="batchFitField">사진 맞추기<select id="batchFit"><option value="contain">전체 사진 유지 · 여백 추가</option><option value="cover">화면 채우기 · 가장자리 자르기</option></select></label><p class="batch-note">비율을 유지해요. JPG 여백은 흰색, PNG·WebP 여백은 투명해요.</p><label class="batch-target">파일당 최대 용량 · KB<input id="batchMaxKB" type="number" min="0" max="65536" step="1" value="500"></label><p class="batch-note">각 파일을 입력한 용량 이하로 맞춰요.<br>1,024KB = 1MB · 0은 용량 제한 없음<br>지정한 해상도를 유지하며 압축합니다.</p></div><details class="batch-extra"><summary>문구·테두리·배경 제거 (선택)</summary>
      <label class="batch-toggle"><input id="batchNotice" type="checkbox" ${BATCH_DEFAULTS.notice?'checked':''}><span><b>일본어 문구</b><small>【送料・関税込み│正規品保証】<br>하단 중앙 · 크기 조절 가능</small></span></label>
      <div id="batchNoticeSettings" class="batch-notice-settings" hidden><label>문구 크기<select id="batchNoticeSizeMode"><option value="auto" ${BATCH_DEFAULTS.noticeSizeMode==='auto'?'selected':''}>사진에 맞춰 자동</option><option value="manual" ${BATCH_DEFAULTS.noticeSizeMode==='manual'?'selected':''}>직접 지정 · px</option></select></label><label id="batchNoticeFontField" hidden>글자 크기 · px<input id="batchNoticeFontSize" type="number" min="6" max="1000" step="0.1" value="${BATCH_DEFAULTS.noticeFontSize}"></label><p class="batch-note">저장할 이미지 해상도를 기준으로 적용합니다. 직접 지정하면 긴 문구는 줄바꿈하며, 사진보다 크면 크기를 줄이라는 안내를 표시해요.</p></div>
      <label class="batch-toggle"><input id="batchBorder" type="checkbox" ${BATCH_DEFAULTS.border?'checked':''}><span><b>이미지 전체 테두리</b><small>사진 안쪽에 적용해 크기를 유지해요.</small></span></label>
      <div class="batch-fields"><label>테두리 두께 · px<input id="batchBorderWidth" type="number" min="1" max="500" value="12"></label><label>테두리 색<input id="batchColor" type="color" value="#000000"></label></div>
      <label class="batch-toggle"><input id="batchBackground" type="checkbox"><span><b>배경 제거</b><small>자동으로 피사체를 분리해요. 사진에 따라 시간이 걸릴 수 있어요.</small></span></label>
      <details><summary>기본 색감 보정</summary><div class="batch-adjustments">${[['Brightness','밝기'],['Contrast','대비'],['Saturation','채도']].map(([id,name])=>`<label>${name}<input id="batch${id}" type="number" min="-100" max="100" value="0"></label>`).join('')}</div><p class="batch-note">−100 ~ 100 · 0은 원래 색감 유지</p></details>
      </details><label class="batch-format">저장 형식<select id="batchFormat"><option value="png">PNG · 투명 배경 유지</option><option value="jpeg" selected>JPG · 흰 배경</option><option value="webp">WebP · 투명 배경 유지</option></select></label>
      <label id="batchQualityField" hidden>최대 저장 품질 · %<input id="batchQuality" type="number" min="1" max="100" value="${BATCH_DEFAULTS.quality}"></label>
      <p class="batch-note">설정을 바꾸면 이전 결과를 지우고 원본부터 다시 적용해요. 원본 파일은 변경하지 않아요.</p>
    </fieldset></section>
    <section class="batch-workspace" aria-label="일괄 편집 사진 목록"><div class="batch-list-toolbar"><div><h3>편집할 사진 <span id="batchCount">0 / 20</span></h3><p>JPG·PNG·WebP · 각 64MB / 합계 256MB 이하</p></div><button class="secondary" id="batchAdd">＋ 사진 추가</button><input id="batchFiles" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="일괄 편집 이미지 선택"></div>
    <div class="batch-selection-toolbar" role="group" aria-label="사진 목록 정리"><label><input type="checkbox" id="batchSelectAll">전체 선택</label><span id="batchSelectedCount" role="status" aria-live="polite">0장 선택</span><button id="batchRemoveSelected" class="secondary" disabled>선택 빼기</button><button id="batchClear" class="secondary" disabled>전체 빼기</button></div><p class="batch-selection-note">체크한 사진을 목록에서만 뺍니다. PC 파일은 삭제하지 않아요. 일괄 편집은 목록 전체에 적용됩니다.</p>
    <div id="batchEmpty" class="batch-empty"><span>▧ ▧ ▧</span><h3>여러 사진을 함께 선택하세요</h3><p>파일을 여기에 끌어놓아도 돼요.<br>완료한 결과는 개별 파일 또는 ZIP으로 저장할 수 있어요.</p></div><div id="batchList" class="batch-list"></div></section></div>
    <footer class="batch-footer"><div class="batch-progress"><p id="batchStatus" role="status" aria-live="polite">사진을 추가해 주세요.</p><progress id="batchProgress" max="1" value="0" aria-label="사진 처리 진행률"></progress><p id="batchMessage" role="alert" hidden></p></div><div class="batch-actions"><button id="batchCancel" class="secondary" hidden>중지</button><button id="batchRun" class="primary" disabled>일괄 편집 시작</button><button id="batchZip" class="secondary" disabled>완료한 사진 저장…</button></div></footer>`;
  document.body.append(dialog);
  const presets=document.createElement('section');presets.id='batchPresets';presets.hidden=!isExperimentEnabled('editPresets');presets.innerHTML='<h3>자주 쓰는 설정 · 시험 기능</h3><label>설정 종류<select id="batchPresetSlot"><option value="cover">대표 사진용</option><option value="detail">상세 사진용</option></select></label><div class="batch-selection-toolbar"><button type="button" id="batchPresetLoad">설정 불러오기</button><button type="button" id="batchPresetSave">현재 설정 저장</button><button type="button" id="batchPresetDelete">저장 설정 삭제</button><button type="button" id="batchPresetReset">기본값 적용</button></div><p id="batchPresetStatus" class="batch-note" role="status"></p><p class="batch-note">대표·상세 설정을 따로 저장합니다. 불러오기는 현재 목록 전체에 적용되며, 편집 결과가 있으면 확인 후 다시 편집합니다.</p>';document.getElementById('batchSettings').before(presets);
  const preview=document.createElement('dialog');preview.className='batch-preview';preview.setAttribute('aria-label','일괄 편집 결과 미리보기');preview.innerHTML='<div class="dialog-heading"><h2 id="batchPreviewTitle">결과 미리보기</h2><button id="batchPreviewClose" class="icon-btn" aria-label="결과 미리보기 닫기">✕</button></div><img id="batchPreviewImage" alt="선택한 사진의 편집 결과"><p id="batchPreviewMeta"></p>';document.body.append(preview);
  const $=id=>document.getElementById(id),working=()=>job.running||packing;
  function report(message){$('batchMessage').textContent=message;$('batchMessage').hidden=!message;}
  function cleanUrls(){for(const [id,v] of urls){if(job.items.find(i=>i.id===id)?.result!==v.result){URL.revokeObjectURL(v.thumbnail);urls.delete(id);}}}
  function resultUrls(item){if(!urls.has(item.id))urls.set(item.id,{result:item.result,thumbnail:URL.createObjectURL(item.result.thumbnail)});return urls.get(item.id);}
  function readOptions(){return batchOptions({notice:$('batchNotice').checked,noticeSizeMode:$('batchNoticeSizeMode').value,noticeFontSize:Number($('batchNoticeFontSize').value),border:$('batchBorder').checked,background:$('batchBackground').checked,borderWidth:Number($('batchBorderWidth').value),color:$('batchColor').value,brightness:Number($('batchBrightness').value),contrast:Number($('batchContrast').value),saturation:Number($('batchSaturation').value),format:$('batchFormat').value,quality:Number($('batchQuality').value),resizeMode:$('batchResizeMode').value,width:Number($('batchWidth').value),height:Number($('batchHeight').value),fit:$('batchFit').value,maxKB:Number($('batchMaxKB').value)});}

  function presetSlot(){return $('batchPresetSlot').value;}
  function refreshPresets(){presets.hidden=!isExperimentEnabled('editPresets');const saved=readEditPreset(presetSlot());for(const control of presets.querySelectorAll('button,select'))control.disabled=working();$('batchPresetLoad').disabled||=!saved;$('batchPresetDelete').disabled||=!saved;$('batchPresetSave').textContent=saved?'현재 설정으로 덮어쓰기':'현재 설정 저장';$('batchPresetStatus').textContent=EDIT_PRESET_NAMES[presetSlot()]+' · '+(saved?'저장된 설정 있음':'아직 저장하지 않음');}
  function applyOptions(options){if(working()||!isExperimentEnabled('editPresets'))return;if(job.items.some(i=>i.result)&&!confirm('현재 편집 결과를 원본부터 다시 만들게 됩니다. 저장할 결과를 먼저 저장했나요? 확인하면 설정을 바꿉니다.'))return;for(const [key,value] of Object.entries(options)){const input=$('batch'+key[0].toUpperCase()+key.slice(1));if(!input)continue;if(typeof value==='boolean')input.checked=value;else input.value=String(value);}job.reset();refresh();report('설정을 불러왔어요. 일괄 편집 시작을 누르면 목록 전체에 적용합니다. 원본은 유지됩니다.');}
  $('batchPresetSlot').onchange=refreshPresets;
  $('batchPresetLoad').onclick=()=>{const options=readEditPreset(presetSlot());if(options)applyOptions(options);};
  $('batchPresetSave').onclick=()=>{if(working()||!isExperimentEnabled('editPresets'))return;try{saveEditPreset(presetSlot(),readOptions());refreshPresets();report(EDIT_PRESET_NAMES[presetSlot()]+' 설정을 저장했어요.');}catch(e){report(e.message);}};
  $('batchPresetDelete').onclick=()=>{if(working()||!isExperimentEnabled('editPresets'))return;try{deleteEditPreset(presetSlot());refreshPresets();report('저장 설정만 삭제했어요. 현재 설정과 사진은 유지됩니다.');}catch(e){report(e.message);}};
  $('batchPresetReset').onclick=()=>applyOptions(BATCH_DEFAULTS);
  subscribeExperiments(refreshPresets);
  function showPreview(item){const result=item.result;if(!result)return;previewUrl=URL.createObjectURL(result.blob);$('batchPreviewImage').src=previewUrl;$('batchPreviewTitle').textContent=item.file.name;$('batchPreviewMeta').textContent=`${result.width.toLocaleString()} × ${result.height.toLocaleString()} px · ${result.format.toUpperCase()} · ${(result.blob.size/1024).toFixed(1)} KB`;preview.showModal();}
  $('batchPreviewClose').onclick=()=>preview.close();preview.onclose=()=>{$('batchPreviewImage').removeAttribute('src');if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;};
  function refreshSelection(){
    const ids=new Set(job.items.map(item=>item.id));for(const id of selected)if(!ids.has(id))selected.delete(id);
    const all=$('batchSelectAll');all.checked=!!job.items.length&&selected.size===job.items.length;all.indeterminate=selected.size>0&&selected.size<job.items.length;all.disabled=working()||!job.items.length;
    $('batchSelectedCount').textContent=selected.size+'장 선택';$('batchRemoveSelected').disabled=working()||!selected.size;
    for(const checkbox of $('batchList').querySelectorAll('[data-select-item]')){checkbox.checked=selected.has(Number(checkbox.dataset.selectItem));checkbox.disabled=working();checkbox.closest('.batch-card').classList.toggle('selected',checkbox.checked);}
  }
  function removeItems(ids){if(working())return;const count=job.removeMany(ids);refresh();report(count+'장을 목록에서 뺐어요. PC 파일은 그대로입니다.');}
  function refresh(){
    refreshPresets();cleanUrls();const done=job.items.filter(i=>i.status==='done').length,failed=job.items.filter(i=>i.status==='error').length,total=job.items.length,active=job.items.find(i=>i.status==='running');
    $('batchCount').textContent=`${total} / 20`;$('batchEmpty').hidden=!!total;$('batchProgress').max=total||1;$('batchProgress').value=done+failed;
    if(!packing)$('batchStatus').textContent=job.running?`${done+failed+1} / ${total} · ${active?.file.name||''} · ${active?.message||'준비 중'}`:total?`완료 ${done}장 · 대기 ${total-done-failed}장${failed?` · 실패 ${failed}장`:''}`:'사진을 추가해 주세요.';
    $('batchSettings').disabled=working();$('batchAdd').disabled=working()||total>=20;$('batchClose').disabled=working();$('batchClear').disabled=working()||!total;$('batchRun').disabled=working()||!total;$('batchCancel').hidden=!working();$('batchCancel').disabled=!!controller?.signal.aborted;$('batchZip').disabled=working()||!done;
    $('batchNoticeSettings').hidden=!$('batchNotice').checked;$('batchNoticeFontField').hidden=$('batchNoticeSizeMode').value!=='manual';
    $('batchRun').textContent=total&&done===total?'전체 다시 편집':done?'남은 사진 편집':'일괄 편집 시작';$('batchQualityField').hidden=$('batchFormat').value==='png';$('batchResizeFields').hidden=$('batchResizeMode').value==='original';$('batchHeightField').hidden=$('batchResizeMode').value!=='box';$('batchFitField').hidden=$('batchResizeMode').value!=='box';
    const nodes=job.items.map((item,index)=>{
      const card=document.createElement('article');card.className='batch-card '+item.status;
      const selectLabel=document.createElement('label');selectLabel.className='batch-card-select';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.dataset.selectItem=item.id;checkbox.setAttribute('aria-label',item.file.name+' 목록 정리 선택');checkbox.checked=selected.has(item.id);checkbox.disabled=working();checkbox.onchange=()=>{if(checkbox.checked)selected.add(item.id);else selected.delete(item.id);refreshSelection();};selectLabel.append(checkbox,document.createTextNode('선택'));card.append(selectLabel);
      const visual=document.createElement(item.result?'button':'div');visual.className='batch-visual';
      if(item.result){visual.type='button';visual.setAttribute('aria-label',item.file.name+' 결과 크게 보기');const img=document.createElement('img');img.src=resultUrls(item).thumbnail;img.alt=item.file.name+' 편집 결과';visual.append(img);visual.onclick=()=>showPreview(item);}else{visual.textContent=String(index+1).padStart(2,'0');visual.setAttribute('aria-hidden','true');}
      const body=document.createElement('div');body.className='batch-card-body';const title=document.createElement('h4');title.textContent=item.file.name;title.title=item.file.name;const meta=document.createElement('p');meta.className='batch-card-meta';meta.textContent=item.result?`${item.result.width.toLocaleString()} × ${item.result.height.toLocaleString()} px · ${item.result.format.toUpperCase()} · ${(item.result.blob.size/1024).toFixed(1)} KB${item.result.noticeFontSize?` · 문구 ${item.result.noticeFontSize}px`:''}`:`${(item.file.size/1048576).toFixed(1)} MB`;const status=document.createElement('p');status.className='batch-card-status';status.textContent=item.message;
      const actions=document.createElement('div');actions.className='batch-card-actions';if(item.result){const link=document.createElement('button');link.type='button';link.textContent='다른 이름으로 저장';link.setAttribute('aria-label',item.file.name+' 결과 다른 이름으로 저장');link.disabled=working();link.onclick=()=>saveFiles([{name:batchFilename(item.file.name,index,item.result.format),blob:item.result.blob}],{onSaved:()=>{item.saved=true;onChange();}});actions.append(link);}
      const remove=document.createElement('button');remove.type='button';remove.textContent='빼기';remove.disabled=working();remove.setAttribute('aria-label',item.file.name+' 목록에서 빼기');remove.onclick=()=>removeItems([item.id]);actions.append(remove);body.append(title,meta,status,actions);card.append(visual,body);return card;
    });$('batchList').replaceChildren(...nodes);refreshSelection();onChange();
  }
  function add(files){if(working())return false;try{job.add(files);report('');refresh();return true;}catch(e){report(e.message);return false;}}
  function openImportedFiles(files,{signal,isCurrent=()=>true}={}){
    if(signal?.aborted||!isCurrent())return false;
    if(isBusy()||working())throw Error('현재 편집 작업이 끝난 뒤 다시 시도해 주세요.');
    validateKreamBatchAddition(job.items.map(item=>item.file),files);
    if(job.items.length&&!confirm(`기존 일괄 사진 ${job.items.length}장은 유지하고 선택 사진 ${files.length}장을 뒤에 추가할까요? ‘남은 사진 편집’으로 아직 처리하지 않은 사진을 이어서 편집할 수 있습니다.`))return false;
    if(signal?.aborted||!isCurrent())return false;
    if(!dialog.open)dialog.showModal();job.add(files);refresh();report(`선택한 원본 ${files.length}장을 추가했어요. 일괄 편집 후 완료한 사진을 저장하세요.`);return true;
  }
  const dirty=()=>job.items.some(item=>!item.saved&&(item.result||isKreamEditFile(item.file)));
  function open(files=[]){if(isBusy())return false;if(!dialog.open)dialog.showModal();if(files.length)return add(files);refresh();return true;}
  $('batchBtn').onclick=()=>open();$('batchClose').onclick=()=>dialog.close();dialog.addEventListener('cancel',e=>{if(working()){e.preventDefault();report('중지 버튼으로 처리를 멈춘 뒤 닫아 주세요.');}});
  $('batchAdd').onclick=()=>$('batchFiles').click();$('batchFiles').onchange=e=>{add(e.target.files);e.target.value='';};
  dialog.addEventListener('dragenter',e=>{e.preventDefault();e.stopPropagation();});dialog.addEventListener('dragover',e=>{e.preventDefault();e.stopPropagation();});dialog.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();$('dropOverlay').hidden=true;add(e.dataTransfer.files);});
  $('batchSettings').addEventListener('change',()=>{job.reset();report('');refresh();});
  $('batchSelectAll').onchange=()=>{if(working())return;selected.clear();if($('batchSelectAll').checked)job.items.forEach(item=>selected.add(item.id));refreshSelection();};
  $('batchRemoveSelected').onclick=()=>removeItems([...selected]);
  $('batchClear').onclick=()=>removeItems(job.items.map(item=>item.id));
  $('batchCancel').onclick=()=>{controller?.abort();report('중지하는 중… 완료한 결과는 유지돼요.');refresh();};
  $('batchRun').onclick=async()=>{
    if(working())return;let options;try{options=readOptions();}catch(e){report(e.message);return;}
    report('');controller=new AbortController();
    try{await job.run(options,{signal:controller.signal,onChange:refresh});if(controller.signal.aborted)report('중지했어요. 완료한 결과를 저장하거나 남은 사진을 이어서 처리할 수 있어요.');}
    catch(e){report(e.message);}finally{controller=null;refresh();}
  };
  $('batchZip').onclick=async()=>{
    if(working())return;const completed=job.items.map((item,index)=>({item,index})).filter(({item})=>item.result);if(!completed.length)return;
    packing=true;controller=new AbortController();report('');refresh();
    try{await saveFiles(completed.map(({item,index})=>({name:batchFilename(item.file.name,index,item.result.format),blob:item.result.blob})),{title:'일괄 편집 사진 저장',archiveName:'image-studio-batch.zip',onSaved:index=>{completed[index].item.saved=true;onChange();}});}
    catch(e){report(e.message);}finally{packing=false;controller=null;refresh();}
  };
  window.addEventListener('beforeunload',e=>{if(working()||dirty()){e.preventDefault();e.returnValue='';}});
  let productSave;const productButton=document.createElement('button');productButton.type='button';productButton.className='primary';productButton.textContent='완료한 사진을 상품에 저장 · 등록 준비로';productButton.hidden=true;$('batchZip').after(productButton);productButton.onclick=async()=>{if(working()||!productSave)return;const completed=job.items.filter(i=>i.result);if(!completed.length){report('먼저 일괄 편집을 실행하세요.');return;}const remaining=job.items.length-completed.length;if(remaining&&!confirm(`아직 완료하지 않은 사진 ${remaining}장이 있습니다. 완료한 ${completed.length}장만 저장하고 나머지는 저장하지 않은 채 이동할까요?`))return;packing=true;refresh();try{await productSave(completed.map(i=>({...i.result,name:i.file.name,original:{blob:i.file}})));}catch(e){report(e.message);}finally{packing=false;refresh();}};refresh();return {open,openImportedFiles,onProductSave(fn){productSave=fn;productButton.hidden=false;},setProductSaveLabel(label){productButton.textContent=label;},getState(){return {dirty:dirty(),busy:working()};},markSaved(){job.items.forEach(i=>i.saved=true);onChange();}};
}
