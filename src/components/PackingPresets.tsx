import {useState} from 'react';
import {browserStorage} from '../core/storage';
import {weight} from '../core/calculations';
import {starterPackingPresets,validPackingPreset,appliedPackingPreset,type PackingPreset} from '../core/packing-presets';
import type {Packing} from '../core/types';
const storageKey='pf.packing-presets.v1';
export function PackingPresets({packing,onApply,productName}:{packing:Packing;onApply:(value:Packing)=>void;productName:string}){
 const [saved,setSaved]=useState<PackingPreset[]>(()=>{const data=browserStorage.read<unknown>(storageKey,[]);return Array.isArray(data)?data.filter(validPackingPreset).slice(0,20):[]});
 const [selected,setSelected]=useState(''),[name,setName]=useState(''),[message,setMessage]=useState(''),[previous,setPrevious]=useState<Packing|null>(null),[deleted,setDeleted]=useState<PackingPreset|null>(null);
 const presets=[...starterPackingPresets,...saved],chosen=presets.find(p=>p.id===selected),weights=chosen?weight(chosen.packing):null;
 function persist(next:PackingPreset[]){if(!browserStorage.write(storageKey,next)){setMessage('포장 방식을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.');return false;}setSaved(next);return true;}
 function save(){if(!name.trim()||!weight(packing))return;if(saved.length>=20){setMessage('최대 20개까지 저장할 수 있습니다. 사용하지 않는 포장 방식을 정리하세요.');return;}const item:PackingPreset={id:crypto.randomUUID(),name:name.trim().slice(0,40),packing:{...packing},savedAt:new Date().toISOString(),productName};if(persist([...saved,item])){setSelected(item.id);setName('');setMessage('현재 무게·박스 크기·포장재 설정을 저장했습니다.');}}
 return <div className="packing-presets"><h3>자주 쓰는 포장 방식</h3><div className="inline"><select aria-label="저장한 포장 방식" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">포장 방식 선택</option><optgroup label="기본 추정값">{starterPackingPresets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup><optgroup label="내가 저장한 포장">{saved.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup></select><button disabled={!chosen} onClick={()=>{if(!chosen)return;setPrevious({...packing});onApply(appliedPackingPreset(chosen));setMessage(chosen.name+'을 적용했습니다. 이 상품에 맞게 무게를 조정하세요.');}}>선택한 포장 적용</button>{previous&&<button onClick={()=>{onApply(previous);setPrevious(null);setMessage('적용 전 포장값으로 되돌렸습니다.');}}>포장 적용 되돌리기</button>}</div>
 {chosen&&<p className="muted">{chosen.packing.length} × {chosen.packing.width} × {chosen.packing.height}cm · 예상 포장 중량 {weights?.actual.toFixed(3)}kg · 부피무게 {weights?.volumetric.toFixed(3)}kg{chosen.savedAt?' · 저장: '+new Date(chosen.savedAt).toLocaleDateString('ko-KR'):''}<br/>{chosen.productName} · 다른 상품에 적용할 때는 추정값으로 표시합니다.</p>}
 <div className="inline"><input aria-label="저장할 포장 이름" placeholder="예: 두꺼운 후디 · 중형 박스" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/><button disabled={!name.trim()||!weight(packing)} onClick={save}>현재 포장값 저장</button></div>
 {saved.some(p=>p.id===selected)&&<button className="text-button" onClick={()=>{if(chosen&&persist(saved.filter(p=>p.id!==selected))){setDeleted(chosen);setSelected('');setMessage('저장한 포장 방식을 삭제했습니다. 현재 적용값은 유지됩니다.');}}}>선택한 저장 항목 삭제</button>}{deleted&&<button className="text-button" onClick={()=>{if(saved.length>=20){setMessage('복원할 공간이 부족합니다. 저장 항목을 정리하세요.');return;}if(persist([...saved,deleted])){setSelected(deleted.id);setDeleted(null);setMessage('삭제한 포장 방식을 복원했습니다.');}}}>삭제 되돌리기</button>}
 {message&&<p role="status" className="muted">{message}</p>}</div>;
}
