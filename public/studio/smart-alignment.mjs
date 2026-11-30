// Geometry uses original image pixels. Capture/release distances use screen pixels.
const AXES = {x: {size:'width', other:'y', otherSize:'height'}, y: {size:'height', other:'x', otherSize:'width'}};
const anchors = (r,a) => [r[a], r[a]+r[AXES[a].size]/2, r[a]+r[AXES[a].size]];
const overlaps = (a,b,axis) => Math.min(a[axis]+a[AXES[axis].size],b[axis]+b[AXES[axis].size])>Math.max(a[axis],b[axis]);
const valid = r => r && ['x','y','width','height'].every(k=>Number.isFinite(r[k])) && r.width>0 && r.height>0;

export function layoutGuides(width,height,mode='none') {
  const fractions=mode==='thirds'?[1/3,2/3]:mode==='center'?[.5]:mode==='margin'?[.05,.95]:[];
  return ['x','y'].flatMap(axis=>fractions.map(f=>({axis,at:f*(axis==='x'?width:height)})));
}

export function pagePosition(layer,width,height,alignment) {
  const p={x:layer.x,y:layer.y};
  if(alignment==='left')p.x=0;
  if(alignment==='center')p.x=(width-layer.width)/2;
  if(alignment==='right')p.x=width-layer.width;
  if(alignment==='top')p.y=0;
  if(alignment==='middle')p.y=(height-layer.height)/2;
  if(alignment==='bottom')p.y=height-layer.height;
  return p;
}

export function smartAlign(layer,layers,width,height,{scale=1,enabled=true,mode='none',previous={},lockAxis=null}={}) {
  const result={x:layer.x,y:layer.y,lines:[],gaps:[],references:[],labels:[],locks:{}};
  if(!enabled||!valid(layer))return result;
  const pixels=1/Math.max(.001,scale),capture=5*pixels,release=8*pixels;
  const refs=layers.filter(r=>r.id!==layer.id&&r.visible!==false&&(r.opacity??1)>0&&valid(r)&&
    r.shape!=='frame'&&!(r.x<=0&&r.y<=0&&r.x+r.width>=width&&r.y+r.height>=height));
  const guides=layoutGuides(width,height,mode), winners={};
  for(const axis of ['x','y']){
    if(lockAxis&&axis!==lockAxis)continue;
    const {size,other,otherSize}=AXES[axis], own=anchors(layer,axis), candidates=[];
    const add=(key,target,offset,label,ref=null,kind='align',pair=null,placement=null)=>{
      const position=target-offset,delta=position-layer[axis];
      if(Math.abs(delta)>(previous[axis]===key?release:capture))return;
      candidates.push({key,position,delta,label,ref,kind,pair,placement,at:target});
    };
    const limit=axis==='x'?width:height;
    [0,limit/2,limit].forEach((target,i)=>add(`page:${axis}:${i}`,target,own[i]-layer[axis],i===1?(axis==='x'?'사진 가로 중앙':'사진 세로 중앙'):'사진 가장자리'));
    for(const g of guides.filter(g=>g.axis===axis))own.forEach((value,i)=>add(`guide:${axis}:${g.at}:${i}`,g.at,value-layer[axis],'보조선'));
    for(const ref of refs)anchors(ref,axis).forEach((target,j)=>own.forEach((value,i)=>add(`layer:${ref.id}:${axis}:${j}:${i}`,target,value-layer[axis],i===1&&j===1?'레이어 중심 정렬':'레이어 가장자리 정렬',ref)));
    // Equal gaps before, between or after two neighboring objects in the same row/column.
    const row=refs.filter(r=>overlaps(layer,r,other)).sort((a,b)=>a[axis]-b[axis]);
    for(let i=0;i<row.length-1;i++){
      const a=row[i],b=row[i+1],gap=b[axis]-a[axis]-a[size];
      if(gap<=0||!overlaps(a,b,other))continue;
      const pair=[a,b];
      if(gap>=layer[size])add(`space:${axis}:${a.id}:${b.id}:between`,a[axis]+a[size]+(gap-layer[size])/2,0,'같은 간격',null,'space',pair,'between');
      add(`space:${axis}:${a.id}:${b.id}:before`,a[axis]-gap-layer[size],0,'같은 간격',null,'space',pair,'before');
      add(`space:${axis}:${a.id}:${b.id}:after`,b[axis]+b[size]+gap,0,'같은 간격',null,'space',pair,'after');
    }
    candidates.sort((a,b)=>Number(b.key===previous[axis])-Number(a.key===previous[axis])||Math.abs(a.delta)-Math.abs(b.delta)||Number(a.kind==='space')-Number(b.kind==='space'));
    const winner=candidates[0];
    if(winner){winners[axis]=winner;result[axis]=winner.position;result.locks[axis]=winner.key;result.labels.push(winner.label);}
  }
  const placed={...layer,x:result.x,y:result.y};
  for(const [axis,w] of Object.entries(winners)){
    const {size,other,otherSize}=AXES[axis];
    if(w.kind==='space'){
      const [a,b]=w.pair,ordered=w.placement==='before'?[placed,a,b]:w.placement==='after'?[a,b,placed]:[a,placed,b];
      // The independently snapped other axis may move out of this row at small zoom.
      if(!ordered.every(r=>overlaps(placed,r,other)))continue;
      const cross=(Math.max(...ordered.map(r=>r[other]))+Math.min(...ordered.map(r=>r[other]+r[otherSize])))/2;
      for(let i=0;i<2;i++){const from=ordered[i][axis]+ordered[i][size],to=ordered[i+1][axis];result.gaps.push({axis,from,to,cross,value:to-from});}
      result.references.push(...w.pair);
    }else{
      const ref=w.ref;
      result.lines.push({axis,at:w.at,start:ref?Math.min(ref[other],placed[other]):0,end:ref?Math.max(ref[other]+ref[otherSize],placed[other]+placed[otherSize]):(axis==='x'?height:width)});
      if(ref)result.references.push(ref);
    }
  }
  result.references=[...new Map(result.references.map(r=>[r.id,r])).values()];
  result.labels=[...new Set(result.labels)];
  return result;
}
