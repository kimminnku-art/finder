import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {PriceGroupEditor} from '../src/components/PriceGroupEditor';
import {emptyProduct,type Price} from '../src/core/types';
import {defaults} from '../src/core/calculations';
import {saleDefaults} from '../src/core/sales';
import {listingPricingDefaults} from '../src/core/listing-pricing';
import type {PriceGroupDraft} from '../src/core/price-groups';
import '../src/style.css';
import '../src/components/registration-ready.css';
const sizes=['S','M','L','XL'],product={...emptyProduct(),name:'가격 묶음 UI 검수',model:'QA-PRICE-GROUPS',sizes};
const rows:Price[]=sizes.map(size=>({size,amount:100000,source:'manual',sourceUrl:'',kind:'instant-buy',observedAt:null,note:'검수용'}));
const costs={costs:defaults,premium:false,fast:false,extra:0,shippingKrw:10000,rate:900,settings:{...saleDefaults,mode:'price' as const},prices:{S:25000,M:26000,L:40000,XL:41000}};
const csvSettings={managementNumber:'QA-GROUP',brandId:'105',brandName:'',categoryId:'3301',colorName:'ブラック',colorId:'2',purchaseArea:'2002003',purchaseCity:'000',shippingArea:'2002003',shippingCity:'000'};
function Harness(){const [result,setResult]=useState<PriceGroupDraft[]>([]);return <main style={{margin:0,padding:24,maxWidth:1600}}><h1>가격 묶음 검수</h1><p>가상 상품입니다. 실제 일괄 출품 목록을 수정하지 않습니다.</p><div className="registration-layout"><aside className="registration-sidebar">가상 상품 원본 링크 영역</aside><section className="registration-ready"><p>등록 준비 일반 화면</p><fieldset style={{border:0,padding:0,minWidth:0}}><PriceGroupEditor product={product} rows={rows} costs={costs} options={listingPricingDefaults()} excluded={[]} draft={{title:'QA',description:'QA',sizes:sizes.map(size=>({size,sale:costs.prices[size as keyof typeof costs.prices]})),settings:csvSettings}} batchCount={0} onSave={setResult}/></fieldset></section></div><output aria-label="저장된 묶음" style={{display:"block",overflowWrap:"anywhere"}}>{JSON.stringify(result)}</output></main>;}
createRoot(document.getElementById('root')!).render(<Harness/>);

