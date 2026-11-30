import {isExperimentEnabled,subscribeExperiments} from './experimental.mjs';
import {readLogoPreset} from './edit-presets.mjs';
import {saveFiles} from './file-save.mjs';
import {logoSourceMetadata} from './logo-search-save.mjs';
const DB='image-studio-logo-library',STORE='logos';
export const LOGO_LIBRARY_LIMITS={count:100,bytes:200*1024*1024};
let connection;
function database(){
 if(!connection)connection=new Promise((resolve,reject)=>{
  const request=indexedDB.open(DB,1);
  request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:'id'});
  request.onerror=()=>reject(Error('이 브라우저에서 보관함을 열지 못했어요. 브라우저의 저장소 설정을 확인해 주세요.'));
  request.onblocked=()=>reject(Error('다른 에디터 탭을 닫은 뒤 다시 열어 주세요.'));
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();connection=null;};resolve(db);};
 }).catch(e=>{connection=null;throw e;});
 return connection;
}
export function logoStorageError(error){return error?.name==='QuotaExceededError'?'브라우저 저장 공간이 부족해요. 로고를 PNG로 내려받거나 필요 없는 보관 로고를 삭제해 주세요.':error?.message||'로고를 보관하지 못했어요. 다시 시도해 주세요.';}
export function validateStoredLogo(record,records=[]){
 if(typeof record?.name!=='string'||!record.name.trim()||record.name.length>80||!(record.blob instanceof Blob)||record.blob.type!=='image/png'||!record.blob.size)throw Error('이름과 PNG 로고를 확인해 주세요.');
 if(!Number.isInteger(record.width)||!Number.isInteger(record.height)||record.width<1||record.height<1||record.width*record.height>32000000)throw Error('로고 해상도를 확인해 주세요.');
 if(record.thumbnail!==undefined&&(!(record.thumbnail instanceof Blob)||record.thumbnail.type!=='image/png'||!record.thumbnail.size))throw Error('로고 미리보기 PNG를 확인해 주세요.');
 if(records.length>=LOGO_LIBRARY_LIMITS.count)throw Error('로고는 최대 100개까지 보관할 수 있어요. 필요 없는 로고를 삭제해 주세요.');
 if(records.reduce((n,r)=>n+r.blob.size+(r.thumbnail?.size||0),0)+record.blob.size+(record.thumbnail?.size||0)>LOGO_LIBRARY_LIMITS.bytes)throw Error('로고 보관함은 최대 200MB까지 저장할 수 있어요. 필요 없는 로고를 삭제해 주세요.');
}
export async function validateLogoPng(record){
 validateStoredLogo(record);
 for(const [blob,original] of [[record.blob,true],[record.thumbnail,false]]){
  if(!blob)continue;
  const header=new Uint8Array(await blob.slice(0,33).arrayBuffer()),invalid=()=>Error('PNG 로고 파일이 손상되었거나 해상도 정보가 일치하지 않습니다.');
  if(header.length!==33||![137,80,78,71,13,10,26,10].every((byte,i)=>header[i]===byte))throw invalid();
  const view=new DataView(header.buffer,header.byteOffset,header.byteLength),width=view.getUint32(16),height=view.getUint32(20);
  if(view.getUint32(8)!==13||view.getUint32(12)!==0x49484452||!width||!height||width*height>32000000||(original&&(width!==record.width||height!==record.height)))throw invalid();
  let bitmap;
  try{bitmap=await createImageBitmap(blob);if(bitmap.width!==width||bitmap.height!==height)throw invalid();}
  catch{throw invalid();}
  finally{bitmap?.close();}
 }
}
export async function listSavedLogos(){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),r=tx.objectStore(STORE).getAll();tx.oncomplete=()=>resolve(r.result.sort((a,b)=>b.createdAt-a.createdAt));tx.onabort=tx.onerror=()=>reject(tx.error||Error('보관함을 읽지 못했어요.'));});}
export async function saveLogoRecord(record){
 await validateLogoPng(record);
 const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),read=store.getAll();let failure;
  read.onsuccess=()=>{try{validateStoredLogo(record,read.result);store.add(record);}catch(e){failure=e;tx.abort();}};
  tx.oncomplete=()=>resolve(record);tx.onabort=tx.onerror=()=>reject(failure||tx.error||Error('로고 저장에 실패했어요.'));
 });
}
async function deleteLogoRecord(id){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(id);tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('로고를 삭제하지 못했어요.'));});}

