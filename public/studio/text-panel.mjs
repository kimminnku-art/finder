import {FONT_OPTIONS,TEXT_DEFAULTS,DEFAULT_TEXT_COLOR,textStyle,fontStack,loadFontFile,ensureFont,BUNDLED_FONTS} from './typography.mjs';

export function mountTextPanel({getDoc,act,notify,setBusy,isBusy,switchTool,finishText,editInline}){
  const root=document.getElementById('studioTextSection'),$=id=>document.getElementById(id);
  root.innerHTML=`<div class="studio-section-title"><h3>문자 · 문단</h3><span id="studioTextScope">텍스트 레이어 전체</span></div>
    <p id="studioTextMessage" class="text-message" role="status" aria-live="polite" hidden></p><label for="studioText">문구 · 입력 즉시 자동 반영</label><textarea id="studioText" rows="3" maxlength="500" placeholder="오늘의 기록"></textarea>
    <div class="text-font-row"><label for="studioFontFamily">글꼴</label><button id="studioFontImport" class="text-button">폰트 파일 불러오기</button></div>
    <select id="studioFontFamily" aria-label="글꼴"></select><input id="studioFontFile" type="file" accept=".ttf,.otf,.woff,.woff2" hidden>
    <p class="studio-note font-note">한글·일본어 폰트 ${BUNDLED_FONTS.length}종이 기본 제공돼요. 지원하지 않는 글자는 대체 표시됩니다. 직접 불러온 폰트만 이 탭에서 사용됩니다.</p>
    <div class="text-settings-grid"><label>글자 크기 · px<input id="studioFont" type="number" min="6" max="1000" step="0.1" value="64"></label>
    <label>굵기<select id="studioWeight"><option value="300">가늘게 300</option><option value="400">보통 400</option><option value="500">중간 500</option><option value="600">약간 굵게 600</option><option value="700" selected>굵게 700</option><option value="800">더 굵게 800</option><option value="900">아주 굵게 900</option></select></label></div>
    <div class="text-style-buttons" role="group" aria-label="문자 스타일"><button data-text-flag="bold" aria-label="굵게" aria-pressed="true"><b>B</b></button><button data-text-flag="italic" aria-label="기울임" aria-pressed="false"><i>I</i></button><button data-text-flag="underline" aria-label="밑줄" aria-pressed="false"><u>U</u></button><button data-text-flag="strike" aria-label="취소선" aria-pressed="false"><s>S</s></button></div>
    <label>문단 정렬 · 상자 안에서</label><div class="text-align-buttons" role="group" aria-label="문단 정렬"><button data-text-align="left" aria-pressed="true">왼쪽</button><button data-text-align="center" aria-pressed="false">가운데</button><button data-text-align="right" aria-pressed="false">오른쪽</button></div>
    <div class="text-settings-grid"><label>자간 · ‰<input id="studioTracking" type="number" min="-100" max="500" step="10" value="0"></label><label>줄 간격 · %<input id="studioLeading" type="number" min="80" max="300" step="5" value="125"></label>
    <label>줄바꿈 너비 · px<input id="studioWrap" type="number" min="0" max="8000" step="1" value="0"></label><label>회전 · °<input id="studioRotation" type="number" min="-180" max="180" step="1" value="0"></label></div>
    <p class="studio-note">너비 0은 자동 너비예요. 너비를 정하면 줄바꿈과 문단 정렬이 적용됩니다. 회전 0°는 수평입니다.</p>
    <div class="text-color-row"><label for="studioTextColor">글자 색</label><input id="studioTextColor" type="color" value="${DEFAULT_TEXT_COLOR}"><input id="studioTextHex" aria-label="글자 색 HEX" value="${DEFAULT_TEXT_COLOR}" maxlength="7"></div>
    <div class="text-background-settings"><label class="text-background-toggle"><input id="studioTextBackgroundEnabled" type="checkbox">배경색 넣기</label><div class="text-color-row"><label for="studioTextBackgroundColor">배경색</label><input id="studioTextBackgroundColor" type="color" value="#ffffff"><input id="studioTextBackgroundHex" type="text" aria-label="텍스트 배경색 HEX" value="#ffffff" maxlength="7"></div><p class="studio-note">체크를 해제하면 투명해요. 텍스트 상자 전체에 적용됩니다.</p></div>
    <div class="text-footer-actions"><button id="studioTextReset" class="secondary">서식 초기화</button><button id="studioTextApply" class="secondary">상자에서 수정</button></div>
    <p class="studio-note">선택한 텍스트 전체에 적용돼요. 사진 중앙 배치는 위의 정렬 버튼을 사용하세요.</p>`;
  const systemGroup=document.createElement('optgroup'),bundledGroup=document.createElement('optgroup');systemGroup.label='기기 기본 글꼴';bundledGroup.label='무료 한글·일본어 폰트 · 기본 제공';$('studioFontFamily').append(bundledGroup,systemGroup);
  for(const [key,name,stack] of FONT_OPTIONS){const o=document.createElement('option');o.value=key;o.textContent=name;o.style.fontFamily=stack;(BUNDLED_FONTS.some(f=>f.key===key)?bundledGroup:systemGroup).append(o);}
  $('studioFontFamily').value='system';
  const fields={fontFamily:'studioFontFamily',weight:'studioWeight',size:'studioFont',tracking:'studioTracking',lineHeight:'studioLeading',wrapWidth:'studioWrap',rotation:'studioRotation',color:'studioTextColor'};
  function report(message,error=true){const e=$('studioTextMessage');e.textContent=message;e.hidden=false;e.classList.toggle('is-error',error);notify(message,error);}
  function read(){
    const p={};for(const [key,id] of Object.entries(fields))p[key]=['fontFamily','color'].includes(key)?$(id).value:Number($(id).value);
    p.backgroundColor=$('studioTextBackgroundEnabled').checked?$('studioTextBackgroundColor').value:null;
    p.bold=p.weight>=600;
    for(const key of ['italic','underline','strike'])p[key]=root.querySelector(`[data-text-flag="${key}"]`).getAttribute('aria-pressed')==='true';
    p.align=root.querySelector('[data-text-align][aria-pressed="true"]').dataset.textAlign;
    for(const [key,min,max] of [['size',6,1000],['weight',300,900],['tracking',-100,500],['lineHeight',80,300],['wrapWidth',0,8000],['rotation',-180,180]])if(!Number.isFinite(p[key])||p[key]<min||p[key]>max)throw Error('입력란에 표시된 범위 안의 숫자로 설정해 주세요.');
    return p;
  }
  function content(){const text=$('studioText').value;if(text.length>500)throw Error('문구를 1~500자로 입력해 주세요.');return {text,name:text.trim().slice(0,18)||'빈 텍스트'};}
  function apply(label='텍스트 서식',extra={}){
    if(isBusy())return;
    const d=getDoc();if(d?.active?.type!=='text')return;
    try{$('studioTextMessage').hidden=true;const p={...read(),...content(),...extra},old=d.active,cx=old.x+old.width/2,cy=old.y+old.height/2,rotated=p.rotation!==(old.rotation||0);
      act(label,()=>{d.updateLayer(p);if(rotated)d.updateLayer({x:cx-d.active.width/2,y:cy-d.active.height/2});});
    }catch(e){report(e.message);refresh();}
  }
  function refresh(){
    const l=getDoc()?.active,active=l?.type==='text';root.closest('.studio-properties').classList.toggle('text-active',active);
    $('studioTextScope').textContent=active?'텍스트 전체에 적용':'새 텍스트 설정';
    $('studioTextApply').textContent=active?'상자에서 수정':'텍스트 추가';
    if(active){const s=textStyle(l);if($('studioText').value!==l.text)$('studioText').value=l.text;
      for(const [key,id] of Object.entries(fields))$(id).value=s[key];
      $('studioTextHex').value=s.color;
      $('studioTextBackgroundEnabled').checked=!!s.backgroundColor;
      $('studioTextBackgroundColor').value=s.backgroundColor||'#ffffff';
      $('studioTextBackgroundHex').value=s.backgroundColor||'#ffffff';
      for(const b of root.querySelectorAll('[data-text-flag]'))b.setAttribute('aria-pressed',String(b.dataset.textFlag==='bold'?s.weight>=600:s[b.dataset.textFlag]));
      for(const b of root.querySelectorAll('[data-text-align]'))b.setAttribute('aria-pressed',String(b.dataset.textAlign===s.align));
    }
    $('studioText').style.fontFamily=fontStack($('studioFontFamily').value);
    for(const e of root.querySelectorAll('button,input,select,textarea'))e.disabled=isBusy();
  }
  for(const [key,id] of Object.entries(fields)){
    $(id).addEventListener('change',async()=>{
      if(key==='fontFamily'){finishText();const d=getDoc(),layerId=d?.selectedId,wanted=$(id).value;report('글꼴을 불러오는 중…',false);setBusy(true);try{await ensureFont(wanted);setBusy(false);if(getDoc()===d&&d?.selectedId===layerId){$(id).value=wanted;apply('글꼴 변경');$('studioText').style.fontFamily=fontStack(wanted);}}catch(error){report(error.message);}finally{setBusy(false);}return;}
      if(key==='color')$('studioTextHex').value=$(id).value;apply();});
    if($(id).type==='number')$(id).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$(id).blur();}});
  }
  for(const b of root.querySelectorAll('[data-text-flag]'))b.onclick=()=>{
    const key=b.dataset.textFlag,next=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(next));
    if(key==='bold')$('studioWeight').value=next?'700':'400';apply('문자 스타일');
  };
  for(const b of root.querySelectorAll('[data-text-align]'))b.onclick=()=>{for(const a of root.querySelectorAll('[data-text-align]'))a.setAttribute('aria-pressed',String(a===b));apply('문단 정렬');};
  $('studioTextHex').onchange=()=>{const hex=$('studioTextHex').value.trim();if(!/^#[\da-f]{6}$/i.test(hex)){report('색상은 #RRGGBB 형식으로 입력해 주세요.');$('studioTextHex').value=$('studioTextColor').value;return;}$('studioTextColor').value=hex;apply('글자 색상');};
  $('studioTextBackgroundEnabled').onchange=()=>apply('텍스트 배경색 변경');
  $('studioTextBackgroundColor').onchange=()=>{$('studioTextBackgroundEnabled').checked=true;$('studioTextBackgroundHex').value=$('studioTextBackgroundColor').value;apply('텍스트 배경색 변경');};
  $('studioTextBackgroundHex').onchange=()=>{const hex=$('studioTextBackgroundHex').value.trim();if(!/^#[\da-f]{6}$/i.test(hex)){report('배경색은 #RRGGBB 형식으로 입력해 주세요.');$('studioTextBackgroundHex').value=$('studioTextBackgroundColor').value;return;}$('studioTextBackgroundColor').value=hex;$('studioTextBackgroundEnabled').checked=true;apply('텍스트 배경색 변경');};
  $('studioTextReset').onclick=()=>{if(getDoc()?.active?.type==='text')apply('텍스트 서식 초기화',TEXT_DEFAULTS);};
  $('studioTextApply').onclick=()=>{try{if(getDoc()?.active?.type==='text'){editInline();return;}else{const p=read(),t=content();act('텍스트 추가',()=>getDoc().addText(t.text,p.size,p.color,p));}switchTool('move');}catch(e){report(e.message);}};
  $('studioText').addEventListener('keydown',e=>{if(!e.isComposing&&(e.ctrlKey||e.metaKey)&&['b','i','u'].includes(e.key.toLowerCase())){e.preventDefault();const key={b:'bold',i:'italic',u:'underline'}[e.key.toLowerCase()];root.querySelector(`[data-text-flag="${key}"]`).click();}});
  $('studioFontImport').onclick=()=>$('studioFontFile').click();
  $('studioFontFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f||isBusy())return;finishText();const d=getDoc(),id=d?.selectedId;setBusy(true);
    try{const font=await loadFontFile(f),option=document.createElement('option');option.value=font.key;option.textContent=font.name+' · 내 폰트';$('studioFontFamily').append(option);setBusy(false);
      if(getDoc()===d&&d?.selectedId===id){$('studioFontFamily').value=font.key;apply('폰트 불러오기');}
      report('폰트를 불러왔어요. 이 탭에서 편집과 이미지 저장에 사용할 수 있어요.',false);
    }catch(error){report(error.message);}finally{setBusy(false);}
  };
  return {refresh,create(){const p=read();getDoc().addText('텍스트를 입력하세요',Math.max(6,Math.min(1000,Math.round(getDoc().width/24))),p.color,p);}};
}
