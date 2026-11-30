import {load} from 'cheerio/slim';
import {canonicalBrand,splitBrands} from '../../src/core/brands';
import {colorMatchKey} from '../../src/core/product-match';
import {supplierSizeKey} from '../../src/core/supplier-cost';
import type {SupplierOffer} from '../../src/supplier-offer-inbox';

export type SupplierRequest={
 query:string;identity:string;sku:string;color:string;colorCode?:string;category:string;brand?:string;names?:string[];
 sizes:{size:string;currentTotal:number}[];extra:number;urls?:string[];
};
type Node=Record<string,unknown>;
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:value==null?[]:[value];
const object=(value:unknown):value is Node=>!!value&&typeof value==='object'&&!Array.isArray(value);
const nodes=(value:unknown)=>list(value).filter(object);
const text=(value:unknown)=>typeof value==='string'?value.trim():'';
const key=(value:string)=>value.normalize('NFKC').replace(/\s+/g,'').toUpperCase();
const term=(value:unknown)=>text(value).replace(/^https?:\/\/schema\.org\//,'');
const hasType=(node:Node,name:string)=>list(node['@type']).some(value=>term(value)===name);
const unique=(amounts:(number|null)[])=>amounts.length&&amounts.every(n=>n!==null&&n===amounts[0])?amounts[0]:null;
function matchesIdentity(product:Node,group:Node,input:SupplierRequest,sku:string,title:string){
 const brands=(s:string)=>splitBrands(s).map(b=>key(canonicalBrand(b)?.name||b));
 const requested=brands(input.brand||''),merchant=list(product.brand??group.brand).flatMap(b=>brands(object(b)?text(b.name):text(b)));
 const sameBrand=requested.some(brand=>merchant.includes(brand));
 if(requested.length&&merchant.length&&!sameBrand)return false;
 // Alphabetic model families and short numeric IDs are reused across retailers.
 // Only accept such identifiers with independent brand and full product name evidence.
 const code=sku.normalize('NFKC').trim();
 if(/^(?=[A-Z\d._/-]{4,}$)(?=.*[A-Z])(?=.*\d)/i.test(code))return true;
 const normalizeName=(v:string)=>key(v).replace(/[^\p{L}\p{N}]/gu,'');
 return sameBrand&&!!title&&(input.names||[]).some(name=>normalizeName(name)===normalizeName(title));
}
function amount(raw:unknown){
 if(typeof raw!=='number'&&(typeof raw!=='string'||!/^\d+(?:\.0+)?$/.test(raw)))return null;
 const n=Number(raw);
 return Number.isSafeInteger(n)&&n>=0&&n<=100_000_000?n:null;
}

// Only an unconditional domestic flat shipping rate can be compared without a destination or cart.
function domesticShipping(offer:Node){
 const costs:(number|null)[]=[];
 for(const detail of nodes(offer.shippingDetails)){
  const destinations=nodes(detail.shippingDestination);
  if(!destinations.some(d=>d.addressCountry==='KR'))continue;
  if(detail.doesNotShip||detail.validForMemberTier||detail.eligibleTransactionVolume||detail.shippingConditions||
   destinations.some(d=>d.addressRegion||d.postalCode||d.postalCodeRange||d.geoContains))return null;
  const rate=detail.shippingRate;
  if(!object(rate)||rate.currency!=='KRW'||rate.shippingRate||rate.referenceQuantity||rate.weight||rate.orderValue||rate.eligibleTransactionVolume||rate.freeShippingThreshold)return null;
  costs.push(amount(rate.value));
 }
 return unique(costs);
}

function purchaseFee(offer:Node){
 const fees:(number|null)[]=[];
 for(const spec of nodes(offer.priceSpecification)){
  if(spec.appliesToPaymentMethod||spec.validForMemberTier||spec.eligibleTransactionVolume||spec.eligibleQuantity)return null;
  if(hasType(spec,'PaymentChargeSpecification')||['구매수수료','결제수수료','구매자수수료'].includes(key(text(spec.name))))
   fees.push(spec.priceCurrency==='KRW'?amount(spec.price):null);
  else return null; // Do not silently ignore an unresolved additional charge or another price tier.
 }
 for(const prop of nodes(offer.additionalProperty)){
  if(['구매수수료','구매자수수료','결제수수료'].includes(key(text(prop.name)))){
   if(prop.value==='무료'||prop.value==='없음')fees.push(0);
   else fees.push(prop.unitText==='원'||prop.unitText==='KRW'?amount(prop.value):null);
  }
 }
 return unique(fees);
}

type Charge='shipping'|'fee';
function displayedCharges($:ReturnType<typeof load>,sku:string,title:string){
 const values:Record<Charge,(number|null)[]>={shipping:[],fee:[]};
 const primary='[itemtype$="/Product"], .xans-product-detail, #productDetail, #product-detail, .product-detail, .goods-detail, .goods-view, [data-product-detail], main';
 const excluded='aside, footer, nav, [hidden], [aria-hidden="true"], [data-ad], [data-seller-id], [data-recommendation], [class*="recommend" i], [id*="recommend" i], [class*="related" i], [class*="banner" i], [class*="other-seller" i], [class*="promotion" i], [class*="coupon" i]';
 $('dt, th, tr > td:first-child').each((_,el)=>{
  const label=$(el),labelText=key(label.text()).replace(/[:：]$/,'');
  const charge:Charge|null=/^(국내)?배송(비|료)$/.test(labelText)?'shipping':
   /^(구매자?|결제)수수료$/.test(labelText)?'fee':null;
  if(!charge||label.closest(excluded).length)return;
  const scope=label.closest(primary);
  if(!scope.length)return;
  // Confirm the page's main product before taking a price from its details table.
  const heading=scope.find('h1,h2,[itemprop="name"],[itemprop="sku"],[itemprop="mpn"]').toArray().some(node=>{
   const candidate=$(node);
   if(candidate.closest(excluded).length)return false;
   const value=key(candidate.attr('content')||candidate.text());
   return value===key(title)||value===key(sku);
  });
  if(!heading&&key(scope.attr('data-product-sku')||'')!==key(sku))return;
  const valueCell=el.name==='dt'?label.next('dd'):label.next('td');
  if(!valueCell.length||valueCell.next('td').length||valueCell.is(excluded)||valueCell.find(excluded).length)return;
  const table=label.closest('dl, table');
  // A separate note often qualifies the printed price, e.g. a membership or regional rate.
  if(/(조건부|이상\s*(?:구매|주문|무료)|(?:회원|쿠폰|도서산간|제주|착불|해외|판매자별|옵션별|결제수단별|추가\s*배송비))/.test(table.text())||
   valueCell.find('select,input,del,s').length){
   values[charge].push(null);return;
  }
  const raw=key(valueCell.text());
  if(/^(?:무료|없음|무료배송)$/.test(raw)){
   values[charge].push(raw==='무료배송'&&charge!=='shipping'?null:0);return;
  }
  const match=raw.match(/^(\d{1,3}(?:,\d{3})+|\d+)원$/);
  values[charge].push(match?amount(match[1].replace(/,/g,'')):null);
 });
 return values;
}

function resolvedCharge(structured:number|null,hasStructured:boolean,visible:(number|null)[]){
 if(hasStructured&&structured===null)return null;
 return unique(structured===null?visible:[structured,...visible]);
}

function pageRoots($:ReturnType<typeof load>,url:string){
 const roots:Node[]=[];
 $('script[type="application/ld+json"]').each((_,el)=>{
  try{
   const data=nodes(JSON.parse($(el).text()));
   for(const node of data)for(const record of [node,...nodes(node['@graph'])]){
    if(hasType(record,'Product')||hasType(record,'ProductGroup'))roots.push(record);
   }
  }catch{/* Some merchants publish malformed metadata alongside valid records. */}
 });
 const page=new URL(url);
 const belongsHere=(value:unknown)=>{
  if(!text(value))return true;
  try{const link=new URL(text(value),url);
   if(link.protocol!==page.protocol||link.host!==page.host||link.pathname.replace(/\/$/,'')!==page.pathname.replace(/\/$/,''))return false;
   return [...link.searchParams].every(([k,v])=>page.searchParams.get(k)===v);
  }catch{return false;}
 };
 if(!belongsHere($('link[rel="canonical"]').first().attr('href')))return [];
 const isProductPage=$('meta[property="og:type"]').toArray().some(el=>/^(?:product|og:product|product\.item)$/i.test($(el).attr('content')||''));
 const matching=roots.filter(node=>belongsHere(node.url)&&(text(node.url)||isProductPage||text(node['@id'])&&belongsHere(node['@id'])));
 // Never price a recommendation, Product list or unrelated object on this page.
 const groups=matching.filter(node=>hasType(node,'ProductGroup'));
 const root=groups.length===1?groups[0]:matching.length===1?matching[0]:null;
 if(!root)return [];
 if(hasType(root,'ProductGroup'))return nodes(root.hasVariant).filter(v=>hasType(v,'Product')).map(product=>({product,group:root}));
 return [{product:root,group:{} as Node}];
}

export function verifiedSupplierOffers(html:string,url:string,shopName:string,input:SupplierRequest,now:Date):SupplierOffer[]{
 const offers:SupplierOffer[]=[],colors=[input.color,input.colorCode||''].map(colorMatchKey).filter(Boolean);
 const $=load(html),roots=pageRoots($,url);
 for(const {product,group} of roots){
  const ids=[product.mpn,product.sku,product.model,...(text(product.mpn)?[]:[group.productGroupID,group.mpn])];
  const sku=ids.map(text).find(v=>v&&key(v)===key(input.sku));
  const color=text(product.color??group.color);
  const size=object(product.size)?text(product.size.name):text(product.size);
  const title=text(product.name)||text(group.name);
  if(!sku||!color||!colors.includes(colorMatchKey(color))||!size||!title||!matchesIdentity(product,group,input,sku,title))continue;
  const sizeKey=(s:string)=>supplierSizeKey(s,input.category==='신발');
  const matches=input.sizes.filter(row=>sizeKey(row.size)===sizeKey(size));
  if(matches.length!==1)continue;
  if(nodes(product.offers).length!==1)continue;
  const direct=roots.length===1&&!hasType(group,'ProductGroup')?displayedCharges($,sku,title):{shipping:[],fee:[]};
  const eligible:SupplierOffer[]=[];
  for(const offer of nodes(product.offers)){
   if(!hasType(offer,'Offer')||term(offer.availability)!=='InStock'||offer.priceCurrency!=='KRW'||
    offer.validForMemberTier||offer.eligibleTransactionVolume||offer.eligibleQuantity||
    (offer.itemCondition&&term(offer.itemCondition)!=='NewCondition'))continue;
   const until=text(offer.priceValidUntil??offer.validThrough),from=text(offer.validFrom);
   if(until&&!(Number.isFinite(Date.parse(until))&&(/^\d{4}-\d{2}-\d{2}$/.test(until)?until>=now.toISOString().slice(0,10):Date.parse(until)>=now.getTime()))||
    from&&!(Date.parse(from)<=now.getTime()))continue;
   if(offer.url){
    try{const link=new URL(text(offer.url),url),page=new URL(url);
     if(link.origin!==page.origin||link.pathname.replace(/\/$/,'')!==page.pathname.replace(/\/$/,''))continue;
    }catch{continue;}
   }
   const price=amount(offer.price);
   const shipping=resolvedCharge(domesticShipping(offer),offer.shippingDetails!=null,direct.shipping);
   const hasFee=offer.priceSpecification!=null||nodes(offer.additionalProperty).some(p=>/^(구매자?|결제)수수료$/.test(key(text(p.name))));
   const fee=resolvedCharge(purchaseFee(offer),hasFee,direct.fee);
   if(!price||shipping===null||fee===null||price+shipping+fee+input.extra>=matches[0].currentTotal)continue;
   eligible.push({id:crypto.randomUUID(),url,shopName,title:title.slice(0,600),sku:input.sku,color,size:matches[0].size,
    priceKrw:price,shippingKrw:shipping,feeKrw:fee,inStock:true,capturedAt:now.toISOString()});
  }
  // A multi-seller product must be linked to a single unambiguous offer.
  if(nodes(product.offers).length===1&&eligible.length===1)offers.push(eligible[0]);
 }
 return offers.filter(o=>offers.filter(other=>other.size===o.size).length===1);
}
