import type {Category,Product} from './types';

// Match product nouns, not arbitrary substrings (e.g. baggy, spring, capsule).
const rules:[Category,RegExp][]=[
 ['모자',/\b(?:watch\s+cap|baseball\s+cap|bucket\s+hat|hats?|caps?|beanies?|berets?)\b|帽子|キャップ|ハット|ニット帽|모자|비니|볼캡|버킷햇/i],
 ['액세서리',/\b(?:wallets?|card\s*holders?|purses?|sunglasses|eyewear|watches|watch|rings?|bracelets?|necklaces?|earrings?|jewell?ery|scarves|scarf|belts?|key\s*(?:rings?|chains?)|accessories)\b|財布|カードケース|サングラス|腕時計|指輪|ネックレス|ブレスレット|ピアス|アクセサリー|マフラー|ベルト|지갑|카드홀더|아이웨어|선글라스|안경|시계|반지|목걸이|팔찌|귀걸이|액세서리|악세사리|머플러|스카프|벨트/i],
 ['가방',/\b(?:bags?|handbags?|backpacks?|rucksacks?|totes?|clutches|clutch|luggage|suitcases?)\b|バッグ|バックパック|リュック|가방|백팩|토트백|숄더백|크로스백|클러치/i],
 ['신발',/\b(?:shoes?|sneakers?|footwear|boots?|sandals?|slippers?|loafers?|mules?|heels?)\b|シューズ|スニーカー|ブーツ|サンダル|ローファー|신발|스니커즈|운동화|러닝화|런닝화|샌들|부츠|슬리퍼|로퍼/i],
 ['의류',/\b(?:clothing|apparel|hoodies?|hoody|hooded|sweatshirts?|sweaters?|knitwear|knits?|cardigans?|jackets?|coats?|parkas?|puffers?|shirts?|t[ -]?shirts?|tees?|tops?|pants|trousers|jeans|shorts|skirts?|dresses|dress|vests?|fleece|pullovers?|polos?|tracksuits?|jerseys?|capes?)\b|衣類|服|トップス|パーカ[ーア]?|フーディ[ー]?|スウェット|トレーナー|ニット|セーター|カーディガン|ジャケット|コート|ダウン|シャツ|パンツ|デニム|スカート|ワンピース|アウター|의류|후드|후디|맨투맨|스웨트|스웨터|니트|카디건|가디건|자켓|재킷|코트|패딩|셔츠|티셔츠|반팔|긴팔|바지|팬츠|청바지|스커트|원피스|조끼|플리스|집업/i],
];
function classify(text:string){
 const normalized=text.normalize('NFKC');
 if(['의류','신발','가방','모자','액세서리'].includes(normalized.trim()))return {category:normalized.trim() as Category,term:normalized.trim()};
 for(const [category,pattern] of rules){const m=normalized.match(pattern);if(m)return {category,term:m[0]};}
 return null;
}
export function inferCategory({categoryTexts=[],breadcrumbs=[],titles=[]}:{categoryTexts?:string[];breadcrumbs?:string[];titles?:string[]}){
 for(const [texts,source] of [[categoryTexts,'원본 카테고리'],[breadcrumbs,'원본 카테고리 경로'],[titles,'상품명 기준 추정']] as const){
  for(const text of texts){const found=classify(text);if(found)return {...found,source:`${source} · ${found.term}`};}
 }
 return {category:'기타' as Category,term:'',source:'분류 근거 부족 · 직접 선택 가능'};
}

// Repair old fallback classifications without changing user choices or packing inputs.
export function repairSavedCategory(product:Product):Product{
 if(product.category!=='기타'||product.provenance.category?.includes('수동'))return product;
 const result=inferCategory({titles:[product.name,product.originalName]});
 return result.category==='기타'?product:{...product,category:result.category,provenance:{...product.provenance,category:result.source+' · 기존 포장 입력 유지'}};
}
