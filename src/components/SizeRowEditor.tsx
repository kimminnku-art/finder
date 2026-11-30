import {useState} from 'react';
import type {Price} from '../core/types';
import {cleanSizeLabel,editSizeRows,moveSizeItem,sortSizeItems,type SizeEdit,type ApplySizeRows} from '../core/size-rows';
import './size-editor.css';

export function SizeRowEditor({rows,onApply}:{rows:Price[];onApply:ApplySizeRows}){
 const [draft,setDraft]=useState<SizeEdit[]|null>(null),[message,setMessage]=useState(''),[undo,setUndo]=useState<(()=>void)|null>(null);
 function save(){if(!draft)return;try{const revert=onApply(editSizeRows(rows,draft));setUndo(()=>revert);setDraft(null);setMessage('사이즈명과 순서를 저장했습니다. 구매가·판매가·수수료는 해당 사이즈에 유지됩니다.');}catch(error){setMessage((error as Error).message);}}
 return <div className="size-editor">
  <div className="size-editor-toolbar"><button disabled={!rows.length} aria-expanded={!!draft} onClick={()=>{setDraft(rows.map(r=>({original:r.size,name:r.size})));setMessage('');}}>사이즈명·순서 편집</button>{undo&&!draft&&<button onClick={()=>{try{undo();setUndo(null);setMessage('사이즈 편집 전 상태로 되돌렸습니다.');}catch(error){setMessage((error as Error).message);}}}>사이즈 편집 되돌리기</button>}</div>
  {draft&&<section aria-label="사이즈명과 순서 편집" className="size-editor-panel">
   <h3>사이즈명과 표시 순서</h3><p>이름을 직접 고치거나 ↑ ↓ 버튼으로 이동하세요. 저장하면 원가 표와 BUYMA 등록 준비에 함께 반영됩니다.</p>
   <div className="size-editor-toolbar"><button onClick={()=>setDraft(draft.map(r=>({...r,name:cleanSizeLabel(r.name)})))}>추가요금 문구 지우기</button><button onClick={()=>setDraft(sortSizeItems(draft,r=>r.name))}>작은 사이즈순 정렬</button></div>
   <ol className="size-editor-list">{draft.map((r,i)=><li key={r.original}><span className="size-editor-number">{i+1}</span><label><span className="sr-only">{r.original} 사이즈명</span><input value={r.name} maxLength={80} onChange={e=>setDraft(draft.map(x=>x.original===r.original?{...x,name:e.target.value}:x))}/></label><button aria-label={r.original+' 위로 이동'} disabled={i===0} onClick={()=>setDraft(moveSizeItem(draft,i,-1))}>↑</button><button aria-label={r.original+' 아래로 이동'} disabled={i===draft.length-1} onClick={()=>setDraft(moveSizeItem(draft,i,1))}>↓</button></li>)}</ol>
   <div className="size-editor-toolbar"><button className="primary" onClick={save}>사이즈 편집 저장</button><button onClick={()=>{setDraft(null);setMessage('');}}>편집 취소</button></div>
  </section>}
  {message&&<p className="note" role="status">{message}</p>}
 </div>;
}
