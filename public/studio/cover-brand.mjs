import {matchingLogoParts} from './cover-core.mjs';
export const BRAND_REVISION='library-first-v2';
let fonts;
export function loadCoverFonts(){return fonts??=Promise.all([
 ['CoverDisplay','/studio/fonts/gmarketsans/GmarketSansTTFBold.ttf','700'],
 ['CoverSerif','/studio/fonts/nanummyeongjo/NanumMyeongjo-Regular.ttf','400'],
 ['CoverJapanese','/studio/fonts/notosansjp/NotoSansJP.ttf','100 900']
].map(async([family,url,weight])=>{const font=await new FontFace(family,`url("${url}")`,{weight}).load();document.fonts.add(font);})).catch(e=>{fonts=null;throw Error('대표사진 글꼴을 불러오지 못했습니다. 다시 시도하세요.');});}
export function logoPlan(brand,logos,choices={}){return matchingLogoParts(brand,logos).map(part=>{const id=choices[part.brand];return {...part,logo:id?logos.find(l=>l.id===id)??part.logo:part.logo};});}
export function coverLogosChanged(photo,brand,logos,choices={}){
 const expected=logoPlan(brand,logos,choices).map(p=>[p.brand,p.logo?.id||null]);
 const saved=(photo.coverBrandAssets||[]).map(p=>[p.brand,p.mode==='logo'?p.id:null]);
 return JSON.stringify(expected)!==JSON.stringify(saved);
}
function trackedWidth(ctx,text,gap){return ctx.measureText(text).width+Math.max(0,Array.from(text).length-1)*gap;}
function trackedText(ctx,text,x,y,gap){for(const c of text){ctx.fillText(c,x,y);x+=ctx.measureText(c).width+gap;}}
function typography(ctx,text,box){
 const serif=/rocha|bahnsen|margiela|liang|hu\b|monamhee/i.test(text),family=serif?'CoverSerif':'CoverDisplay',weight=serif?400:700;
 const words=(serif?text:text.toUpperCase()).split(/\s+/);let size=Math.min(serif?65:70,box.h*.48),lines=[],gap=0;
 for(;size>=22;size--){ctx.font=`${weight} ${size}px ${family},CoverJapanese`;gap=serif?size*.035:size*.018;lines=[];let line='';for(const word of words){const trial=line?line+' '+word:word;if(line&&trackedWidth(ctx,trial,gap)>box.w){lines.push(line);line=word;}else line=trial;}if(line)lines.push(line);if(lines.length*size*1.2<=box.h-14&&lines.every(l=>trackedWidth(ctx,l,gap)<=box.w))break;}
 if(size<22)throw Error('브랜드명이 너무 깁니다. 미리보기에서 줄여 주세요.');
 ctx.fillStyle='#151515';ctx.textAlign='left';ctx.textBaseline='top';const height=lines.length*size*1.2,start=box.y+(box.h-height)/2;
 lines.forEach((line,i)=>trackedText(ctx,line,box.x+(box.w-trackedWidth(ctx,line,gap))/2,start+i*size*1.2,gap));
 // A restrained baseline gives a typographic signature without imitating a logo.
 ctx.fillRect(box.x+box.w*.39,start+height+5,box.w*.22,serif?1.5:3);
}
export async function drawCoverBrands(ctx,brand,box,logos,choices={}){
 await loadCoverFonts();const parts=logoPlan(brand,logos,choices);if(!parts.length||parts.length>4)throw Error('브랜드는 한 표지에 최대 4개까지 배치할 수 있습니다.');
 const columns=box.w<500&&parts.length>1?1:parts.length,rows=Math.ceil(parts.length/columns),gap=columns>1?42:12,w=(box.w-gap*(columns-1))/columns,h=(box.h-12*(rows-1))/rows,report=[];
 for(const [i,part] of parts.entries()){
  const slot={x:box.x+(i%columns)*(w+gap),y:box.y+Math.floor(i/columns)*(h+12),w,h};
  if(!part.logo){typography(ctx,part.brand,slot);report.push({brand:part.brand,mode:'typography'});continue;}
  const bitmap=await createImageBitmap(part.logo.blob);try{
   const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const cx=c.getContext('2d');cx.drawImage(bitmap,0,0);const d=cx.getImageData(0,0,c.width,c.height).data;
   let x0=c.width,y0=c.height,x1=-1,y1=-1,dark=0,visible=0;
   for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const j=(y*c.width+x)*4;if(d[j+3]>8){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);visible++;if((d[j]+d[j+1]+d[j+2])/3<180)dark++;}}
   if(!visible)throw Error(`${part.logo.name} 로고가 비어 있습니다. 다른 보관 로고를 선택하세요.`);
   const pad=8,scale=Math.min((w-pad*2)/(x1-x0+1),(h-pad*2)/(y1-y0+1)),dw=(x1-x0+1)*scale,dh=(y1-y0+1)*scale,dx=slot.x+(w-dw)/2,dy=slot.y+(h-dh)/2;
   if(dark/visible<.025){ctx.fillStyle='#182026';ctx.fillRect(dx-pad,dy-pad,dw+pad*2,dh+pad*2);}
   ctx.drawImage(c,x0,y0,x1-x0+1,y1-y0+1,dx,dy,dw,dh);report.push({brand:part.brand,mode:'logo',id:part.logo.id,name:part.logo.name});
  }finally{bitmap.close();}
 }
 if(columns>1){ctx.font='400 30px CoverJapanese';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#777';for(let i=1;i<columns;i++)ctx.fillText('×',box.x+i*w+(i-.5)*gap,box.y+box.h/2);}
 return report;
}
