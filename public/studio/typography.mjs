import {BUNDLED_FONTS} from './font-catalog.mjs';
export {BUNDLED_FONTS};
export const FONT_OPTIONS = [
  ['system', '기본 고딕', 'system-ui, sans-serif'],
  ['gothic', '맑은 고딕 / 애플 고딕', '"Malgun Gothic", "Apple SD Gothic Neo", sans-serif'],
  ['serif', '바탕 / 명조', 'Batang, "Noto Serif CJK KR", "AppleMyungjo", serif'],
  ['arial', 'Arial · 산세리프', 'Arial, Helvetica, sans-serif'],
  ['georgia', 'Georgia · 세리프', 'Georgia, "Times New Roman", serif'],
  ['mono', 'Courier · 고정폭', '"Courier New", monospace'],
  ...BUNDLED_FONTS.map(f=>[f.key,f.name+' · '+f.description,'"'+f.family+'", system-ui, sans-serif']),
];
const bundledLoads = new Map();
export function ensureFont(key){
  const font=BUNDLED_FONTS.find(f=>f.key===key);if(!font)return Promise.resolve();
  if(!bundledLoads.has(key))bundledLoads.set(key,(async()=>{
    try{const faces=await Promise.all(font.files.map(async file=>{const face=new FontFace(font.family,`url("${file.url}")`,{weight:String(file.weight),style:'normal'});await face.load();return face;}));for(const face of faces)document.fonts.add(face);}
    catch{bundledLoads.delete(key);throw Error('글꼴을 불러오지 못했어요. 연결을 확인한 뒤 다시 선택해 주세요.');}
  })());return bundledLoads.get(key);
}
const customFonts = new Map();
let fontSequence = 0;
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ko', {granularity:'grapheme'}) : null;
const letters = text => segmenter ? [...segmenter.segment(text)].map(x=>x.segment) : Array.from(text);
export const DEFAULT_TEXT_COLOR = '#000000';
export const TEXT_DEFAULTS = {fontFamily:'system',weight:700,italic:false,underline:false,strike:false,align:'left',tracking:0,lineHeight:125,wrapWidth:0,rotation:0,backgroundColor:null};
export function textStyle(layer){return {...TEXT_DEFAULTS,...layer,weight:layer.weight??(layer.bold===false?400:700)};}
export function fontStack(key){return customFonts.get(key)?.family || FONT_OPTIONS.find(f=>f[0]===key)?.[2] || FONT_OPTIONS[0][2];}
export async function loadFontFile(file){
  if(!/\.(ttf|otf|woff2?)$/i.test(file.name)||file.size>10*1024*1024||!file.size)throw Error('10MB 이하의 TTF, OTF, WOFF, WOFF2 파일을 선택해 주세요.');
  if(customFonts.size>=12)throw Error('불러올 수 있는 폰트는 이 탭에서 최대 12개입니다.');
  const key='custom-'+(++fontSequence),family='StudioFont'+key.replaceAll('-','');
  let face;
  try{face=new FontFace(family,await file.arrayBuffer());await face.load();}catch{throw Error('이 폰트 파일을 읽을 수 없어요. 지원하는 정상 폰트 파일인지 확인해 주세요.');}
  document.fonts.add(face);
  const entry={key,family,name:file.name.replace(/\.(ttf|otf|woff2?)$/i,'').slice(0,48)};
  customFonts.set(key,entry);return entry;
}
function configure(ctx,s){
  ctx.font=`${s.italic?'italic ':''}${s.weight} ${s.size}px ${fontStack(s.fontFamily)}`;
  ctx.textBaseline='alphabetic';ctx.textAlign='left';ctx.direction='ltr';
  if('letterSpacing' in ctx)ctx.letterSpacing=`${s.size*s.tracking/1000}px`;
}
function widthOf(ctx,text,s){
  if('letterSpacing' in ctx||!s.tracking)return ctx.measureText(text).width;
  const chars=letters(text),gap=s.size*s.tracking/1000;
  return chars.reduce((n,c)=>n+ctx.measureText(c).width,0)+Math.max(0,chars.length-1)*gap;
}
function wrapParagraph(ctx,paragraph,s){
  if(!s.wrapWidth)return [paragraph];
  const lines=[];let line='';
  for(const token of paragraph.match(/\s+|\S+/gu)||['']){
    if(line&&widthOf(ctx,line+token,s)>s.wrapWidth){lines.push(line.trimEnd());line='';}
    if(!line&&/^\s+$/u.test(token))continue;
    if(widthOf(ctx,token,s)<=s.wrapWidth){line+=token;continue;}
    for(const ch of letters(token)){
      if(line&&widthOf(ctx,line+ch,s)>s.wrapWidth){lines.push(line);line='';}
      line+=ch;
    }
  }
  lines.push(line);return lines;
}
export function layoutText(ctx,layer){
  const s=textStyle(layer);configure(ctx,s);
  const lines=s.text.replaceAll('\r','').split('\n').flatMap(p=>wrapParagraph(ctx,p,s));
  const widths=lines.map(t=>Math.max(0,widthOf(ctx,t,s)));
  const width=Math.max(1,s.wrapWidth,...widths);
  const metrics=ctx.measureText('Hg한'),ascent=metrics.actualBoundingBoxAscent||s.size*.8,descent=metrics.actualBoundingBoxDescent||s.size*.2;
  const advance=s.size*s.lineHeight/100;
  // Extra room for italic overhang and decorations; always part of the selection bounds.
  const pad=s.italic?s.size*.16:0;
  const firstHeight=Math.max(s.size*1.25,ascent+descent+s.size*.12);
  const height=firstHeight+(lines.length-1)*advance;
  const baseline=(firstHeight-ascent-descent)/2+ascent;
  const angle=s.rotation*Math.PI/180,cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
  const boxWidth=width+pad*2;
  return {lines,widths,width:boxWidth,height,contentWidth:width,pad,baseline,advance,angle,
    boundsWidth:Math.max(1,boxWidth*cos+height*sin),boundsHeight:Math.max(1,boxWidth*sin+height*cos)};
}
function fillLine(ctx,line,x,y,s){
  if('letterSpacing' in ctx||!s.tracking){ctx.fillText(line,x,y);return;}
  for(const ch of letters(line)){ctx.fillText(ch,x,y);x+=ctx.measureText(ch).width+s.size*s.tracking/1000;}
}
export function drawText(ctx,layer,{hideText=false}={}){
  const s=textStyle(layer),layout=layer.textLayout||layoutText(ctx,layer);configure(ctx,s);
  ctx.translate(layer.width/2,layer.height/2);ctx.rotate(layout.angle);ctx.translate(-layout.width/2,-layout.height/2);
  if(s.backgroundColor){ctx.fillStyle=s.backgroundColor;ctx.fillRect(0,0,layout.width,layout.height);}
  if(hideText)return;
  ctx.fillStyle=s.color;ctx.strokeStyle=s.color;ctx.lineWidth=Math.max(1,s.size*.055);ctx.lineCap='butt';
  layout.lines.forEach((line,i)=>{
    const lineWidth=layout.widths[i];
    const offset=s.align==='center'?(layout.contentWidth-lineWidth)/2:s.align==='right'?layout.contentWidth-lineWidth:0;
    const x=layout.pad+offset,y=layout.baseline+i*layout.advance;
    fillLine(ctx,line,x,y,s);
    if(!line.trim())return;
    for(const [enabled,lineY] of [[s.underline,y+s.size*.1],[s.strike,y-s.size*.3]])if(enabled){ctx.beginPath();ctx.moveTo(x,lineY);ctx.lineTo(x+lineWidth,lineY);ctx.stroke();}
  });
}
