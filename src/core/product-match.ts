import {productBrands,canonicalBrand} from './brands';
import {modelLabel} from './listing';
import type {Product,Match} from './types';
export function verifiedCandidateSpecifications(product:Product,candidate:Product|null){return candidate&&compareProducts(product,candidate).status==='정확히 일치'?candidate.research?.specifications||[]:[];}

type Check={label:string;left:string;right:string;state:'same'|'different'|'unknown';note:string};
const compact=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const text=(p:Product)=>[p.name,p.originalName,p.englishName,p.koreanName].filter(Boolean).join(' ');
const colors:[RegExp,string][]=[[/dark\s*gr[ae]y|다크\s*그레이|ダークグレー/gi,'darkgrey'],[/light\s*gr[ae]y|라이트\s*그레이|ライトグレー/gi,'lightgrey'],[/\bblack\b|블랙|ブラック|검정|黒/gi,'black'],[/\bwhite\b|화이트|ホワイト|흰색|白/gi,'white'],[/\bgr[ae]y\b|그레이|グレー|회색/gi,'grey'],[/\bnavy\b|네이비|ネイビー/gi,'navy'],[/\bbrown\b|브라운|ブラウン|갈색/gi,'brown'],[/\bred\b|레드|レッド|빨강/gi,'red'],[/\bblue\b|블루|ブルー|파랑/gi,'blue'],[/\bbeige\b|베이지|ベージュ/gi,'beige'],[/\bgreen\b|그린|グリーン|초록/gi,'green']];
const colorText=(s:string)=>colors.reduce((v,[r,c])=>v.replace(r,c),s.normalize('NFKC').toLowerCase());
export const colorMatchKey=(value:string)=>compact(colorText(value));
function color(p:Product){
 const raw=p.color.trim();if(raw)return {value:colorMatchKey(raw),label:raw,inferred:false};
 const t=colorText(text(p)),found=t.match(/\b(?:darkgrey|lightgrey|black|white|grey|navy|brown|red|blue|beige|green)\b/g)||[];
 return {value:[...new Set(found)].join(''),label:found.length?[...new Set(found)].join(' / ')+' (상품명)':'',inferred:true};
}
function names(p:Product){
 if(!text(p).trim())return [];
 let value=modelLabel(p);
 for(const [r,t] of [[/아머|アーマー/gi,'armor'],[/드래곤|ドラゴン/gi,'dragon'],[/스터드|スタッズ/gi,'stud'],[/후디|후드|フーディー|パーカー|\bhoody\b/gi,'hoodie'],[/고스트|ゴースト/gi,'ghost']] as [RegExp,string][])value=value.replace(r,' '+t+' ');
 value=colorText(value).toLowerCase();
 return [...new Set(value.match(/[a-z0-9]+/g)||[])].filter(t=>t.length>1&&!/^(?:hoodie|jacket|shirt|sneakers?|shoes?|black|white|grey|darkgrey|lightgrey|navy|brown|red|blue|beige|green|men|women|unisex|buyma|the|and|with|thug|club)$/.test(t));
}
function gender(p:Product){const t=text(p);return /\b(?:women|womens|woman)\b|\(w\)|여성|우먼스|レディース/i.test(t)?'여성':/\b(?:kids|junior|toddler|gs|ps|td)\b|키즈|주니어|キッズ/i.test(t)?'키즈':/\b(?:men|mens)\b|남성|メンズ/i.test(t)?'남성':'';}
export function compareProducts(a:Product,b:Product):Match&{checks:Check[]}{
 const checks:Check[]=[];
 const brandSet=(p:Product)=>productBrands(p).map(x=>compact(canonicalBrand(x.name)?.name||x.name)).sort();
 const ab=brandSet(a),bb=brandSet(b),brandSame=ab.length>0&&ab.join('|')===bb.join('|');
 checks.push({label:'참여 브랜드',left:productBrands(a).map(x=>x.name).join(' × '),right:productBrands(b).map(x=>x.name).join(' × '),state:brandSame?'same':ab.length&&bb.length&&!ab.some(v=>bb.includes(v))?'different':'unknown',note:brandSame?'참여 브랜드 일치':ab.length&&bb.length?'다른 브랜드이거나 협업 브랜드 확인이 부족합니다.':'브랜드 정보가 부족합니다.'});
 const am=(a.sku||a.model).trim(),bm=(b.sku||b.model).trim(),codeSame=!!am&&compact(am)===compact(bm),strictSame=!!am&&am.toUpperCase().replace(/\s/g,'')===bm.toUpperCase().replace(/\s/g,''),sku=(s:string)=>/[a-z]/i.test(s)&&/\d/.test(s)&&compact(s).length>=6;
 checks.push({label:'모델번호 / SKU',left:am,right:bm,state:strictSame?'same':am&&bm&&sku(am)&&sku(bm)&&!codeSame?'different':'unknown',note:strictSame?(sku(am)?'품번 일치':'모델 표기 일치 · 공통 모델명일 수 있음'):codeSame?'구분자 표기가 다릅니다. 원문 품번 확인 필요':'확인 가능한 품번이 부족하거나 서로 다릅니다.'});
 const ac=color(a),bc=color(b),colorSame=!!ac.value&&ac.value===bc.value;
 checks.push({label:'색상',left:ac.label,right:bc.label,state:colorSame?'same':ac.value&&bc.value?'different':'unknown',note:colorSame?(ac.inferred||bc.inferred?'상품명에서 찾은 색상 일치':'색상 일치'):ac.value&&bc.value?'색상 표기가 다릅니다. 색상 코드도 비교하세요.':'색상 미확인'});
 const an=names(a),bn=names(b),shared=an.filter(t=>bn.includes(t)),nameSame=an.length>0&&bn.length>0&&an.every(t=>bn.includes(t))&&bn.every(t=>an.includes(t));
 const nameDifferent=an.length>0&&bn.length>0&&shared.length===0;
 checks.push({label:'제품명 주요 단어',left:an.join(' · '),right:bn.join(' · '),state:nameSame?'same':nameDifferent&&!codeSame?'different':'unknown',note:nameSame?'제품명 주요 단어 일치':nameDifferent?'제품명 주요 단어가 다릅니다. 번역·모델명 차이를 확인하세요.':'이름 표기가 달라 동일 여부 미확인'});
 const acc=a.colorCode?.trim(),bcc=b.colorCode?.trim();if(acc||bcc)checks.push({label:'색상 코드',left:acc||'',right:bcc||'',state:acc&&bcc?compact(acc)===compact(bcc)?'same':'different':'unknown',note:'명시된 색상 코드 비교'});
 const ag=gender(a),bg=gender(b);checks.push({label:'대상 / 라인',left:ag,right:bg,state:ag&&bg?ag===bg?'same':'different':'unknown',note:ag&&bg&&ag!==bg?'남성·여성·키즈 구분이 다릅니다.':'명시된 대상만 비교합니다.'});
 const different=checks.filter(c=>c.state==='different');
 if(different.length)return {status:'일치하지 않음',reason:different.map(c=>c.label+' 차이').join(' · ')+'. 동일 상품으로 자동 확정하지 않습니다.',checks};
 if(strictSame&&sku(am)&&brandSame&&colorSame&&!ac.inferred&&!bc.inferred&&!nameDifferent)return {status:'정확히 일치',reason:'품번·참여 브랜드·명시된 색상이 일치합니다. 옵션과 실제 사진도 함께 확인하세요.',checks};
 if((strictSame&&sku(am))||(nameSame&&brandSame&&colorSame))return {status:'일치 가능성 높음',reason:'주요 정보가 일치하지만 미확인 항목이 있습니다. 아래 비교 결과를 확인하세요.',checks};
 return {status:'확인 필요',reason:'동일 상품이라고 판단할 근거가 부족합니다. 품번·색상·제품명·협업 브랜드를 비교하세요.',checks};
}
