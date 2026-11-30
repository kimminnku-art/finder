export const LIMITS = {bytes: 64 * 1024 * 1024, pixels: 32000000, edge: 16384};
export function validateSize(w,h) {
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1)throw Error('이미지의 가로·세로 크기를 읽지 못했어요. 다른 JPG, PNG, WebP 원본을 선택해 주세요.');
  if(w>LIMITS.edge||h>LIMITS.edge||w*h>LIMITS.pixels){
    const scale=Math.min(LIMITS.edge/w,LIMITS.edge/h,Math.sqrt(LIMITS.pixels/(w*h))),width=Math.max(1,Math.floor(w*scale)),height=Math.max(1,Math.floor(h*scale));
    const message=`원본 크기 ${w.toLocaleString('ko-KR')} × ${h.toLocaleString('ko-KR')}px (${(w*h/10000).toLocaleString('ko-KR',{maximumFractionDigits:1})}만 화소)가 편집 한도를 넘었어요. 허용: 한 변 16,384px · 전체 3,200만 화소 이하. 이 사진을 선택 해제하거나, 원본을 보관한 채 ${width.toLocaleString('ko-KR')} × ${height.toLocaleString('ko-KR')}px 이하로 줄인 복사본을 사용해 주세요.`;
    throw Object.assign(new Error(message),{code:'IMAGE_DIMENSIONS',width:w,height:h,suggestedWidth:width,suggestedHeight:height});
  }
}
export function makeCanvas(w,h) { validateSize(w,h); const c=document.createElement('canvas'); c.width=w; c.height=h; return c; }
export function context(c) {const x=c.getContext('2d',{willReadFrequently:true}); if(!x)throw Error('이미지 편집을 지원하는 브라우저에서 열어 주세요.');return x;}
export async function decode(src) {const i=new Image();i.src=src;try{await i.decode();}catch{throw Error('이미지를 읽을 수 없습니다. JPG, PNG, WebP 파일을 확인해 주세요.');}validateSize(i.naturalWidth,i.naturalHeight);return i;}
export async function canvasBlob(c,type='image/png',quality=.92) {return new Promise((resolve,reject)=>c.toBlob(b=>b&&b.type===type?resolve(b):reject(Error('이 브라우저에서 해당 저장 형식을 지원하지 않습니다. PNG를 선택해 주세요.')),type,quality));}
export async function importFile(file) {
  if(!file || !['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('JPG, PNG, WebP 이미지만 업로드할 수 있습니다.');
  if(file.size>LIMITS.bytes)throw Error(`사진 ${file.name||'(이름 없음)'}: 파일 크기 ${(file.size/1024/1024).toFixed(1)}MB가 64MB 한도를 넘었어요. 이 사진을 제외하거나 용량을 줄인 복사본을 사용해 주세요.`);
  const src=URL.createObjectURL(file);
  try {const i=await decode(src);return {blob:file,width:i.naturalWidth,height:i.naturalHeight};}catch(error){throw Object.assign(new Error(`사진 ${file.name||'(이름 없음)'}: ${error.message}`),error);}finally{URL.revokeObjectURL(src);}
}
const clamp = n=>Math.max(0,Math.min(255,n));
export function adjustPixels(data,w,h,op) {
  const b=1+(op.brightness||0)/100,c=1+(op.contrast||0)/100,s=1+(op.saturation||0)/100,t=op.warmth||0;
  for(let p=0;p<data.length;p+=4){
    let r=((data[p]*b-128)*c+128)+t*.65, g=((data[p+1]*b-128)*c+128)+t*.12, bl=((data[p+2]*b-128)*c+128)-t*.65;
    const l=.2126*r+.7152*g+.0722*bl;r=l+(r-l)*s;g=l+(g-l)*s;bl=l+(bl-l)*s;
    if(op.grayscale){r=g=bl=.2126*r+.7152*g+.0722*bl;}
    if(op.sepia){const a=r,d=g,e=bl;r=.393*a+.769*d+.189*e;g=.349*a+.686*d+.168*e;bl=.272*a+.534*d+.131*e;}
    data[p]=clamp(r);data[p+1]=clamp(g);data[p+2]=clamp(bl);
  }
  if(op.sharpness){const copy=new Uint8ClampedArray(data),a=Math.min(1,op.sharpness/100);for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const p=(y*w+x)*4;for(let k=0;k<3;k++)data[p+k]=clamp(copy[p+k]+a*(4*copy[p+k]-copy[p-4+k]-copy[p+4+k]-copy[p-w*4+k]-copy[p+w*4+k]));}}
}
export async function render(src,operations) {
  const image=await decode(src);let c=makeCanvas(image.naturalWidth,image.naturalHeight);context(c).drawImage(image,0,0);
  try{for(const op of operations){const w=c.width,h=c.height;
    if(op.type==='adjust'){const x=context(c),d=x.getImageData(0,0,w,h);adjustPixels(d.data,w,h,op);x.putImageData(d,0,0);}
    else if(op.type==='rotate'){const degrees=op.degrees;if(![90,180,270].includes(degrees))throw Error('회전은 90°, 180°, 270°를 지원합니다.');const n=makeCanvas(degrees===180?w:h,degrees===180?h:w),x=context(n);x.translate(n.width/2,n.height/2);x.rotate(degrees*Math.PI/180);x.drawImage(c,-w/2,-h/2);c.width=c.height=1;c=n;}
    else if(op.type==='flip'){const n=makeCanvas(w,h),x=context(n);x.translate(op.axis==='y'?0:w,op.axis==='y'?h:0);x.scale(op.axis==='y'?1:-1,op.axis==='y'?-1:1);x.drawImage(c,0,0);c.width=c.height=1;c=n;}
    else if(op.type==='crop'){const ratio=op.ratio;let nw=w,nh=h;if(w/h>ratio)nw=Math.round(h*ratio);else nh=Math.round(w/ratio);const n=makeCanvas(nw,nh);context(n).drawImage(c,Math.floor((w-nw)/2),Math.floor((h-nh)/2),nw,nh,0,0,nw,nh);c.width=c.height=1;c=n;}
    else if(op.type==='resize'){let nw=op.width,nh=op.height;if(!nw)nw=Math.max(1,Math.round(w*nh/h));if(!nh)nh=Math.max(1,Math.round(h*nw/w));const n=makeCanvas(nw,nh),x=context(n);x.imageSmoothingQuality='high';x.drawImage(c,0,0,nw,nh);c.width=c.height=1;c=n;}
    else if(op.type==='text'){if(!op.text?.trim()||op.text.length>120)throw Error('문구는 1~120자로 입력해 주세요.');const x=context(c),size=Math.round(Math.min(w,h)*.07);x.font=`600 ${size}px system-ui, sans-serif`;x.textAlign='center';x.textBaseline='bottom';x.lineJoin='round';x.lineWidth=Math.max(2,size*.07);x.strokeStyle='rgba(0,0,0,.5)';x.fillStyle='#000000';x.strokeText(op.text,w/2,h*.92,w*.9);x.fillText(op.text,w/2,h*.92,w*.9);}
    else throw Error('지원하지 않는 편집입니다.');
  }
  return {blob:await canvasBlob(c),width:c.width,height:c.height};}finally{c.width=c.height=1;}
}
export async function exportFrame(src,format,quality=.92){if(!['png','jpeg','webp'].includes(format))throw Error('저장 형식을 확인해 주세요.');const i=await decode(src),c=makeCanvas(i.naturalWidth,i.naturalHeight),x=context(c);if(format==='jpeg'){x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);}x.drawImage(i,0,0);try{return await canvasBlob(c,'image/'+format,quality);}finally{c.width=c.height=1;}}
