import {importFile,decode,makeCanvas,context,canvasBlob,adjustPixels} from './engine.mjs';
import {removeBackground} from './background.mjs';
import {LayerDocument} from './layers.mjs';
import {addShippingNotice,SHIPPING_NOTICE} from './text-presets.mjs';
import {ensureFont,drawText} from './typography.mjs';
import {drawFrame} from './frame-layer.mjs';
import {batchGeometry,encodeBatch} from './batch-size.mjs';

export const BATCH_LIMITS={files:20,inputBytes:256*1024*1024,outputBytes:256*1024*1024};
export const BATCH_DEFAULTS={notice:true,noticeSizeMode:'manual',noticeFontSize:30,border:true,background:false,borderWidth:12,color:'#000000',brightness:0,contrast:0,saturation:0,format:'jpeg',quality:100,resizeMode:'box',width:1200,height:1200,fit:'contain',maxKB:500};
const abort=signal=>{if(signal?.aborted)throw new DOMException('중지했어요.','AbortError');};
const release=c=>{if(c)c.width=c.height=1;};
export function batchOptions(input={}){
  const o={...BATCH_DEFAULTS,...input};
  if(!['auto','manual'].includes(o.noticeSizeMode))throw Error('문구 크기 설정을 확인해 주세요.');
  if(o.notice&&o.noticeSizeMode==='manual'&&(!Number.isFinite(o.noticeFontSize)||o.noticeFontSize<6||o.noticeFontSize>1000))throw Error('문구 크기는 6~1,000px로 입력해 주세요.');
  for(const key of ['notice','border','background'])if(typeof o[key]!=='boolean')throw Error('적용할 편집을 확인해 주세요.');
  for(const [key,min,max] of [['borderWidth',1,500],['brightness',-100,100],['contrast',-100,100],['saturation',-100,100],['quality',1,100]])if(!Number.isFinite(o[key])||o[key]<min||o[key]>max||(key==='borderWidth'&&!Number.isInteger(o[key])))throw Error('설정값을 입력 범위 안에서 지정해 주세요.');
  if(!/^#[0-9a-f]{6}$/i.test(o.color)||!['png','jpeg','webp'].includes(o.format))throw Error('색상과 저장 형식을 확인해 주세요.');
  if(!['original','box','width'].includes(o.resizeMode)||!['contain','cover'].includes(o.fit))throw Error('해상도 적용 방식을 확인해 주세요.');
  for(const key of ['width','height'])if(!Number.isInteger(o[key])||o[key]<1||o[key]>16384)throw Error('가로·세로는 1~16,384px로 입력해 주세요.');
  if(!Number.isInteger(o.maxKB)||o.maxKB<0||o.maxKB>65536)throw Error('목표 용량은 0~65,536KB로 입력해 주세요. 0은 제한 없음입니다.');
  if(o.resizeMode==='box'&&o.width*o.height>32000000)throw Error('전체 3,200만 화소 이내로 지정해 주세요.');
  return o;
}
export function batchFilename(name,index,format){
  const stem=String(name).replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N}_. -]/gu,'_').replace(/^\.+/,'').slice(0,80)||'image';
  return String(index+1).padStart(2,'0')+'-'+stem+'-edited.'+(format==='jpeg'?'jpg':format);
}
export async function processBatchImage(file,options,{signal,onProgress=()=>{}}={}){
  const o=batchOptions(options);abort(signal);await importFile(file);abort(signal);
  const url=URL.createObjectURL(file);let image,canvas,mask,thumb,noticeFontSize=null;
  try{
    image=await decode(url);abort(signal);const geometry=batchGeometry(image.naturalWidth,image.naturalHeight,o),{width,height}=geometry;
    canvas=makeCanvas(width,height);const x=context(canvas);x.imageSmoothingQuality='high';x.drawImage(image,geometry.x,geometry.y,geometry.drawWidth,geometry.drawHeight);
    if(o.background){onProgress('배경 제거 중');mask=await removeBackground(canvas,'object',onProgress,signal);abort(signal);x.globalCompositeOperation='destination-in';x.drawImage(mask,0,0);x.globalCompositeOperation='source-over';release(mask);mask=null;}
    if(o.brightness||o.contrast||o.saturation){onProgress('색감 보정 중');const pixels=x.getImageData(0,0,width,height);adjustPixels(pixels.data,width,height,o);x.putImageData(pixels,0,0);}
    abort(signal);
    if(o.notice||o.border){
      onProgress('문구·테두리 적용 중');const d=new LayerDocument(width,height);
      if(o.notice){await ensureFont(SHIPPING_NOTICE.fontFamily);abort(signal);noticeFontSize=addShippingNotice(d,{fontSize:o.noticeSizeMode==='manual'?o.noticeFontSize:null}).size;}
      else d.add(d.newLayer('shape','테두리',{shape:'frame',borderWidth:o.borderWidth,color:o.color}));
      for(const layer of d.layers){
        if(layer.shape==='frame'){if(!o.border)continue;layer.borderWidth=o.borderWidth;layer.color=o.color;}
        x.save();x.translate(layer.x,layer.y);if(layer.type==='text')drawText(x,layer);else drawFrame(x,layer);x.restore();
      }
    }
    if(o.format==='jpeg'){x.save();x.globalCompositeOperation='destination-over';x.fillStyle='#ffffff';x.fillRect(0,0,width,height);x.restore();}
    onProgress('결과 파일 만드는 중');const {blob,quality}=await encodeBatch(canvas,o,{signal,onProgress});abort(signal);
    const ratio=Math.min(1,320/Math.max(width,height));thumb=makeCanvas(Math.max(1,Math.round(width*ratio)),Math.max(1,Math.round(height*ratio)));context(thumb).drawImage(canvas,0,0,thumb.width,thumb.height);
    const thumbnail=await canvasBlob(thumb);abort(signal);return {blob,thumbnail,width,height,format:o.format,quality,maxKB:o.maxKB,noticeFontSize};
  }finally{release(canvas);release(mask);release(thumb);if(image)image.src='';URL.revokeObjectURL(url);}
}
export class BatchJob{
  constructor(){this.items=[];this.running=false;this.sequence=0;}
  add(files){
    if(this.running)throw Error('처리가 끝난 뒤 사진을 추가해 주세요.');
    const incoming=Array.from(files);if(this.items.length+incoming.length>BATCH_LIMITS.files)throw Error('한 번에 최대 20장까지 추가할 수 있어요.');
    if([...this.items.map(i=>i.file),...incoming].reduce((n,f)=>n+f.size,0)>BATCH_LIMITS.inputBytes)throw Error('선택한 사진의 합계가 256MB를 넘어요. 나누어 편집해 주세요.');
    for(const file of incoming)this.items.push({id:++this.sequence,file,status:'ready',message:'대기',result:null,saved:false});
  }
  reset(){if(this.running)return;for(const i of this.items)Object.assign(i,{status:'ready',message:'대기',result:null,saved:false});}
  remove(id){return this.removeMany([id]);}
  removeMany(ids){if(this.running)return 0;const selected=new Set(ids),before=this.items.length;this.items=this.items.filter(item=>!selected.has(item.id));return before-this.items.length;}
  clear(){return this.removeMany(this.items.map(item=>item.id));}
  async run(options,{signal,onChange=()=>{},processor=processBatchImage}={}){
    if(this.running)throw Error('이미 처리 중이에요.');const o=batchOptions(options);if(!this.items.length)throw Error('먼저 사진을 추가해 주세요.');
    abort(signal);if(this.items.every(i=>i.status==='done'))this.reset();
    this.running=true;let bytes=this.items.reduce((n,i)=>n+(i.result?.blob.size||0),0);
    try{for(const item of this.items){
      if(signal?.aborted)break;if(item.status==='done')continue;
      Object.assign(item,{status:'running',message:'사진 읽는 중',result:null,saved:false});onChange();await new Promise(r=>setTimeout(r,0));
      try{
        const result=await processor(item.file,o,{signal,onProgress:message=>{item.message=message;onChange();}});abort(signal);
        if(bytes+result.blob.size>BATCH_LIMITS.outputBytes)throw Error('결과 합계가 256MB를 넘어요. 완료한 사진을 저장하고 목록을 나누어 주세요.');
        bytes+=result.blob.size;Object.assign(item,{status:'done',message:'완료',result});
      }catch(e){if(e.name==='AbortError'){Object.assign(item,{status:'ready',message:'중지됨 · 다시 시작 가능'});break;}Object.assign(item,{status:'error',message:e.message||'이 사진을 처리하지 못했어요.'});}
      onChange();
    }}finally{this.running=false;onChange();}
  }
}
