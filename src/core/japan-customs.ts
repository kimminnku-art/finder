import type {Product} from './types';
import {compareProducts} from './product-match';
import {reviewedCustomsModels, type ReviewedCustomsModel, type ReviewedKind} from './japan-customs-models';

// Japanese buyer importing one fashion item (one pair for shoes) for personal use.
// Rules checked 2026-11-26. Revisit the personal-use basis before 2028-04-01.
export const PERSONAL_USE_VALUE_FACTOR = 0.6;
export const STANDARD_IMPORT_TAX_FACTOR = 0.1;
const simplifiedLimit = 200_000;
export const GENERAL_TARIFF_FROM_SALE_JPY = Math.floor(simplifiedLimit / PERSONAL_USE_VALUE_FACTOR) + 1;
const tariffChapter = (chapter: number) => `https://www.customs.go.jp/tariff/2026_10_31/data/j_${chapter}.htm`;
const majorProducts = 'https://www.customs.go.jp/tetsuzuki/c-answer/imtsukan/1204_jr.htm';

export interface CustomsProfile {
  label: string;
  reason: string;
  sourceUrl: string;
  evidenceUrl?: string;
  confidence: '높음' | '추정' | '확인 필요';
  /** Default percentage below the simplified tariff ceiling. */
  ratePercent: number;
  /** Set when the general WTO rate above the ceiling differs from the small-shipment rate. */
  generalRatePercent?: number;
  lowValueExempt: boolean;
  minimumDutyJpy?: number;
}

type Tariff = Pick<CustomsProfile, 'label' | 'sourceUrl' | 'ratePercent' | 'generalRatePercent' | 'lowValueExempt' | 'minimumDutyJpy'>;
function tariff(label: string, chapter: number, ratePercent: number, lowValueExempt: boolean, generalRatePercent?: number): Tariff {
  return {label, sourceUrl:tariffChapter(chapter), ratePercent, lowValueExempt, generalRatePercent};
}
const tariffs = {
  leatherShoes: {...tariff('일반 가죽 신발 · 할당 외', 64, 30, false), minimumDutyJpy:4300},
  textileShoes: tariff('섬유·합성 갑피 신발', 64, 8, true),
  canvasShoes: tariff('캔버스 캐주얼화', 64, 6.7, true),
  rubberSandals: tariff('고무·플라스틱 샌들', 64, 10, true),
  textileWallet: tariff('섬유 외면 지갑', 42, 8, true),
  textileBag: tariff('섬유 외면 가방', 42, 8, true),
  leatherHandbag: tariff('가죽 핸드백', 42, 8, false),
  leatherWallet: tariff('가죽 지갑', 42, 10, true),
  eyewear: tariff('렌즈를 장착한 안경·선글라스', 90, 5, true, 5.3),
  knit: tariff('편물 의류', 61, 10.9, false),
  woven: tariff('직물 재킷·바지', 62, 10, true, 9.1),
  jewelry: tariff('모조 장신구 · 재질 확인', 71, 5, true),
  watch: tariff('완제품 시계', 91, 0, true),
} satisfies Record<ReviewedKind, Tariff>;

const normalize = (v: string | undefined) => (v || '').normalize('NFKC').toUpperCase().trim();
const skuKey = (v: string | undefined) => normalize(v).replace(/[^A-Z0-9]/g, '');
const bySku = new Map<string, ReviewedCustomsModel>();
const byKream = new Map<string, ReviewedCustomsModel>();
const byUrl = new Map<string, ReviewedCustomsModel>();
for (const reviewed of reviewedCustomsModels) {
  if (reviewed.kreamId) byKream.set(reviewed.kreamId, reviewed);
  if (reviewed.productUrl) byUrl.set(reviewed.productUrl.replace(/\/$/, ''), reviewed);
  for (const sku of reviewed.skus || []) bySku.set(skuKey(sku), reviewed);
}

