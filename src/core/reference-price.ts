import {validYenPrice} from './listing-pricing';

// Each available size contributes once, including equal prices on different sizes.
export function analysisReferencePrice(rows:{saleJpy:unknown;unavailable?:boolean}[]){
 const prices=rows.filter(row=>!row.unavailable&&validYenPrice(row.saleJpy)).map(row=>row.saleJpy as number).sort((a,b)=>a-b);
 if(!prices.length)return null;
 const middle=Math.floor(prices.length/2),lowest=prices[0];
 const median=prices.length%2?prices[middle]:prices[middle-1]+(prices[middle]-prices[middle-1])/2;
 // Keep the existing integer-yen input and downstream optional 100-yen rounding.
 const priceJpy=Math.round(lowest+(median-lowest)/2);
 return {lowest,median,priceJpy,count:prices.length};
}
