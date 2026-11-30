import {useEffect,useRef,useState} from 'react';
import type {BatchEntry,BatchWorkspace} from '../core/batch-listing';
import {BATCH_LIMIT} from '../core/batch-listing';
import type {DraftCsvInput} from '../core/buyma-csv';
import {prepareColorListing,existingKreamUrls,type ColorListingInput,type PreparedColorListing} from '../core/color-listing';
import {prepareColorPhotos} from '../core/color-photos';
import {colorFamilies,suggestedColorId} from '../core/buyma-catalog';
import {safeImageUrl} from '../core/research';
// @ts-ignore Shared public KREAM reader, no login or paid API.
import {readColorVariants,readColorProduct,normalizeKreamColorUrl} from '../../public/studio/color-variants.mjs';
import './color-variants.css';

type Variant=ColorListingInput&{warnings:string[]};
type Result={input:ColorListingInput;prepared:PreparedColorListing;photos:string;photosComplete:boolean;warnings:string[]};
type Props={workspace:BatchWorkspace;draft:DraftCsvInput;entries:BatchEntry[];onSave:(items:PreparedColorListing[])=>void;onUpdate?:(draft:DraftCsvInput)=>void};
const japaneseColors:Record<string,string>={black:'ブラック',white:'ホワイト',brown:'ブラウン',green:'グリーン',grey:'グレー',gray:'グレー',blue:'ブルー',navy:'ネイビー',beige:'ベージュ',red:'レッド',pink:'ピンク',yellow:'イエロー',neptune:'ネプチューン',mica:'マイカ',cyber:'サイバー',olive:'オリーブ',baroque:'バロック'};
export function ColorVariantPanel({workspace,draft,entries,onSave,onUpdate}:Props){
 const [open,setOpen]=useState(false),[variants,setVariants]=useState<Variant[]>([]),[selected,setSelected]=useState<string[]>([]),[results,setResults]=useState<Record<string,Result>>({});
 const [manual,setManual]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 const existing=existingKreamUrls(entries);
 let source='';try{source=normalizeKreamColorUrl(workspace.kurl||workspace.candidate?.url||workspace.product.url);}catch{}
 if(source)existing.add(source);
 const chosen=variants.filter(v=>selected.includes(v.url)&&!existing.has(v.url));
 const prepared=chosen.filter(v=>!!results[v.url]);
 const capacity=entries.length+chosen.length<=BATCH_LIMIT;
 async function run(job:(signal:AbortSignal)=>Promise<void>){
  if(request.current)return;
  const controller=new AbortController();request.current=controller;setBusy(true);setError('');
  try{await job(controller.signal);}catch(e){setError(controller.signal.aborted?'중지했습니다. 준비가 끝난 색상은 유지됩니다.':(e as Error).message);}
  finally{if(request.current===controller){request.current=null;setBusy(false);}}
 }
 function accept(items:Variant[]){setVariants(old=>{const map=new Map(old.map(v=>[v.url,v]));for(const v of items)map.set(v.url,v);return [...map.values()];});}
 function discover(){void run(async signal=>{setStatus('같은 상품의 색상 목록을 확인하고 있습니다…');const value=await readColorVariants(source,{signal});if(signal.aborted)return;accept(value.variants);setSelected(old=>[...new Set([...old,...value.variants.filter((v:Variant)=>!existing.has(v.url)).map((v:Variant)=>v.url)])]);setStatus(value.warnings.join(' ')||'추가할 색상을 선택하고 정보를 준비하세요.');});}
 function manualAdd(){void run(async signal=>{const url=normalizeKreamColorUrl(manual);if(existing.has(url))throw Error('기준 상품이거나 이미 일괄 출품에 있는 상품입니다.');setStatus('입력한 색상 상품을 확인하고 있습니다…');
  let item:Variant;try{item=await readColorProduct(url,{signal});}catch(e){if(signal.aborted)throw e;item={url,name:'',color:'',model:'',image:'',sizes:[],prices:[],warnings:['자동으로 읽지 못했습니다. 상품명·색상·품번을 직접 입력하세요. '+(e as Error).message]};}
  if(signal.aborted)return;accept([item]);setSelected(old=>[...new Set([...old,url])]);setManual('');setStatus('직접 추가한 상품은 같은 모델인지 확인한 뒤 준비하세요.');
 });}
 function updateVariant(url:string,change:Partial<Variant>){setVariants(old=>old.map(v=>v.url===url?{...v,...change}:v));setResults(old=>{const next={...old};delete next[url];return next;});}
 async function prepare(autoSave=false){if(!chosen.length||!capacity)return;await run(async signal=>{
  const base=structuredClone(workspace),original=structuredClone(draft),completed={...results};
  base.product.model ||= variants.find(v=>v.url===source)?.model||base.candidate?.model||'';
  for(let i=0;i<chosen.length;i++){
   let item=chosen[i];setStatus(`${i+1}/${chosen.length} · ${item.color||item.name||'색상'} 준비 중…`);
   if(completed[item.url]?.photosComplete)continue;
   try{
    try{const detail=await readColorProduct(item.url,{signal});item={...detail,...item,name:item.name||detail.name,color:item.color||detail.color,model:item.model||detail.model,sizes:detail.sizes,prices:detail.prices,warnings:[...new Set([...item.warnings,...detail.warnings])]};accept([item]);}catch(e){if(signal.aborted)throw e;item={...item,warnings:[...item.warnings,(e as Error).message]};}
    const colorNameJa=item.color.replace(/[a-z]+/gi,word=>japaneseColors[word.toLowerCase()]||word);
    const input={...item,colorNameJa,colorId:suggestedColorId(item.color),prices:item.prices.map(row=>({...row,kind:'instant-buy' as const,source:'public' as const,sourceUrl:item.url,observedAt:new Date().toISOString(),note:row.availability==='out-of-stock'?'구매입찰 · 재고 없음':'공개 상품 페이지에서 확인'}))};
    const value=completed[item.url]?.prepared??prepareColorListing(base,original,input);
    let photoStatus='사진 확인 필요',photosComplete=false,warnings=[...item.warnings,...value.warnings];
    try{const p=await prepareColorPhotos(value.workspace.product,true,signal,{onProgress:progress=>{if(!signal.aborted)setStatus(`${i+1}/${chosen.length} 색상 · 사진 ${progress.index}/${progress.total} · ${progress.message}`);}});photoStatus=`${p.editedCount}/${p.count}장 대표 사진용 편집${p.complete?' 완료':' · 재시도 필요'}`;photosComplete=p.complete;warnings.push(...p.warnings);}catch(e){if(signal.aborted)throw e;warnings.push((e as Error).message);}
    if(signal.aborted)return;
    const result={input,prepared:value,photos:photoStatus,photosComplete,warnings};completed[item.url]=result;
    setResults(old=>({...old,[item.url]:result}));
   }catch(e){if(signal.aborted)throw e;setError((e as Error).message);}
  }
  if(signal.aborted)return;
  const ready=chosen.every(v=>completed[v.url]?.photosComplete);
  if(autoSave&&ready){onSave(chosen.map(v=>completed[v.url].prepared));setStatus('사진 편집을 마치고 선택한 색상을 일괄 출품에 담았습니다.');}
  else if(!ready)setStatus('사진 수집·편집이 끝나지 않은 색상이 있어 아직 담지 않았습니다. 다시 누르면 완료한 편집본은 유지하고 실패한 사진부터 재시도합니다.');
  else setStatus('모든 상품 사진의 대표 사진용 편집을 완료했습니다. 문구·기본가 확인 후 아래 버튼으로 담으세요.');
 });}
 function editResult(url:string,change:Partial<DraftCsvInput>,settings?:Record<string,string>){setResults(old=>{const result=old[url];if(!result)return old;return {...old,[url]:{...result,prepared:{...result.prepared,draft:{...result.prepared.draft,...change,settings:{...result.prepared.draft.settings,...settings}}}}};});}
 function updateCurrent(){void run(async signal=>{
  const snapshot=structuredClone({product:workspace.product,draft});
  setStatus('이 색상의 상품 사진을 확인하고 있습니다…');
  const result=await prepareColorPhotos(snapshot.product,true,signal,{onProgress:p=>{if(!signal.aborted)setStatus(`사진 ${p.index}/${p.total} · ${p.message}`);}});
  if(signal.aborted)return;
  if(!result.complete)throw Error(`${result.editedCount}/${result.count}장 편집 완료. 아직 일괄 출품을 업데이트하지 않았습니다. ${result.warnings.join(' ')} 다시 누르면 실패한 사진을 재시도합니다.`);
  onUpdate?.(snapshot.draft);setStatus(`${result.editedCount}장 편집본을 등록 사진으로 연결하고 일괄 출품을 업데이트했습니다.`);
 });}
 return <section className="color-variants" aria-label="다른 색상 추가">
  <div className="color-variant-heading"><div><h2>다른 색상도 함께 준비하세요</h2><p>공통 설정은 재사용하고, 사진·가격·재고는 색상별로 따로 준비합니다.</p></div><button className="primary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'접기':'다른 색상 추가'}</button></div>
  {open&&<div className="color-variant-body">
   {workspace.product.provenance.cloneSource&&onUpdate&&<div className="color-variant-options"><b>다른 색상 추가로 가져온 상품입니다.</b><button disabled={busy} onClick={updateCurrent}>이 색상 사진 전체 편집 · 일괄 출품 업데이트</button><small>현재 상품명·설명·가격은 유지하고, 상품 사진 전체에 대표 사진용 설정을 적용합니다.</small></div>}
   <div className="color-variant-actions"><button disabled={busy||!source} onClick={discover}>연결된 KREAM에서 색상 찾기</button><span>일괄 출품 {entries.length} / {BATCH_LIMIT}개</span></div>
   {!source&&<p className="registration-hint">연결된 KREAM 상품이 없습니다. 아래에 다른 색상의 상품 주소를 넣어주세요.</p>}
   <div className="color-manual-url"><label className="field"><span>자동으로 찾지 못한 색상 · KREAM 상품 주소</span><input value={manual} disabled={busy} onChange={e=>setManual(e.target.value)} placeholder="https://kream.co.kr/products/…"/></label><button disabled={busy||!manual.trim()} onClick={manualAdd}>주소로 추가</button></div>
   {!!variants.length&&<><h3>1. 추가할 색상 선택</h3><div className="color-variant-grid">{variants.map(v=>{const added=existing.has(v.url);return <article key={v.url} className={'color-variant-card'+(selected.includes(v.url)&&!added?' is-selected':'')}>
    <label><input type="checkbox" disabled={busy||added} checked={!added&&selected.includes(v.url)} onChange={e=>setSelected(old=>e.target.checked?[...old,v.url]:old.filter(x=>x!==v.url))}/>{safeImageUrl(v.image)?<img src={v.image} alt={v.color||v.name} loading="lazy"/>:<span className="color-no-photo">사진 확인 필요</span>}<strong>{v.color||'상세 색상 확인 예정'}</strong><small>{added?'기준 상품 · 이미 포함':v.name||'상품 정보 직접 입력'}</small></label>
    <a href={v.url} target="_blank" rel="noopener noreferrer">KREAM 상품 보기 ↗</a>
    {!added&&<details><summary>상품 정보 확인·수정</summary><label>상품명<input value={v.name} disabled={busy} onChange={e=>updateVariant(v.url,{name:e.target.value})}/></label><label>색상<input value={v.color} disabled={busy} onChange={e=>updateVariant(v.url,{color:e.target.value})}/></label><label>품번<input value={v.model} disabled={busy} onChange={e=>updateVariant(v.url,{model:e.target.value})}/></label>{v.warnings.map((w,i)=><p key={i}>{w}</p>)}</details>}
   </article>;})}</div>
   <div className="color-variant-options"><b>상품 사진 전체를 대표 사진용으로 편집하고 등록에 포함합니다.</b><small>저장한 대표 사진용 설정을 사용합니다. 없으면 기본 설정(1,200px · 검정 테두리 · 안내 문구 · JPG)을 적용합니다. 원본은 이전 사진에 보관하며 스타일 사진은 가져오지 않습니다. BUYMA 안내 이미지 한 자리를 남겨 상품 사진은 최대 19장만 등록에 포함하고, 나머지 편집본도 보관합니다.</small></div>
   <button disabled={busy||!chosen.length||!capacity} onClick={()=>void prepare(false)}>편집 결과 먼저 확인하기</button></>}
   {prepared.length>0&&<><h3>2. 색상별 등록 내용 확인</h3><p className="registration-hint">문구는 기준 상품을 참고한 초안입니다. 색상·소재·디테일을 확인하세요. 가격과 재고가 미확인인 상품은 초안으로만 준비합니다.</p><div className="color-review-table"><table><thead><tr><th>색상</th><th>상품명 · 설명</th><th>사진 · 사이즈</th><th>기본 판매가</th></tr></thead><tbody>{prepared.map(v=>{const r=results[v.url],d=r.prepared.draft,w=r.prepared.workspace;return <tr key={v.url}><td><label>색 명칭<input disabled={busy} value={d.settings.colorName} onChange={e=>editResult(v.url,{}, {colorName:e.target.value})}/></label><label>색 계통<select disabled={busy} value={d.settings.colorId} onChange={e=>editResult(v.url,{}, {colorId:e.target.value})}><option value="">선택 필요</option>{colorFamilies.map(c=><option key={c.id} value={c.id}>{c.labelKo}</option>)}</select></label></td><td><label>일본어 상품명<input disabled={busy} value={d.title} onChange={e=>editResult(v.url,{title:e.target.value})}/></label><small>{[...d.title].length} / 60자</small><details><summary>상품 설명 확인·수정</summary><textarea disabled={busy} value={d.description} onChange={e=>editResult(v.url,{description:e.target.value})}/></details><details><summary>확인할 내용 {r.warnings.length}개</summary><ul>{r.warnings.map((warning,i)=><li key={i}>{warning}</li>)}</ul></details></td><td><b>{r.photos}</b><p>{w.rows.length?w.rows.length+'개 사이즈':'사이즈 확인 필요'}</p><small>구매 가능 {w.rows.filter(p=>p.amount!==null&&p.availability!=='out-of-stock').length} · 재고 없음 {w.rows.filter(p=>p.availability==='out-of-stock').length} · 미확인 {w.rows.filter(p=>p.amount===null&&p.availability!=='out-of-stock').length}</small></td><td><label>판매가 (엔)<input type="number" min="1" step="1" disabled={busy} placeholder="가격 확인 후 입력" value={d.basePriceJpy??''} onChange={e=>editResult(v.url,{basePriceJpy:e.target.value?Number(e.target.value):null})}/></label><small>확인된 구매가로 최저가·중앙값 평균 계산</small><p>초안으로 검토</p></td></tr>;})}</tbody></table></div></>}
   {!capacity&&<p role="alert" className="error-text">100개 한도를 넘습니다. 색상을 줄이거나 일괄 출품 목록을 정리하세요.</p>}
   {status&&<p role="status">{status}</p>}{error&&<p role="alert" className="error-text">{error}</p>}
   <div className="color-variant-footer">{busy?<button onClick={()=>request.current?.abort()}>준비 중지</button>:<span>편집 완료 후 사이트의 일괄 출품 목록에 저장합니다.</span>}<button className="primary" disabled={busy||!chosen.length||!capacity} onClick={()=>void prepare(true)}>사진 편집 후 {chosen.length}개 색상 일괄 출품에 담기</button></div>
  </div>}
 </section>;
}
