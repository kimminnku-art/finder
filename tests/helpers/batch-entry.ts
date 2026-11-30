import type {BatchEntry,BatchWorkspace} from '../../src/core/batch-listing';
import type {DraftCsvInput} from '../../src/core/buyma-csv';
import {defaults,packingDefaults} from '../../src/core/calculations';
import {saleDefaults,shippingDefaults} from '../../src/core/sales';
import {emptyProduct} from '../../src/core/types';

// Stored batch entries always carry a workspace (readBatch rejects entries without one).
// This builds the smallest valid workspace for a draft whose sizes have no confirmed purchase cost.
export function workspaceFor(draft:DraftCsvInput,id:string):BatchWorkspace{
 const sizes=draft.sizes.map(r=>r.size);
 return {version:1,product:{...emptyProduct(),url:`https://www.buyma.com/item/${id}/`,name:draft.title,sizes},candidate:null,url:`https://www.buyma.com/item/${id}/`,kurl:'',
  rows:sizes.map(size=>({size,amount:null,kind:'instant-buy',source:'manual',sourceUrl:'',observedAt:null,note:''})),selected:sizes[0]??'',
  settings:defaults,packing:packingDefaults('의류'),extra:0,fast:false,feeMode:'auto',official:null,internationalShipping:shippingDefaults,
  saleSettings:{...saleDefaults,mode:'price'},salePrices:Object.fromEntries(draft.sizes.map(r=>[r.size,r.sale])),fx:null} as BatchWorkspace;
}
export function entryFor(draft:DraftCsvInput,id:string):BatchEntry{
 return {id,included:true,draft,workspace:workspaceFor(draft,id),addedAt:'2026-11-01T00:00:00.000Z',updatedAt:'2026-11-01T00:00:00.000Z'} as BatchEntry;
}
