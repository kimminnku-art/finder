// Executed by Chrome in the isolated world of the shop tab selected by the user.
// Keep this function self-contained: executeScript serializes it without imports.
export function readShopProduct() {
  type RecordValue = Record<string, any>;
  const types = (entry: RecordValue, type: string) => [entry['@type']].flat().some(name => typeof name === 'string' && name.split('/').pop() === type);
  const products: RecordValue[] = [];
  function visit(value: unknown) {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    const entry = value as RecordValue;
    if (types(entry, 'Product')) products.push(entry);
    for (const key of ['@graph', 'mainEntity']) if (entry[key]) visit(entry[key]);
  }
  for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]')).slice(0, 24)) {
    const data = script.textContent || '';
    if (data.length <= 500_000) { try { visit(JSON.parse(data)); } catch {} }
  }
  const url = location.href;
  const product = products.find(entry => {
    try { return entry.url && new URL(entry.url, url).href === url; } catch { return false; }
  }) ?? (products.length === 1 ? products[0] : undefined);
  const offers: RecordValue[] = [product?.offers].flat().filter(entry => entry && types(entry, 'Offer'));
  const offer = offers.length === 1 ? offers[0] : undefined;
  const meta = (name: string) => document.querySelector('meta[property="'+name+'"]')?.getAttribute('content') || '';
  const str = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0,max) : '';
  const currency = str(offer?.priceCurrency || meta('product:price:currency'), 8).toUpperCase();
  const amount = Number(String(offer?.price ?? meta('product:price:amount')).replaceAll(',',''));
  const availability = str(offer?.availability, 100).split('/').pop();
  const color = str(product?.color, 100), size = str(product?.size, 80);
  return {url, shopName:str(meta('og:site_name') || location.hostname,100),
    title:str(product?.name || meta('og:title') || document.title, 240), sku:str(product?.mpn || product?.sku, 100), color, size,
    priceKrw:currency === 'KRW' && Number.isSafeInteger(amount) && amount>0 ? String(amount) : '',
    currency, stock:availability === 'OutOfStock' || availability === 'SoldOut' ? 'no' : ''};
}

export function isShopUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password &&
      !/(^|\.)(?:kream\.co\.kr|buyma\.com|chatgpt\.site)$/.test(u.hostname);
  } catch { return false; }
}
export type ShopOffer = {
  id:string; url:string; shopName:string; title:string; sku:string; color:string; size:string;
  priceKrw:number; shippingKrw:number; feeKrw:number; inStock:boolean; capturedAt:string;
};
export function makeOffer(draft: any, activeUrl: string): ShopOffer {
  if (!draft || !isShopUrl(activeUrl) || activeUrl !== draft.url) throw new Error('상품 페이지가 바뀌었습니다. 확장을 다시 열어 가격을 확인하세요.');
  const label = (key:string, max:number) => {
    const value = draft[key];
    if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) throw new Error('구매처·상품명·품번·색상·사이즈를 모두 확인하세요.');
    return value.trim();
  };
  const amount = (key:string,min:number) => {
    const value = draft[key];
    if (!Number.isSafeInteger(value) || value < min || value > 100_000_000) throw new Error('상품가와 배송비·구매 수수료를 원 단위로 확인하세요.');
    return value as number;
  };
  if (typeof draft.inStock !== 'boolean') throw new Error('이 사이즈의 재고 상태를 선택하세요.');
  return {id:crypto.randomUUID(),url:activeUrl,shopName:label('shopName',100),title:label('title',240),sku:label('sku',100),
    color:label('color',100),size:label('size',80),priceKrw:amount('priceKrw',1),shippingKrw:amount('shippingKrw',0),
    feeKrw:amount('feeKrw',0),inStock:draft.inStock,capturedAt:new Date().toISOString()};
}
