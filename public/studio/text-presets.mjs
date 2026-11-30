import {STUDIO_LIMITS} from './layers.mjs';
export const SHIPPING_NOTICE={text:'【送料・関税込み│正規品保証】',fontFamily:'notosansjp'};
export function addShippingNotice(doc,{fontSize=null}={}){
  if(fontSize!==null&&(!Number.isFinite(fontSize)||fontSize<6||fontSize>1000))throw Error('문구 크기는 6~1,000px로 입력해 주세요.');
  const frame=doc.layers.find(l=>l.type==='shape'&&l.shape==='frame'&&l.shippingFrame),needed=frame?1:2;
  if(doc.layers.length+needed>STUDIO_LIMITS.layers)throw Error(`문구와 이미지 테두리를 추가하려면 빈 레이어 자리가 ${needed}개 필요해요. 사용하지 않는 레이어를 삭제해 주세요.`);
  if(frame){
    Object.assign(frame,{x:0,y:0,width:doc.width,height:doc.height,visible:true,opacity:frame.opacity||1});
    doc.layers.splice(doc.layers.indexOf(frame),1);doc.layers.push(frame);
  }else doc.add(doc.newLayer('shape','이미지 전체 테두리',{shape:'frame',shippingFrame:true,color:'#000000',borderWidth:12,x:0,y:0,width:doc.width,height:doc.height}));
  const layer=doc.addText(SHIPPING_NOTICE.text,25,'#000000',{fontFamily:SHIPPING_NOTICE.fontFamily,weight:700,wrapWidth:0,rotation:0,align:'center'});
  if(fontSize===null){
    // Fit the measured Japanese text to the photo, including short panoramic images.
    const scale=Math.min(Math.min(doc.width*.75,8000)/layer.width,doc.height*.1/layer.height);
    doc.updateLayer({size:Math.max(6,Math.min(1000,Math.floor(layer.size*scale*10)/10))});
    if(layer.width>doc.width*.9)doc.updateLayer({wrapWidth:Math.max(1,doc.width*.9)});
  }else{
    // Keep the requested pixel size. Wrap before measuring to avoid oversized text buffers.
    doc.updateLayer({size:fontSize,wrapWidth:Math.max(1,Math.min(doc.width*.9,8000))});
  }
  const bottomMargin=Math.min(doc.height*.05,Math.max(25,Math.min(doc.width,doc.height)*.02));
  if(fontSize!==null&&(layer.width>doc.width||layer.height>doc.height-bottomMargin))throw Error('문구가 사진보다 커요. 문구 크기를 줄이거나 자동 크기를 선택해 주세요.');
  doc.updateLayer({x:(doc.width-layer.width)/2,y:Math.max(0,doc.height-layer.height-bottomMargin)});
  return layer;
}
