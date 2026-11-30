import {describe, expect, it, vi} from 'vitest';
// @ts-ignore Shared browser module is intentionally plain JavaScript.
import {normalizeKreamColorUrl, readColorProduct, readColorVariants} from '../public/studio/color-variants.mjs';

const source = 'https://kream.co.kr/products/689228';
const other = 'https://kream.co.kr/products/704806';
const image = 'https://kream-phinf.pstatic.net/example.jpg';

function nuxt(root: unknown) {
  const table: unknown[] = [];
  function add(value: unknown): number {
    const id = table.length; table.push(null);
    table[id] = Array.isArray(value) ? value.map(add) : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, add(item)])) : value;
    return id;
  }
  add(root);
  return `<script id="__NUXT_DATA__" type="application/json">${JSON.stringify(table)}</script>`;
}
function fixture(options: {sizes?: unknown[], path?: string, currentId?: number, images?: string[], thumbnail?: string} = {}) {
  return nuxt({path: options.path || '/products/689228', pinia: {productDetail: {
    productDetailHeader: {meta: {product_series: [
      {product_id: options.currentId || 689228, product: {translated_name: 'Puffer Brown', color: 'BROWN', model_number: 'PUFFER-01', sizes: options.sizes || [], image_url: options.thumbnail || ''}, images: (options.images || [image]).map(url => ({url}))},
      {product_id: 704806, product: {translated_name: 'Puffer Green', color: 'GREEN', model_number: 'PUFFER-02'}, images: [{url: 'https://kream-phinf.pstatic.net/green.png'}]},
    ]}},
    recommendations: [{product_id: 1234, product: {name: 'Unrelated shoes'}, images: [{url: image}]}],
    productDetailContent: {content: [{display_type: 'image_body', id: 'product_detail-detail_image_0', image_element: {default_variation: {url: 'https://kream-phinf.pstatic.net/detail.jpg'}}}]},
  }, social: {images: [{url: 'https://kream-phinf.pstatic.net/style.jpg'}]}}});
}
const fetchHtml = (html: string) => vi.fn(async () => new Response(html, {headers: {'content-type': 'text/html'}}));

