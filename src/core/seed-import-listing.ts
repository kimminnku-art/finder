import type {Product} from './types';
import type {StorageAdapter} from './storage';
import {listingStorageKey,readListingRecord} from './registration';
import {modelLabel,titleOptions} from './listing';
import {composeListing} from './listing-generation';

export function seedImportListing(storage:StorageAdapter,p:Product){
 const key=listingStorageKey(p),current=readListingRecord(storage,key),model=modelLabel(p);
 const hasTitle=typeof current.title==='string'&&!!current.title.trim(),hasBody=typeof current.body==='string'&&!!current.body.trim();
 if(hasTitle&&hasBody)return;
 const original=p.research?.description||'',official=p.referenceOfficial;
 const sources=official?.description?[{description:official.description,sourceUrl:official.sourceUrl}]:[];
 const built=composeListing(p,original,sources,p.research?.specifications||[],{model,length:'detailed',extra:'',currentBody:hasBody?current.body as string:'',replace:false,bodyAtStart:hasBody?current.body as string:''});
 const titles=titleOptions(p,model,60),title=titles.find(t=>t.withinLimit)?.text||titles[0]?.text||p.name;
 const next={...current,...(!hasTitle?{title}:{}),...(!hasBody?{body:built.body,bodyBasis:built.basis,descriptionLength:'detailed',facts:built.facts}:{}),model:current.model||model};
 if(!storage.write(key,next))throw Error('등록용 상품명·설명을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.');
}
