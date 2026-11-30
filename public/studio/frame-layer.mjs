export function frameThickness(layer){
  const value=Number(layer.borderWidth??12);
  return Math.max(0,Math.min(Number.isFinite(value)?value:12,layer.width/2,layer.height/2));
}
export function drawFrame(ctx,layer){
  const t=frameThickness(layer);if(t<=0)return;
  ctx.fillStyle=layer.color;ctx.beginPath();ctx.rect(0,0,layer.width,layer.height);
  if(layer.width>2*t&&layer.height>2*t)ctx.rect(t,t,layer.width-2*t,layer.height-2*t);
  ctx.fill('evenodd');
}
export function hitsFrame(layer,point){
  const t=frameThickness(layer),x=point.x-layer.x,y=point.y-layer.y;
  return t>0&&(x<t||y<t||x>=layer.width-t||y>=layer.height-t);
}
