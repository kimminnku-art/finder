import {imageURL, parseProductDetail} from './kream-source.mjs';

const MAX_BYTES = 3 * 1024 * 1024;
const UNKNOWN_SIZES = '공개 페이지에서 사이즈별 구매가·재고를 확인하지 못했습니다. KREAM에서 확인해 주세요.';
const UNKNOWN_FAMILY = '같은 상품의 다른 색상 목록을 확인하지 못했습니다. 색상별 KREAM URL을 직접 추가해 주세요.';

export function normalizeKreamColorUrl(value) {
  let url;
  try { url = new URL(String(value).trim()); } catch { throw Error('KREAM 상품 URL을 입력해 주세요.'); }
  const id = url.pathname.match(/^\/products\/([1-9]\d*)\/?$/)?.[1];
  if (url.protocol !== 'https:' || !['kream.co.kr', 'www.kream.co.kr'].includes(url.hostname)
      || url.username || url.password || url.port || !id) throw Error('https://kream.co.kr/products/상품번호 주소만 지원합니다.');
  return `https://kream.co.kr/products/${id}`;
}

const clean = value => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 500) : '';
const decode = value => String(value || '').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const attrs = text => Object.fromEntries([...text.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m => [m[1].toLowerCase(), decode(m[2])]));
const safeUrl = value => { try { return normalizeKreamColorUrl(value); } catch { return ''; } };

// Nuxt's public serialization is read as data, never executed. Only the product
// detail store's declared color series is traversed; recommendation feeds are not.
function publicState(html, id) {
  const script = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].find(m => attrs(m[1]).id === '__NUXT_DATA__');
  if (!script) return null;
  let table;
  try { table = JSON.parse(script[2]); } catch { return null; }
  if (!Array.isArray(table) || table.length > 100000) return null;
  const get = ref => {
    for (let depth = 0; depth < 15; depth++) {
      if (!Number.isInteger(ref) || ref < 0 || ref >= table.length) return undefined;
      const item = table[ref];
      if (Array.isArray(item) && ['Reactive', 'ShallowReactive', 'Ref', 'ShallowRef'].includes(item[0])) { ref = item[1]; continue; }
      return item;
    }
  };
  const root = get(0), path = get(root?.path);
  if (typeof path === 'string' && path.split('?')[0] !== `/products/${id}`) throw Error('입력한 상품과 공개 페이지의 상품 번호가 다릅니다.');
  if (typeof path !== 'string') return null;
  const store = get(get(root?.pinia)?.productDetail);
  const header = get(store?.productDetailHeader), meta = get(header?.meta);
  const refs = get(meta?.product_series);
  if (!Array.isArray(refs)) return null;
  const series = refs.slice(0, 100).map(get).filter(p => p && typeof p === 'object' && /^\d+$/.test(String(get(p.product_id))));
  if (!series.some(p => String(get(p.product_id)) === id)) throw Error('입력한 상품이 색상 목록에 없어 자동 연결을 중단했습니다.');
  return {get, series, content: get(store?.productDetailContent)};
}

function photo(url, index, group = 'gallery') {
  const preview = new URL(url); preview.searchParams.set('type', 'm');
  return {src: `/api/studio/kream?image=${encodeURIComponent(url)}`, previewSrc: `/api/studio/kream?image=${encodeURIComponent(preview.href)}`, index, group, imageNumber: index + 1};
}

function readSizes(product, entry, get) {
  const rows = [], seen = new Set(), warnings = [];
  // Do not inspect offers/lowest_price: they are aggregate prices, not size costs.
  for (const holder of [product, entry]) for (const key of ['sizes', 'size_options']) {
    const list = get(holder?.[key]);
    if (!Array.isArray(list)) continue;
    for (const ref of list.slice(0, 200)) {
      const row = get(ref);
      const size = clean(typeof row === 'string' ? row : get(row?.size) || get(row?.size_name) || get(row?.name));
      if (!size || size.length > 80) continue;
      const label = clean(get(row?.availability) || get(row?.status) || get(row?.price_label));
      const bid = /^(구매\s*입찰|out[-_ ]of[-_ ]stock|sold[-_ ]out)$/i.test(label);
      const raw = get(row?.instant_buy_price) ?? get(row?.purchase_price);
      const amount = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : null;
      if (seen.has(size)) {
        const old = rows.find(item => item.size === size);
        if (old && (old.amount !== (bid ? null : amount) || (old.availability === 'out-of-stock') !== bid)) {
          old.amount = null; delete old.availability;
          warnings.push(`${size}: 서로 다른 가격·재고 정보가 있어 직접 확인이 필요합니다.`);
        }
        continue;
      }
      seen.add(size);
      rows.push({size, amount: bid ? null : amount, ...(bid ? {availability: 'out-of-stock'} : amount !== null ? {availability: 'available'} : {})});
    }
  }
  return {sizes: rows.map(row => row.size), prices: rows.filter(row => row.amount !== null || row.availability === 'out-of-stock'), warnings};
}

