import {useEffect,useState} from 'react';
import type {BatchEntry} from '../core/batch-listing';
// @ts-ignore shared browser photo store
import {listProductPhotos,productPhotoKey} from '../../public/studio/product-store.mjs';
// @ts-ignore shared version rules used by CSV export
import {partitionProductPhotos} from '../../public/studio/photo-versions.mjs';

export function useBatchPhotoCounts(entries:BatchEntry[]){
 const [counts,setCounts]=useState<Record<string,number>>({}),[attempt,setAttempt]=useState(0);
 const signature=JSON.stringify(entries.map(e=>[e.id,productPhotoKey(e.workspace.product)]));
 useEffect(()=>{
  let cancelled=false;setCounts({});
  void(async()=>{const next:Record<string,number>={};for(const [id,key] of JSON.parse(signature)){
   if(cancelled)return;
   try{const photos=await listProductPhotos(key);next[id]=partitionProductPhotos(photos).current.filter((p:{selected:boolean})=>p.selected).length;}catch{next[id]=-1;}
  }if(!cancelled)setCounts(next);})();
  return()=>{cancelled=true;};
 },[signature,attempt]);
 useEffect(()=>{const refresh=()=>setAttempt(n=>n+1);window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh)},[]);
 return {counts,refresh:()=>setAttempt(n=>n+1)};
}
