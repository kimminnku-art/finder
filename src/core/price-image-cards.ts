import {ocrSize,parseAmount,type OcrBox,type OcrWord} from './price-image';

export type PriceCard={bbox:OcrBox;priceBox:OcrBox};
const red=(r:number,g:number,b:number)=>r>150&&r-g>55&&r-b>45;
const median=(values:number[])=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)];};
// KREAM's red instant-buy amounts provide boundaries independent of OCR errors.
export function detectPriceCards(pixels:Uint8ClampedArray|Uint8Array,width:number,height:number):PriceCard[]{
 if(width<20||height<20||pixels.length!==width*height*4)return [];
 const bands:{y0:number;y1:number}[]=[];
 for(let y=0;y<height;y++){
  let count=0;for(let x=0;x<width;x++){const i=(y*width+x)*4;if(pixels[i+3]>128&&red(pixels[i],pixels[i+1],pixels[i+2]))count++;}
  if(count<3)continue;const last=bands.at(-1);if(last&&y-last.y1<=2)last.y1=y+1;else bands.push({y0:y,y1:y+1});
 }
 const boxes:OcrBox[]=[];
 for(const band of bands){
  const h=band.y1-band.y0;if(h<4)continue;
  const spans:{x0:number;x1:number;count:number}[]=[];
  for(let x=0;x<width;x++){
   let count=0;for(let y=band.y0;y<band.y1;y++){const i=(y*width+x)*4;if(pixels[i+3]>128&&red(pixels[i],pixels[i+1],pixels[i+2]))count++;}
   if(!count)continue;const last=spans.at(-1);if(last&&x-last.x1<=h*1.3){last.x1=x+1;last.count+=count;}else spans.push({x0:x,x1:x+1,count});
  }
  for(const span of spans)if(span.count>=10&&span.x1-span.x0>=h*2&&span.x1-span.x0<=h*14)boxes.push({...band,x0:span.x0,x1:span.x1});
 }
 if(boxes.length<2||boxes.length>150)return [];
 const h=median(boxes.map(b=>b.y1-b.y0)),centers:number[][]=[];
 for(const box of boxes){const center=(box.x0+box.x1)/2,group=centers.find(c=>Math.abs(median(c)-center)<h*3);if(group)group.push(center);else centers.push([center]);}
 const columns=centers.map(median).sort((a,b)=>a-b);if(columns.length>8)return [];
 const ys=[...new Set(boxes.map(b=>b.y0))].sort((a,b)=>a-b),gaps=ys.slice(1).map((y,i)=>y-ys[i]).filter(d=>d>h*2),pitch=gaps.length?median(gaps):h*6;
 return boxes.map(priceBox=>{
  const center=(priceBox.x0+priceBox.x1)/2,index=columns.reduce((best,c,i)=>Math.abs(c-center)<Math.abs(columns[best]-center)?i:best,0),c=columns[index];
  const left=index? (columns[index-1]+c)/2:Math.max(0,c-(columns[1]?columns[1]-c:width)*.5);
  const right=index<columns.length-1?(c+columns[index+1])/2:Math.min(width,c+(index?c-columns[index-1]:width)*.5);
  return {priceBox,bbox:{x0:Math.floor(left),x1:Math.ceil(right),y0:Math.max(0,Math.floor(priceBox.y0-Math.min(pitch*.58,h*4))),y1:Math.min(height,Math.ceil(priceBox.y1+h*1.2))}};
 });
}

// Drop green lightning symbols; keep dark labels and red prices in high contrast.
export function cleanPriceCardPixels(pixels:Uint8ClampedArray|Uint8Array){
 const result=new Uint8ClampedArray(pixels.length);
 for(let i=0;i<pixels.length;i+=4){const r=pixels[i],g=pixels[i+1],b=pixels[i+2],a=pixels[i+3],green=g-r>10&&g-b>8;const shade=Math.min(r,g,b);const value=a<128||green||shade>245?255:shade;result[i]=result[i+1]=result[i+2]=value;result[i+3]=255;}
 return result;
}

export type CardOcrLine={text:string;confidence:number};
// Each card must supply its own complete size label and amount. No cross-card pairing.
export function priceCardWords(card:PriceCard,lines:CardOcrLine[]):OcrWord[]{
 const nonempty=lines.map(l=>({...l,text:l.text.trim()})).filter(l=>l.text);
 const sizes=nonempty.map(l=>({...l,value:ocrSize(l.text)})).filter(l=>l.value!==null);
 const prices=nonempty.map(l=>({...l,value:parseAmount(l.text)})).filter(l=>l.value!==null);
 if(sizes.length!==1||prices.length!==1)return [];
 const labelBox={...card.bbox,y1:card.priceBox.y0-1};
 const cardId=`${card.bbox.x0}:${card.bbox.y0}`;
 return [{text:sizes[0].value!,confidence:sizes[0].confidence,bbox:labelBox,cardId},{text:String(prices[0].value),confidence:prices[0].confidence,bbox:card.priceBox,cardId}];
}
