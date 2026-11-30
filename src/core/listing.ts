import type {Product} from './types';
import type {Specification} from './research';
import {productBrands,brandCatalog} from './brands';
export interface ListingFact{key:string;label:string;value:string;source:'product'|'original'|'official'|'manual';sourceUrl:string;evidence:string;selected:boolean}
export interface TrafficRow{keyword:string;monthly:number;country:'JP';period:string;source:string}
export type DescriptionLength='concise'|'detailed'|'extended';
const compact=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const words:[RegExp,string][]=[[/dark grey|dark gray|다크 그레이|ダークグレー/gi,'ダークグレー'],[/light grey|light gray|라이트 그레이/gi,'ライトグレー'],[/black|블랙/gi,'ブラック'],[/brown|브라운/gi,'ブラウン'],[/white|화이트/gi,'ホワイト'],[/grey|gray|그레이/gi,'グレー'],[/navy|네이비/gi,'ネイビー'],[/suede|스웨이드/gi,'スエード'],[/nylon|나일론/gi,'ナイロン'],[/polyester|폴리에스터/gi,'ポリエステル'],[/cotton|면(?=\s|$)|코튼/gi,'コットン'],[/leather|가죽/gi,'レザー'],[/sneakers?|스니커즈/gi,'スニーカー'],[/jacket|재킷|자켓/gi,'ジャケット'],[/hoodie|후디/gi,'フーディー'],[/sunglasses?|선글라스/gi,'サングラス'],[/wallet|지갑/gi,'財布']];
export function japaneseTerms(value:string){return words.reduce((s,[pattern,replacement])=>s.replace(pattern,replacement),value).replace(/\s+/g,' ').trim();}
const categoryJa:Record<string,string>={'의류':'ウェア','신발':'スニーカー','가방':'バッグ','모자':'帽子','액세서리':'ファッション小物','기타':'アイテム'};
export function modelLabel(p:Product){let label=p.englishName||p.name||p.originalName;for(const brand of productBrands(p)){const aliases=brandCatalog.find(b=>b.name===brand.name)?.aliases||[brand.name];for(const alias of [...aliases,brand.name,brand.japanese||''].filter(Boolean).sort((a,b)=>b.length-a.length))label=label.replace(new RegExp(escape(alias),'gi'),' ');}label=label.replace(/【[^】]*】|\[[^\]]*\]/g,' ').replace(/\b[xX]\b|[×✕★☆]/g,' ').replace(/送料無料|送料・関税込|関税込|正規品|人気|BUYMA/gi,' ');if(p.color)label=label.replace(new RegExp(escape(p.color),'gi'),' ');return japaneseTerms(label).replace(/\s+/g,' ').trim().slice(0,100)||p.model;}
export function keywordSuggestions(p:Product,model=modelLabel(p)){
 const brands=productBrands(p),english=brands.map(b=>b.name).join(' '),japanese=brands.map(b=>b.japanese||b.name).join(' '),code=p.model&& !model.includes(p.model)?p.model:'';
 return [...new Set([[japanese,model],[english,model],[japanese,p.model],[japanese,model,categoryJa[p.category]],[japanese,model,japaneseTerms(p.color)],[english,code,model]].map(a=>a.filter(Boolean).join(' ').trim()).filter(Boolean))].slice(0,6);
}
export function parseTraffic(text:string,context:{period:string;source:string;country:string}):TrafficRow[]{
 if(context.country!=='JP')throw new Error('일본(JP) 검색량만 비교할 수 있습니다.');
 if(!context.period.trim()||!context.source.trim())throw new Error('검색량 출처와 집계 기간을 입력하세요.');
 const delimiter=text.split(/\r?\n/)[0]?.includes('\t')?'\t':',';const rows:string[][]=[];let row:string[]=[],cell='',quote=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(quote&&text[i+1]==='"'){cell+='"';i++;}else quote=!quote;}else if(ch===delimiter&&!quote){row.push(cell);cell='';}else if(ch==='\n'&&!quote){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}else cell+=ch;}
 if(quote)throw new Error('CSV의 따옴표가 닫히지 않았습니다.');if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row);}
 const header=rows.shift()?.map(s=>s.replace(/^\uFEFF/,'').trim().toLowerCase())||[];
 const key=header.findIndex(s=>['keyword','キーワード','검색어','키워드'].includes(s)),volume=header.findIndex(s=>['avg. monthly searches','avg_monthly_searches','monthly','月間平均検索ボリューム','월간 검색량'].includes(s)),country=header.findIndex(s=>['country','국가'].includes(s)),period=header.findIndex(s=>['period','기간'].includes(s));
 if(key<0||volume<0)throw new Error('keyword와 avg_monthly_searches 열이 필요합니다.');
 const result:TrafficRow[]=[];for(const values of rows.filter(r=>r.some(s=>s.trim()))){const keyword=values[key]?.trim(),raw=values[volume]?.replace(/[,\s]/g,'');if(!keyword||!raw||!/^\d+$/.test(raw))throw new Error('검색량은 범위가 아닌 0 이상의 정수여야 합니다.');if(country>=0&&values[country]?.trim().toUpperCase()!=='JP')throw new Error('일본 이외 국가의 행이 포함돼 있습니다.');if(period>=0&&values[period]?.trim()!==context.period.trim())throw new Error('다른 집계 기간의 검색량을 함께 비교할 수 없습니다.');const monthly=Number(raw);if(!Number.isSafeInteger(monthly))throw new Error('검색량 숫자가 너무 큽니다.');result.push({keyword,monthly,country:'JP',period:context.period.trim(),source:context.source.trim()});}
 if(result.length>1000)throw new Error('한 번에 최대 1,000개 키워드를 가져올 수 있습니다.');
 const seen=new Set<string>();for(const r of result){const key=compact(r.keyword);if(seen.has(key))throw new Error('중복 키워드를 제거한 뒤 가져오세요.');seen.add(key);}
 return result;
}
export function relevantTraffic(rows:TrafficRow[],p:Product,model:string){const brands=productBrands(p),modelTokens=[p.model,...model.split(/\s+/)].filter(v=>v.length>1&&!/^(sneakers?|スニーカー|ブラック|ホワイト|アイテム|ウェア)$/i.test(v));return rows.filter(r=>{const q=compact(r.keyword);return r.country==='JP'&&brands.every(b=>{const aliases=brandCatalog.find(x=>x.name===b.name)?.aliases||[b.name];return [...aliases,b.name,b.japanese||''].filter(Boolean).some(a=>q.includes(compact(a)));})&&modelTokens.length>0&&modelTokens.some(t=>q.includes(compact(t)));}).sort((a,b)=>b.monthly-a.monthly||a.keyword.length-b.keyword.length);}
export function titleOptions(p:Product,model:string,limit:number,traffic:TrafficRow[]=[]){
 const brands=productBrands(p),jp=brands.map(b=>b.japanese||b.name).join('×'),en=brands.map(b=>b.name).join('×');
 const ranked=relevantTraffic(traffic,p,model),color=japaneseTerms(p.color),options=[ranked[0]?.keyword,[jp,model,color].filter(Boolean).join(' '),[jp,model].filter(Boolean).join(' '),[en,model].filter(Boolean).join(' ')].filter((s):s is string=>!!s);
 return [...new Set(options)].map((text,i)=>({text,length:[...text].length,withinLimit:[...text].length<=limit,monthly:i===0&&ranked.length?ranked[0].monthly:null,basis:i===0&&ranked.length?`取込データ内最多 / ${ranked[0].period}`:'検索量未確認・商品情報から作成'}));
}
export function extractListingFacts(p:Product,original:string,official:string,officialUrl:string,specs:Specification[]=[]):ListingFact[]{
 const facts:ListingFact[]=[];const add=(key:string,label:string,value:string,source:ListingFact['source'],sourceUrl:string,evidence:string)=>{if(value.trim())facts.push({key,label,value:japaneseTerms(value.trim()).slice(0,180),source,sourceUrl,evidence:evidence.slice(0,250),selected:true});};
 add('model','品番・モデル',p.model,'product',p.url,p.model);add('color','カラー',p.color,'product',p.url,p.color);
 for(const spec of specs)if(['material','fill','fit','country','care','features'].includes(spec.key))add(spec.key,({material:'素材',fill:'中綿',fit:'フィット',country:'原産国',care:'お手入れ',features:'仕様'} as Record<string,string>)[spec.key],spec.value,spec.source==='official'?'official':spec.verifiedStatus==='manual'?'manual':'original',spec.sourceUrl,spec.value);
 for(const [text,source,url]of [[original,'original',p.url],[official,'official',officialUrl]] as const){
  const patterns:[string,string,RegExp,string][]=[['upper','アッパー',/(?:suede[ -]?(?:upper|uppers)|スエード(?:製)?(?:の)?アッパー|스웨이드\s*어퍼)/i,'スエード'],['cushion','クッション仕様',/\bENCAP\b/i,'ENCAP'],['foam','フォーム',/\bEVA\b/i,'EVA'],['midsole','ミッドソール',/(?:suede[ -]wrapped\s+midsole|スエードで包み込んだミッドソール)/i,'スエードで包み込んだミッドソール'],['patch','ロゴディテール',/(?:felt\s+compass|フェルト.*?コンパス|펠트.*?컴퍼스)/i,'フェルトのCompassロゴパッチ']];
  patterns.push(
   ['design','デザイン',/fully monochromatic suede construction|フルモノクローム.*スエード/i,'スエードを用いたモノクロームデザイン'],
   ['construction','アッパー構造',/stitch-and-turn construction/i,'ステッチ＆ターン構造'],
   ['padding','パディング',/padding in the tongue, collar, and across the upper/i,'タン・履き口・アッパーにパディングを配置'],
   ['nlogo','Nロゴ・ヒール',/brushed [‘'“"]?N[’'”"]? logo and heel tab/i,'ブラッシュ加工のNロゴとヒールタブ'],
   ['marking','サイドディテール',/debossed [‘'“"]?STONE ISLAND\s+PRODUCT RESEARCH[’'”"]?/i,'サイドにSTONE ISLAND PRODUCT RESEARCHの型押し'],
   ['laces','シューレース',/custom ridged laces/i,'凹凸のあるカスタムシューレース']
  );
  for(const[key,label,regex,value]of patterns){const m=text.match(regex);if(m){const nearby=text.slice(Math.max(0,(m.index||0)-35),(m.index||0)+m[0].length+20);if(!/\b(?:not|no|without)\b|ではありません|사용하지|不使用/i.test(nearby))add(key,label,value,source,url,m[0]);}}
  for(const line of text.split(/[\r\n]+/)){const m=line.match(/^\s*(?:[-・●]\s*)?(素材|material|소재|原産国|country of origin|제조국|カラー|color|색상)\s*[:：]\s*(.{1,160})$/i);if(m)add(/素材|material|소재/i.test(m[1])?'material':/国|country|제조국/i.test(m[1])?'country':'color',/素材|material|소재/i.test(m[1])?'素材':/国|country|제조국/i.test(m[1])?'原産国':'カラー',m[2],source,url,line);}
  // Read factual clothing details from the product comment, including flattened metadata.
  for(const sentence of text.split(/[。.!?\n\r]+/).map(s=>s.trim()).filter(Boolean)){
   if(/\b(?:not|no|without)\b|ではありません|不使用|含まれません|ありません|なし|없는|아닌|않|미사용|使用せず|付属せず/i.test(sentence))continue;
   const composition=[...sentence.matchAll(/(コットン|綿|cotton|코튼|면|ポリエステル|polyester|폴리에스터|ナイロン|nylon|나일론|ウール|wool|울)\s*(\d{1,3})\s*[%％]/gi)];
   const percentages=composition.filter(m=>Number(m[2])>0&&Number(m[2])<=100);
   if(percentages.length&&percentages.reduce((n,m)=>n+Number(m[2]),0)<=100)add('material','素材',percentages.map(m=>japaneseTerms(m[1]).replace(/^綿$/,'コットン').replace(/ウール|wool|울/i,'ウール')+m[2]+'%').join('・'),source,url,percentages.map(m=>m[0]).join(' / '));
   if(!composition.length){const m=sentence.match(/\b(100)\s*%\s*(cotton|polyester|nylon|wool)\b/i);if(m)add('material','素材',japaneseTerms(m[2]).replace(/wool/i,'ウール')+'100%',source,url,m[0]);}
   const features:[string,string,RegExp,string][]=[
    ['fabric','生地',/ヘビー(?:ウェイト)?コットン|heavy(?:weight|[ -]weight)? cotton|헤비(?:웨이트)?\s*(?:코튼|면)/i,'厚みのあるコットン生地'],
    ['fit','フィット',/ルーズフィット(?:シルエット)?|リラックスフィット|ゆったりとした(?:シルエット|フィット)|loose[ -]fit|relaxed[ -]fit|루즈\s*핏|릴랙스\s*핏/i,'ゆとりのあるフィット'],
    ['studs','装飾',/スタッズ(?:ディテール|装飾)|studded|studs? detail|스터드\s*(?:디테일|장식)/i,'スタッズディテール'],
    ['pockets','ポケット',/フロントポケット|front pockets?|전면\s*포켓/i,'フロントポケット'],
    ['logoPlacement','ロゴ',/胸元と背面.{0,30}ロゴ|logos? on (?:the )?chest and back|가슴과 등.{0,20}로고/i,'胸元と背面のロゴ'],
    ['zip','開閉',/ジップアップ|ファスナー開閉|zip[ -]up|집업|지퍼\s*여밈/i,'ファスナー仕様'],
   ];
   for(const[key,label,pattern,value] of features){const m=sentence.match(pattern);if(m)add(key,label,value,source,url,m[0]);}
  }
 }
 const unique=[...new Map(facts.map(f=>[f.key+'|'+compact(f.value)+'|'+f.source,f])).values()];
 for(const fact of unique)if(new Set(unique.filter(f=>f.key===fact.key).map(f=>compact(f.value))).size>1)fact.selected=false;
 return unique;
}
export function reviewedFacts(facts:ListingFact[]){
 const chosen=facts.filter(f=>f.selected);
 const conflicts=new Set(chosen.filter(f=>new Set(chosen.filter(x=>x.key===f.key).map(x=>compact(japaneseTerms(x.value)))).size>1).map(f=>f.key));
 const sellerClaims=/送料無料|送料[・\s]*関税込|関税込|本物保証|正規品保証|即日発送|翌日発送|在庫(?:あり|有り|確保)|最安値|人気\s*(?:No\.?\s*1|ナンバー)|無料配送|무료\s*배송|당일\s*발송|정품\s*보장|재고\s*(?:있|확보)|\b(?:free shipping|in stock|authenticity guarantee|same.day shipping)\b/i;
 return chosen.filter(f=>!conflicts.has(f.key)&&f.value.trim()&&(f.source==='manual'||f.evidence.trim())&&!sellerClaims.test(f.value)&&!/[가-힣]/.test(japaneseTerms(f.value))).map(f=>({...f,value:japaneseTerms(f.value)}));
}
export function descriptionDraft(p:Product,model:string,facts:ListingFact[],length:DescriptionLength='detailed'){
 const chosen=reviewedFacts(facts),brands=productBrands(p).map(b=>b.japanese||b.name),label=[brands.join(' × '),model].filter(Boolean).join(' ');
 if(!label)throw new Error('브랜드 또는 제품명을 먼저 입력하세요.');
 const unique=[...new Map(chosen.map(f=>[f.key,f])).values()];
 const intro=brands.length>1?`${brands.join('と')}によるコラボレーションモデル「${model}」のご紹介です。`:`${label}をご紹介します。`;
 const specs=unique.map(f=>`・${f.label}：${f.value}`).join('\n');
 const byKey=new Map(unique.map(f=>[f.key,f.value]));const narrative=[byKey.has('upper')?`アッパーには${byKey.get('upper')}を使用しています。`:'',byKey.has('midsole')?'ミッドソールにもスエードを配した仕様です。':'',byKey.has('cushion')&&byKey.has('foam')?`${byKey.get('foam')}フォームと${byKey.get('cushion')}を組み合わせたソール構造を採用しています。`:'',byKey.has('patch')?'ロゴパッチがデザインのアクセントになっています。':''].filter(Boolean).join('');
 const extended=length==='extended';
 const section=(heading:string,parts:string[])=>{const text=parts.filter(Boolean).join('');return text?`【${heading}】\n${text}`:'';};
 const design=section('デザイン・カラー',[
  byKey.has('color')?`カラーは${byKey.get('color')}です。`:'',
  byKey.has('design')?`${byKey.get('design')}を採用しています。`:'',
  byKey.has('design')&&extended?'アッパーから足元全体に続く色と素材のまとまりを、商品画像とあわせてご覧ください。':'',
  byKey.has('nlogo')?`${byKey.get('nlogo')}が配され、メインボディとの表情の違いがポイントです。`:'',
 ]);
 const materials=section('素材・つくり',[
  byKey.has('upper')?`アッパーには${byKey.get('upper')}を使用。`:'',
  byKey.has('material')?`素材は${byKey.get('material')}です。`:'',
  byKey.has('fabric')?`${byKey.get('fabric')}を使用したつくりです。`:'',
  byKey.has('construction')?`${byKey.get('construction')}を採用しています。`:'',
  byKey.has('padding')?`${byKey.get('padding')}した仕様です。`:'',
  byKey.has('midsole')?`${byKey.get('midsole')}を組み合わせ、ソール部分まで素材を配しています。`:'',
  extended&&byKey.has('upper')?'素材の見え方だけでなく、パーツの切り替えや輪郭にも注目して選びたい一足です。':'',
 ]);
 const sole=section('ソール・クッション仕様',[
  byKey.has('cushion')&&byKey.has('foam')?`${byKey.get('foam')}フォームと${byKey.get('cushion')}を組み合わせたソール構造です。`:byKey.has('cushion')?`クッション仕様は${byKey.get('cushion')}です。`:byKey.has('foam')?`${byKey.get('foam')}フォームを採用しています。`:'',
  extended&&(byKey.has('cushion')||byKey.has('foam'))?'見た目のディテールとあわせて、足元を構成する仕様も確認できるモデルです。履き心地やフィット感には個人差がありますので、サイズ選びの際は普段お使いのシューズも参考にしてください。':'',
 ]);
 const details=section('細部のディテール',[
  byKey.has('fit')?`${byKey.get('fit')}を採用したシルエットです。`:'',
  byKey.has('studs')?'スタッズを取り入れた装飾が、デザインのポイントになっています。':'',
  byKey.has('pockets')?'フロントにはポケットを備えています。':'',
  byKey.has('logoPlacement')?'胸元と背面にロゴを配したデザインです。':'',
  byKey.has('zip')?'開閉部分はファスナー仕様です。':'',
  byKey.has('patch')?`${byKey.get('patch')}をあしらっています。`:'',
  byKey.has('marking')?`${byKey.get('marking')}を施したデザインです。`:'',
  byKey.has('laces')?`${byKey.get('laces')}も特徴のひとつ。`:'',
  extended&&(byKey.has('patch')||byKey.has('marking')||byKey.has('laces'))?'全体の印象に加えて、近くで見るとわかるパーツや仕上げにも目を向けていただきたいアイテムです。':'',
 ]);
 const purchase='【ご注文前に】\nご希望のカラー・サイズと商品情報をご確認ください。画像の色味は閲覧環境によって実物と異なって見える場合があります。サイズや仕様についてご不明な点がありましたら、ご注文前にお問い合わせください。';
 const body=(length==='concise'?[intro,narrative,specs?'【商品詳細】\n'+specs:'',purchase]:[intro,design,materials,sole,details,specs?'【商品詳細】\n'+specs:'',purchase]).filter(Boolean).join('\n\n');
 if([...body].length>3000)throw new Error('설명이 3,000자를 초과했습니다. 사양을 줄여 주세요.');
 return body;
}

export function factsFromSources(p:Product,original:string,sources:{description:string;sourceUrl:string}[],specs:Specification[]=[]){
 const sourceUrls=new Set(sources.filter(s=>s.description.trim()).map(s=>s.sourceUrl));
 const all=[...extractListingFacts(p,original,'','',specs.filter(s=>s.source!=='official'||sourceUrls.has(s.sourceUrl))),...sources.flatMap(source=>extractListingFacts(p,'',source.description,source.sourceUrl,[]).filter(f=>f.source==='official'))];
 const facts=[...new Map(all.map(f=>[f.key+'|'+compact(f.value)+'|'+f.source+'|'+f.sourceUrl,f])).values()];
 for(const fact of facts)if(new Set(facts.filter(f=>f.key===fact.key).map(f=>compact(f.value))).size>1)fact.selected=false;
 return facts;
}
