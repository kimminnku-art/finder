// Seller-provided methods (2026-11-25). Exact amounts only; never round a charge to fit a method.
export const BUYMA_DELIVERY_METHODS:readonly {amountJpy:number;id:string;autoSelect?:boolean}[]=[
 {amountJpy:0,id:'1089875'},{amountJpy:1500,id:'1090381'},{amountJpy:3000,id:'1104500'},
 {amountJpy:3500,id:'1090375'},{amountJpy:4000,id:'1105433'},{amountJpy:5000,id:'1090380'},
 {amountJpy:6000,id:'1105445'},{amountJpy:7000,id:'1090376'},{amountJpy:8000,id:'1106419'},
 {amountJpy:9000,id:'1104513'},{amountJpy:10000,id:'1104514'},{amountJpy:11000,id:'1106734'},
 {amountJpy:12000,id:'1106421'},{amountJpy:13000,id:'1105446'},{amountJpy:14000,id:'1106417'},
 {amountJpy:15000,id:'1106916'},{amountJpy:16000,id:'1106422'},{amountJpy:17000,id:'1106415'},
 {amountJpy:18000,id:'1106632'},{amountJpy:19000,id:'1106917'},{amountJpy:20000,id:'1106423'},
 {amountJpy:21000,id:'1106944'},{amountJpy:22000,id:'1105242'},{amountJpy:24000,id:'1107020'},
 {amountJpy:25000,id:'1107328'},{amountJpy:29000,id:'1106418'},{amountJpy:30000,id:'1104605'},
 {amountJpy:37000,id:'1107456'},{amountJpy:38000,id:'1106420'},{amountJpy:39000,id:'1106212'},
 {amountJpy:55000,id:'1107326'},{amountJpy:60000,id:'1104606'},{amountJpy:75000,id:'1106214'},
 {amountJpy:80000,id:'1104607'},{amountJpy:85000,id:'1107449'},
 // Retain the supplied untracked option, but keep tracked global delivery as the default.
 {amountJpy:0,id:'1075120',autoSelect:false},
];
export const DEFAULT_DELIVERY_METHOD_ID=BUYMA_DELIVERY_METHODS[0].id;
export const BUYMA_DELIVERY_METHOD_LIMIT=10;
export function resolveBuymaDelivery(offers:readonly {sourceLabel:string;extraJpy:number|null;inquiry:boolean}[],pricingReady:boolean){
 const groups=new Map<number,string[]>();
 for(const offer of offers)if(offer.extraJpy!==null&&offer.extraJpy>0){
  const sizes=groups.get(offer.extraJpy)??[];sizes.push(offer.sourceLabel);groups.set(offer.extraJpy,sizes);
 }
 const missingAmounts:number[]=[],matched:{amountJpy:number;id:string;sizes:string[]}[]=[{amountJpy:0,id:DEFAULT_DELIVERY_METHOD_ID,sizes:offers.filter(row=>row.extraJpy===0).map(row=>row.sourceLabel)}];
 for(const [amountJpy,sizes] of [...groups].sort(([a],[b])=>a-b)){
  const method=BUYMA_DELIVERY_METHODS.find(row=>row.autoSelect!==false&&row.amountJpy===amountJpy);
  if(method)matched.push({...method,sizes});else missingAmounts.push(amountJpy);
 }
 const methods=matched.slice(0,BUYMA_DELIVERY_METHOD_LIMIT),overflowAmounts=matched.slice(BUYMA_DELIVERY_METHOD_LIMIT).map(row=>row.amountJpy);
 return {ids:methods.map(row=>row.id),methods,missingAmounts,overflowAmounts,requiredCount:groups.size+1,inquiryCount:offers.filter(row=>row.inquiry).length,ready:pricingReady&&missingAmounts.length===0&&overflowAmounts.length===0};
}
