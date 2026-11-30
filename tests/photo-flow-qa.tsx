import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ProductPhotos} from '../src/components/ProductPhotos';
import {emptyProduct} from '../src/core/types';
// @ts-ignore browser module
import {makePhoto,addProductPhotos,productPhotoKey} from '../public/studio/product-store.mjs';
const product={...emptyProduct(),name:'사진 흐름 QA '+crypto.randomUUID()};
function Harness(){const [ready,setReady]=useState(false);return <><h1>사진 선택·빼기 실제 UI 검증</h1>{!ready?<button onClick={async()=>{const c=document.createElement('canvas');c.width=320;c.height=320;const rows=[];for(let i=0;i<3;i++){c.getContext('2d')!.fillStyle=['#e7a29c','#75b2b9','#c6b078'][i];c.getContext('2d')!.fillRect(0,0,320,320);const blob=await new Promise<Blob>(r=>c.toBlob(b=>r(b!)));rows.push(await makePhoto(blob,'검증-'+(i+1)+'.png',productPhotoKey(product),{selected:i!==2}));}await addProductPhotos(rows);setReady(true);}}>검증 사진 3장 준비 (2장 선택)</button>:<ProductPhotos product={product}/>}</>;}
createRoot(document.getElementById('root')!).render(<Harness/>);
