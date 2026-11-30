import {layoutGuides} from './smart-alignment.mjs';

// DOM-only guides: never included in LayerDocument.draw/frame or saved images.
export function mountAlignmentGuides(board,root,status){
  function node(className,style,text){const el=document.createElement('span');el.className=className;Object.assign(el.style,style);if(text)el.textContent=text;root.append(el);return el;}
  return function render(doc,mode,alignment){
    root.replaceChildren();status.hidden=!alignment?.labels?.length;
    status.textContent=alignment?.labels?.join(' · ')||'';
    if(!doc)return;
    const sx=board.clientWidth/doc.width,sy=board.clientHeight/doc.height;
    const line=(g,kind)=>{const vertical=g.axis==='x';node('alignment-line '+kind+(vertical?' vertical':' horizontal'),vertical?{left:g.at*sx+'px',top:(g.start??0)*sy+'px',height:((g.end??doc.height)-(g.start??0))*sy+'px'}:{top:g.at*sy+'px',left:(g.start??0)*sx+'px',width:((g.end??doc.width)-(g.start??0))*sx+'px'});};
    layoutGuides(doc.width,doc.height,mode).forEach(g=>line(g,'layout'));
    for(const r of alignment?.references||[])node('alignment-reference',{left:r.x*sx+'px',top:r.y*sy+'px',width:r.width*sx+'px',height:r.height*sy+'px'});
    for(const g of alignment?.lines||[])line(g,'active');
    for(const g of alignment?.gaps||[]){const horizontal=g.axis==='x',length=(g.to-g.from)*(horizontal?sx:sy);if(length<1)continue;const bar=node('alignment-gap '+(horizontal?'horizontal':'vertical'),horizontal?{left:g.from*sx+'px',top:g.cross*sy+'px',width:length+'px'}:{top:g.from*sy+'px',left:g.cross*sx+'px',height:length+'px'});const label=document.createElement('span');label.className='alignment-gap-label';label.textContent=Math.round(g.value)+' px';bar.append(label);}
  };
}