export function mountLogoLibrary({root,add,lock,isBusy}){
 root.innerHTML=`<div class="logo-library-heading"><h3>내 로고 보관함</h3><span data-library-count></span></div><p>현재 브라우저에 보관되어 다음 사진에도 바로 사용할 수 있어요. 다른 기기와 자동 동기화되지 않으며, 브라우저 사이트 데이터를 지우면 삭제됩니다. PNG 저장으로 따로 보관할 수 있어요.</p><label class="logo-library-filter">보관한 로고 찾기 <input data-library-filter type="search" placeholder="저장한 로고 이름 검색" maxlength="80"></label><p data-library-status role="status" aria-live="polite"></p><button type="button" data-library-undo hidden>로고 삭제 실행 취소</button><div class="brand-logo-grid" data-library-grid></div>`;
 const q=s=>root.querySelector(s),grid=q('[data-library-grid]'),status=q('[data-library-status]');let records=[],urls=[],generation=0,removed=null;
 function release(){for(const url of urls)URL.revokeObjectURL(url);urls=[];}
 function render(){
  release();grid.replaceChildren();q('[data-library-count]').textContent=`${records.length} / 100개`;
  const filter=q('[data-library-filter]').value.trim().toLocaleLowerCase(),visible=records.filter(r=>r.name.toLocaleLowerCase().includes(filter));
  if(!visible.length){const p=document.createElement('p');p.className='logo-library-empty';p.textContent=records.length?'이름이 일치하는 로고가 없어요.':'아직 보관한 로고가 없어요. 검색 결과나 직접 불러온 로고에서 ‘내 로고 보관함에 저장’을 눌러 주세요.';grid.append(p);}
  for(const record of visible){
   const card=document.createElement('article');card.className='brand-logo-card';
   const preview=document.createElement('div');preview.className='brand-logo-preview';const image=document.createElement('img');image.alt=record.name;image.loading='lazy';const url=URL.createObjectURL(record.thumbnail||record.blob);urls.push(url);image.src=url;preview.append(image);
   const name=document.createElement('strong');name.className='brand-logo-name';name.textContent=record.name;
   const size=document.createElement('small');size.textContent=`${record.width} × ${record.height}px · PNG`;size.className='logo-library-size';
   const actions=document.createElement('div');actions.className='logo-library-actions';
   const insert=document.createElement('button');insert.type='button';insert.textContent='사진에 추가';insert.setAttribute('aria-label',record.name+' 사진에 추가');insert.onclick=()=>{if(!isBusy())add(new File([record.blob],record.name+'.png',{type:'image/png'}),record.name,logoSourceMetadata(record.metadata),{logoLibraryId:record.id});};
   const download=document.createElement('button');download.type='button';download.textContent='PNG 저장';download.setAttribute('aria-label',record.name+' PNG 저장');download.onclick=()=>saveFiles([{name:record.name+'.png',blob:record.blob}],{title:'로고 PNG 저장'});
   const remove=document.createElement('button');remove.type='button';remove.textContent='삭제';remove.setAttribute('aria-label',record.name+' 보관함에서 삭제');remove.onclick=async()=>{if(isBusy())return;lock(true);try{await deleteLogoRecord(record.id);removed=record;q('[data-library-undo]').hidden=false;await refresh();status.textContent='로고를 삭제했어요. 보관함을 닫기 전 실행 취소할 수 있어요.';}catch(e){status.textContent=logoStorageError(e);}finally{lock(false);}};
   actions.append(insert);if(isExperimentEnabled('brandLogoPresets')){const preset=readLogoPreset(record.id);const placed=document.createElement('button');placed.type='button';placed.textContent=preset?'저장한 배치로 추가':'배치 저장 전';placed.disabled=!preset||isBusy();placed.setAttribute('aria-label',record.name+' 저장한 배치로 추가');placed.onclick=()=>{if(!isBusy()&&isExperimentEnabled('brandLogoPresets')&&readLogoPreset(record.id))add(new File([record.blob],record.name+'.png',{type:'image/png'}),record.name,logoSourceMetadata(record.metadata),{logoLibraryId:record.id,useLogoPreset:true});};actions.append(placed);}actions.append(download,remove);for(const b of actions.children)b.disabled||=isBusy();card.append(preview,name,size,actions);const metadata=logoSourceMetadata(record.metadata);if(metadata){const source=document.createElement('a');source.href=metadata.source;source.target='_blank';source.rel='noopener noreferrer';source.textContent='출처 · '+metadata.license+' ↗';card.append(source);}grid.append(card);
  }
 }
 async function refresh(){const current=++generation;try{const data=await listSavedLogos();if(current!==generation)return;records=data;render();status.textContent='';}catch(e){if(current===generation)status.textContent=logoStorageError(e);}}
 q('[data-library-filter]').oninput=render;subscribeExperiments(()=>{if(records.length)render();});
 q('[data-library-undo]').onclick=async()=>{if(!removed||isBusy())return;lock(true);try{await saveLogoRecord(removed);removed=null;q('[data-library-undo]').hidden=true;await refresh();status.textContent='삭제한 로고를 복원했어요.';}catch(e){status.textContent=logoStorageError(e);}finally{lock(false);}};
 return {refresh,close(){generation++;release();grid.replaceChildren();records=[];removed=null;q('[data-library-undo]').hidden=true;},async save(record){await saveLogoRecord({...record,id:crypto.randomUUID(),createdAt:Date.now()});q('[data-library-filter]').value='';await refresh();}};
}

export async function importLogoRecordsAtomic(records){
 // Finish asynchronous decoding before opening the all-or-nothing transaction.
 for(const record of records)await validateLogoPng(record);
 const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite'),s=tx.objectStore(STORE),r=s.getAll();let failure,count=0;r.onsuccess=()=>{try{const all=r.result,ids=new Set(all.map(p=>p.id));for(const p of records){if(ids.has(p.id))continue;validateStoredLogo(p,all);s.add(p);all.push(p);ids.add(p.id);count++;}}catch(e){failure=e;tx.abort();}};tx.oncomplete=()=>resolve(count);tx.onabort=tx.onerror=()=>reject(failure||tx.error);});
}
