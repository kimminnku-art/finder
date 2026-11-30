import {FASHION_ALIASES,BRAND_CATEGORIES} from './brand-catalog.mjs';
import {mountLogoCutout} from './logo-cutout.mjs';
import {mountLogoLibrary,logoStorageError} from './logo-library.mjs';
import {prepareSearchLogoRecord} from './logo-search-save.mjs';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const ALIASES = Object.freeze({
  '나이키':'Nike','아디다스':'Adidas','뉴발란스':'New Balance','푸마':'Puma','리복':'Reebok',
  '노스페이스':'The North Face','파타고니아':'Patagonia','언더아머':'Under Armour','아식스':'Asics',
  '컨버스':'Converse','반스':'Vans','휠라':'Fila','리바이스':'Levis','라코스테':'Lacoste',
  '유니클로':'Uniqlo','자라':'Zara','무신사':'Musinsa','스투시':'Stussy','슈프림':'Supreme',
  '샤넬':'Chanel','구찌':'Gucci','프라다':'Prada','루이비통':'Louis Vuitton','디올':'Dior',
  '버버리':'Burberry','발렌시아가':'Balenciaga','에르메스':'Hermes','폴로':'Polo Ralph Lauren',
  '랄프로렌':'Ralph Lauren','스톤아일랜드':'Stone Island','몽클레르':'Moncler',
  '애플':'Apple','삼성':'Samsung','엘지':'LG','네이버':'Naver','카카오':'Kakao',
  '스타벅스':'Starbucks','맥도날드':'McDonalds','코카콜라':'Coca Cola','펩시':'Pepsi',
  '현대':'Hyundai','기아':'Kia','토요타':'Toyota','벤츠':'Mercedes Benz','테슬라':'Tesla',
  ...FASHION_ALIASES
});

export function normalizeBrand(value) {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!name || name.length > 80 || /[<>\r\n]/.test(name)) throw Error('브랜드명을 1~80자로 입력해 주세요.');
  return {name, query: ALIASES[name.replace(/\s+/g, '').toLowerCase()] || name};
}

