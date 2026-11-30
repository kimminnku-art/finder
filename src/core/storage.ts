export interface StorageAdapter{read<T>(key:string,fallback:T):T;write(key:string,value:unknown):boolean;remove(key:string):void}
export const browserStorage:StorageAdapter={read(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}},write(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}},remove(key){localStorage.removeItem(key)}};
export interface HistoryEntry{id:string;name:string;url:string;model:string;at:string}
export function addHistory(entry:HistoryEntry){const previous=browserStorage.read<HistoryEntry[]>('pf.history.v1',[]);return browserStorage.write('pf.history.v1',[entry,...(Array.isArray(previous)?previous:[]).filter(x=>x.id!==entry.id)].slice(0,25));}
