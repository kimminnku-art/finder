export function cropRect(rect,width,height){
  if(![rect.x,rect.y,rect.width,rect.height].every(Number.isFinite))throw Error('자르기 위치와 크기를 숫자로 입력해 주세요.');
  const r=Object.fromEntries(Object.entries(rect).map(([key,value])=>[key,Math.round(value)]));
  if(r.x<0||r.y<0||r.width<1||r.height<1||r.x+r.width>width||r.y+r.height>height)throw Error('자르기 범위를 이미지 안으로 지정해 주세요.');
  return r;
}
export function dragCrop(start,point,width,height,kind='new',rect=null){
  const clamp=(n,max)=>Math.max(0,Math.min(max,n));
  const p={x:clamp(Math.round(point.x),width),y:clamp(Math.round(point.y),height)};
  if(kind==='move')return {...rect,x:clamp(rect.x+Math.round(point.x-start.x),width-rect.width),y:clamp(rect.y+Math.round(point.y-start.y),height-rect.height)};
  const anchor=kind==='new'?start:{x:kind.includes('e')?rect.x:rect.x+rect.width,y:kind.includes('s')?rect.y:rect.y+rect.height};
  const ax=clamp(Math.round(anchor.x),width),ay=clamp(Math.round(anchor.y),height);
  return {x:Math.min(ax,p.x),y:Math.min(ay,p.y),width:Math.abs(ax-p.x),height:Math.abs(ay-p.y)};
}
