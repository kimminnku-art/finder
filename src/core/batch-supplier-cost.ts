import {isSupplierOffer,type SupplierOffer} from '../supplier-offer-inbox';
import {batchQueue,batchRegistrationCosts,batchStockDraft,type BatchEntry} from './batch-listing';
import {registrationSizeLabel} from './registration';
import {linkedPurchaseUrl,normalizePurchaseUrl,validShopPurchaseUrl} from './purchase-source';
import {applySupplierOffer,kreamPriceRow,latestSupplierOffers,matchesSupplierSize,rowCost,supplierComparisonProduct,supplierSizeKey} from './supplier-cost';

export type BatchSupplierCandidate={
 id:string;shopName:string;url:string;total:number|null;price:number|null;shipping:number|null;fee:number|null;
 stock:'available'|'unavailable'|'unknown';selectable:boolean;capturedAt:string|null;isCurrent:boolean;
};
export type BatchSupplierSize={
 size:string;currentTotal:number|null;currentShop:string;candidates:BatchSupplierCandidate[];
};

function comparisonContext(entry:BatchEntry,inbox:readonly SupplierOffer[]){
 const w=entry.workspace;
 let url='';
 try{url=normalizePurchaseUrl(linkedPurchaseUrl(w));}catch{/* Invalid saved links cannot be opened. */}
 const product=supplierComparisonProduct(w.product,w.candidate,w.kurl.trim()||w.product.url);
 // A previously applied offer is still comparable after the inbox is cleared.
 // A newer observation of the same option (including a sell-out) supersedes it.
 const saved=w.rows.flatMap(row=>row.supplierOffer?[row.supplierOffer]:[]);
 const offers=latestSupplierOffers([...inbox,...saved].filter(o=>isSupplierOffer(o)&&validShopPurchaseUrl(o.url)),product);
 return {url,product,offers};
}

function sizeComparisons(entry:BatchEntry,context:ReturnType<typeof comparisonContext>):BatchSupplierSize[]{
 const w=entry.workspace,{url,product,offers}=context;
 const {costs,premium,fast,extra}=batchRegistrationCosts(w);
 const counts=new Map<string,number>(),key=(size:string)=>supplierSizeKey(size,product.category==='신발');
 for(const row of w.rows)counts.set(key(row.size),(counts.get(key(row.size))??0)+1);
 return w.rows.map(row=>{
  const unique=!!row.size.trim()&&counts.get(key(row.size))===1;
  const baseline=kreamPriceRow(row),cost=rowCost(baseline,costs,premium,fast,extra);
  const priced=!!cost&&cost.price>0&&baseline.source!=='unavailable';
  const kream:BatchSupplierCandidate={id:'kream',shopName:'KREAM',url,price:priced?cost.price:null,
   fee:priced?cost.fee:null,shipping:priced?cost.shipping:null,total:priced?cost.total:null,
   stock:baseline.availability==='out-of-stock'?'unavailable':priced?'available':'unknown',
   selectable:unique&&priced,capturedAt:baseline.observedAt,isCurrent:!row.supplierOffer};
  const candidates:BatchSupplierCandidate[]=[kream];
  for(const offer of offers.filter(o=>matchesSupplierSize(product,row.size,o))){
   const validCosts=Number.isFinite(extra)&&extra>=0;
   candidates.push({id:offer.id,shopName:offer.shopName,url:offer.url,price:offer.priceKrw,shipping:offer.shippingKrw,fee:offer.feeKrw,
    total:offer.inStock&&validCosts?offer.priceKrw+offer.shippingKrw+offer.feeKrw+extra:null,
    stock:offer.inStock?'available':'unavailable',selectable:unique&&offer.inStock&&validCosts,
    capturedAt:offer.capturedAt,isCurrent:row.supplierOffer?.id===offer.id});
  }
  candidates.sort((a,b)=>Number(b.selectable)-Number(a.selectable)||(a.total??Infinity)-(b.total??Infinity)||Number(b.isCurrent)-Number(a.isCurrent));
  const current=row.supplierOffer?rowCost(row,costs,premium,fast,extra)?.total??null:kream.total;
  return {size:row.size,currentTotal:current,currentShop:row.supplierOffer?.shopName??'KREAM',candidates};
 });
}

export function batchSupplierSizes(entry:BatchEntry,inbox:readonly SupplierOffer[]){
 return sizeComparisons(entry,comparisonContext(entry,inbox));
}

export function cheaperSupplierCandidates(row:BatchSupplierSize){
 const current=row.currentTotal;
 if(current===null||!Number.isFinite(current)||current<=0)return [];
 return row.candidates.filter(candidate=>candidate.selectable&&!candidate.isCurrent&&candidate.stock==='available'
  &&candidate.total!==null&&candidate.total>0&&candidate.total<current);
}

export function applyBatchSupplierCosts(entry:BatchEntry,inbox:readonly SupplierOffer[],choices:ReadonlyMap<string,string>){
 if(!choices.size)throw Error('원가를 적용할 사이즈를 선택하세요.');
 const context=comparisonContext(entry,inbox);
 const sizes=new Map(sizeComparisons(entry,context).map(row=>[row.size,row]));
 const byId=new Map(context.offers.map(o=>[o.id,o]));
 let rows=entry.workspace.rows;
 const changed:string[]=[];
 for(const [size,id] of choices){
  const row=sizes.get(size);
  const candidate=row&&cheaperSupplierCandidates(row).find(o=>o.id===id);
  if(!candidate)throw Error(size+' 사이즈의 재고와 현재 원가보다 낮은 금액을 다시 확인하세요.');
  rows=applySupplierOffer(rows,context.product,size,id==='kream'?null:byId.get(id)!);
  changed.push(size);
 }
 if(!changed.length)return entry;
 const workspace={...entry.workspace,rows};
 const changedLabels=new Set(changed.map(registrationSizeLabel));
 // A confirmed purchase from another shop can make a KREAM bid-only size available.
 // Preserve the queued selling prices and any size that the seller excluded.
 const draft={...entry.draft,sizes:entry.draft.sizes.map(row=>changedLabels.has(registrationSizeLabel(row.size))
  ?{...row,availability:'available' as const}:row)};
 return {...entry,workspace,draft:batchStockDraft({workspace,draft}),queue:batchQueue(entry),updatedAt:new Date().toISOString()};
}
