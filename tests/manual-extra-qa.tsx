import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {RegistrationReady} from '../src/components/RegistrationReady';
import {emptyProduct,type Price} from '../src/core/types';
import {defaults} from '../src/core/calculations';
import {saleDefaults} from '../src/core/sales';
import {browserStorage} from '../src/core/storage';
import {listingStorageKey} from '../src/core/registration';
import type {DraftCsvInput} from '../src/core/buyma-csv';
import '../src/style.css';
const products=[1,2].map(i=>({...emptyProduct(),name:'수동 추가요금 검수 '+i,brand:'adidas',color:'ブラック',model:'QA-MANUAL-EXTRA-'+i,category:'의류' as const,buymaCategoryId:'3301',sizes:['S','M','XL','XXL']}));
for(const p of products)if(!browserStorage.read(listingStorageKey(p),null))browserStorage.write(listingStorageKey(p),{title:'adidas テスト商品',body:'検証用の商品説明です。'});
const rows:Price[]=products[0].sizes.map((size,i)=>({size,amount:i===3?null:100000,source:'manual',sourceUrl:'',kind:'instant-buy',observedAt:null,note:'검수용'}));
function Harness(){const [editableRows,setEditableRows]=useState(rows);const [index,setIndex]=useState(0),[draft,setDraft]=useState<DraftCsvInput|null>(null);return <main className="page"><h1>수동 추가요금 검수</h1><p>검수 전용 상품입니다. 실제 BUYMA 업로드 및 파일 다운로드는 수행하지 않습니다.</p><nav><button onClick={()=>setIndex(0)}>상품 1</button><button onClick={()=>setIndex(1)}>상품 2</button></nav>{draft&&<p role="status">일괄 저장 설정: {JSON.stringify(draft.pricingOptions)}</p>}<RegistrationReady key={index} product={products[index]} candidate={null} rows={editableRows} onPurchasePrice={(size,amount)=>setEditableRows(old=>old.map(r=>r.size===size?{...r,amount}:r))} onPurchaseAvailability={(size,availability)=>setEditableRows(old=>old.map(r=>r.size===size?{...r,availability,amount:availability==='out-of-stock'?null:r.amount}:r))} costs={defaults} premium={false} fast={false} extra={0} shippingKrw={10000} rate={900} settings={{...saleDefaults,mode:'price'}} prices={{S:45000,M:45000,XL:74300,XXL:null}} quoteDate="2026-11-20" onPhotos={()=>{}} onWorkspace={()=>{}} onBatchAdd={setDraft} onOpenBatch={()=>{}} batchCount={draft?1:0} inBatch={!!draft}/></main>;}
createRoot(document.getElementById('root')!).render(<Harness/>);
