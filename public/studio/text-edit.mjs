import {fontStack,textStyle} from './typography.mjs';

// Preview every keystroke; keep one undo step for each completed editing session.
export class TextEditSession {
  constructor(doc){if(doc.active?.type!=='text')throw Error('텍스트 상자를 선택해 주세요.');this.doc=doc;this.id=doc.selectedId;this.before=doc.snapshot();this.original=doc.active.text;this.closed=false;}
  get changed(){return !this.closed&&this.doc.active?.id===this.id&&this.doc.active.text!==this.original;}
  update(text){
    if(this.closed||this.doc.selectedId!==this.id)throw Error('선택한 텍스트가 바뀌었어요. 다시 선택해 주세요.');
    if(text.length>500)throw Error('문구는 최대 500자까지 입력할 수 있어요.');
    const previous={...this.doc.active};
    try{this.doc.updateLayer({text,name:text.trim().slice(0,18)||'빈 텍스트'});}catch(error){Object.assign(this.doc.active,previous);throw error;}
  }
  finish(){const changed=this.changed;if(changed)this.doc.record('문구 수정');this.closed=true;return changed;}
  cancel(){if(!this.closed)this.doc.restore(this.before);this.closed=true;}
}

export function mountTextEditing({getDoc,isBusy,draw,refresh,notify,fit}){
  const $=id=>document.getElementById(id),input=$('studioInlineText'),panel=$('studioText'),bar=$('studioTextEditingBar');
  let session=null,inline=false,composing=false;
  function begin(){if(isBusy()||getDoc()?.active?.type!=='text')return false;if(session&&(session.doc!==getDoc()||session.id!==getDoc().selectedId))finish();if(!session)session=new TextEditSession(getDoc());return true;}
  function report(error){const e=$('studioTextMessage');e.textContent=error.message;e.hidden=false;e.classList.add('is-error');$('studioInlineMessage').textContent=error.message;notify(error.message);}
  function update(value){if(!begin())return;try{session.update(value);$('studioTextMessage').hidden=true;$('studioInlineMessage').textContent='입력 즉시 반영 · Enter 줄바꿈';if(inline&&panel.value!==value)panel.value=value;draw();$('studioDirty').textContent=session.changed?'문구 입력 중 · 자동 반영':'문구 편집 중';$('studioApply').disabled=!(session.changed||getDoc().dirty);}catch(error){report(error);}}
  function finish(cancel=false){
    if(!session&&!inline)return;const current=session;session=null;inline=false;composing=false;input.hidden=true;bar.hidden=true;
    if(current){if(cancel)current.cancel();else current.finish();}fit();refresh();
  }
  function sync(){
    if(!inline)return;const d=getDoc(),l=d.active,s=textStyle(l),layout=l.textLayout,scale=$('studioBoard').clientWidth/d.width;
    Object.assign(input.style,{left:(l.x+l.width/2)*scale+'px',top:(l.y+l.height/2)*scale+'px',width:Math.max(layout.width+8,80)+'px',height:Math.max(layout.height,layout.lines.length*s.size*s.lineHeight/100)+8+'px',fontFamily:fontStack(s.fontFamily),fontSize:s.size+'px',fontWeight:String(s.weight),fontStyle:s.italic?'italic':'normal',lineHeight:String(s.lineHeight/100),letterSpacing:s.size*s.tracking/1000+'px',textAlign:s.align,color:s.color,background:'transparent',textDecoration:[s.underline?'underline':'',s.strike?'line-through':''].filter(Boolean).join(' ')||'none',padding:`0 ${layout.pad+4}px`,whiteSpace:s.wrapWidth?'pre-wrap':'pre',overflowWrap:s.wrapWidth?'anywhere':'normal',transform:`translate(-50%,-50%) rotate(${s.rotation}deg) scale(${scale})`,opacity:String(l.opacity)});
    // Native input wrapping can add a line for fallback glyphs. Keep every line visible.
    if(input.scrollHeight>input.clientHeight)input.style.height=input.scrollHeight+8+'px';
    input.scrollTop=0;
  }
  function editInline(selectAll=false){
    finish();if(!begin())return;inline=true;input.hidden=false;bar.hidden=false;input.value=getDoc().active.text;$('studioInlineMessage').textContent='입력 즉시 반영 · Enter 줄바꿈';fit();draw();input.focus({preventScroll:true});if(selectAll)input.select();else input.setSelectionRange(input.value.length,input.value.length);input.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  panel.addEventListener('focus',begin);
  panel.addEventListener('input',()=>update(panel.value));
  panel.addEventListener('blur',()=>finish());
  input.addEventListener('input',()=>update(input.value));
  input.addEventListener('blur',()=>finish());
  for(const field of [panel,input]){
    field.addEventListener('compositionstart',()=>{composing=true;});
    field.addEventListener('compositionend',()=>{composing=false;update(field.value);});
    field.addEventListener('keydown',e=>{if(e.isComposing||composing||e.keyCode===229)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(true);field.blur();}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finish();field.blur();}});
  }
  $('studioTextDone').onclick=()=>finish();
  return {editInline,finish,sync,update,get active(){return inline;},get pending(){return !!session?.changed;},get hiddenLayerId(){return inline?session?.id:null;}};
}
