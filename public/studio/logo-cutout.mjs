import {automaticLogoCutout} from './logo-auto.mjs';
import {saveFiles} from './file-save.mjs';
import {importFile,decode,makeCanvas,context,canvasBlob} from './engine.mjs';
import {removeBackground} from './background.mjs';
import {logoStorageError} from './logo-library.mjs';

// Work from original pixels each time so retries never progressively erase a logo.
export function removeLogoColor(pixels,color,tolerance=24){
 const out=new Uint8ClampedArray(pixels),soft=20;
 for(let i=0;i<out.length;i+=4){
  const distance=Math.max(...color.map((c,k)=>Math.abs(pixels[i+k]-c)));
  const alpha=Math.max(0,Math.min(1,(distance-tolerance)/soft));
  out[i+3]=Math.round(pixels[i+3]*alpha);
  if(alpha>0&&alpha<1)for(let k=0;k<3;k++)out[i+k]=(pixels[i+k]-color[k]*(1-alpha))/alpha;
 }
 return out;
}

export function mountLogoCutout({root,add,save,lock,announce,isBusy,onChange=()=>{}}){
 root.innerHTML=`<h3>로고 자동 누끼</h3><p>파일을 불러오면 배경을 찾고 가장자리의 잔여 색까지 자동으로 정리해요.</p>
 <form id="logoImageSearchForm" action="https://www.google.com/search" method="get" target="_blank" rel="noopener noreferrer"><label for="logoImageQuery">로고 이미지 찾기</label><div class="brand-search-row"><input id="logoImageQuery" name="q" type="search" maxlength="150" placeholder="예: 아식스 검정 로고 PNG" required><input type="hidden" name="tbm" value="isch"><button type="submit" class="secondary">이미지 검색 ↗</button></div><small>검색 결과는 Google 이미지 검색 새 탭에서 열립니다. 원하는 이미지를 저장한 뒤 아래에서 불러오세요.</small></form>
 <div class="logo-upload-actions"><button type="button" id="brandLogoUpload" class="secondary">로고 파일 불러오기</button><input id="brandLogoFile" type="file" accept="image/png,image/jpeg,image/webp" hidden></div>
 <label class="logo-auto-toggle"><input id="logoAutoOnLoad" type="checkbox" checked> 불러오면 자동으로 누끼 따기</label><div id="logoCutoutEditor" hidden><p id="logoFileInfo"></p><div class="logo-cutout-preview" id="logoCutoutPreview"><canvas id="logoOriginalCanvas" aria-label="원본 로고 미리보기" hidden></canvas><canvas id="logoCutoutCanvas" aria-label="로고 미리보기 · 배경을 클릭하면 제거할 색을 선택합니다"></canvas></div>
 <div class="logo-preview-tools"><button type="button" id="logoCompare" class="secondary" aria-pressed="false">원본 보기</button><label>확인용 배경 <select id="logoPreviewBg"><option value="checker">체크무늬</option><option value="dark">어두운 배경</option><option value="light">흰 배경</option></select></label></div><p class="logo-cutout-hint">확인용 배경은 저장되지 않아요. 자동 누끼는 단색·완만한 배경에 적합하며, 이미 투명한 PNG는 보존합니다.</p><div class="logo-upload-actions"><button type="button" id="logoRemoveAuto" class="primary">자동 누끼 · 가장자리 정리</button><button type="button" id="logoCutoutCancel" hidden>처리 취소</button></div><details class="logo-fine-options"><summary>다른 제거 방식 · 필요할 때만</summary><p>배경이 복잡하면 자동 구분이 어려울 수 있어요. 색상 제거는 로고 안의 같은 색도 지울 수 있습니다. AI는 사진형 이미지용 보조 방식입니다.</p>
 <div class="logo-cutout-controls"><label>제거할 배경색 <input id="logoKeyColor" type="color" value="#ffffff"></label><label>제거 범위 <input id="logoTolerance" type="range" min="0" max="100" value="24"><output id="logoToleranceValue">24</output></label></div><div class="logo-upload-actions"><button type="button" id="logoRemoveColor" class="secondary">지정 색상 제거</button><button type="button" id="logoRemoveAI" class="secondary">사진형 AI 제거</button></div></details>
 <label class="logo-save-name" for="logoSavedName">보관할 로고 이름 <input id="logoSavedName" maxlength="80" placeholder="예: 아식스 검정 로고"></label>
 <div class="logo-upload-actions"><button type="button" id="logoReset" class="secondary">원본으로 복원</button><button type="button" id="logoSave" class="secondary">내 로고 보관함에 저장</button><button type="button" id="logoFileSave" class="secondary">PNG 파일 저장</button><button type="button" id="logoInsert" class="primary">이 로고를 사진에 추가</button></div>
 <p id="logoCutoutStatus" role="status" aria-live="polite"></p></div>
 <small>JPG · PNG · WebP / 최대 64MB. 배경 제거는 이 기기에서 처리하며 원본 해상도를 유지합니다. 별도 가입이나 API 키 없이 자동 누끼를 사용할 수 있어요.</small>`;
 const q=id=>root.querySelector('#'+id),canvas=q('logoCutoutCanvas');
 let source=null,fileName='',processing=false,dirty=false,abort=null;
 const changed=value=>{dirty=value;onChange();};
 const tell=text=>q('logoCutoutStatus').textContent=text;
 function showResult(){canvas.hidden=false;q('logoOriginalCanvas').hidden=true;q('logoCompare').setAttribute('aria-pressed','false');q('logoCompare').textContent='원본 보기';}
 q('logoCompare').onclick=()=>{if(!source||processing)return;const original=!canvas.hidden;canvas.hidden=original;q('logoOriginalCanvas').hidden=!original;q('logoCompare').setAttribute('aria-pressed',String(original));q('logoCompare').textContent=original?'누끼 결과 보기':'원본 보기';};
 q('logoPreviewBg').onchange=()=>q('logoCutoutPreview').dataset.background=q('logoPreviewBg').value;
 function reset(){if(processing)return;if(source)source.width=source.height=1;source=null;fileName='';q('logoOriginalCanvas').width=q('logoOriginalCanvas').height=1;canvas.width=canvas.height=1;q('logoCutoutEditor').hidden=true;tell('');changed(false);}
 function draw(){showResult();canvas.width=source.width;canvas.height=source.height;context(canvas).drawImage(source,0,0);}
 function setBusy(value){processing=value;lock(value);q('logoCutoutCancel').hidden=!value;q('logoCutoutCancel').disabled=false;onChange();}
 function webSearch(brand){if(q('logoImageQuery').dataset.edited!=='true')q('logoImageQuery').value=brand.trim()?brand.trim()+' 로고':'';}
 q('logoImageQuery').oninput=()=>q('logoImageQuery').dataset.edited='true';
 q('logoImageSearchForm').onsubmit=e=>{if(!q('logoImageQuery').value.trim()){e.preventDefault();q('logoImageQuery').focus();}};
 q('brandLogoUpload').onclick=()=>{if(!isBusy())q('brandLogoFile').click();};
 q('brandLogoFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file||isBusy())return;
  setBusy(true);announce('로고 파일을 확인하고 있어요…');let url,loaded=false;
  try{await importFile(file);url=URL.createObjectURL(file);const image=await decode(url);const next=makeCanvas(image.naturalWidth,image.naturalHeight);context(next).drawImage(image,0,0);if(source)source.width=source.height=1;source=next;const original=q('logoOriginalCanvas'),scale=Math.min(1,900/Math.max(source.width,source.height));original.width=Math.max(1,Math.round(source.width*scale));original.height=Math.max(1,Math.round(source.height*scale));context(original).drawImage(source,0,0,original.width,original.height);loaded=true;changed(true);fileName=file.name.replace(/\.[^.]+$/,'');q('logoSavedName').value=fileName.slice(0,80);draw();q('logoCutoutEditor').hidden=false;q('logoFileInfo').textContent=`${file.name} · ${source.width} × ${source.height}px`;q('logoKeyColor').value='#ffffff';q('logoTolerance').value='24';q('logoToleranceValue').value='24';tell('로고를 불러왔어요. 자동 누끼 후 보관함에 저장하거나 사진에 추가하세요.');announce('직접 불러온 로고를 아래 영역에서 편집하세요.');root.scrollIntoView({block:'nearest',behavior:'smooth'});}
  catch(e){announce(e.message,true);}finally{if(url)URL.revokeObjectURL(url);setBusy(false);}
  if(loaded&&q('logoAutoOnLoad').checked)await process('auto');
 };
 q('logoSavedName').oninput=()=>{if(source&&!processing)changed(true);};
 q('logoTolerance').oninput=e=>q('logoToleranceValue').value=e.target.value;
 canvas.onclick=e=>{if(!source||processing)return;const r=canvas.getBoundingClientRect(),x=Math.min(source.width-1,Math.max(0,Math.floor((e.clientX-r.left)*source.width/r.width))),y=Math.min(source.height-1,Math.max(0,Math.floor((e.clientY-r.top)*source.height/r.height)));const pixel=context(source).getImageData(x,y,1,1).data;q('logoKeyColor').value='#'+Array.from(pixel.slice(0,3),v=>v.toString(16).padStart(2,'0')).join('');tell('제거할 배경색을 선택했어요. ‘다른 제거 방식’의 ‘지정 색상 제거’를 눌러 주세요.');};
 async function process(mode){
  if(!source||processing||isBusy())return;setBusy(true);abort=new AbortController();tell('배경을 제거하는 중…');let next,mask;
  try{await new Promise(r=>setTimeout(r,0));let message='배경 제거 완료 · 결과를 확인한 뒤 보관하거나 사진에 추가하세요.';
   if(mode==='auto'){
    const result=await automaticLogoCutout(context(source).getImageData(0,0,source.width,source.height),{signal:abort.signal,onProgress:tell});
    if(result.status==='uncertain'){tell('배경을 확실하게 구분하기 어려워 이전 미리보기를 유지했어요. 복잡한 사진 배경은 아래 ‘다른 제거 방식’을 사용하거나 더 선명한 로고 파일을 불러와 주세요.');return;}
    if(result.status==='empty'){tell('보이는 로고가 없는 투명 이미지예요. 다른 파일을 불러와 주세요.');return;}
    next=makeCanvas(source.width,source.height);context(next).putImageData(new ImageData(result.pixels,source.width,source.height),0,0);
    message=result.status==='transparent'?'이미 투명한 PNG예요. 로고 색과 기존 가장자리 투명도를 그대로 보존했어요.':'자동 누끼 완료 · 배경과 가장자리 잔여 색을 정리했어요. 원본 해상도를 유지합니다.';
    if(result.background)q('logoKeyColor').value='#'+result.background.map(v=>v.toString(16).padStart(2,'0')).join('');
   }else{
    next=makeCanvas(source.width,source.height);const x=context(next);x.drawImage(source,0,0);
    if(mode==='ai'){mask=await removeBackground(source,'object',tell,abort.signal);x.globalCompositeOperation='destination-in';x.drawImage(mask,0,0);x.globalCompositeOperation='source-over';}
    else{const color=q('logoKeyColor').value.match(/[a-f0-9]{2}/gi).map(v=>parseInt(v,16)),pixels=x.getImageData(0,0,next.width,next.height);pixels.data.set(removeLogoColor(pixels.data,color,Number(q('logoTolerance').value)));x.putImageData(pixels,0,0);}
   }
   if(abort.signal.aborted)throw new DOMException('취소됨','AbortError');canvas.width=next.width;canvas.height=next.height;context(canvas).drawImage(next,0,0);showResult();changed(true);tell(message);
  }catch(e){tell(e.name==='AbortError'?'취소했어요. 이전 미리보기는 유지됩니다.':e.message);}finally{if(next)next.width=next.height=1;if(mask)mask.width=mask.height=1;abort=null;setBusy(false);}
 }
 q('logoRemoveAuto').onclick=()=>process('auto');q('logoRemoveColor').onclick=()=>process('color');q('logoRemoveAI').onclick=()=>process('ai');q('logoCutoutCancel').onclick=()=>abort?.abort();
 q('logoReset').onclick=()=>{if(source&&!processing){draw();changed(true);tell('원본으로 복원했어요.');}};
 q('logoInsert').onclick=async()=>{if(!source||processing||isBusy())return;setBusy(true);try{const blob=await canvasBlob(canvas);if(await add(new File([blob],fileName+' 로고.png',{type:'image/png'}),fileName+' 로고')!==false)changed(false);}catch(e){tell(e.message);}finally{setBusy(false);}};
 q('logoFileSave').onclick=async()=>{if(!source||processing||isBusy())return;setBusy(true);try{const blob=await canvasBlob(canvas);await saveFiles([{name:(q('logoSavedName').value.trim()||fileName)+'.png',blob}],{title:'누끼 로고 PNG 저장',onSaved:()=>changed(false)});}catch(e){tell(e.message);}finally{setBusy(false);}};
 q('logoSave').onclick=async()=>{if(!source||processing||isBusy())return;const name=q('logoSavedName').value.trim();if(!name){tell('보관할 로고 이름을 입력해 주세요.');q('logoSavedName').focus();return;}setBusy(true);let thumbnail;try{tell('로고를 보관하는 중…');const blob=await canvasBlob(canvas),scale=Math.min(1,240/Math.max(canvas.width,canvas.height));thumbnail=makeCanvas(Math.max(1,Math.round(canvas.width*scale)),Math.max(1,Math.round(canvas.height*scale)));context(thumbnail).drawImage(canvas,0,0,thumbnail.width,thumbnail.height);await save({name,blob,thumbnail:await canvasBlob(thumbnail),width:canvas.width,height:canvas.height});changed(false);tell(`‘${name}’ 로고를 보관했어요. 다음 사진에서도 내 로고 보관함에서 바로 추가할 수 있어요.`);}catch(e){tell(logoStorageError(e));}finally{if(thumbnail)thumbnail.width=thumbnail.height=1;setBusy(false);}};
 return {reset,webSearch,getState:()=>({dirty,busy:processing})};
}
