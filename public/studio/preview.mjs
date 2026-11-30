// Preview pixels never change document coordinates or exported dimensions.
export const PREVIEW_LIMITS={pixels:4000000,edge:4096};
export function previewSize(width,height){
  const scale=Math.min(1,PREVIEW_LIMITS.edge/width,PREVIEW_LIMITS.edge/height,Math.sqrt(PREVIEW_LIMITS.pixels/(width*height)));
  return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale))};
}
export function previewPoint(point,width,height,preview){
  return {x:Math.max(0,Math.min(preview.width-1,Math.floor(point.x*preview.width/width))),y:Math.max(0,Math.min(preview.height-1,Math.floor(point.y*preview.height/height)))};
}
