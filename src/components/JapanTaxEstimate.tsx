import {useEffect,useState} from 'react';
import {estimateJapanTaxes} from '../core/japan-customs';
import {usesLegacyTax,type TaxPreference} from '../core/customs-settings';
import {importTaxForPricing,type SaleSettings} from '../core/sales';
import './japan-tax.css';

const yen=(amount:number)=>'¥'+Math.round(amount).toLocaleString('ja-JP');

export function JapanTaxEstimate({settings,price,onChange,sidebar=false}:{sidebar?:boolean;settings:SaleSettings;price:number|null;onChange:(value:TaxPreference)=>void}){
 const profile=settings.customsProfile;
 const rate=settings.customsRatePercent??null,legacy=usesLegacyTax(settings);
 const [input,setInput]=useState(rate===null?'':String(rate));
 useEffect(()=>setInput(rate===null?'':String(rate)),[rate,settings.customsProductKey]);
 if(!profile)return null;
 const taxes=price!==null&&price>0?estimateJapanTaxes(price,profile,rate):null;
 const fullTax=legacy?settings.taxJpy:taxes?.totalJpy;
 const mode=legacy?'legacy':rate===null?'auto':'manual';
 function changeMode(next:string){
  onChange({customsMode:'auto',customsRatePercent:next==='manual'?(taxes?.ratePercent??profile!.ratePercent):null,taxJpy:0});
 }
 function editRate(value:string){
  setInput(value);
  const n=Number(value);
  if(value.trim()&&Number.isFinite(n)&&n>=0&&n<=100)onChange({customsMode:'auto',customsRatePercent:n,taxJpy:0});
 }
 const rateSummary=profile.label+' · '+(legacy?'자동 분류 근거':(taxes?.ratePercent??rate??profile.ratePercent)+'% '+(mode==='manual'?'직접 입력':'추정'));
 const rateFields=<div className="japan-tax-fields"><label className="field"><span>관세율 적용 방법</span><select value={mode} onChange={e=>changeMode(e.target.value)}>
   {legacy&&<option value="legacy">기존 입력 세액 유지</option>}<option value="auto">상품 기준 자동 추정</option><option value="manual">세율 직접 입력</option></select></label>
   {mode==='manual'&&<label className="field"><span>직접 입력한 관세율 (%)</span><input type="number" min="0" max="100" step="any" value={input} onChange={e=>editRate(e.target.value)} onBlur={()=>setInput(String(rate??0))}/></label>}</div>;
 return <section className="japan-tax" aria-label="일본 예상 수입세">
  <h3>일본 예상 수입세{sidebar&&<strong className="japan-tax-total">{fullTax!=null?yen(fullTax):'—'}</strong>}</h3>
  <dl>{legacy?<div><dt>기존에 입력한 관세·소비세 합계</dt><dd>{yen(settings.taxJpy)}</dd></div>:<>
   <div><dt>예상 관세</dt><dd>{taxes?yen(taxes.dutyJpy):'—'}</dd></div>
   <div><dt>예상 수입소비세</dt><dd>{taxes?yen(taxes.consumptionJpy):'—'}</dd></div></>}
   <div><dt>원가·이익 반영액 (합계의 ⅓)</dt><dd>{fullTax!=null?yen(importTaxForPricing(fullTax)):'—'}</dd></div></dl>
  <small>{price&&price>0?(sidebar?'기본가 ':'판매가 ')+yen(price)+' 기준':'판매가를 입력하면 세액을 계산합니다.'}{sidebar&&!legacy&&' · 관세율 '+(taxes?.ratePercent??rate??profile.ratePercent)+'%'}{!legacy&&taxes?.exempt?' · 소액 면세 적용':''}{!legacy&&taxes?.minimumApplied?' · 신발 1켤레당 최저관세 적용':''}</small>

  {!sidebar&&rateFields}
  <details><summary>{sidebar?'세율 확인·수정':rateSummary}</summary>
   {sidebar&&<>{rateFields}<p><b>{rateSummary}</b></p></>}
   <p>{profile.reason}</p>{mode==='manual'&&!!profile.minimumDutyJpy&&<p>직접 입력한 비율은 켤레당 최저관세를 대체합니다.</p>}<small>분류 근거 {profile.confidence} · 일본 구매자 개인사용 1개 기준. 해외 소매가격의 60%를 과세가격으로 추정합니다.</small>
   {profile.evidenceUrl&&<a href={profile.evidenceUrl} target="_blank" rel="noopener noreferrer">상품 소재 확인 자료 ↗</a>}
   <a href={profile.sourceUrl} target="_blank" rel="noopener noreferrer">관세율 근거 보기 ↗</a>
  </details>
 </section>;
}
