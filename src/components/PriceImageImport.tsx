import {useState,useRef,useEffect} from 'react';
import type {Worker} from 'tesseract.js';
import {OcrSession} from '../core/ocr-session';
import {useExperiment} from './ExperimentalSettings';
import type {Price} from '../core/types';
import {imagePrices,imagePriceChange,priceImageScale,mergeOcrPasses,ocrSize,isPurchaseBid,mergeCardImagePrices,type ImagePrice,type OcrWord} from '../core/price-image';
import {detectPriceCards,cleanPriceCardPixels,priceCardWords} from '../core/price-image-cards';
import {cleanSizeLabel,moveSizeItem,sortSizeItems,type ApplySizeRows} from '../core/size-rows';
import './size-editor.css';

export function PriceImageImport({rows,sourceUrl,onApply}:{rows:Price[];sourceUrl:string;onApply:ApplySizeRows}){
 const [preview,setPreview]=useState(''),[name,setName]=useState(''),[busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[items,setItems]=useState<ImagePrice[]>([]),[message,setMessage]=useState(''),[text,setText]=useState(''),[before,setBefore]=useState<(()=>void)|null>(null);
 const reuse=useExperiment('ocrTools'),reuseRef=useRef(reuse);reuseRef.current=reuse;
 const engine=useRef(new OcrSession<Worker>()),recognizing=useRef(false),log=useRef<(m:{status:string;progress:number})=>void>(()=>{});
 const generation=useRef(0),imageUrl=useRef('');
 useEffect(()=>()=>{generation.current++;void engine.current.dispose();if(imageUrl.current)URL.revokeObjectURL(imageUrl.current);},[]);
 useEffect(()=>{if(!reuse&&!recognizing.current)void engine.current.dispose();},[reuse]);
 async function recognize(file:File){
  if(recognizing.current)return;
  if(!/^image\/(?:png|jpeg|webp)$/.test(file.type)||file.size>15*1024*1024){setMessage('PNG·JPG·WEBP 이미지를 15MB 이내로 선택하세요.');return;}
  recognizing.current=true;const id=++generation.current;let healthy=false;setBusy(true);setItems([]);setText('');setMessage('');setName(file.name);setProgress('이미지를 준비하는 중…');
  if(imageUrl.current)URL.revokeObjectURL(imageUrl.current);const objectUrl=URL.createObjectURL(file);imageUrl.current=objectUrl;setPreview(objectUrl);
  let current:Worker|null=null,bitmap:ImageBitmap|null=null,passNumber=1,passTotal=2,cardMode=false;
  try{
   bitmap=await createImageBitmap(file);if(bitmap.width*bitmap.height>32000000)throw new Error('이미지가 너무 큽니다. 가격표 부분만 잘라 다시 선택하세요.');
   const scale=priceImageScale(bitmap.width,bitmap.height),scales=[...new Set([scale,Math.min(2,scale)])];
   const original=document.createElement('canvas');original.width=bitmap.width;original.height=bitmap.height;const originalCtx=original.getContext('2d');if(!originalCtx)throw new Error('이 브라우저에서 이미지 처리를 시작하지 못했습니다.');originalCtx.fillStyle='#fff';originalCtx.fillRect(0,0,original.width,original.height);originalCtx.drawImage(bitmap,0,0);
   const pixels=originalCtx.getImageData(0,0,original.width,original.height),cards=detectPriceCards(pixels.data,original.width,original.height);cardMode=cards.length>0;passTotal=cardMode?cards.length:scales.length;
   const {createWorker,PSM}=await import('tesseract.js');
   log.current=m=>{if(id===generation.current)setProgress(m.status==='recognizing text'?`${cardMode?'가격 카드':'가격표'} 인식 ${passNumber}/${passTotal} · ${Math.round(m.progress*100)}%`:'OCR 준비 중 · 처음에는 언어 자료를 내려받습니다.');};
   current=await engine.current.acquire(cardMode?'eng':'eng+kor',()=>createWorker(cardMode?'eng':['eng','kor'],1,{workerPath:'/ocr/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0',langPath:'https://tessdata.projectnaptha.com/4.0.0',logger:m=>log.current(m)}));
   if(id!==generation.current)return;
   let cardRows:ImagePrice[]|null=null;const cardTexts:string[]=[];
   if(cardMode){
    pixels.data.set(cleanPriceCardPixels(pixels.data));originalCtx.putImageData(pixels,0,0);
    await current.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK,preserve_interword_spaces:'1',user_defined_dpi:'300'});
    const found:ImagePrice[]=[],texts:string[]=[];
    for(const [index,card] of cards.entries()){
     let candidates:ImagePrice[]=[],conflict=false;
     for(const zoom of [4,6]){
      const b=card.bbox,cardScale=Math.min(zoom,1800/(b.x1-b.x0)),canvas=document.createElement('canvas');canvas.width=Math.round((b.x1-b.x0)*cardScale)+40;canvas.height=Math.round((b.y1-b.y0)*cardScale)+40;const ctx=canvas.getContext('2d')!;
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(original,b.x0,b.y0,b.x1-b.x0,b.y1-b.y0,20,20,canvas.width-40,canvas.height-40);
      const result=await current.recognize(canvas,{}, {text:true,blocks:true});if(id!==generation.current)return;
      const lines=(result.data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.map(l=>({text:l.text,confidence:l.confidence}))));
      const attempt=imagePrices(priceCardWords(card,lines),rows.map(r=>r.size));texts.push(`[카드 ${index+1} · ${cardScale.toFixed(1)}배]\n${result.data.text}`);
      if(attempt.length&&candidates.length&&(attempt[0].size!==candidates[0].size||attempt[0].amount!==candidates[0].amount))conflict=true;
      if(attempt.length&&(!candidates.length||attempt[0].confidence>candidates[0].confidence))candidates=attempt;
      if(candidates[0]?.confidence>=75)break;
     }
     found.push(candidates.length?{...candidates[0],id:String(index),...(conflict?{selected:false,note:[candidates[0].note,'두 번 읽은 숫자가 다릅니다. 원본을 확인하세요.'].filter(Boolean).join(' · ')}:{})}:{id:String(index),size:`카드 ${index+1} · 확인 필요`,target:'',amount:0,confidence:0,selected:false,note:'사이즈 또는 가격을 읽지 못했습니다. 원본에서 확인해 직접 입력하세요.'});passNumber++;
    }
    const recognized=found.filter(r=>r.amount>0).length;
    if(recognized>=Math.ceil(cards.length/2)){
     cardRows=found;cardTexts.push(...texts);
    }
    cardMode=false;passNumber=1;passTotal=scales.length;
    await engine.current.setLanguage('eng+kor');if(id!==generation.current)return;
   }
   await current.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT,preserve_interword_spaces:'1'});
   const passes:{words:OcrWord[];scale:number}[]=[],texts:string[]=[];
   for(const passScale of scales){
    const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*passScale);canvas.height=Math.round(bitmap.height*passScale);const ctx=canvas.getContext('2d');if(!ctx)throw new Error('이 브라우저에서 이미지 처리를 시작하지 못했습니다.');
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality=passScale>2?'high':'low';ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const result=await current.recognize(canvas,{}, {text:true,blocks:true});if(id!==generation.current)return;
    const words:OcrWord[]=(result.data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>ocrSize(l.text)!==null||isPurchaseBid(l.text)?[{text:l.text.trim(),confidence:l.confidence,bbox:l.bbox}]:l.words.map(w=>({text:w.text,confidence:w.confidence,bbox:w.bbox})))));
    passes.push({words,scale:passScale});texts.push(`[인식 ${passNumber} · ${passScale.toFixed(1)}배]\n${result.data.text}`);passNumber++;
   }
   const full=imagePrices(mergeOcrPasses(passes),rows.map(r=>r.size)),found=cardRows?mergeCardImagePrices(cardRows,full):full;healthy=true;setItems(found);setText([...cardTexts,...texts].join('\n\n'));setMessage(found.length?`${found.length}개 사이즈를 찾았습니다. 구매입찰 ${found.filter(r=>r.availability==='out-of-stock').length}개는 재고 없음으로 표시했습니다. 원본 이미지와 대조한 뒤 적용하세요.`:'사이즈와 가격 쌍을 찾지 못했습니다. 가격 선택 영역만 크게 캡처해서 다시 시도하세요.');
  }catch(e){if(id===generation.current)setMessage((e as Error).message||'이미지 인식에 실패했습니다.');}
  finally{bitmap?.close();await engine.current.release(healthy,reuseRef.current&&id===generation.current);recognizing.current=false;if(id===generation.current)setBusy(false);}
 }
 function apply(){try{const next=imagePriceChange(rows,items,sourceUrl,name,new Date().toISOString());const undo=onApply(next);setBefore(()=>undo);setMessage(`${items.filter(r=>r.selected).length}개 사이즈명·순서·구매가·재고 상태를 반영했습니다. 가격의 촬영 시점과 현재 재고는 별도로 확인하세요.`);}catch(e){setMessage((e as Error).message);}}
 const edit=(id:string,change:Partial<ImagePrice>)=>setItems(old=>old.map(r=>r.id===id?{...r,...change}:r));
 return <details className="price-import"><summary>가격표 이미지로 사이즈별 구매가 채우기</summary>
  <p className="muted">KREAM의 사이즈별 <b>즉시 구매가</b> 화면을 올리세요. 사이즈와 원화 가격을 읽어 표에 한 번에 적용합니다.</p>
  <label className="file-input">가격표 이미지 선택<input aria-label="가격표 이미지 선택" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void recognize(file);e.target.value='';}}/></label>
  {reuse&&<div className="note" tabIndex={0} role="group" aria-label="가격표 이미지 붙여넣기" onPaste={event=>{const file=Array.from(event.clipboardData.files).find(f=>f.type.startsWith('image/'));if(file){event.preventDefault();if(busy){setMessage('현재 인식이 끝난 뒤 다시 붙여넣으세요.');return;}void recognize(file);}}}><b>캡처한 가격표 붙여넣기</b><p>이 영역을 클릭한 뒤 Ctrl+V를 누르세요. 선택한 파일과 같은 방식으로 인식합니다.</p><small>연속 인식 시 준비된 인식기를 재사용합니다. 5분 동안 사용하지 않거나 화면을 나가면 해제됩니다. 시험 기능에서 끌 수 있습니다.</small></div>}
   <small>이미지는 이 브라우저에서 처리합니다. 빨간 가격표는 카드별로 읽고 번개 아이콘을 제거합니다. 32-32 같은 허리·기장 사이즈와 235 (US 4.5)·235 (US 5) 같은 US 옵션을 구분합니다. 구매입찰로 표시된 사이즈는 재고 없음으로 읽습니다. 처음 사용할 때 OCR 언어 자료 다운로드가 필요합니다.</small>
  {busy&&<p className="note" role="status">{progress}</p>}
  {preview&&<details><summary>올린 가격표 확인 · {name}</summary><img className="price-image-preview" src={preview} alt="업로드한 사이즈별 가격표"/></details>}
  {!!items.length&&<><p>체크한 행의 이름과 순서가 그대로 적용됩니다. 미선택·이미지에 없는 기존 사이즈는 아래에 유지됩니다.</p><div className="size-editor-toolbar"><button onClick={()=>setItems(items.map(r=>({...r,target:cleanSizeLabel(r.target)})))}>이미지 사이즈 추가요금 지우기</button><button onClick={()=>setItems(sortSizeItems(items,r=>r.target))}>이미지 사이즈 작은순 정렬</button></div><div className="table-scroll"><table className="image-import-table" aria-label="이미지 인식 사이즈와 구매가"><thead><tr><th>적용</th><th>읽은 사이즈</th><th>적용할 사이즈</th><th>구매가 (원) · 재고</th><th>순서</th><th>확인 사항</th></tr></thead><tbody>{items.map((r,i)=><tr key={r.id}><td><input type="checkbox" aria-label={`${r.size} 이미지 가격 적용`} checked={r.selected} onChange={e=>edit(r.id,{selected:e.target.checked})}/></td><td>{r.size}</td><td><input aria-label={`${r.id} 적용할 사이즈`} maxLength={80} value={r.target} onChange={e=>edit(r.id,{target:e.target.value})}/></td><td><select aria-label={`${r.id} 인식한 재고 상태`} value={r.availability==='out-of-stock'?'out-of-stock':'available'} onChange={e=>edit(r.id,{availability:e.target.value as ImagePrice['availability']})}><option value="available">구매 가능</option><option value="out-of-stock">재고 없음 · 구매입찰</option></select>{r.availability!=='out-of-stock'&&<input aria-label={`${r.id} 인식한 구매가`} type="number" min="1" step="1" value={r.amount} onChange={e=>edit(r.id,{amount:Number(e.target.value)})}/>}</td><td><div className="image-order-buttons"><button aria-label={`${r.id} 이미지 행 위로`} disabled={i===0} onClick={()=>setItems(moveSizeItem(items,i,-1))}>↑</button><button aria-label={`${r.id} 이미지 행 아래로`} disabled={i===items.length-1} onClick={()=>setItems(moveSizeItem(items,i,1))}>↓</button></div></td><td><small>{r.note||'이미지와 대조하세요.'}</small></td></tr>)}</tbody></table></div><button className="primary" disabled={busy||!items.some(r=>r.selected)} onClick={apply}>선택한 사이즈 구매가 적용</button></>}
  {before&&<button onClick={()=>{try{before();setBefore(null);setMessage('이미지 적용 전 사이즈명·순서·구매가로 되돌렸습니다.');}catch(error){setMessage((error as Error).message);}}}>이미지 적용 되돌리기</button>}
  {text&&<details><summary>인식한 원문 보기</summary><pre className="ocr-text">{text}</pre></details>}
  {message&&<p className="note" role="status">{message}</p>}
 </details>;
}