function variantFromSeries(entry, get) {
  const id = String(get(entry.product_id)), product = get(entry.product) || entry;
  const name = clean(get(product.translated_name) || get(product.name) || get(product.original_name));
  const color = clean(get(product.color) || get(product.color_name) || get(entry.color));
  let model = clean(get(product.model_number) || get(product.style_code) || get(product.model));
  // The public series explicitly identifies each swatch's own style code in its
  // serialized event metadata. Read it as JSON only; never run the action.
  for (const ref of get(entry.actions) || []) {
    const action = get(ref);
    if (get(action?.type) !== 'event_log' || get(action?.value) !== 'click_product') continue;
    for (const propRef of get(get(action?.parameters)?.properties) || []) {
      try {
        const value = JSON.parse(get(propRef));
        if (String(value.product_id) === id && value.container_key === 'product_series_group') model ||= clean(value.product_style_code);
      } catch {}
    }
  }
  const images = get(entry.images), urls = [];
  if (Array.isArray(images)) for (const ref of images.slice(0, 100)) {
    const item = get(ref), url = imageURL(typeof item === 'string' ? item : get(item?.url));
    if (url && !urls.includes(url)) urls.push(url);
  }
  const thumbnail = imageURL(get(product.image_url) || get(product.image) || get(entry.image_url));
  if (!urls.length && thumbnail) urls.push(thumbnail);
  const {sizes, prices, warnings} = readSizes(product, entry, get);
  if (!prices.length) warnings.push(UNKNOWN_SIZES);
  else if (prices.length < sizes.length) warnings.push('일부 사이즈의 구매가·재고는 공개 페이지에 없어 비워두었습니다. KREAM에서 확인해 주세요.');
  if (!name) warnings.push('상품명을 확인하지 못했습니다. 해당 색상의 상품 페이지를 확인해 주세요.');
  return {url: `https://kream.co.kr/products/${id}`, name, color, model, image: urls[0] || '', sizes, prices, warnings, photos: urls.map((url, index) => photo(url, index))};
}

function enrichCurrentDetail(current, {get, content}) {
  if (!content) return;
  const meta = get(content.meta);
  // The enclosing Nuxt path and series identity have already been checked. This
  // metadata belongs only to the opened product, never its sibling colors.
  current.color = clean(get(meta?.color)) || current.color;
  current.model = clean(get(meta?.style_code)) || current.model;
  current.name = clean(get(meta?.translated_name) || get(meta?.name)) || current.name;
  const sizes = new Set(current.sizes), visited = new Set();
  function walk(ref, depth = 0) {
    if (depth > 25 || visited.size > 10000 || visited.has(ref)) return;
    visited.add(ref);
    const node = get(ref);
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const child of node.slice(0, 200)) walk(child, depth + 1); return; }
    for (const actionRef of get(node.actions) || []) {
      const action = get(actionRef);
      if (get(action?.type) !== 'bottom_sheet' || get(action?.value) !== 'open_transaction_history_option_picker') continue;
      const options = get(get(action.parameters)?.product_options);
      if (!Array.isArray(options)) continue;
      for (const optionRef of options.slice(0, 200)) {
        try {
          const option = JSON.parse(get(optionRef));
          if (option?.product_id != null && String(option.product_id) !== current.url.split('/').pop()) continue;
          const size = clean(option?.name_display || option?.name || option?.key);
          if (size && size.length <= 80 && !/^(?:모든\s*사이즈|전체|ALL)$/i.test(size)) sizes.add(size);
        } catch {}
      }
    }
    for (const key of ['items', 'header_item', 'left_item', 'right_item']) if (node[key] !== undefined) walk(node[key], depth + 1);
  }
  // Only the current product's purchase panel and transaction-history header.
  // Never read reviews, recommendation cards, or size charts as purchasable sizes.
  walk(content.purchase_panel_pc);
  const sections = get(get(content.content)?.items);
  if (Array.isArray(sections)) for (const ref of sections) {
    const section = get(ref), sectionMeta = get(section?.meta);
    if (get(sectionMeta?.transaction_history)) walk(section.header_item);
  }
  current.sizes = [...sizes];
}

