import {useState} from 'react';
import {buymaThemes,searchBuymaThemes,themeLabel} from '../core/buyma-themes';
type Props={value?:string;onChange:(id:string)=>void};
export function BuymaThemePicker({value,onChange}:Props){
 const [query,setQuery]=useState('');
 const id=value?.trim()||'0',matches=searchBuymaThemes(query),selected=buymaThemes.find(theme=>theme.id===id);
 const options=selected&&!matches.some(theme=>theme.id===id)?[selected,...matches]:matches;
 return <details id="registration-theme" className="csv-details" open><summary>테마 선택 · {themeLabel(id)}{id!=='0'?' (ID '+id+')':''}</summary>
  <p className="registration-hint">상품에 맞는 BUYMA 테마 하나를 선택하세요. 개별·일괄 CSV에 함께 반영되며, 지정하지 않아도 출품할 수 있습니다.</p>
  <div className="csv-grid"><label className="field"><span>테마 검색</span><input aria-label="BUYMA 테마 검색" value={query} onChange={event=>setQuery(event.target.value)} placeholder="테마명 또는 ID · 예: 콜라보, 포켓몬, 57"/></label>
  <label className="field"><span>BUYMA 테마</span><select aria-label="BUYMA 테마" value={id} onChange={event=>onChange(event.target.value)}>{!selected&&<option value={id}>기존 테마 ID {id} · 다시 선택하세요</option>}{options.map(theme=><option key={theme.id} value={theme.id}>{themeLabel(theme.id)} (ID {theme.id})</option>)}</select></label></div>
  {query&&!matches.length&&<p role="status" className="registration-hint">일치하는 테마가 없습니다. 검색어를 바꾸세요. 기존 선택은 유지됩니다.</p>}
  <div className="csv-brand-options" aria-label="자주 쓰는 테마">{[['0','지정 없음'],['57','콜라보'],['184','한국 패션'],['198','포켓몬']].map(([key,label])=><button type="button" key={key} aria-pressed={id===key} className={id===key?'csv-selected':''} onClick={()=>{onChange(key);setQuery('');}}>{label}</button>)}</div>
  <p className="registration-hint">선택: {themeLabel(id)} · ID {id} · 상품별 자동 저장</p><small>기준: 2026-11-08 제공 BUYMA 테마 ID표 · 화면에는 한글 이름, CSV에는 테마 ID만 입력됩니다.</small>
 </details>;
}
