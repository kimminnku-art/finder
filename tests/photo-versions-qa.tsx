import React,{useState} from 'react';
import '../src/style.css';
import {createRoot} from 'react-dom/client';
import {ProductPhotos} from '../src/components/ProductPhotos';
import {emptyProduct} from '../src/core/types';
import type {PhotoLaunch} from '../src/core/studio-navigation';
// @ts-ignore shared browser module
import {makePhoto,addProductPhotos,productPhotoKey} from '../public/studio/product-store.mjs';
const product={...emptyProduct(),name:'사진 자동 정리 검수 '+crypto.randomUUID()};
function Harness(){
 const [ready,setReady]=useState(false),[editing,setEditing]=useState(false),[launch,setLaunch]=useState<PhotoLaunch|null>(null);
 return <><h1>편집 전 사진 자동 정리 검수</h1>{!ready?<button onClick={async()=>{
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=320;const rows:{id:string;[key:string]:unknown}[]=[];
  for(const [i,name] of ['원본-A.png','미편집-B.png','편집본-A.png'].entries()){
   const context=canvas.getContext('2d')!;context.fillStyle=['#b76354','#457a88','#9b6b40'][i];context.fillRect(0,0,320,320);context.fillStyle='#fff';context.font='28px sans-serif';context.fillText(name,20,160);
   const blob=await new Promise<Blob>(resolve=>canvas.toBlob(b=>resolve(b!)));
   rows.push(await makePhoto(blob,name,productPhotoKey(product),i===2?{kind:'edited',parentId:rows[0].id}:{}));
  }
  await addProductPhotos(rows);setReady(true);
 }}>원본 2장과 기존 편집본 1장 준비</button>:<ProductPhotos product={product} compact={!editing} launch={launch} onEdit={(mode='single',ids=[])=>{setLaunch({id:crypto.randomUUID(),mode,photoIds:ids});setEditing(true)}} onRegistration={()=>setEditing(false)}/>}</>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);

