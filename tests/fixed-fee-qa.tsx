import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CostSummary} from '../src/components/CostSummary';
import {SizePriceTable} from '../src/components/SizePriceTable';
import {cost,defaults} from '../src/core/calculations';
import {saleDefaults,jkShipping,type SaleSettings} from '../src/core/sales';
import type {Price} from '../src/core/types';
import '../src/style.css';
const quote={krwPer100Jpy:900,date:'2026-11-19',requestedDate:'2026-11-19',checkedAt:'2026-11-20',source:'검수용 환율',sourceUrl:'',note:'실제 시세가 아닌 검수용 고정값',method:'manual' as const};
const rows:Price[]=['S','M'].map(size=>({size,amount:60000,source:'manual',sourceUrl:'',kind:'instant-buy',observedAt:null,note:'검수용'}));
function Harness(){
 const [settings,setSettings]=useState<SaleSettings>({...saleDefaults,saleJpy:9999});
 const edit=(change:Partial<SaleSettings>)=>setSettings(s=>({...s,...change}));
 const [prices,setPrices]=useState<Record<string,number|null>>({S:9999,M:20000});
 return <main className="page"><h1>정액 수수료 계산 검수</h1><p>검수용 구매가 60,000원 · 환율 100엔당 900원 · 실제 상품 데이터는 변경하지 않습니다.</p><div style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) 360px',gap:24,marginTop:24}}><section className="panel"><SizePriceTable rows={rows} selected="S" onSelect={()=>{}} onRows={()=>()=>{}} onFee={()=>{}} onPrice={()=>{}} onRemove={()=>{}} costs={defaults} premium={false} fast={false} extra={0} shippingKrw={8950} quote={quote} settings={settings} prices={prices} onSettings={edit} onSalePrice={(size,value)=>setPrices(old=>({...old,[size]:value}))}/></section><CostSummary selected="S" costs={cost(60000,defaults,false,false,0)} weights={{actual:.5,volumetric:.3,comparison:.5}} shipping={jkShipping(.5)} quote={quote} settings={settings} onSettings={edit} source="manual"/></div></main>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);
