import {productPhotoKey} from './product-store.mjs';
import {partitionProductPhotos} from './photo-versions.mjs';

export const COVER_VERSION='brand-cover-v1';
export function readCoverEntries(storage){
 const data=JSON.parse(storage.getItem('pf.batch-listing.v1')||'null');
 if(!data||data.version!==1||!Array.isArray(data.entries)||data.entries.length>100)throw Error('일괄 출품 목록을 읽지 못했습니다.');
 return data.entries.map((entry,i)=>{if(!entry.id||!entry.workspace?.product||typeof entry.draft?.title!=='string')throw Error('일괄 출품 데이터 형식을 확인하세요.');const key=productPhotoKey(entry.workspace.product);if(!key)throw Error('상품 사진 연결이 없습니다.');return {entry,index:i+1,key};});
}
export function coverSource(photos,key){
 const own=photos.filter(p=>p.productKey===key),current=partitionProductPhotos(own).current.filter(p=>p.selected).sort((a,b)=>a.order-b.order||a.createdAt-b.createdAt),selected=current[0];
 if(!selected)throw Error('선택된 대표사진이 없어 건너뜁니다.');
 const byId=new Map(own.map(p=>[p.id,p])),seen=new Set();let original=selected;
 while(original.kind==='edited'&&original.parentId){if(seen.has(original.id))throw Error('사진 버전 연결이 순환합니다.');seen.add(original.id);const p=byId.get(original.parentId);if(!p)throw Error('편집 전 원본을 찾을 수 없습니다.');original=p;}
 return {selected,original,current};
}
export function coverText(entry){
 const title=entry.draft.title.trim(),bracket=title.match(/^[【\[]([^】\]]+)[】\]]/),brand=(bracket?.[1]||entry.workspace.product.brand||'').trim();
 const name=title.replace(/^[【\[][^】\]]+[】\]]\s*/,'').trim()||entry.workspace.product.name;
 if(!brand||!name)throw Error('브랜드와 상품명을 확인하세요.');
 // Listing color settings may be inherited from another color variant. Avoid
 // duplicating unverified color metadata on artwork; manual entry remains available.
 return {brand,name,color:'',layout:/パンツ|トラウザー|PANTS|TROUSERS/i.test(name)?'side':'center'};
}
export function coverFingerprint(item,selected,text){return JSON.stringify([COVER_VERSION,item.key,selected.id,text.brand,text.name,text.color,text.layout]);}
export function isFinishedCover(photo){return photo?.coverVersion===COVER_VERSION;}
export function savedCoverText(photo,fallback){
 if(!isFinishedCover(photo))return fallback;
 let text=photo.coverText;
 if(!text)try{const f=JSON.parse(photo.coverFingerprint);if(f[0]===COVER_VERSION)text={brand:f[3],name:f[4],color:f[5],layout:f[6]};}catch{}
 return text&&typeof text.brand==='string'&&text.brand&&typeof text.name==='string'&&text.name&&typeof text.color==='string'&&['side','center'].includes(text.layout)?text:fallback;
}
export function canRepairCover(photo,revision){return isFinishedCover(photo)&&!photo.coverUploaded&&photo.coverBrandRevision!==revision;}
const normalize=s=>String(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[\s._'’‘®™\-]/g,'');
// These are names of the same brand, not substring guesses. In particular MM6
// is distinct from Maison Margiela and ambiguous names such as "메종" stay unmatched.
const brandAliases=[
 ['Nike','나이키','ナイキ'],['adidas','아디다스','アディダス'],['ASICS','아식스','アシックス'],
 ['Vans','반스','バンズ'],['COS','코스'],['Palace','팔라스','パレス'],
 ['Barbour','바버','バブアー'],["Levi’s",'리바이스','リーバイス'],
 ['Jennie','제니','ジェニー'],['Stone Island','스톤 아일랜드','ストーンアイランド'],
 ['New Balance','뉴발란스','ニューバランス'],['Cecilie Bahnsen','세실리에 반센','セシリーバンセン'],
 ['Peaceminusone','피스마이너스원','ピースマイナスワン'],['Jordan','조던','ジョーダン'],
 ['Human Made','휴먼 메이드','ヒューマンメイド'],['Chrome Hearts','크롬하츠','クロムハーツ'],
 ['SHUSHU/TONG','SHUSHU TONG','슈슈통','シュシュトン'],['Pokémon','포켓몬','ポケモン'],
 ['Doraemon','도라에몽','ドラえもん'],["L’ART DE L’AUTOMOBILE","L'ART"],
 ['C.P. Company','씨피 컴퍼니','シーピーカンパニー'],
 ['MM6 Maison Margiela','MM6','エムエムシックス'],['Maison Margiela','메종 마르지엘라','メゾンマルジェラ'],
 ['The North Face','노스페이스','ザノースフェイス'],['Arc’teryx','아크테릭스','アークテリクス'],
 ['Takashi Murakami','村上隆','무라카미 다카시'],['Nocta','녹타','ノクタ'],
];
const canonicalNames=new Map(brandAliases.flatMap(names=>names.map(name=>[normalize(name),normalize(names[0])])));
const canonical=s=>canonicalNames.get(normalize(s))||normalize(s);
function logoBrandName(value){
 let name=String(value??'').trim().replace(/\.(?:png|svg|jpe?g|webp)$/i,'');
 // Source filenames seen in the user's library, handled as complete patterns.
 if(/^imgi_\d+_Chrome-Hearts-Emblem(?:-\d+x\d+)?$/i.test(name))return 'Chrome Hearts';
 // Remove only separated descriptive suffixes; never broad contains matching.
 for(let i=0;i<5;i++){
  const next=name.replace(/[\s_-]+(?:logo|wordmark|emblem|로고|ロゴ|transparent|투명|black|white|블랙|화이트|흰색|검정)$/i,'').replace(/[\s_-]*\(\d+\)$/,'').trim();
  if(next===name)break;name=next;
 }
 // The library contains numbered copies (NOCTA1, 피스마이너스원1).
 // Only known names qualify, so MM6 and unrelated numbered brands are retained.
 const numbered=name.match(/^(.*?)[\s_-]*(\d+)$/);
 if(numbered&&canonicalNames.has(normalize(numbered[1])))name=numbered[1];
 return name;
}
export function matchingLogo(brand,logos){
 const key=canonical(brand);if(!key)return null;
 const matches=logos.filter(logo=>canonical(logoBrandName(logo?.name))===key);
 // Duplicate saved copies should not disable logo use. Prefer the direct name,
 // then the most recently saved version; use deterministic ties without mutation.
 matches.sort((a,b)=>Number(normalize(logoBrandName(b.name))===normalize(brand))-Number(normalize(logoBrandName(a.name))===normalize(brand))||(Number(b.createdAt)||0)-(Number(a.createdAt)||0)||((Number(b.width)||0)*(Number(b.height)||0))-((Number(a.width)||0)*(Number(a.height)||0))||String(a.id??a.name).localeCompare(String(b.id??b.name)));
 return matches[0]??null;
}
export function matchingLogoParts(brand,logos){
 return String(brand).split(/\s*[×✕]\s*|\s+[xX]\s+/u).map(name=>name.trim()).filter(Boolean).map(brand=>({brand,logo:matchingLogo(brand,logos)}));
}
export function coverRecordExtra(selected,original,fingerprint){return {kind:'edited',parentId:selected.id,sourceUrl:original.sourceUrl||selected.sourceUrl||'',selected:true,hidden:false,coverVersion:COVER_VERSION,coverFingerprint:fingerprint,coverOriginalId:original.id};}
