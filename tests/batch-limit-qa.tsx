import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BatchListing} from '../src/components/BatchListing';
import {upsertBatch,type BatchWorkspace,type BatchEntry} from '../src/core/batch-listing';
import type {DraftCsvInput} from '../src/core/buyma-csv';
import {defaults,packingDefaults} from '../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../src/core/sales';
import {emptyProduct} from '../src/core/types';
import '../src/style.css';
function workspace(id=1):BatchWorkspace{return {version:1,product:{...emptyProduct(),url:`https://www.buyma.com/item/${id}/?cp=35`,brand:'adidas',name:'Sample '+id,model:'MODEL-'+id,color:'Black',sizes:['L','S','M']},candidate:null,url:`https://www.buyma.com/item/${id}/`,kurl:'',rows:['L','S','M'].map(size=>({size,amount:100000,kind:'instant-buy',source:'manual',sourceUrl:'',observedAt:null,note:''})),selected:'M',settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,saleSettings:{...saleDefaults,mode:'price'},salePrices:{S:21000,M:22000,L:23000},fx:{krwPer100Jpy:900,date:'2026-11-06',requestedDate:'2026-11-07',checkedAt:'2026-11-08',source:'test',sourceUrl:'',note:'',method:'manual'}};}
function draft(id=1):DraftCsvInput{return {title:`adidas 商品 ${id}`,description:'日本語の商品説明。\n"仕様",確認済み',sizes:[{size:'M',sale:22000,referenceSizeId:'3'},{size:'S',sale:21000,referenceSizeId:'2'}],settings:{managementNumber:'PF-TEST-'+id,brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'}};}
function Harness(){
 const [entries,setEntries]=useState<BatchEntry[]>(()=>{let rows:BatchEntry[]=[];for(let i=1;i<=20;i++)rows=upsertBatch(rows,workspace(i),draft(i));return rows;});
 const [notice,setNotice]=useState('검수용 상품 20개 · 실제 상품이나 저장된 목록은 변경하지 않습니다.');
 return <main className="page"><h1>일괄 출품 20개 검수</h1><button onClick={()=>{try{setEntries(upsertBatch(entries,workspace(21),draft(21)));}catch(error){setNotice((error as Error).message);}}}>21번째 상품 담기 검수</button><BatchListing entries={entries} notice={notice} error="" onChange={(next,message)=>{setEntries(next);setNotice(message||'');return true;}} onEdit={()=>setNotice('수정 요청 확인')} onRegistration={()=>{}}/></main>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);
