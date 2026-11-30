import {buymaUrl,type ImportedProduct} from './buyma-import';
import {sheetUrl,kreamProductUrl,type SheetRow} from './sheet-import';
import type {StorageAdapter} from './storage';

export const SHEET_PREFERENCES_KEY='pf.sheet-preferences.v1';
export type SheetImportReceipt={url:string;rows:number[];at:string};
export type SheetPreferences={version:1;url:string;start:number;count:number;lastImport:SheetImportReceipt|null};
const defaults=():SheetPreferences=>({version:1,url:'',start:17,count:5,lastImport:null});
const validRange=(start:unknown,count:unknown):boolean=>Number.isInteger(start)&&Number.isInteger(count)&&Number(start)>=1&&Number(count)>=1&&Number(count)<=50&&Number(start)+Number(count)-1<=10000;
function canonical(value:unknown){try{return sheetUrl(value);}catch{return '';}}
export function readSheetPreferences(storage:StorageAdapter):SheetPreferences{
 const value=storage.read<Partial<SheetPreferences>|null>(SHEET_PREFERENCES_KEY,null),result=defaults();
 if(!value||value.version!==1)return result;
 result.url=canonical(value.url);
 if(validRange(value.start,value.count)){result.start=value.start!;result.count=value.count!;}
 const receipt=value.lastImport;
 if(receipt&&canonical(receipt.url)&&Array.isArray(receipt.rows)&&receipt.rows.length>0&&receipt.rows.length<=50&&receipt.rows.every(row=>Number.isInteger(row)&&row>=1&&row<=10000)&&typeof receipt.at==='string'&&Number.isFinite(Date.parse(receipt.at))){result.lastImport={url:canonical(receipt.url),rows:[...new Set(receipt.rows)].sort((a,b)=>a-b),at:receipt.at};}
 return result;
}
export function saveSheetPreferences(storage:StorageAdapter,preferences:SheetPreferences){
 if(!validRange(preferences.start,preferences.count))return false;
 if(preferences.url&&!canonical(preferences.url))return false;
 return storage.write(SHEET_PREFERENCES_KEY,{...preferences,url:preferences.url?sheetUrl(preferences.url):'',version:1});
}
export function nextSheetRange(start:number,count:number){
 if(!validRange(start,count)||start+count>10000)return null;
 return {start:start+count,count:Math.min(count,10001-start-count)};
}
export function sheetRowStatus(row:SheetRow,source:string,items:ImportedProduct[]):'new'|'existing'|'changed'{
 let url:string;try{url=buymaUrl(row.buymaUrl);}catch{return 'new';}
 const sameUrl=(value:string)=>{try{return buymaUrl(value)===url;}catch{return false;}};
 const sourceUrl=canonical(source);
 const sameRow=items.find(item=>item.sheet&&sourceUrl&&canonical(item.sheet.url)===sourceUrl&&item.sheet.row===row.row);
 if(sameRow&&!sameUrl(sameRow.url))return 'changed';
 const existing=items.find(item=>sameUrl(item.url));
 if(!existing)return 'new';
 try{if(!existing.sheet||kreamProductUrl(existing.sheet.kreamUrl)!==kreamProductUrl(row.kreamUrl))return 'changed';}catch{return 'changed';}
 return 'existing';
}
export function sheetRowsLabel(rows:number[]){
 const sorted=[...new Set(rows)].sort((a,b)=>a-b),ranges:string[]=[];
 for(let i=0;i<sorted.length;i++){const start=sorted[i];let end=start;while(sorted[i+1]===end+1)end=sorted[++i];ranges.push(start===end?`${start}`:`${start}~${end}`);}
 return ranges.join(', ')+'행';
}