// Only a complete, single logo request is routed here; other edit commands keep
// their existing parser and cannot silently lose clauses or negation.
export function parseLogoRequest(value) {
  const text = String(value ?? '').trim();
  const match = text.match(/^(.+?)\s*(?:의\s*)?(?:로고|logo)(?:를|을)?\s*(?:추가(?:해\s*줘|해\s*주세요)?|넣어\s*(?:줘|주세요)|찾아\s*(?:줘|주세요)|검색)(?:\s*[.!])?$/i);
  if (!match) return null;
  let name = match[1].trim().replace(/의$/, '').trim().replace(/^["“']|["”']$/g, '');
  if (/[,;\n]|그리고|하지|말고|말아|않|밝게|어둡게|바꿔|지워|추가|넣어/.test(name)) return null;
  try { return normalizeBrand(name).name; } catch { return null; }
}

export function commonsImageURL(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      ['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(url.hostname) ? url.href : null;
  } catch { return null; }
}

function sourceURL(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'commons.wikimedia.org' && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}

export function logoCandidates(data, brand='') {
  if (data?.error) throw Error('로고 검색 서비스가 요청을 처리하지 못했어요. 잠시 후 다시 검색해 주세요.');
  const pages = data?.query?.pages ?? [];
  if (!Array.isArray(pages)) throw Error('로고 검색 응답을 읽을 수 없어요. 다시 시도해 주세요.');
  const normalize=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const needle=normalize(brand);
  const rank=page=>{const name=page.title.replace(/^File:/,'').replace(/\.(svg|png|jpe?g|webp)$/i,'');const title=normalize(name),bare=normalize(name.replace(/logo(?:type)?|wordmark|\d{4}/gi,''));return (needle&&bare===needle?40:needle&&title.includes(needle)?20:0)+(page.imageinfo?.[0]?.mime==='image/svg+xml'?2:0);};
  return pages.slice().sort((a,b)=>rank(b)-rank(a)||(a.index||0)-(b.index||0)).flatMap(page => {
    const info = page.imageinfo?.[0];
    if (!info || !/logo|logotype|wordmark|로고/i.test(page.title) ||
        !['image/svg+xml','image/png','image/jpeg','image/webp'].includes(info.mime)) return [];
    // SVGs are rendered by Commons as raster thumbnails, never executed inline.
    const image = commonsImageURL(info.thumburl || (info.mime !== 'image/svg+xml' ? info.url : ''));
    const source = sourceURL(info.descriptionurl);
    if (!image || !source) return [];
    return [{id:page.pageid, title:page.title.replace(/^File:/,''), image, source,
      license:String(info.extmetadata?.LicenseShortName?.value || '출처에서 확인'),
      width:info.thumbwidth || info.width, height:info.thumbheight || info.height}];
  }).slice(0,12);
}

export async function searchLogos(brand, {signal, fetcher=fetch}={}) {
  const {query} = normalizeBrand(brand);
  const params = new URLSearchParams({action:'query',generator:'search',
    gsrsearch:`${query.replace(/["|:]/g,' ')} logo filetype:bitmap|drawing`,
    gsrnamespace:'6',gsrlimit:'12',prop:'imageinfo',iiprop:'url|mime|size|extmetadata',
    iiextmetadatafilter:'LicenseShortName',iiurlwidth:'1000',format:'json',formatversion:'2',origin:'*'});
  const response = await fetcher(`${COMMONS}?${params}`, {signal,credentials:'omit'});
  if (!response.ok) throw Error(response.status === 429 ? '검색이 잠시 몰렸어요. 잠시 후 다시 시도해 주세요.' : '로고 검색에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
  return logoCandidates(await response.json(),query);
}

export async function downloadLogo(candidate, brand, signal) {
  const url = commonsImageURL(candidate.image);
  if (!url) throw Error('사용할 수 없는 로고 이미지 주소입니다.');
  const response = await fetch(url, {signal,credentials:'omit'});
  if (!response.ok) throw Error('이 로고를 불러오지 못했어요. 다른 후보를 선택하거나 파일을 불러와 주세요.');
  if (Number(response.headers.get('content-length')) > 5*1024*1024) throw Error('로고 파일이 너무 커요. 다른 후보를 선택해 주세요.');
  const blob = await response.blob();
  if (blob.size > 5*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(blob.type)) throw Error('편집 가능한 로고 이미지를 받지 못했어요. 다른 후보를 선택해 주세요.');
  if (signal?.aborted) throw new DOMException('취소됨','AbortError');
  return new File([blob], `${brand} 로고.${blob.type.split('/')[1]}`, {type:blob.type});
}

export function mountLogoPicker({insert,onChange=()=>{},services={}}) {
  const searchService=services.search||searchLogos,downloadService=services.download||downloadLogo;
  const dialog = document.createElement('dialog');
  dialog.id = 'brandLogoDialog'; dialog.className = 'brand-logo-dialog';
  dialog.setAttribute('aria-labelledby','brandLogoTitle');
  dialog.innerHTML = `<div class="brand-logo-heading"><div><span class="brand-eyebrow">BRAND LIBRARY</span><h2 id="brandLogoTitle">브랜드 로고 추가</h2></div><button class="icon-btn" id="brandLogoClose" aria-label="로고 검색 닫기">✕</button></div>
    <p class="brand-logo-intro">브랜드를 찾고, 원하는 로고를 사진 위에 올려 보세요.</p>
    <details id="myLogoLibrary" class="logo-library" open><summary>내 로고 보관함</summary><section id="logoLibraryContent" aria-label="내 로고 보관함"></section></details>
    <form id="brandLogoForm"><label for="brandLogoQuery">브랜드명</label><div class="brand-search-row"><input id="brandLogoQuery" maxlength="80" placeholder="예: 폴로, 라코스테, 메종 마르지엘라" autocomplete="off" required><button class="primary" type="submit" id="brandLogoSearch">로고 검색</button></div></form>
    <details id="brandCatalog" class="brand-catalog" open><summary>브랜드별로 찾아보기 <span>패션 · 럭셔리 · 스포츠</span></summary><div id="brandCategories" class="brand-categories" role="group" aria-label="브랜드 분류"></div><div id="brandShortcuts" class="brand-examples" role="group" aria-label="브랜드 바로 검색"></div></details>
    <p id="brandLogoStatus" class="brand-logo-status" role="status" aria-live="polite">한글 또는 영문 브랜드명을 입력해 주세요.</p>
    <div id="brandLogoResults" class="brand-logo-grid" aria-busy="false"></div>
    <div class="brand-logo-help"><p>검색 결과에는 다른 브랜드나 과거 로고가 섞일 수 있어요. 미리보기와 출처를 확인하고 선택하세요.</p><p>검색어는 Wikimedia Commons로 전송됩니다. 편집 중인 사진은 전송하지 않습니다.</p></div>
    <section id="brandLogoManual" class="brand-logo-manual" aria-label="직접 찾은 로고 누끼 따기"></section>`;
  document.body.append(dialog);
  const $ = id => dialog.querySelector('#'+id);
  const query = $('brandLogoQuery'), results = $('brandLogoResults'), status = $('brandLogoStatus');
  let controller = null, generation = 0, inserting = false;
  const library=mountLogoLibrary({root:$('logoLibraryContent'),add,lock,isBusy:()=>inserting});
  const manual=mountLogoCutout({root:$('brandLogoManual'),add,save:record=>library.save(record),lock,announce,isBusy:()=>inserting,onChange});
  query.addEventListener('input',()=>manual.webSearch(query.value));
  function showCategory(category){
    $('brandShortcuts').replaceChildren();
    for(const button of $('brandCategories').children)button.setAttribute('aria-pressed',String(button.dataset.category===category.id));
    for(const name of category.brands){const button=document.createElement('button');button.type='button';button.textContent=name;button.onclick=()=>{query.value=name;$('brandCatalog').open=false;search();};$('brandShortcuts').append(button);}
  }
  for(const category of BRAND_CATEGORIES){const button=document.createElement('button');button.type='button';button.textContent=category.label;button.dataset.category=category.id;button.onclick=()=>showCategory(category);$('brandCategories').append(button);}
  showCategory(BRAND_CATEGORIES[0]);
  function announce(text, error=false) {status.textContent=text;status.classList.toggle('is-error',error);}
  function cancelRequest(){controller?.abort();controller=null;generation++;results.setAttribute('aria-busy','false');}
  function lock(value){inserting=value;for(const el of dialog.querySelectorAll('button,input'))el.disabled=value||el.dataset.unavailable==='true';onChange();}
  function close(){if(inserting)return;if(manual.getState().dirty&&!confirm('보관하거나 사진에 적용하지 않은 로고가 있습니다. 로고 편집을 닫을까요?'))return;cancelRequest();dialog.close();onChange();}
  $('brandLogoClose').onclick=close;
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  dialog.addEventListener('close',()=>{cancelRequest();library.close();onChange();});
  async function add(file, name, metadata, presetOptions={}){
    lock(true);announce('로고를 편집 가능한 레이어로 추가하고 있어요…');
    try {await insert(file, {name,metadata,...presetOptions});dialog.close();return true;}
    catch(e){announce(e.message || '로고를 추가하지 못했어요. 다시 시도해 주세요.',true);return false;}
    finally{lock(false);}
  }
  async function choose(candidate, brand){
    if(inserting)return;cancelRequest();controller=new AbortController();const active=controller;
    lock(true);announce('로고 이미지를 불러오고 있어요…');
    const timer=setTimeout(()=>active.abort(),25000);
    try {const file=await downloadService(candidate,brand,active.signal);await add(file,`${brand} 로고`,{source:candidate.source,title:candidate.title,license:candidate.license});}
    catch(e){announce(e.name==='AbortError'?'로고 불러오기가 지연되고 있어요. 다시 시도해 주세요.':e.message || '로고를 불러오지 못했어요.',true);}
    finally{clearTimeout(timer);lock(false);}
  }
  async function saveCandidate(candidate,brand,button){
    if(inserting||button.dataset.unavailable==='true')return;cancelRequest();controller=new AbortController();const active=controller;
    lock(true);announce('검색한 로고를 내 로고 보관함에 저장하고 있어요…');
    const timer=setTimeout(()=>active.abort(),25000);
    try{
      const file=await downloadService(candidate,brand,active.signal);clearTimeout(timer);
      const record=await prepareSearchLogoRecord(file,brand,candidate);
      if(active.signal.aborted)throw new DOMException('취소됨','AbortError');
      await library.save(record);
      button.dataset.unavailable='true';button.textContent='보관함에 저장됨';
      $('myLogoLibrary').open=true;
      announce('‘'+record.name+'’ 로고를 보관했어요. 위 내 로고 보관함에서 다음 사진에도 사용할 수 있어요.');
    }catch(e){announce(e.name==='AbortError'?'로고 불러오기가 지연되고 있어요. 다시 시도해 주세요.':logoStorageError(e),true);}
    finally{clearTimeout(timer);lock(false);}
  }
  async function search(){
    if(inserting)return;
    let brand;try{brand=normalizeBrand(query.value).name;}catch(e){announce(e.message,true);return;}
    $('brandCatalog').open=false;
    manual.webSearch(query.value);
    cancelRequest();controller=new AbortController();const active=controller, id=generation;
    results.replaceChildren();results.setAttribute('aria-busy','true');announce(`‘${brand}’ 로고를 찾고 있어요…`);
    const timer=setTimeout(()=>active.abort(),20000);
    try {
      const candidates=await searchService(brand,{signal:active.signal});
      if(id!==generation||!dialog.open)return;
      announce(candidates.length?`‘${brand}’ 검색 결과 ${candidates.length}개 · 원하는 로고를 선택하세요.`:'로고를 찾지 못했어요. 아래 ‘직접 찾은 로고 누끼 따기’에서 이미지를 찾고 파일을 불러오세요.');
      for(const candidate of candidates){
        const card=document.createElement('article');card.className='brand-logo-card';
        const select=document.createElement('button');select.type='button';select.className='brand-logo-select';select.setAttribute('aria-label',candidate.title+' 추가');
        const preview=document.createElement('div');preview.className='brand-logo-preview';
        const img=document.createElement('img');img.src=candidate.image;img.alt=candidate.title;img.referrerPolicy='no-referrer';img.loading='lazy';
        img.onerror=()=>{select.dataset.unavailable='true';select.disabled=true;preview.textContent='미리보기를 불러오지 못했어요';};
        preview.append(img);const title=document.createElement('span');title.className='brand-logo-name';title.textContent=candidate.title;
        const action=document.createElement('span');action.className='brand-logo-action';action.textContent='＋ 사진에 추가';select.append(preview,title,action);select.onclick=()=>choose(candidate,brand);
        const source=document.createElement('a');source.href=candidate.source;source.target='_blank';source.rel='noopener noreferrer';source.textContent='출처 · '+candidate.license+' ↗';
        const save=document.createElement('button');save.type='button';save.className='secondary';save.textContent='내 로고 보관함에 저장';save.setAttribute('aria-label',candidate.title+' 내 로고 보관함에 저장');save.onclick=()=>saveCandidate(candidate,brand,save);
        card.append(select,save,source);results.append(card);
      }
    }catch(e){if(id===generation&&dialog.open)announce(e.name==='AbortError'?'검색이 지연되고 있어요. 잠시 후 다시 시도해 주세요.':e.message || '검색에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.',true);}
    finally{clearTimeout(timer);if(id===generation)results.setAttribute('aria-busy','false');}
  }
  $('brandLogoForm').onsubmit=e=>{e.preventDefault();search();};
  return {getState(){const state=manual.getState();return {dirty:!!(dialog.open&&state.dirty),busy:inserting||state.busy};},open(brand=''){cancelRequest();manual.reset();manual.webSearch(brand);library.refresh();query.value=brand;results.replaceChildren();$('brandCatalog').open=!brand;announce('브랜드를 선택하거나 한글·영문 이름으로 검색해 주세요.');dialog.showModal();onChange();query.focus();if(brand)search();}};
}