function metadataVariant(html, sourceUrl) {
  const meta = {};
  for (const match of html.matchAll(/<meta\b([^>]*)>/gi)) { const a = attrs(match[1]); meta[a.property || a.name] = a.content; }
  const canonical = [...html.matchAll(/<link\b([^>]*)>/gi)].map(m => attrs(m[1])).find(a => a.rel === 'canonical')?.href;
  for (const identity of [canonical, meta['og:url']].filter(Boolean)) {
    if (safeUrl(identity) !== sourceUrl) throw Error('입력한 상품과 공개 페이지의 상품 주소가 다릅니다.');
  }
  let jsonProduct;
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (attrs(match[1]).type !== 'application/ld+json') continue;
    try {
      const json = JSON.parse(match[2]);
      const candidates = Array.isArray(json) ? json : Array.isArray(json?.['@graph']) ? json['@graph'] : [json];
      jsonProduct = candidates.find(p => p?.['@type'] === 'Product' && safeUrl(p.url || p['@id']) === sourceUrl) || jsonProduct;
    } catch {}
  }
  if (!canonical && !meta['og:url'] && !jsonProduct) throw Error('공개 페이지에서 이 상품의 정보를 확인하지 못했습니다. KREAM 상품 URL을 확인해 주세요.');
  const name = clean(jsonProduct?.name || meta['og:title']);
  if (!name) throw Error('공개 페이지에서 상품명을 확인하지 못했습니다.');
  const images = Array.isArray(jsonProduct?.image) ? jsonProduct.image : [jsonProduct?.image || meta['og:image']];
  const urls = [...new Set(images.map(value => imageURL(typeof value === 'string' ? value : value?.url)).filter(Boolean))].slice(0, 100);
  return {url: sourceUrl, name, color: clean(jsonProduct?.color), model: clean(jsonProduct?.sku || jsonProduct?.mpn), image: urls[0] || '', sizes: [], prices: [], warnings: [UNKNOWN_SIZES], photos: urls.map((url, index) => photo(url, index))};
}

async function fetchPage(sourceUrl, {signal, fetcher = fetch} = {}) {
  signal?.throwIfAborted();
  const response = await fetcher(`https://r.jina.ai/${sourceUrl}`, {
    credentials: 'omit', redirect: 'error',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45000)]) : AbortSignal.timeout(45000),
    headers: {'X-Respond-With': 'html'},
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error(response.status === 429 ? '요청이 많아 색상 목록을 읽지 못했습니다. 잠시 후 다시 시도해 주세요.' : response.status === 403 ? '공개 페이지 접근이 제한되어 색상 목록을 읽지 못했습니다. URL을 직접 추가하거나 나중에 다시 시도해 주세요.' : 'KREAM 공개 상품 정보를 읽지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
  if (Number(response.headers.get('content-length')) > MAX_BYTES) { await response.body?.cancel(); throw Error('상품 페이지의 내용이 너무 큽니다.'); }
  if (!response.body) throw Error('상품 페이지의 내용이 비어 있습니다.');
  const reader = response.body.getReader(), chunks = []; let count = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const {done, value} = await reader.read(); if (done) break;
      count += value.byteLength;
      if (count > MAX_BYTES) throw Error('상품 페이지의 내용이 너무 큽니다.');
      chunks.push(value);
    }
  } catch (error) { await reader.cancel(); throw error; }
  return new Blob(chunks).text();
}

function parsePage(html, sourceUrl) {
  const id = sourceUrl.split('/').pop(), state = publicState(html, id);
  if (!state) return {sourceUrl, variants: [metadataVariant(html, sourceUrl)], warnings: [UNKNOWN_FAMILY]};
  const seen = new Set(), variants = state.series.map(entry => variantFromSeries(entry, state.get)).filter(item => {
    if (seen.has(item.url)) return false; seen.add(item.url); return true;
  });
  const current = variants.find(item => item.url === sourceUrl);
  enrichCurrentDetail(current, state);
  // The shared detail reader also exposes description panels. Automatic color
  // imports use only the product gallery; retain the verified thumbnail fallback.
  try {
    const detail = parseProductDetail(html, id);
    const gallery = detail.photos.filter(item => item.group === 'gallery');
    if (gallery.length) current.photos = gallery.map((item, index) => photo(item.url, index));
    current.image ||= gallery[0]?.url || '';
    current.name ||= clean(detail.title);
  } catch { /* Gallery metadata remains useful when detailed images are absent. */ }
  return {sourceUrl, variants, warnings: variants.length > 1 ? [] : [UNKNOWN_FAMILY]};
}

export async function readColorVariants(value, options = {}) {
  const sourceUrl = normalizeKreamColorUrl(value);
  return parsePage(await fetchPage(sourceUrl, options), sourceUrl);
}

export async function readColorProduct(value, options = {}) {
  const sourceUrl = normalizeKreamColorUrl(value);
  const result = parsePage(await fetchPage(sourceUrl, options), sourceUrl);
  return result.variants.find(item => item.url === sourceUrl);
}
