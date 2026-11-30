import type {Product} from './types';
export interface Brand {name:string; japanese:string; aliases:string[]; domains:string[]}
export interface BrandMention {name:string;japanese?:string;source:'structured'|'title'|'manual';evidence:string}
export const brandCatalog:Brand[]=[
 ['Fragment Design','フラグメントデザイン',['fragment design','fragment','프라그먼트','フラグメント'],['fragment.jp']],
 ['Travis Scott','トラヴィススコット',['travis scott','트래비스 스캇','トラヴィススコット'],['travisscott.com']],
 ['Jordan','ジョーダン',['jordan','조던','ジョーダン'],['nike.com']],
 ['Converse','コンバース',['converse','컨버스','コンバース'],['converse.com','converse.co.jp']],
 ['Vans','ヴァンズ',['vans','반스','ヴァンズ','バンズ'],['vans.com','vans.co.jp']],
 ['Timberland','ティンバーランド',['timberland','팀버랜드','ティンバーランド'],['timberland.com','timberland.co.jp']],
 ['Reebok','リーボック',['reebok','리복','リーボック'],['reebok.com','reebok.jp']],
 ['Jacquemus','ジャックムス',['jacquemus','자크뮈스','ジャックムス'],['jacquemus.com']],
 ['Dior','ディオール',['dior','디올','ディオール'],['dior.com']],
 ['Louis Vuitton','ルイヴィトン',['louis vuitton','루이비통','ルイヴィトン'],['louisvuitton.com']],
 ['Tiffany & Co.','ティファニー',['tiffany & co.','tiffany','티파니','ティファニー'],['tiffany.com','tiffany.co.jp']],
 ['Disney','ディズニー',['disney','디즈니','ディズニー'],['disney.com','disney.co.jp']],
 ['Sanrio','サンリオ',['sanrio','산리오','サンリオ'],['sanrio.com','sanrio.co.jp']],
 ['UNDERCOVER','アンダーカバー',['undercover','언더커버','アンダーカバー'],['undercoverism.com']],
 ['Aime Leon Dore','エメレオンドレ',['aime leon dore','aimé leon dore','에임 레온 도르','エメレオンドレ'],['aimeleondore.com']],
 ['New Balance','ニューバランス',['new balance','뉴발란스','ニューバランス'],['newbalance.com','newbalance.jp','shop.newbalance.jp','company.newbalance.jp']],
 ['Stone Island','ストーンアイランド',['stone island','스톤 아일랜드','스톤아일랜드','ストーンアイランド'],['stoneisland.com']],
 ['MM6 Maison Margiela','MM6 メゾンマルジェラ',['mm6 maison margiela','mm6 메종 마르지엘라','mm6 メゾンマルジェラ','mm6'],['maisonmargiela.com']],
 ['Maison Margiela','メゾンマルジェラ',['maison margiela','메종 마르지엘라','メゾンマルジェラ'],['maisonmargiela.com']],
 ['Salomon','サロモン',['salomon','살로몬','サロモン'],['salomon.com','salomon.jp','salomon.co.kr']],
 ['Nike','ナイキ',['nike','나이키','ナイキ'],['nike.com']],
 ['adidas','アディダス',['adidas','아디다스','アディダス'],['adidas.com','adidas.jp','adidas.co.jp']],
 ['Supreme','シュプリーム',['supreme','슈프림','シュプリーム'],['supreme.com','supremenewyork.com']],
 ['Stüssy','ステューシー',['stüssy','stussy','스투시','ステューシー'],['stussy.com']],
 ['ASICS','アシックス',['asics','아식스','アシックス'],['asics.com','asics-trading.co.jp']],
 ['Kiko Kostadinov','キココスタディノフ',['kiko kostadinov','키코 코스타디노브','キココスタディノフ'],['kikokostadinov.com']],
 ['The North Face','ザノースフェイス',['the north face','노스페이스','ザノースフェイス','ザ・ノース・フェイス'],['thenorthface.com','goldwin.co.jp']],
 ['Gucci','グッチ',['gucci','구찌','グッチ'],['gucci.com']],
 ['Miu Miu','ミュウミュウ',['miu miu','미우미우','ミュウミュウ'],['miumiu.com']],
 ['Prada','プラダ',['prada','프라다','プラダ'],['prada.com']],
 ['Gentle Monster','ジェントルモンスター',['gentle monster','젠틀몬스터','젠틀 몬스터','ジェントルモンスター'],['gentlemonster.com']],
 ['Ferragamo','フェラガモ',['salvatore ferragamo','ferragamo','페라가모','フェラガモ'],['ferragamo.com']],
 ["Arc'teryx",'アークテリクス',["arc'teryx",'arcteryx','아크테릭스','アークテリクス'],['arcteryx.com','arcteryx.jp']],
 ['Carhartt WIP','カーハートWIP',['carhartt wip','카하트 wip','カーハートwip'],['carhartt-wip.com']],
 ['Carhartt','カーハート',['carhartt','카하트','カーハート'],['carhartt.com']],
 ['sacai','サカイ',['sacai','사카이','サカイ'],['sacai.jp']],
 ['COMME des GARÇONS','コムデギャルソン',['comme des garçons','comme des garcons','꼼데가르송','コムデギャルソン'],['comme-des-garcons.com']],
 ['A BATHING APE','アベイシングエイプ',['a bathing ape','bape','베이프','アベイシングエイプ'],['bape.com']],
 ['Palace','パレス',['palace','팔라스','パレス'],['palaceskateboards.com']],
 ['PORTER','ポーター',['porter','포터','ポーター'],['yoshidakaban.com']],
 ['HYKE','ハイク',['hyke','하이크','ハイク'],['hyke.jp']],
 ['BEAMS','ビームス',['beams','빔즈','ビームス'],['beams.co.jp']],
 ['Eastpak','イーストパック',['eastpak','이스트팩','イーストパック'],['eastpak.com']],
 ['H&M','エイチアンドエム',['h&m'],['hm.com']],
 ['Chanel','シャネル',['chanel','샤넬','シャネル'],['chanel.com']],
 ['Hermès','エルメス',['hermès','hermes','에르메스','エルメス'],['hermes.com']]
].map(([name,japanese,aliases,domains])=>({name,japanese,aliases,domains})) as Brand[];
const normalized=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
export function canonicalBrand(value:string){const text=normalized(value);return brandCatalog.find(b=>b.aliases.some(a=>normalized(a)===text)||normalized(b.name)===text);}
export function splitBrands(value:string):string[]{return value.split(/\s*[×✕,、;；\n]\s*|\s+[xX]\s+/).map(s=>s.trim()).filter(Boolean);}
export function manualBrands(value:string):BrandMention[]{const seen=new Set<string>();return splitBrands(value).flatMap(name=>{const brand=canonicalBrand(name),label=brand?.name||name.slice(0,80),key=normalized(label);if(seen.has(key))return [];seen.add(key);return [{name:label,japanese:brand?.japanese,source:'manual',evidence:name}];});}
export function detectBrands(declared:unknown,title:string):BrandMention[]{
 const seeds=(Array.isArray(declared)?declared:[declared]).flatMap(v=>typeof v==='string'?splitBrands(v):v&&typeof v==='object'&&typeof (v as any).name==='string'?splitBrands((v as any).name):[]);
 const result:BrandMention[]=[],seen=new Set<string>();
 const add=(name:string,source:BrandMention['source'],evidence:string)=>{const b=canonicalBrand(name),label=b?.name||name.trim(),key=normalized(label);if(!key||seen.has(key))return;seen.add(key);result.push({name:label,japanese:b?.japanese,source,evidence});};
 seeds.forEach(s=>add(s,'structured',s));
 // Restrict collaborator inference to product titles, never recommendations or seller boilerplate.
 if(/[×✕]|\s[xX]\s|コラボ|collab|협업|콜라보/i.test(title)){
  const text=normalized(title),hits:{start:number;end:number;brand:Brand}[]=[];
  for(const brand of brandCatalog)for(const alias of brand.aliases){const term=normalized(alias);let at=text.indexOf(term);while(at>=0){const before=text[at-1]||'',after=text[at+term.length]||'';if(!(/[a-z]/.test(term[0])&&/[a-z0-9]/.test(before))&&!(/[a-z]/.test(term.at(-1)||'')&&/[a-z]/.test(after)))hits.push({start:at,end:at+term.length,brand});at=text.indexOf(term,at+term.length);}}
  const accepted:typeof hits=[];
  for(const hit of hits.sort((a,b)=>(b.end-b.start)-(a.end-a.start))){if(!accepted.some(h=>hit.start<h.end&&hit.end>h.start))accepted.push(hit);}
  accepted.sort((a,b)=>a.start-b.start).forEach(h=>add(h.brand.name,'title',title.slice(0,250)));
  for(const bracket of title.matchAll(/[【\[]([^】\]]+)[】\]]/g))if(/[×✕]|\s[xX]\s/.test(bracket[1]))for(const part of splitBrands(bracket[1]))if(part.length<=60&&!/\d|jacket|shirt|shoe|bag|hoodie|スニーカー/i.test(part))add(part,'title',bracket[0]);
 }
 return result;
}
export function productBrands(p:Pick<Product,'brand'|'name'|'originalName'|'brands'>):BrandMention[]{return p.brands?.length?p.brands:detectBrands(p.brand,[p.name,p.originalName].join(' '));}
export const brandNames=(p:Pick<Product,'brand'|'name'|'originalName'|'brands'>)=>productBrands(p).map(b=>b.name);
export const brandLabel=(p:Pick<Product,'brand'|'name'|'originalName'|'brands'>)=>brandNames(p).join(' × ');
