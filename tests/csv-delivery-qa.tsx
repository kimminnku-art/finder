import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BuymaCsvExport} from '../src/components/BuymaCsvExport';
import {BatchListing} from '../src/components/BatchListing';
import {emptyProduct} from '../src/core/types';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import {listingPricingDefaults} from '../src/core/listing-pricing';
import {upsertBatch,type BatchEntry,type BatchWorkspace} from '../src/core/batch-listing';
import {browserStorage} from '../src/core/storage';
import {listingStorageKey} from '../src/core/registration';
import '../src/style.css';
import '../src/components/registration-ready.css';
const products=[1,2].map(i=>({...emptyProduct(),name:'출품 검수 상품 '+i,brand:'adidas',color:'ブラック',model:'QA-DELIVERY-'+i,category:'의류' as const,buymaCategoryId:'3301',sizes:['S','M','L']}));
function Harness(){
 const [extra,setExtra]=useState(3000);
 const [index,setIndex]=useState(0),[batch,setBatch]=useState(false),[entries,setEntries]=useState<BatchEntry[]>([]),[notice,setNotice]=useState('');
 const product=products[index];
 const workspace:BatchWorkspace={version:1,product,candidate:null,url:'',kurl:'',rows:[],selected:'',settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:saleDefaults,salePrices:{},fx:null};
 return <main className="page"><h1>배송방법 자동 연결 검수</h1><p>검수 전용 상품입니다. 실제 BUYMA 업로드와 파일 다운로드는 수행하지 않습니다.</p><label>검수 추가금액<input aria-label="검수 추가금액" type="number" value={extra} onChange={event=>setExtra(Number(event.target.value))}/></label><nav><button onClick={()=>{setIndex(0);setBatch(false);}}>상품 1</button><button onClick={()=>{setIndex(1);setBatch(false);}}>상품 2</button><button onClick={()=>setBatch(true)}>일괄 목록</button></nav>{batch?<BatchListing entries={entries} notice={notice} error="" onChange={(next,message)=>{setEntries(next);setNotice(message||'');return true;}} onEdit={entry=>{const i=products.findIndex(p=>p.model===entry.workspace.product.model);browserStorage.write('pf.csv.v1:'+listingStorageKey(products[i]),entry.draft.settings);setIndex(i);setBatch(false);}} onRegistration={()=>setBatch(false)}/>:<BuymaCsvExport key={index} product={product} title={'adidas テスト商品 '+(index+1)} description="検証用の商品説明です。実際には出品しません。" basePriceJpy={25000} pricingOptions={listingPricingDefaults()} sizes={[{size:'S',sale:25000},{size:'M',sale:25000},{size:'L',sale:25000+extra}]} onBatchAdd={draft=>{setEntries(upsertBatch(entries,workspace,draft));setNotice('검수 상품을 담았습니다.');}} inBatch={entries.some(e=>e.workspace.product.model===product.model)}/>}</main>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);
