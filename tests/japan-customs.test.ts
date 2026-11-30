import {describe, expect, it} from 'vitest';
import {emptyProduct, type Product} from '../src/core/types';
import {classifyJapanCustoms, estimateJapanTaxes, GENERAL_TARIFF_FROM_SALE_JPY} from '../src/core/japan-customs';
import {reviewedCustomsModels} from '../src/core/japan-customs-models';

const sample = (fields: Partial<Product> = {}) => ({...emptyProduct(), category:'기타' as const, ...fields});
const sku = (model: string) => classifyJapanCustoms(sample({model}));
const linked = (id: string) => sample({platform:'kream', url:'https://kream.co.kr/products/' + id});

describe('Japanese personal-use prepaid import costs', () => {
  it('keeps the per-pair minimum, then calculates national and local tax separately', () => {
    const rate = sku('DD3223-100');
    expect(estimateJapanTaxes(59800, rate)).toMatchObject({taxableValueJpy:35880, dutyJpy:10500, nationalJpy:3500, localJpy:900, totalJpy:14900});
    expect(estimateJapanTaxes(15000, rate)).toMatchObject({exempt:false, minimumApplied:true, dutyJpy:4300, consumptionJpy:1200});
  });
  it('rounds only after checking the low-value threshold and keeps import tax on duty-free watches', () => {
    const rate = sku('SO33B700');
    expect(estimateJapanTaxes(16666, rate)).toMatchObject({exempt:true, totalJpy:0});
    expect(estimateJapanTaxes(16667, rate)).toMatchObject({exempt:false, dutyJpy:0, nationalJpy:700, localJpy:100});
    expect(estimateJapanTaxes(16666, sku('KC2209')).dutyJpy).toBeGreaterThan(0);
    expect(estimateJapanTaxes(16666, sku('749455VBWD28803')).totalJpy).toBe(0);
  });
  it('switches only simplified headings above ¥200,000 of customs value', () => {
    const garment = sku('005FC0000');
    expect(estimateJapanTaxes(GENERAL_TARIFF_FROM_SALE_JPY - 1, garment).ratePercent).toBe(10);
    expect(estimateJapanTaxes(GENERAL_TARIFF_FROM_SALE_JPY, garment).ratePercent).toBe(9.1);
    expect(estimateJapanTaxes(GENERAL_TARIFF_FROM_SALE_JPY, sku('VN000EFEBLK')).ratePercent).toBe(6.7);
  });
  it('manual 0% replaces the tariff and the monetary minimum while keeping import consumption tax', () => {
    const rate = sku('AJ664');
    expect(estimateJapanTaxes(20000, rate, 0)).toMatchObject({ratePercent:0, dutyJpy:0, minimumApplied:false, consumptionJpy:1100});
    expect(estimateJapanTaxes(20000, rate, 8)).toMatchObject({ratePercent:8, dutyJpy:900, minimumApplied:false});
    expect(estimateJapanTaxes(20000, rate, null).minimumApplied).toBe(true);
    expect(estimateJapanTaxes(20000, rate, NaN).ratePercent).toBe(30);
    expect(estimateJapanTaxes(0, rate).totalJpy).toBe(0);
  });
});

describe('product identity and material evidence', () => {
  it('does not match BUYMA listing IDs or another colour’s parent-product parameter', () => {
    expect(classifyJapanCustoms(sample({url:'https://www.buyma.com/item/613815/', listingId:'613815'})).evidenceUrl).toBeUndefined();
    expect(classifyJapanCustoms(linked('299448?base_product_id=613815')).ratePercent).toBe(8);
    expect(classifyJapanCustoms(linked('524578?base_product_id=524579')).evidenceUrl).toBeUndefined();
    expect(classifyJapanCustoms(linked('524579')).reason).toContain('Takion T1');
    expect(classifyJapanCustoms(linked('170621')).reason).toContain('FB8623-010');
  });
  it('uses normalized complete model numbers and rejects inconsistent linked SKU or colour', () => {
    expect(sku('dd3223100').ratePercent).toBe(30);
    expect(sku('DD3223').evidenceUrl).toBeUndefined();
    expect(classifyJapanCustoms(sample({model:'XX9999-000', category:'가방'}), linked('25620')).evidenceUrl).toBeUndefined();
    expect(classifyJapanCustoms(sample({name:'unidentified product'}), linked('25620')).evidenceUrl).toBeUndefined();
    expect(classifyJapanCustoms(sample({color:'Black'}), {...linked('25620'), color:'White'}).evidenceUrl).toBeUndefined();
    expect(classifyJapanCustoms({...linked('299448'), sku:'DD3223-100'}).evidenceUrl).toBeUndefined();
    expect(classifyJapanCustoms(linked('45080')).evidenceUrl).toBeUndefined();
  });
  it('uses descriptions and material labels, distinguishes outer fabric from lining and faux leather from natural leather', () => {
    const product = sample({name:'Sneakers', research:{description:'合成皮革とメッシュのアッパー', specifications:[], reviews:[], images:[], sourceUrl:'', checkedAt:'', status:''}});
    expect(classifyJapanCustoms(product)).toMatchObject({ratePercent:8, lowValueExempt:true});
    expect(classifyJapanCustoms({...product, name:'Denim jacket', research:{...product.research!, description:'Knit cuffs'}}).ratePercent).toBe(10);
    expect(classifyJapanCustoms({...product, name:'Sneakers', research:{...product.research!, description:'Mesh upper with suede overlays, leather lining'}}).ratePercent).toBe(8);
    expect(classifyJapanCustoms({...product, name:'Leather Trim Denim Jacket'}).sourceUrl).toContain('j_62');
    expect(classifyJapanCustoms({...product, name:'Track Jacket', research:{...product.research!, description:'겉감은 립스톱 직물. 안감은 편물.'}}).sourceUrl).toContain('j_62');
    expect(sku('UNKNOWN').confidence).toBe('확인 필요');
  });
  it('has a public source and at least one usable identity for every reviewed model', () => {
    for (const record of reviewedCustomsModels) {
      const product = record.kreamId ? linked(record.kreamId) : sample({model:record.skus?.[0], url:record.productUrl || ''});
      expect(classifyJapanCustoms(product).evidenceUrl).toBe(record.evidenceUrl);
      expect(record.evidenceUrl).toMatch(/^https:\/\//);
    }
  });
});
