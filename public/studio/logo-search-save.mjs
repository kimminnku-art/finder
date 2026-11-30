import {makeCanvas,context,canvasBlob,validateSize} from './engine.mjs';

export function logoSourceMetadata(value){
 if(!value||typeof value!=='object')return undefined;
 let source;try{const url=new URL(value.source);if(url.protocol==='https:'&&url.hostname==='commons.wikimedia.org'&&!url.username&&!url.password)source=url.href;}catch{}
 if(!source)return undefined;
 return {source,title:String(value.title??'').slice(0,300),license:String(value.license??'출처에서 확인').slice(0,200)};
}

// Persist pixels, not a temporary remote URL. Never execute or store raw SVG markup.
export async function prepareSearchLogoRecord(file,brand,candidate){
 if(!(file instanceof Blob)||!file.size||file.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('보관할 수 있는 PNG·JPG·WebP 로고를 확인해 주세요.');
 const name=(String(brand).trim()+' 로고').slice(0,80);let image,canvas,thumbnail;
 try{
  image=await createImageBitmap(file);validateSize(image.width,image.height);
  const width=image.width,height=image.height;canvas=makeCanvas(width,height);context(canvas).drawImage(image,0,0);
  const scale=Math.min(1,240/Math.max(width,height));thumbnail=makeCanvas(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)));context(thumbnail).drawImage(image,0,0,thumbnail.width,thumbnail.height);
  const blob=await canvasBlob(canvas),preview=await canvasBlob(thumbnail);
  return {name,blob,thumbnail:preview,width,height,metadata:logoSourceMetadata(candidate)};
 }finally{image?.close();if(canvas)canvas.width=canvas.height=1;if(thumbnail)thumbnail.width=thumbnail.height=1;}
}
