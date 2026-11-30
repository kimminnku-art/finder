// Logo-specific color matting at source resolution. No semantic segmentation or resampling.
const clamp=(n,min=0,max=255)=>Math.max(min,Math.min(max,n));
const quantile=(a,q)=>a.slice().sort((a,b)=>a-b)[Math.min(a.length-1,Math.floor(a.length*q))]??0;
const distance=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]));
function solve(matrix,rhs){
 const a=matrix.map((row,i)=>[...row,rhs[i]]);
 for(let k=0;k<3;k++){let pivot=k;for(let i=k+1;i<3;i++)if(Math.abs(a[i][k])>Math.abs(a[pivot][k]))pivot=i;[a[k],a[pivot]]=[a[pivot],a[k]];if(Math.abs(a[k][k])<1e-8)return null;const v=a[k][k];for(let j=k;j<4;j++)a[k][j]/=v;for(let i=0;i<3;i++)if(i!==k){const f=a[i][k];for(let j=k;j<4;j++)a[i][j]-=f*a[k][j];}}
 return a.map(row=>row[3]);
}
function fit(points,fallback){
 const matrix=Array.from({length:3},()=>[0,0,0]),rhs=Array.from({length:3},()=>[0,0,0]);
 for(const p of points){const v=[1,p.x,p.y];for(let i=0;i<3;i++){for(let j=0;j<3;j++)matrix[i][j]+=v[i]*v[j];for(let k=0;k<3;k++)rhs[k][i]+=v[i]*p.rgb[k];}}
 return rhs.map((r,k)=>solve(matrix,r)||[fallback[k],0,0]);
}
const colorAt=(plane,x,y)=>plane.map(c=>clamp(c[0]+c[1]*x+c[2]*y));
export function estimateLogoBackground(pixels,width,height){
 const points=[];const count=Math.min(192,Math.max(width,height));
 for(let side=0;side<4;side++)for(let i=0;i<count;i++){const t=count===1?0:i/(count-1),x=Math.round(side<2?t*(width-1):(side===2?0:width-1)),y=Math.round(side<2?(side===0?0:height-1):t*(height-1)),p=(y*width+x)*4;if(pixels[p+3]<250)continue;points.push({x:x/Math.max(1,width-1)-.5,y:y/Math.max(1,height-1)-.5,rgb:[pixels[p],pixels[p+1],pixels[p+2]],side});}
 if(points.length<16)return null;
 const bins=new Map();for(const p of points){const key=p.rgb.map(n=>Math.floor(n/24)).join(',');if(!bins.has(key))bins.set(key,[]);bins.get(key).push(p);}
 const cluster=[...bins.values()].sort((a,b)=>b.length-a.length)[0],base=[0,1,2].map(k=>quantile(cluster.map(p=>p.rgb[k]),.5));
 let inliers=points.filter(p=>distance(p.rgb,base)<55),plane=fit(inliers,base);
 for(let iteration=0;iteration<3;iteration++){const errors=points.map(p=>distance(p.rgb,colorAt(plane,p.x,p.y))),threshold=Math.min(18,Math.max(5,quantile(errors,.5)*3+2));inliers=points.filter((p,i)=>errors[i]<=threshold);plane=fit(inliers,base);}
 const residual=points.map(p=>distance(p.rgb,colorAt(plane,p.x,p.y))),noise=quantile(inliers.map(p=>distance(p.rgb,colorAt(plane,p.x,p.y))),.95),threshold=Math.min(18,Math.max(5,noise*1.8+2));
 const confidence=residual.filter(e=>e<=threshold).length/points.length;
 const coverage=[0,1,2,3].map(side=>{const p=points.filter(p=>p.side===side);return p.filter(p=>distance(p.rgb,colorAt(plane,p.x,p.y))<=threshold).length/Math.max(1,p.length);});
 if(confidence<.82||Math.min(...coverage)<.6||noise>12)return null;
 return {plane,confidence,noise,tolerance:Math.min(22,Math.max(4,noise*2+3)),color:colorAt(plane,0,0).map(Math.round)};
}
// Preserve white lettering inside filled badge/wordmark blocks. Work on a bounded topology map.
function protectBadgeInteriors(labels,width,height){
 const scale=Math.min(1,384/Math.max(width,height)),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale)),n=w*h,ids=new Int32Array(n),queue=new Int32Array(n),blocks=[];let component=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)ids[y*w+x]=labels[Math.min(height-1,Math.floor((y+.5)*height/h))*width+Math.min(width-1,Math.floor((x+.5)*width/w))]?-1:0;
 function flood(start,kind,id){let head=0,tail=1,minX=w,minY=h,maxX=0,maxY=0;queue[0]=start;ids[start]=id;while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1])if(j>=0&&ids[j]===kind){ids[j]=id;queue[tail++]=j;}}return {minX,minY,maxX,maxY,count:tail,id};}
 for(let i=0;i<n;i++)if(ids[i]===-1){const b=flood(i,-1,++component),bw=b.maxX-b.minX+1,bh=b.maxY-b.minY+1;if(b.count<n*.008||b.count/(bw*bh)<.75||bw<8||bh<8)continue;const ix=Math.max(1,Math.floor(bw*.05)),iy=Math.max(1,Math.floor(bh*.05));if([[b.minX+ix,b.minY+iy],[b.maxX-ix,b.minY+iy],[b.minX+ix,b.maxY-iy],[b.maxX-ix,b.maxY-iy]].every(([x,y])=>ids[y*w+x]===b.id))blocks.push(b);}
 if(!blocks.length)return;
 const protectedCells=new Uint8Array(n);
 for(let i=0;i<n;i++)if(ids[i]===0){const b=flood(i,0,-2);if(b.minX===0||b.minY===0||b.maxX===w-1||b.maxY===h-1)continue;if(!blocks.some(block=>b.minX>block.minX&&b.minY>block.minY&&b.maxX<block.maxX&&b.maxY<block.maxY))continue;for(let k=0;k<b.count;k++){const p=queue[k],x=p%w,y=Math.floor(p/w);for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++)protectedCells[yy*w+xx]=1;}}
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(protectedCells[Math.min(h-1,Math.floor(y*h/height))*w+Math.min(w-1,Math.floor(x*w/width))])labels[y*width+x]=3;
}
export function autoMatteLogo(pixels,width,height,{inPlace=false,onProgress=()=>{}}={}){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>32000000||pixels.length!==width*height*4)throw Error('로고 이미지 크기를 확인해 주세요.');
 const total=width*height;let transparent=0,visible=0;
 for(let i=3;i<pixels.length;i+=4){if(pixels[i]<250)transparent++;if(pixels[i]>0)visible++;}
 const unchanged=reason=>({pixels:inPlace?pixels:pixels.slice(),status:reason});
 if(!visible)return unchanged('empty');
 // Existing transparent artwork already has its intended matte. Never key its foreground colors again.
 if(transparent/total>.005)return unchanged('transparent');
 onProgress('배경색과 밝기 차이를 분석하는 중…');const bg=estimateLogoBackground(pixels,width,height);
 if(!bg)return unchanged('uncertain');
 const {plane,tolerance}=bg,dx=1/Math.max(1,width-1),dy=1/Math.max(1,height-1),labels=new Uint8Array(total),contrasts=[];
 const stride=Math.max(1,Math.floor(total/20000));let background=0,foreground=0;
 for(let y=0;y<height;y++){const b=colorAt(plane,-.5,y*dy-.5);for(let x=0;x<width;x++){const i=y*width+x,p=i*4;const d=Math.max(Math.abs(pixels[p]-clamp(b[0]+plane[0][1]*x*dx)),Math.abs(pixels[p+1]-clamp(b[1]+plane[1][1]*x*dx)),Math.abs(pixels[p+2]-clamp(b[2]+plane[2][1]*x*dx)));if(d<=tolerance||pixels[p+3]===0){labels[i]=0;background++;}else{labels[i]=1;foreground++;if(i%stride===0)contrasts.push(d);}}}
 if(foreground<Math.max(1,total*.00001)||background<total*.03)return unchanged('uncertain');
 protectBadgeInteriors(labels,width,height);
 const contrast=quantile(contrasts,.7),coreThreshold=Math.max(tolerance+8,contrast*.97);
 onProgress('글자와 가는 선을 보존하는 중…');let cores=0;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=y*width+x;if(!labels[i]||labels[i]===3)continue;const p=i*4,b=colorAt(plane,x*dx-.5,y*dy-.5);const d=distance([pixels[p],pixels[p+1],pixels[p+2]],b),same=j=>j>=0&&j<total&&labels[j]>0&&Math.max(Math.abs(pixels[p]-pixels[j*4]),Math.abs(pixels[p+1]-pixels[j*4+1]),Math.abs(pixels[p+2]-pixels[j*4+2]))<=2;const stable=(x>0&&same(i-1)||x<width-1&&same(i+1))&&(y>0&&same(i-width)||y<height-1&&same(i+width));if(d>=coreThreshold||(d>tolerance+8&&stable)){labels[i]=2;cores++;}}
 if(!cores)return unchanged('uncertain');
 // Only edge pixels need a nearby foreground estimate. Keep solid interiors byte-exact.
 const offsets=[];for(let y=-6;y<=6;y++)for(let x=-6;x<=6;x++)if(x*x+y*y<=36&&x*x+y*y>0)offsets.push({x,y,d:x*x+y*y});offsets.sort((a,b)=>a.d-b.d);
 const out=inPlace?pixels:pixels.slice();let refined=0,removed=0;
 // In-place processing reads RGB of core pixels only; core colors never change.
 for(let y=0;y<height;y++){
  if(y%256===0)onProgress('가장자리의 배경색을 정리하는 중… '+Math.round(y/height*100)+'%');
  for(let x=0;x<width;x++){const i=y*width+x,p=i*4;if(!labels[i]){out[p]=out[p+1]=out[p+2]=out[p+3]=0;removed++;continue;}if(labels[i]===2||labels[i]===3)continue;
   const b=colorAt(plane,x*dx-.5,y*dy-.5),c=[pixels[p],pixels[p+1],pixels[p+2]];let best=null,score=Infinity;
   for(const o of offsets){const xx=x+o.x,yy=y+o.y;if(xx<0||yy<0||xx>=width||yy>=height)continue;const j=yy*width+xx;if(labels[j]!==2)continue;const q=j*4,v=[pixels[q]-b[0],pixels[q+1]-b[1],pixels[q+2]-b[2]],den=v[0]**2+v[1]**2+v[2]**2;if(den<64)continue;const alpha=clamp(((c[0]-b[0])*v[0]+(c[1]-b[1])*v[1]+(c[2]-b[2])*v[2])/den,0,1);const error=Math.max(...c.map((n,k)=>Math.abs(n-b[k]-alpha*v[k]))),next=error+Math.sqrt(o.d)*.12;if(next<score){score=next;best={alpha,error};}if(error<.6)break;}
   if(best&&(best.error<=Math.max(12,bg.noise*3+5)||best.alpha<.2)&&best.alpha<.995){const a=best.alpha;out[p+3]=Math.round(pixels[p+3]*a);for(let k=0;k<3;k++)out[p+k]=a>.001?clamp((c[k]-b[k]*(1-a))/a):0;refined++;}else if(!best&&distance(c,b)<=tolerance+8){out[p]=out[p+1]=out[p+2]=out[p+3]=0;removed++;}
  }
 }
 return {pixels:out,status:'done',background:bg.color,confidence:bg.confidence,removed,refined};
}