function kreamId(product: Product) {
  try {
    const u = new URL(product.url);
    if (u.protocol !== 'https:' || !/^(?:www\.)?kream\.co\.kr$/.test(u.hostname)) return undefined;
    return decodeURIComponent(u.pathname).match(/^\/products\/(\d+)\/?(?:[?].*)?$/)?.[1];
  } catch { return undefined; }
}
function modelKeys(product: Product) {
  return [product.sku, product.model].flatMap(v => (v || '').split(/\s*[/,;｜|]\s*/))
    .map(skuKey).filter(v => /\d/.test(v) && v.length >= 5);
}
function reviewedFor(product: Product) {
  const id = kreamId(product);
  const keys = modelKeys(product);
  const matches = new Set(keys.map(key => bySku.get(key)).filter((row): row is ReviewedCustomsModel => !!row));
  if (matches.size > 1) return undefined;
  const [sku] = matches;
  const exact = (id && byKream.get(id)) || byUrl.get((product.url || '').split(/[?#]/)[0].replace(/\/$/, ''));
  if (sku && exact && sku !== exact) return undefined;
  if (sku && id && sku.kreamId && sku.kreamId !== id) return undefined;
  if (exact?.skus?.length && keys.length && !sku) return undefined;
  return exact || sku;
}

function sameCandidate(product: Product, candidate: Product) {
  const ownId = kreamId(product), linkedId = kreamId(candidate);
  if (ownId && linkedId) return ownId === linkedId;
  const comparison = compareProducts(product, candidate);
  if (comparison.status === '일치하지 않음') return false;
  const ownKeys = modelKeys(product), linked = modelKeys(candidate);
  if (ownKeys.length && linked.length) return ownKeys.some(key => linked.includes(key));
  const checked = linkedId ? byKream.get(linkedId) : undefined;
  if (ownKeys.length && checked?.skus?.length) return checked.skus.some(code => ownKeys.includes(skuKey(code)));
  return comparison.status === '정확히 일치' || comparison.status === '일치 가능성 높음';
}

function materialDetails(product: Product) {
  return [product.referenceOfficial, product.research].flatMap(research => [
    research?.description || '',
    ...(research?.specifications || []).filter(s => /material|fabric|upper|소재|갑피|재질|素材|表地|アッパー/i.test(s.key + s.label))
      .map(s => `${s.label} ${s.value}`),
  ]).join('\n');
}
const apparelKnit = /니트|편물|스웨트셔츠|스웨트팬츠|맨투맨|후드티|후디|티셔츠|스웨터|가디건|セーター|ニット|編物|スウェット|パーカー|カーディガン|[TＴ]シャツ|カットソー|\b(?:knit(?:ted|wear)?|hoodie|sweatshirt|sweatpants|sweater|cardigan|t[ -]?shirt|tee|french terry)\b/i;
const apparelWoven = /우븐|직물|데님|립스[톱탑]|ウーブン|織物|デニム|リップストップ|\b(?:woven|denim|ripstop|jeans|chinos?)\b/i;
const footwear = /스니커|운동화|샌들|구두|로퍼|부츠|슬리퍼|スニーカー|シューズ|サンダル|ローファー|ブーツ|靴|\b(?:shoes?|sneakers?|sandals?|boots?|loafers?|mules?|slides?)\b/i;
const leather = /천연가죽|가죽|스웨이드|누벅|본가죽|本革|天然皮革|牛革|羊革|スエード|スウェード|ヌバック|レザー|\b(?:leather|suede|nubuck|calfskin|lambskin|cowhide)\b/i;
const fakeLeather = /인조\s*가죽|합성\s*가죽|비건\s*(?:가죽|레더)|합성피혁|合成皮革|人工皮革|フェイクレザー|ヴィーガンレザー|(?:synthetic|artificial|faux|vegan|imitation|PU)\s*leather/gi;

function outerMaterial(details: string) {
  const parts = details.split(/[。.;；\n,，]/).filter(Boolean);
  const outer = parts.filter(part => /갑피|겉감|표면|表地|アッパー|表面|甲材|\b(?:upper|shell|outer fabric|exterior)\b/i.test(part));
  const principal = outer.length ? outer : parts;
  return principal.map(part => part
    .replace(/(?:leather|suede|nubuck|rib(?:bed)?[- ]knit|knit(?:ted)?)\s+(?:liner|lining|cuffs?|trims?|overlays?|patch(?:es)?|accents?)/gi, '')
    .replace(/(?:천연가죽|가죽|니트|レザー|本革|ニット)\s*(?:패치|장식|안감|소맷단|パッチ|の袖口|の裏地|トリム)/gi, '')
    .split(/안감|뒷감|소맷단|부자재|裏地|袖口|\b(?:liner|lining|cuffs?|trims?|overlays?|patch)\b/i)[0])
    .filter(part => !/코디|스타일링|スタイリング|コーディネート|\b(?:style with|pair with|wear with|layer over)\b/i.test(part)).join(' ');
}

export function classifyJapanCustoms(product: Product, candidate?: Product | null): CustomsProfile {
  const linked = candidate && sameCandidate(product, candidate) ? candidate : null;
  const reviewed = reviewedFor(product) || (linked && reviewedFor(linked));
  if (reviewed) return {
    ...tariffs[reviewed.kind], evidenceUrl:reviewed.evidenceUrl,
    reason:[reviewed.material, reviewed.caveat].filter(Boolean).join(' '),
    confidence:reviewed.caveat ? '추정' : '높음',
  };
  const products = [product, ...(linked ? [linked] : [])];
  const names = products.flatMap(p => [p.name, p.originalName, p.englishName, p.koreanName]).filter(Boolean).join(' ').normalize('NFKC');
  const details = products.map(materialDetails).join('\n').normalize('NFKC');
  const outer = outerMaterial(details);
  const evidence = names + '\n' + outer;
  const natural = leather.test(evidence.replace(fakeLeather, ' '));
  const textile = /메시|메쉬|캔버스|나일론|폴리에스터|ナイロン|ポリエステル|メッシュ|キャンバス|\b(?:mesh|canvas|textile|nylon|polyester|ripstop)\b/i.test(evidence);
  const inferred = (rate: Tariff, reason: string, confidence: CustomsProfile['confidence'] = '추정'): CustomsProfile =>
    ({...rate, reason, confidence});
  const hasType = (type: Product['category']) => products.some(p => p.category === type);

  if (/스트랩|밴드|ブレスレット|ベルト|バンド|\b(?:strap|band|bracelet)\b/i.test(names) &&
      /시계|워치|時計|ウォッチ|\bwatch\b/i.test(names) && !/ムーブメント|무브먼트|movement|dial|다이얼|文字盤/i.test(evidence)) {
    if (natural) return inferred(tariff('가죽 시계 밴드', 91, 10, true), '귀금속·모피 장식이 없는 일반 가죽 교체 밴드를 기준으로 계산합니다.');
    return inferred(tariff('시계 밴드 · 소재 확인', 91, 5, true), '교체용 밴드로 추정합니다. 밴드 소재와 버클 구성을 확인해 세율을 조정하세요.', '확인 필요');
  }
  if (/손목시계|링워치|문스와치|腕時計|ムーンスウォッチ|\b(?:watch|wristwatch|moonswatch)\b/i.test(names))
    return inferred(tariffs.watch, '시간을 표시하는 완제품 시계 기준입니다. 관세가 0%여도 과세 대상이면 수입소비세를 계산합니다.');
  if (/선글라스|안경|サングラス|眼鏡|メガネ|\b(?:sunglasses|eyeglasses|eyewear)\b/i.test(names))
    return inferred(tariffs.eyewear, '일반 렌즈가 장착된 완성 안경 기준입니다. 안경테 단품·전시용 렌즈는 세번을 확인하세요.');

  if (hasType('신발') || footwear.test(names)) {
    const mixed = natural && textile;
    if (natural) return inferred(tariffs.leatherShoes, mixed
      ? '가죽과 섬유가 함께 기재되어 일반 가죽화를 가정했습니다. 보강 장식을 제외한 갑피 외면이 섬유라면 8%가 후보입니다.'
      : '일반 성인용 천연가죽 신발로 추정합니다. 할당 외 1켤레는 30%와 4,300엔 중 큰 금액입니다. 경기용 여부와 갑피·본창을 확인하세요.',
      mixed ? '확인 필요' : '추정');
    if (/샌들|サンダル|\b(?:sandal|slide)s?\b/i.test(names) && /고무|ラバー|ゴム|rubber|eva foam/i.test(evidence) && !textile)
      return inferred(tariffs.rubberSandals, '일반 고무·플라스틱 샌들로 추정합니다. 본창과 갑피의 소재를 확인하세요.');
    if (/캔버스|キャンバス|\bcanvas\b/i.test(evidence))
      return inferred(tariffs.canvasShoes, '일상용 캔버스화로 추정합니다. 운동화 구조이면 8%가 후보입니다.');
    if (textile || /합성피혁|합성가죽|合成皮革|synthetic leather/i.test(evidence))
      return inferred(tariffs.textileShoes, '섬유 또는 합성재료 갑피를 기준으로 추정했습니다. 본창이나 갑피 일부가 천연가죽인지 확인하세요.');
    return inferred(tariffs.leatherShoes, '갑피 재질이 없어 일반 가죽화 비용을 우선 반영했습니다. 섬유·합성 갑피와 고무창이 확인되면 일반적으로 8%가 후보입니다.', '확인 필요');
  }
  if (/지갑|財布|ウォレット|\bwallet\b/i.test(names))
    return inferred(natural ? tariffs.leatherWallet : tariffs.textileWallet, '주머니에 넣어 쓰는 지갑의 외면을 기준으로 추정합니다. 귀금속 장식과 도금 여부를 확인하세요.');
  if (hasType('가방') || /가방|백팩|핸드백|숄더백|토트백|バッグ|リュック|ポーチ|\b(?:bag|handbag|backpack|pouch|tote)\b/i.test(names)) {
    if (natural && /핸드백|숄더백|토트백|ハンドバッグ|ショルダー|トート|\b(?:handbag|shoulder|tote)\b/i.test(names))
      return inferred(tariffs.leatherHandbag, '외면이 가죽인 개인 소지품용 핸드백으로 추정합니다. 핸드백은 소액면세 제외 품목입니다.');
    if (natural) return inferred(tariff('가죽 가방 · 용도 확인', 42, 10, false), '기타 가죽 가방 세율로 추정합니다. 핸드백·여행가방 등 용도에 따라 세율과 소액면세 여부가 달라집니다.', '확인 필요');
    return inferred(tariffs.textileBag, '장식보다 가방 외면의 재질과 용도가 기준입니다. 일반 섬유 가방으로 추정했습니다.', textile ? '추정' : '확인 필요');
  }
  if (hasType('모자') || /비니|모자|キャップ|帽子|ビーニー|\b(?:cap|hat|beanie)\b/i.test(names))
    return inferred(tariff('일반 섬유 모자', 65, 5, true, 5.8), '편물·직물 일반 모자를 기준으로 계산합니다.');
  if (/목걸이|펜던트|팔찌|ネックレス|ペンダント|チャーム|\b(?:necklace|charm|pendant|bracelet)\b/i.test(names))
    return inferred(tariffs.jewelry, '일반 모조 장신구로 추정했습니다. 귀금속 함량, 도금, 두 가지 이상 재료의 조합을 확인하세요.', '확인 필요');
  if (natural && /장갑|手袋|\bgloves?\b/i.test(names))
    return inferred(tariff('일반 가죽 장갑', 42, 10, false), '일반 가죽 장갑으로 추정했습니다. 운동용 여부와 특수 장식을 확인하세요.');
  if (leather.test(names.replace(fakeLeather, ' ')) &&
      !/trim|patch|detail|overlay|배색|트리밍|패치|장식|ディテール|パッチ|部分使い/i.test(names) &&
      !apparelWoven.test(names) && /재킷|자켓|코트|ジャンパー|ジャケット|コート|\b(?:jacket|coat)\b/i.test(names))
    return inferred(tariff('가죽 의류', 42, 10, true), '가죽을 겉감으로 쓴 의류로 추정했습니다. 모피·귀금속 장식이 있거나 가죽이 장식에만 쓰인 경우 세번을 확인하세요.');
  const isShirt = /티셔츠|Tシャツ|\b(?:t[ -]?shirt|tee)\b/i.test(names);
  if (isShirt && /무지|無地|\b(?:plain|solid)\b/i.test(evidence) && !/프린트|プリント|print|graphic/i.test(evidence))
    return inferred(tariff('무지 편물 티셔츠', 61, 7.4, false), '서로 다른 색의 실이나 날염이 없는 일반 편물 티셔츠로 추정합니다.');
  // Pick the garment named by the seller before incidental details such as knit cuffs or lining.
  if (apparelWoven.test(names)) return inferred(tariffs.woven, '상품명에 표시된 직물 구조를 기준으로 일반 재킷·바지를 가정합니다.');
  if (apparelKnit.test(names)) return inferred(tariffs.knit, '상품명에 표시된 편물 의류 기준입니다. 세부 세번은 조직·소재·프린트에 따라 달라집니다.');
  if (apparelWoven.test(outer)) return inferred(tariffs.woven, '상품 설명의 원단 조직을 기준으로 직물 겉감의 일반 재킷·바지를 가정합니다.');
  if (/니트|편물|프렌치\s*테리|ニット|編物|\b(?:knit(?:ted|wear)?|french terry)\b/i.test(outer))
    return inferred(tariffs.knit, '상품 설명에 기재된 편물 조직을 기준으로 가정합니다. 겉감, 안감 및 장식을 구분해 확인하세요.');
  if (hasType('의류') || /ジャケット|コート|パンツ|재킷|자켓|패딩|바지|후드|\b(?:jacket|coat|parka|pants|puffer)\b/i.test(names))
    return inferred(tariffs.woven, '직물 겉감 재킷·바지로 추정했습니다. 편물, 가죽, 모피 제품이면 다른 세번이 적용됩니다.', '확인 필요');
  return inferred({label:'품목 미확인', sourceUrl:majorProducts, ratePercent:5, lowValueExempt:false},
    '기타 품목의 간이세율 5%를 예산에 사용합니다. 면세 요건과 고액 일반세율이 확인될 때까지 소액면세를 적용하지 않습니다.', '확인 필요');
}

/** A manual ad-valorem rate substitutes the whole duty formula, including any per-pair floor. */
export function estimateJapanTaxes(saleJpy: number, profile: CustomsProfile, rateOverridePercent?: number | null) {
  const sale = Number.isFinite(saleJpy) && saleJpy > 0 ? Math.round(saleJpy) : 0;
  const taxableValueJpy = sale * 6 / 10;
  const manual = rateOverridePercent != null && Number.isFinite(rateOverridePercent) && rateOverridePercent >= 0 && rateOverridePercent <= 100;
  const automaticRate = taxableValueJpy > simplifiedLimit ? profile.generalRatePercent ?? profile.ratePercent : profile.ratePercent;
  const ratePercent = manual ? rateOverridePercent : automaticRate;
  const exempt = sale > 0 && taxableValueJpy <= 10_000 && profile.lowValueExempt;
  const dutyBase = Math.floor(taxableValueJpy / 1000) * 1000;
  const rateDuty = dutyBase * ratePercent / 100;
  const minimum = manual ? 0 : profile.minimumDutyJpy || 0;
  const taxable = sale > 0 && !exempt;
  const dutyJpy = taxable ? Math.floor((Math.max(minimum, rateDuty) + 1e-8) / 100) * 100 : 0;
  const consumptionBaseThousands = Math.floor((taxableValueJpy + dutyJpy) / 1000);
  const nationalJpy = taxable ? Math.floor(consumptionBaseThousands * 78 / 100) * 100 : 0;
  const localJpy = Math.floor(nationalJpy * 22 / 7800) * 100;
  const consumptionJpy = nationalJpy + localJpy;
  return {taxableValueJpy, ratePercent, exempt, minimumApplied:taxable && minimum > rateDuty,
    dutyJpy, nationalJpy, localJpy, consumptionJpy, totalJpy:dutyJpy + consumptionJpy};
}
