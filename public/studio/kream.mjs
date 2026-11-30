import {readPublicPost} from './kream-reader.mjs';
import {saveFiles} from './file-save.mjs';
import {fetchKreamImage} from './kream-transfer.mjs';
import {editKreamSelection} from './kream-edit.mjs';
import {bridgeRequest,normalizeCollection,productStyleSource,photoIdentity} from './kream-bridge.mjs';
export function mountKream({isBusy,openSingle,openBatch,onChange=()=>{}}){
 const dialog=document.createElement('dialog');dialog.className='kream-dialog';
 dialog.innerHTML=`<div class="dialog-heading"><h2>웹사이트 사진 가져오기</h2><button type="button" class="icon-btn" data-close aria-label="웹사이트 사진 가져오기 닫기">✕</button></div>
 <p>KREAM, 네이버 블로그, BUYMA의 주소를 넣고 원하는 사진을 선택하세요.</p>
 <form><label for="kreamUrl">페이지 URL</label><div class="kream-url-row"><input id="kreamUrl" type="url" required placeholder="https://blog.naver.com/블로그ID/게시물번호"><button class="primary">사진 찾기</button></div>
 <div data-kream-options><label class="kream-source-label" for="kreamSource">가져올 사진</label><select id="kreamSource"><option value="auto">주소에 맞춰 자동 선택</option><option value="style">스타일 사진</option><option value="detail">상품·상세 설명 사진</option></select><small>스타일 상세 주소에 p=게시물번호가 있으면 해당 게시물의 사진을 가져옵니다. 상품의 목록을 보려면 ‘스타일 사진’을 선택하세요.</small></div><small>네이버 블로그는 공개 본문 사진, BUYMA는 상품 사진을 가져옵니다. 그 외 사이트는 아직 지원하지 않습니다.</small></form>
 <section class="kream-paging" aria-label="스타일 추가 목록"><strong>나머지 스타일 사진도 이어서</strong><p data-bridge-state>Chrome 연결 확장 2.0.1부터 별도 창에서 추가 목록을 수집합니다. 다른 창에서 작업해도 됩니다. 수집창은 최소화하지 말고 옆에 열어 두세요.</p><div class="kream-actions"><button data-more>다음 목록 불러오기</button><button data-load-all class="primary">끝까지 불러오기</button><a href="/studio/kream-connect.html" target="_blank" rel="noopener noreferrer">연결 확장 설치 안내 ↗</a></div></section>
 <p role="status" aria-live="polite" class="kream-status"></p><div class="kream-actions"><button data-all>전체 선택</button><button data-none>선택 해제</button><span data-count>0장 선택</span><button data-cancel hidden>불러오기 취소</button></div>
 <div class="kream-error-detail" hidden role="alert"></div><div class="kream-grid"></div><div class="kream-footer"><button data-edit class="primary" disabled>선택 사진 바로 편집</button><button data-download disabled>선택한 사진 다운로드</button></div>
 <small>바로 편집: 1장은 개별 편집, 2~20장은 일괄 편집으로 엽니다. PC 다운로드 없이 원본을 가져오며 기존 일괄 목록과 합계 20장·256MB까지 가능합니다.<br>선택한 사진은 제공된 원본 그대로 저장합니다. 한 장은 이름을 정해 저장하고, 여러 장은 폴더·개별 파일·ZIP 중 선택할 수 있으며 한 번에 최대 100장·합계 256MB를 지원합니다.<br>KREAM 첫 목록은 Jina Reader, 추가 목록은 Chrome 확장을 사용합니다. 네이버 블로그·BUYMA는 공개 페이지에서 사진을 찾습니다. 동영상 파일은 포함하지 않습니다.</small>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s),grid=q('.kream-grid'),status=q('.kream-status');
 let items=[],controller=null,working=false,downloadId='';
 let currentProductId='',loadedPosts=0;const sessions=new Map();
 const chosen=()=>items.filter(x=>x.check.checked);
 function syncSource(){let kream=false;try{kream=['kream.co.kr','www.kream.co.kr'].includes(new URL(q('#kreamUrl').value).hostname);}catch{}q('[data-kream-options]').hidden=!kream;q('.kream-paging').hidden=!kream;}
 q('#kreamUrl').oninput=syncSource;
 function refresh(){const n=chosen().length;q('[data-count]').textContent=`${n}장 선택${items.length>100?' · 한 번에 최대 100장':''}`;q('[data-download]').disabled=working||!n||n>100;q('[data-edit]').disabled=working||!n||n>20;q('[data-edit]').textContent=n>20?'바로 편집은 20장까지':n>1?`선택한 ${n}장 바로 편집`:'선택 사진 바로 편집';q('[data-download]').textContent=n>1?`선택한 ${n}장 저장…`:'선택한 사진 다운로드';q('form button').disabled=working;q('[data-all]').disabled=working;q('[data-all]').textContent=items.length>100?'앞에서 100장 선택':'전체 선택';q('[data-none]').disabled=working;q('[data-cancel]').hidden=!working;for(const s of ['[data-more]','[data-load-all]','#kreamUrl','#kreamSource'])q(s).disabled=working;for(const item of items)item.check.disabled=working;onChange();}
 function clearEditError(){q('.kream-error-detail').hidden=true;q('.kream-error-detail').replaceChildren();for(const item of items)item.label?.classList.toggle('kream-card-error',false);}
 function showEditError(error){
  const item=error.photo&&items.find(i=>photoIdentity(i.photo)===photoIdentity(error.photo));if(!item)return;
  const panel=q('.kream-error-detail');panel.replaceChildren();panel.hidden=false;item.label?.classList.toggle('kream-card-error',true);
  const image=document.createElement('img');image.src=item.img.src||item.photo.previewSrc;image.alt='문제가 발생한 사진 미리보기';
  const detail=document.createElement('div'),message=document.createElement('p');message.textContent=error.message;
  const locate=document.createElement('button');locate.type='button';locate.textContent='목록에서 이 사진 보기';locate.onclick=()=>{item.label?.scrollIntoView?.({block:'center',behavior:'smooth'});item.check.focus();};
  const unselect=document.createElement('button');unselect.type='button';unselect.textContent='이 사진만 선택 해제';unselect.onclick=()=>{item.check.checked=false;selectionChanged(item);clearEditError();status.textContent='문제 사진만 선택 해제했어요. 나머지 선택은 유지됩니다. 선택 사진 바로 편집을 다시 눌러 주세요.';};
  detail.append(message,locate,unselect);panel.append(image,detail);panel.scrollIntoView?.({block:'nearest'});
 }
 function clean(){clearEditError();for(const item of items)if(item.url)URL.revokeObjectURL(item.url);items=[];grid.replaceChildren();currentProductId='';loadedPosts=0;}
 function cancel(){controller?.abort();controller=null;working=false;refresh();}
 function finish(c){if(controller===c){working=false;controller=null;refresh();}}
 q('[data-close]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>cancel());
 q('[data-cancel]').onclick=()=>{cancel();status.textContent='불러오기를 취소했어요. 기존 사진과 선택은 유지됩니다. 다시 누르면 이어서 불러올 수 있어요.';};
 for(const [key,checked] of [['all',true],['none',false]])q(`[data-${key}]`).onclick=()=>{items.forEach((i,n)=>i.check.checked=checked&&n<100);refresh();};
 function selectionChanged(item){if(chosen().length>100){item.check.checked=false;status.textContent='한 번에 100장까지 저장할 수 있어요. 나누어서 선택해 주세요.';}refresh();}
 function appendCollection(data){const existing=new Map(items.map(i=>[photoIdentity(i.photo),i]));let added=0;
  for(const photo of data.photos){const key=photoIdentity(photo),old=existing.get(key);if(old){if(!old.photo.postId)old.photo=photo;continue;}
   const index=items.length,label=document.createElement('label');label.className='kream-card';const check=document.createElement('input');check.type='checkbox';check.setAttribute('aria-label',`${index+1}번 사진 선택`);
   const img=document.createElement('img');img.alt=`미리보기 ${index+1}`;img.loading='lazy';const info=document.createElement('span');info.textContent=`${index+1}번 · 스타일 사진 ${photo.imageNumber} · 원본 저장`;
   const link=document.createElement('a');link.href=photo.postUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent=`게시물 ${photo.postId} · ${photo.imageNumber}번`;link.onclick=e=>e.stopPropagation();label.append(check,img,info,link);
   if(photo.author){const author=document.createElement('small');author.textContent=photo.author;label.append(author);}
   const item={photo,label,check,img,info,category:'스타일 사진',url:null};items.push(item);existing.set(key,item);grid.append(label);check.onchange=()=>selectionChanged(item);img.onerror=()=>info.textContent='미리보기 실패 (원본 선택 가능)';img.src=photo.previewSrc;added++;
  }return added;
 }
 async function collect(all){if(working)return;let source;try{source=productStyleSource(q('#kreamUrl').value.trim());}catch(e){status.textContent=e.message;return;}
  const c=new AbortController();controller=c;const {signal}=c;working=true;refresh();status.textContent='Chrome 연결 확장 확인 중…';
  try{
   await bridgeRequest('hello',{}, {signal,timeout:1800});if(signal.aborted)return;q('[data-bridge-state]').textContent='Chrome 연결됨 · 별도 KREAM 수집창을 스크롤해 추가 사진을 가져옵니다.';
   const raw=await bridgeRequest('collect',{url:source.url,session:sessions.get(source.url),all,minimumPosts:(currentProductId===source.id?loadedPosts:0)+20},{signal,onSession:s=>sessions.set(source.url,s),onProgress:p=>{if(signal.aborted||controller!==c)return;status.textContent=`KREAM에서 추가 목록 불러오는 중 · 게시물 ${p.loadedPosts}${p.totalPosts!==null?' / '+p.totalPosts:''}개 · 사진 ${p.photos}장. 별도 KREAM 수집창을 닫지 말아 주세요.`;}});
   if(signal.aborted)return;const data=normalizeCollection(raw,source.id);if(raw.session)sessions.set(source.url,raw.session);
   if(currentProductId!==source.id||downloadId.startsWith('detail-'))clean();currentProductId=source.id;downloadId=data.downloadId;loadedPosts=data.loadedPosts;
   const added=appendCollection(data);status.textContent=`스타일 ${data.loadedPosts}${data.totalPosts!==null?' / '+data.totalPosts:''}개 게시물 · 사진 ${items.length}장 (새 사진 ${added}장). ${data.complete?'마지막 게시물까지 확인했습니다.':'이어서 불러올 수 있습니다.'}${data.reason?' '+data.reason:''}${data.videoPosts?` 동영상 게시물 ${data.videoPosts}개의 동영상 파일은 제외합니다.`:''}`;
  }catch(e){if(!signal.aborted){status.textContent=e.message||'추가 목록을 가져오지 못했어요.';if(!sessions.has(source.url))q('[data-bridge-state]').textContent='연결되지 않았습니다. 설치 안내에서 확장을 설치한 뒤 Chrome에서 에디터를 새로고침해 주세요.';}}finally{finish(c);}
 }
 q('[data-more]').onclick=()=>collect(false);q('[data-load-all]').onclick=()=>collect(true);
 q('form').onsubmit=async e=>{
  e.preventDefault();if(working)return;clean();const c=new AbortController();controller=c;const {signal}=c;working=true;refresh();status.textContent='사진 목록 확인 중… 처음에는 최대 1분 정도 걸릴 수 있어요.';
  try{
   const data=await readPublicPost(q('#kreamUrl').value.trim(),{signal,mode:q('#kreamSource').value});if(signal.aborted)return;downloadId=data.downloadId;
   try{currentProductId=productStyleSource(q('#kreamUrl').value.trim()).id;}catch{}loadedPosts=data.loadedPosts||0;
   for(const photo of data.photos){
    const label=document.createElement('label');label.className='kream-card';const check=document.createElement('input');check.type='checkbox';check.checked=data.kind==='post';check.setAttribute('aria-label',`${photo.index+1}번 사진 선택`);
    const img=document.createElement('img');img.alt=`미리보기 ${photo.index+1}`;
    const info=document.createElement('span');const category=data.kind==='web'?(photo.group==='gallery'?'상품 사진':'본문 사진'):photo.group==='gallery'?'상품 사진':photo.group==='description'?'상세 설명':'스타일 사진';info.textContent=`${category} ${photo.imageNumber||photo.index+1} · 미리보기 준비 중`;
    label.append(check,img,info);
    if(data.kind==='web'&&data.post){const link=document.createElement('a');link.href=data.post;link.target='_blank';link.rel='noopener noreferrer';link.textContent='원본 페이지';link.onclick=e=>e.stopPropagation();label.append(link);}
    if(photo.postUrl){const link=document.createElement('a');link.href=photo.postUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent=`게시물 ${photo.postId} · ${photo.imageNumber}번`;link.onclick=e=>e.stopPropagation();label.append(link);}
    if(photo.author){const author=document.createElement('small');author.textContent=photo.author;label.append(author);}
    const item={photo,label,check,img,info,category,url:null};grid.append(label);items.push(item);check.onchange=()=>selectionChanged(item);
   }
   let cursor=0,done=0,failed=0;
   async function previewWorker(){while(cursor<items.length&&!signal.aborted){const item=items[cursor++];try{
    const blob=await fetchKreamImage(item.photo.previewSrc,{signal});if(signal.aborted)return;item.url=URL.createObjectURL(blob);item.img.src=item.url;await item.img.decode();if(signal.aborted)return;item.info.textContent=`${items.indexOf(item)+1}번 · ${item.category} ${item.photo.imageNumber||item.photo.index+1} · 원본 저장`;
   }catch(e){if(signal.aborted)return;failed++;item.info.textContent=`${item.category} ${item.photo.imageNumber||item.photo.index+1} · 미리보기 실패 (원본 선택 가능)`;}
   done++;status.textContent=`작은 미리보기 불러오는 중 · ${done} / ${items.length}`;
   }}
   await Promise.all(Array.from({length:Math.min(3,items.length)},previewWorker));if(signal.aborted)return;
   const summary=data.kind==='web'?`${data.title||'웹페이지'} · 본문·상품 사진 ${items.length}장`:data.kind==='detail'?`${data.title||'상품'} · 상품 사진 ${data.galleryCount}장 + 상세 설명 ${data.descriptionCount}장`:data.kind==='product'?`스타일 ${data.loadedPosts} / ${data.totalPosts}개 게시물 · 사진 ${items.length}장`:`게시물 ${data.downloadId} · 사진 ${items.length}장`;
   status.textContent=`${summary}. 저장할 사진을 선택하세요.${failed?` 미리보기 ${failed}장은 실패했지만 원본 다운로드를 시도할 수 있어요.`:''}${data.partial?data.kind==='web'?' 사진은 한 번에 최대 100장까지 표시합니다.':data.kind==='product'?' 나머지는 위의 ‘다음 목록 불러오기’ 또는 ‘끝까지 불러오기’로 가져오세요.':' 대표 사진만 표시합니다.':''}`;
  }catch(e){if(!signal.aborted)status.textContent=e.message||'사진 목록을 읽지 못했어요. 사진 찾기를 다시 눌러 주세요.';}finally{finish(c);}
 };
 q('[data-edit]').onclick=async()=>{
  const selected=chosen().map(item=>({...item.photo,displayNumber:items.indexOf(item)+1}));if(!selected.length||selected.length>20||working)return;
  if(isBusy()){status.textContent='현재 편집 작업이 끝난 뒤 다시 시도해 주세요. 선택은 유지됩니다.';return;}
  clearEditError();const c=new AbortController();controller=c;working=true;refresh();const isCurrent=()=>controller===c&&!c.signal.aborted&&dialog.open;
  try{
   const accepted=await editKreamSelection(selected,{downloadId,signal:c.signal,isCurrent,openSingle,openBatch,onProgress:(done,total)=>{if(isCurrent())status.textContent=`편집할 원본 가져오는 중 · ${done} / ${total}`;}});
   if(!isCurrent())return;
   if(accepted){clean();dialog.close();}else status.textContent='편집기로 보내기를 취소했어요. 기존 작업과 사진 선택은 유지됩니다.';
  }catch(e){if(isCurrent()){status.textContent=e.photo?'편집할 수 없는 사진이 있습니다. 아래에서 문제 사진과 해결 방법을 확인하세요. 사진 선택은 유지됩니다.':`${e.message||'편집할 원본을 가져오지 못했어요.'} 사진 선택은 유지됩니다.`;showEditError(e);}}
  finally{finish(c);}
 };
 q('[data-download]').onclick=async()=>{
  const selected=chosen();if(!selected.length||selected.length>100||working)return;const c=new AbortController();controller=c;const {signal}=c;working=true;refresh();let total=0;
  try{
   const files=[];
   for(let i=0;i<selected.length;i++){const item=selected[i],p=item.photo;status.textContent=`선택한 원본 다운로드 중 · ${i+1} / ${selected.length}`;
    const blob=await fetchKreamImage(p.src,{signal});if(signal.aborted)return;total+=blob.size;if(total>256*1024*1024)throw Error('선택한 원본의 합계가 256MB를 넘어요. 사진 수를 줄여 주세요.');
    const ext=blob.type.includes('png')?'png':blob.type.includes('webp')?'webp':'jpg';
    files.push({name:`${downloadId.startsWith('web-')?'':'kream-'}${p.postId||downloadId}${p.group?'-'+p.group:''}-${String(p.imageNumber||p.index+1).padStart(2,'0')}.${ext}`,blob});
   }
   if(signal.aborted)return;
   const result=await saveFiles(files,{title:'선택 사진 저장',archiveName:(downloadId.startsWith('web-')?'':'kream-')+downloadId+'.zip'});
   status.textContent=result.saved.length?result.saved.length+'장 파일 저장을 확인했어요.':result.requested.length?'다운로드를 요청했어요. 브라우저의 다운로드 목록에서 확인해 주세요.':'저장 창을 닫았어요. 사진 선택은 유지됩니다.';
  }catch(e){if(!signal.aborted)status.textContent=`${e.message||'원본을 가져오지 못했어요.'} 선택은 유지됩니다. 다운로드를 다시 누르거나 사진 수를 줄여 주세요.`;}finally{finish(c);}
 };
 return {getState(){return {busy:working};},open(){if(isBusy()||working)return;status.textContent='';syncSource();refresh();dialog.showModal();q('#kreamUrl').focus();bridgeRequest('hello',{}, {timeout:1800}).then(()=>q('[data-bridge-state]').textContent='Chrome 연결됨 · 다음 목록 또는 끝까지 불러오기를 사용할 수 있어요.').catch(()=>{});}};
}
