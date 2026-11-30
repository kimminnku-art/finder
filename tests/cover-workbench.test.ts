import {describe,it,expect} from 'vitest';
// @ts-ignore browser shared module
import {coverSource,coverText,matchingLogo,matchingLogoParts,coverRecordExtra,readCoverEntries,isFinishedCover,savedCoverText,canRepairCover,coverFingerprint} from '../public/studio/cover-core.mjs';
// @ts-ignore browser shared module
import {planProductCover,planProductCoverReplacement} from '../public/studio/product-store.mjs';
// @ts-ignore browser shared module
import {partitionProductPhotos} from '../public/studio/photo-versions.mjs';
// @ts-ignore browser shared module
import {coverLogosChanged} from '../public/studio/cover-brand.mjs';
const photo=(id:string,extra:Record<string,unknown>={})=>({id,productKey:'p',selected:true,hidden:false,kind:'original',order:0,createdAt:1,...extra});
describe('cover replacement safety',()=>{
 it('refreshes an existing cover when a verified saved logo is connected later',()=>{
  const cover={coverBrandAssets:[{brand:'GENTLE MONSTER',mode:'typography'}]},logo={id:'verified',name:'imgi_121_image'};
  expect(coverLogosChanged(cover,'GENTLE MONSTER',[logo],{})).toBe(false);
  expect(coverLogosChanged(cover,'GENTLE MONSTER',[logo],{'GENTLE MONSTER':'verified'})).toBe(true);
  expect(coverLogosChanged({coverBrandAssets:[{brand:'GENTLE MONSTER',mode:'logo',id:'verified'}]},'GENTLE MONSTER',[logo],{'GENTLE MONSTER':'verified'})).toBe(false);
 });
 it('repairs only earlier generated covers and preserves their custom wording',()=>{
  const text={brand:'NIKE × NOCTA',name:'Custom short title',color:'Green',layout:'side'},old=photo('old'),cover=photo('cover',coverRecordExtra(old,old,coverFingerprint({key:'p'},old,text)));
  expect(canRepairCover(cover,'v2')).toBe(true);
  expect(canRepairCover({...cover,coverBrandRevision:'v2'},'v2')).toBe(false);
  expect(canRepairCover({...cover,coverUploaded:true},'v2')).toBe(false);
  expect(canRepairCover(old,'v2')).toBe(false);
  expect(savedCoverText(cover,{name:'new title'})).toEqual(text);
  expect(savedCoverText({...cover,coverFingerprint:'broken'},text)).toBe(text);
 });
 it('uses only same-product original ancestors and selected first image',()=>{const root=photo('original',{selected:false}),edit=photo('edit',{kind:'edited',parentId:'original'}),other=photo('other',{order:1});expect(coverSource([root,edit,other,photo('alien',{productKey:'alien',order:-1})],'p')).toMatchObject({selected:edit,original:root,current:[edit,other]});expect(()=>coverSource([edit],'p')).toThrow();});
 it('inserts new first, retains previous second and preserves all other photos',()=>{const original=photo('a',{selected:false}),old=photo('b',{kind:'edited',parentId:'a',order:2}),other=photo('c',{order:3});const edited=photo('new',coverRecordExtra(old,original,'fp'));const plan=planProductCover([original,old,other],edited,'b');const after=[original,plan.previous,other,plan.cover];expect(plan.cover.order).toBe(1);expect(plan.previous.selected).toBe(true);expect(partitionProductPhotos(after).current.filter((p:any)=>p.selected).sort((a:any,b:any)=>a.order-b.order).map((p:any)=>p.id)).toEqual(['new','b','c']);expect(partitionProductPhotos(after).previous.map((p:any)=>p.id)).toEqual(['a']);expect(isFinishedCover(plan.cover)).toBe(true);expect(old).not.toHaveProperty('keepInCurrent');});
 it('rejects changed representatives, duplicate IDs and full registration without deleting',()=>{const old=photo('old'),next=photo('next',coverRecordExtra(old,old,'fp'));expect(()=>planProductCover([old],next,'wrong')).toThrow();expect(()=>planProductCover([old,next],next,'old')).toThrow();const full=Array.from({length:19},(_,i)=>photo(String(i),{order:i}));expect(()=>planProductCover(full,{...next,parentId:'0'},'0')).toThrow(/19/);expect(full.every(p=>p.selected)).toBe(true);});
 it('does not substitute similar or ambiguous brand logos',()=>{expect(matchingLogo('Nike',[{name:'Nike Golf'}])).toBe(null);expect(matchingLogo('Nike',[{name:'NIKE.png',id:'one'}])).toMatchObject({id:'one'});expect(matchingLogo('Maison Margiela',[{name:'메종'},{name:'MM6 Maison Margiela'}])).toBe(null);expect(matchingLogo('MM6 Maison Margiela',[{name:'Maison Margiela'}])).toBe(null);expect(matchingLogo('Nike',[{name:'Nike×NOCTA'}])).toBe(null);});
 it('uses known aliases and explicit logo suffixes from the saved library',()=>{
  for(const [brand,name] of [['NIKE','Nike 로고'],['VANS','Vans 로고'],['STONE ISLAND','스톤 아일랜드 로고'],["Levi’s",'리바이스 로고'],['Cecilie Bahnsen','세실리에 반센'],['PEACEMINUSONE','피스마이너스원1'],['NOCTA','NOCTA1'],['CHROME HEARTS','imgi_57_Chrome-Hearts-Emblem-1536x864'],['SHUSHU/TONG','SHUSHU TONG'],['POKEMON','Pokémon'],['ドラえもん','Doraemon'],["L'ART",'L’ART DE L’AUTOMOBILE'],['C.P. COMPANY','C.P. Company'],['ASICS','ASICS-logo-black.png']])expect(matchingLogo(brand,[{name,id:'yes'}])?.id,`${brand} → ${name}`).toBe('yes');
  expect(matchingLogo('MM6',[{name:'MM6 Maison Margiela'}])?.name).toBe('MM6 Maison Margiela');
 });
 it('selects a deterministic saved duplicate without mutating library order',()=>{
  const older=Object.freeze({name:'Palace',id:'old',createdAt:1,width:1200,height:1200}),newer=Object.freeze({name:'PALACE 로고',id:'new',createdAt:2,width:447,height:447}),logos=Object.freeze([older,newer]);
  expect(matchingLogo('PALACE',logos)).toBe(newer);expect(matchingLogo('PALACE',[...logos].reverse())).toBe(newer);expect(logos[0]).toBe(older);
  expect(matchingLogo('Nike',[{name:'나이키',id:'alias',createdAt:100},{name:'Nike 로고',id:'exact',createdAt:1}])?.id).toBe('exact');
 });
 it('retains each available collaboration logo even when a partner is missing',()=>{
  const nike={name:'Nike 로고',id:'nike'},nocta={name:'NOCTA1',id:'nocta'},lart={name:'L’ART DE L’AUTOMOBILE',id:'lart'};
  expect(matchingLogoParts("NIKE×NOCTA×L'ART",[nike,nocta,lart]).map((part:any)=>part.logo?.id)).toEqual(['nike','nocta','lart']);
  expect(matchingLogoParts('NIKE x Missing',[nike])).toEqual([{brand:'NIKE',logo:nike},{brand:'Missing',logo:null}]);
  expect(matchingLogoParts('Bang & Olufsen × SHUSHU/TONG',[]).map((part:any)=>part.brand)).toEqual(['Bang & Olufsen','SHUSHU/TONG']);
 });
 it('rebuilds only the generated cover, retains recoverable bytes and preserves the exact selected order on repeated refresh',()=>{
  const original=photo('original',{selected:false}),old=photo('old',{order:2,kind:'edited',parentId:'original',keepInCurrent:true}),other=photo('other',{order:3});
  const bytes=new Blob(['original generated cover']),first=photo('cover1',{...coverRecordExtra(old,original,'fp1'),order:1,blob:bytes});
  let all=[original,old,other,first];
  for(const id of ['cover2','cover3']){
   const prior=coverSource(all,'p').selected,next=photo(id,coverRecordExtra(prior,original,id));
   const plan=planProductCoverReplacement(all,next,prior.id);
   all=all.map(p=>p.id===prior.id?plan.previous:p).concat(plan.cover);
   expect(coverSource(all,'p').current.map((p:any)=>p.id)).toEqual([id,'old','other']);
   expect(plan.previous).toMatchObject({id:prior.id,selected:false,hidden:true,keepInCurrent:false});
   expect(coverSource(all,'p').original.id).toBe('original');
  }
  expect((all.find(p=>p.id==='cover1') as any)?.blob).toBe(bytes);
  expect(first).toMatchObject({selected:true,hidden:false});
  expect(all.find(p=>p.id==='old')).toBe(old);
  expect(all.find(p=>p.id==='other')).toBe(other);
 });
 it('rejects stale/non-generated replacement and accepts a full 19-photo selection without losing any',()=>{
  const old=photo('old'),cover=photo('cover',{...coverRecordExtra(old,old,'fp'),order:-1}),next=photo('next',coverRecordExtra(cover,old,'new'));
  expect(()=>planProductCoverReplacement([old],next,'old')).toThrow();
  expect(()=>planProductCoverReplacement([cover],next,'wrong')).toThrow();
  expect(()=>planProductCoverReplacement([cover,next],next,'cover')).toThrow();
  const remaining=Array.from({length:18},(_,i)=>photo(String(i),{order:i}));
  const plan=planProductCoverReplacement([cover,...remaining],next,'cover');
  expect(plan.remainingIds).toEqual(remaining.map(p=>p.id));
  expect(plan.cover.order).toBe(-1);
 });
 it('does not print inherited listing color settings or change the draft title',()=>{
  const entry={draft:{title:'【NIKE】Sunset Puffer',settings:{colorName:'White'}},workspace:{product:{brand:'Nike',color:'White'}}};
  const before=JSON.stringify(entry);
  expect(coverText(entry).color).toBe('');
  expect(JSON.stringify(entry)).toBe(before);
 });
 it('keeps all collaboration brands and rejects invalid inventory',()=>{expect(coverText({draft:{title:'【NIKE×NOCTA】Sunset Puffer グリーン'},workspace:{product:{brand:'Nike',color:'Green'}}})).toMatchObject({brand:'NIKE×NOCTA',name:'Sunset Puffer グリーン',layout:'center'});expect(()=>readCoverEntries({getItem:()=>'{'})).toThrow();});
});