describe('KREAM color source URL boundary', () => {
  it('normalizes product identity and removes base_product_id', () => {
    expect(normalizeKreamColorUrl(`${other}?base_product_id=689228#x`)).toBe(other);
    expect(normalizeKreamColorUrl('https://www.kream.co.kr/products/704806/')).toBe(other);
  });
  it.each(['https://kream.co.kr.evil.test/products/1', 'https://kream.co.kr@evil.test/products/1', 'https://user:secret@kream.co.kr/products/1', 'http://kream.co.kr/products/1', 'https://kream.co.kr:444/products/1', 'https://kream.co.kr/social/products/1', 'https://kream.co.kr/products/1/other', 'https://kream.co.kr/products/0', 'file:///products/1'])('rejects unsupported input without fetch: %s', async value => {
    const fetcher = fetchHtml('');
    await expect(readColorVariants(value, {fetcher})).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('public same-product color discovery', () => {
  it('reads declared series and only own gallery images, excluding descriptions, recommendations and styles', async () => {
    const fetcher = fetchHtml(fixture());
    const result = await readColorVariants(source, {fetcher});
    expect(result.variants.map((item: {url: string}) => item.url)).toEqual([source, other]);
    expect(result.variants[0]).toMatchObject({name: 'Puffer Brown', model: 'PUFFER-01', color: 'BROWN', image, sizes: [], prices: []});
    expect(result.variants[0].photos).toHaveLength(1);
    expect(result.variants[1].photos).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain('style.jpg');
    expect(JSON.stringify(result)).not.toContain('detail.jpg');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]).toMatchObject([`https://r.jina.ai/${source}`, {credentials: 'omit', redirect: 'error', headers: {'X-Respond-With': 'html'}}]);
  });
  it('keeps gallery order and contiguous numbering after excluding description images', async () => {
    const images = [image, 'https://kream-phinf.pstatic.net/back.jpg', 'https://kream-phinf.pstatic.net/side.jpg'];
    const product = await readColorProduct(source, {fetcher: fetchHtml(fixture({images}))});
    expect(product.photos.map((item: {src: string}) => new URL(item.src, source).searchParams.get('image'))).toEqual(images);
    expect(product.photos.map((item: {index: number, imageNumber: number, group: string}) => [item.index, item.imageNumber, item.group])).toEqual([[0, 1, 'gallery'], [1, 2, 'gallery'], [2, 3, 'gallery']]);
  });
  it('does not fall back to a description panel when the gallery is empty', async () => {
    const product = await readColorProduct(source, {fetcher: fetchHtml(fixture({images: []}))});
    expect(product.photos).toEqual([]);
    expect(product.image).toBe('');
  });
  it('retains a verified product thumbnail when the detailed reader has only description panels', async () => {
    const product = await readColorProduct(source, {fetcher: fetchHtml(fixture({images: [], thumbnail: image}))});
    expect(product.photos).toHaveLength(1);
    expect(product.photos[0]).toMatchObject({group: 'gallery', index: 0, imageNumber: 1});
    expect(new URL(product.photos[0].src, source).searchParams.get('image')).toBe(image);
    expect(product.image).toBe(image);
  });
  it('rejects data from another product path', async () => {
    await expect(readColorVariants(source, {fetcher: fetchHtml(fixture({path: '/products/1234'}))})).rejects.toThrow('상품 번호');
  });
  it('does not accept a series that omits the requested product', async () => {
    await expect(readColorVariants(source, {fetcher: fetchHtml(fixture({currentId: 111}))})).rejects.toThrow('색상 목록');
  });
  it('uses verified product metadata for manual input, not surrounding arbitrary product links', async () => {
    const html = `<meta property="og:url" content="${source}"><meta property="og:title" content="Puffer Brown"><meta property="og:image" content="${image}"><a href="/products/1234?base_product_id=689228">Recommended</a><script>throw new Error('never execute')</script>`;
    const result = await readColorVariants(source, {fetcher: fetchHtml(html)});
    expect(result.variants).toHaveLength(1);
    expect(result.warnings[0]).toContain('직접 추가');
    const product = await readColorProduct(source, {fetcher: fetchHtml(html)});
    expect(product).toMatchObject({url: source, name: 'Puffer Brown', image, sizes: [], prices: []});
  });
  it('excludes unapproved image hosts', async () => {
    const html = `<meta property="og:url" content="${source}"><meta property="og:title" content="Product"><meta property="og:image" content="https://evil.test/image.jpg">`;
    expect((await readColorProduct(source, {fetcher: fetchHtml(html)})).photos).toEqual([]);
  });
  it('rejects login or error page metadata and mismatched canonical identity', async () => {
    await expect(readColorProduct(source, {fetcher: fetchHtml('<meta property="og:title" content="Login">')})).rejects.toThrow('정보');
    await expect(readColorProduct(source, {fetcher: fetchHtml(`<link rel="canonical" href="${other}"><meta property="og:title" content="Other">`)})).rejects.toThrow('상품 주소');
  });
});

describe('size price provenance', () => {
  it('reads the observed public detail meta and serialized option picker without applying aggregate prices', async () => {
    const picker = {actions: [{type: 'bottom_sheet', value: 'open_transaction_history_option_picker', parameters: {product_options: [
      JSON.stringify({key: 'XXS', name: 'XXS', name_display: 'XXS'}), JSON.stringify({key: 'S', name: 'S', name_display: 'S'}),
      JSON.stringify({key: 'L', name_display: 'L'}), JSON.stringify({key: 'bad', name_display: 'OTHER', product_id: 1234}), 'malformed',
    ]}}]};
    const html = nuxt({path: '/products/704806', pinia: {productDetail: {
      productDetailHeader: {meta: {product_series: [
        {product_id: 704806, product: {name: 'Puffer Mica Green'}, images: [{url: image}]},
        {product_id: 689228, product: {name: 'Puffer Brown'}, actions: [{type: 'event_log', value: 'click_product', parameters: {properties: [JSON.stringify({product_id: 689228, container_key: 'product_series_group', product_style_code: 'FN8197-237'})]}}]},
      ]}},
      productDetailContent: {
        meta: {name: 'Puffer Mica Green', style_code: 'FN8197-330', color: 'Mica Green/Cyber/Cyber', price: 550000, last_sale_price: 599000, availability: true},
        purchase_panel_pc: {items: [{header_item: picker}]},
        content: {items: [{meta: {size_table: {column_headers: ['XXXL']}}, items: [picker]}]},
      },
    }}});
    const result = await readColorVariants(other, {fetcher: fetchHtml(html)});
    expect(result.variants[0]).toMatchObject({model: 'FN8197-330', color: 'Mica Green/Cyber/Cyber', sizes: ['XXS', 'S', 'L'], prices: []});
    expect(result.variants[1]).toMatchObject({model: 'FN8197-237', color: '', sizes: [], prices: []});
  });
  it('reads only the current transaction section header, not recommendations or historic trade prices', async () => {
    const picker = (size: string) => ({actions: [{type: 'bottom_sheet', value: 'open_transaction_history_option_picker', parameters: {product_options: [JSON.stringify({name_display: size})]}}]});
    const html = nuxt({path: '/products/689228', pinia: {productDetail: {
      productDetailHeader: {meta: {product_series: [{product_id: 689228, product: {name: 'Puffer'}, images: [{url: image}]}]}},
      productDetailContent: {content: {items: [
        {header_item: picker('M'), meta: {transaction_history: {sales: [{price: 50000, product_option: {name: 'S'}}]}}},
        {header_item: picker('UNRELATED'), meta: {recommendations: true}},
      ]}},
    }}});
    expect(await readColorProduct(source, {fetcher: fetchHtml(html)})).toMatchObject({sizes: ['M'], prices: []});
  });
  it('keeps explicit purchase bids unavailable and never invents unknown prices', async () => {
    const html = fixture({sizes: [
      {size: 'XS', status: '구매입찰'}, {size: 'S', instant_buy_price: 340000},
      {size: 'M', price: 220000}, {name: 'L'}, {size: 'XL', instant_buy_price: -1},
    ]});
    const result = await readColorProduct(source, {fetcher: fetchHtml(html)});
    expect(result.sizes).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    expect(result.prices).toEqual([{size: 'XS', amount: null, availability: 'out-of-stock'}, {size: 'S', amount: 340000, availability: 'available'}]);
  });
  it('does not turn JSON-LD aggregate lowPrice or offers into size costs', async () => {
    const html = `<script type="application/ld+json">${JSON.stringify({'@type': 'Product', url: source, name: 'Puffer', size: ['S', 'M'], offers: {lowPrice: 10000, price: 12000, availability: 'https://schema.org/InStock'}})}</script>`;
    expect(await readColorProduct(source, {fetcher: fetchHtml(html)})).toMatchObject({sizes: [], prices: []});
  });
  it('does not choose one of conflicting duplicate size prices', async () => {
    const result = await readColorProduct(source, {fetcher: fetchHtml(fixture({sizes: [{size: 'M', instant_buy_price: 100}, {size: 'M', instant_buy_price: 200}]}))});
    expect(result.sizes).toEqual(['M']);
    expect(result.prices).toEqual([]);
    expect(result.warnings.join(' ')).toContain('서로 다른');
  });
});

describe('public reader limits', () => {
  it.each([403, 429])('does not retry or bypass status %s', async status => {
    const fetcher = vi.fn(async () => new Response('blocked', {status}));
    await expect(readColorVariants(source, {fetcher})).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('honors cancellation before fetching', async () => {
    const controller = new AbortController(); controller.abort(); const fetcher = fetchHtml(fixture());
    await expect(readColorVariants(source, {signal: controller.signal, fetcher})).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('rejects oversized declared and streamed bodies', async () => {
    const declared = vi.fn(async () => new Response('', {headers: {'content-length': String(4 * 1024 * 1024)}}));
    await expect(readColorVariants(source, {fetcher: declared})).rejects.toThrow('너무 큽니다');
    await expect(readColorVariants(source, {fetcher: fetchHtml('x'.repeat(3 * 1024 * 1024 + 1))})).rejects.toThrow('너무 큽니다');
  });
});
