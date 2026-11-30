import type {Price} from './types';

export const normalizeSizeName=(size:string)=>size.normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
// Keep both waist and inseam. Never infer a pair from a price or a single size.
export function pantsSizeKey(size:string){
 const match=normalizeSizeName(size).match(/^(?:W\s*)?(\d{2})\s*(?:[-‐‑‒–—−×X/]\s*(?:L\s*)?|\s+L?\s*|L\s*)(\d{2})$/);
 if(!match)return null;
 const waist=Number(match[1]),inseam=Number(match[2]);
 return waist>=20&&waist<=60&&inseam>=20&&inseam<=50?`${waist}-${inseam}`:null;
}
export function cleanSizeLabel(size:string){return size.replace(/\s*[+＋]\s*[\d,]+\s*(?:YEN\b|円|엔).*$/i,'').trim()||size.trim();}
export function sizeBaseKey(size:string){const base=normalizeSizeName(size).replace(/\([^)]*\)|（[^）]*）/g,'').replace(/\s*\+.*$/,'').replace(/\s*(?:CM|MM)$/,'').trim();return pantsSizeKey(base)||base;}
export function usSizeVariant(size:string){return normalizeSizeName(size).match(/\(\s*US\s*(\d{1,2}(?:\.5)?)\s*\)/)?.[1]||'';}
export function sizeKey(size:string){const base=sizeBaseKey(size),us=usSizeVariant(size);return base+(us?' (US '+us+')':'');}
export type SizeRowChange={rows:Price[];renames:Record<string,string>};
export type SizeEdit={original:string;name:string};
export type ApplySizeRows=(change:SizeRowChange)=>()=>void;

export function editSizeRows(rows:Price[],edits:SizeEdit[]):SizeRowChange{
 if(edits.length!==rows.length||new Set(edits.map(e=>e.original)).size!==rows.length||edits.some(e=>!rows.some(r=>r.size===e.original)))throw new Error('사이즈 목록이 변경되었습니다. 편집창을 다시 열어 주세요.');
 const names=edits.map(e=>e.name.trim()),keys=names.map(normalizeSizeName);
 if(names.some(n=>!n))throw new Error('사이즈명을 빈칸으로 저장할 수 없습니다.');
 if(names.some(n=>n.length>80))throw new Error('사이즈명은 80자 이내로 입력하세요.');
 if(new Set(keys).size!==keys.length)throw new Error('같은 사이즈명이 중복됩니다. 서로 다른 이름을 입력하세요.');
 return {rows:edits.map((e,i)=>({...rows.find(r=>r.size===e.original)!,size:names[i]})),renames:Object.fromEntries(edits.filter((e,i)=>e.original!==names[i]).map((e,i)=>[e.original,e.name.trim()]))};
}
export function moveSizeItem<T>(items:T[],index:number,direction:-1|1):T[]{const next=items.slice(),to=index+direction;if(index>=0&&index<next.length&&to>=0&&to<next.length)[next[index],next[to]]=[next[to],next[index]];return next;}
const clothing=['XXXS','XXS','XS','S','M','L','XL','XXL','XXXL','4XL','5XL'];
function sizeRank(label:string){const key=sizeBaseKey(label).replace(/^2XL$/,'XXL').replace(/^3XL$/,'XXXL');const rank=clothing.indexOf(key);if(rank>=0)return [0,rank,0] as const;if(/^\d+(?:\.\d+)?$/.test(key))return [1,Number(key),0] as const;const pair=pantsSizeKey(key);if(pair){const [waist,inseam]=pair.split('-').map(Number);return [2,waist,inseam] as const;}return null;}
export function sortSizeItems<T>(items:T[],label:(item:T)=>string){return items.map((value,index)=>({value,index,rank:sizeRank(label(value))})).sort((a,b)=>a.rank&&b.rank?a.rank[0]-b.rank[0]||a.rank[1]-b.rank[1]||a.rank[2]-b.rank[2]||a.index-b.index:a.rank?-1:b.rank?1:a.index-b.index).map(x=>x.value);}
export function renamedSize(size:string,renames:Record<string,string>){return Object.hasOwn(renames,size)?renames[size]:size;}
export function remapSizeState(change:SizeRowChange,selected:string,prices:Record<string,number|null>,excluded:string[]){
 const valid=new Set(change.rows.map(r=>r.size)),rename=(s:string)=>renamedSize(s,change.renames);
 return {selected:valid.has(rename(selected))?rename(selected):change.rows[0]?.size||'',prices:Object.fromEntries(Object.entries(prices).map(([size,value])=>[rename(size),value] as const).filter(([size])=>valid.has(size))),excluded:[...new Set(excluded.map(rename).filter(s=>valid.has(s)))]};
}
