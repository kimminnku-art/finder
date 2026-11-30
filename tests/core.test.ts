import {describe,it,expect,vi,afterEach} from 'vitest';
import {cost,defaults,packingDefaults,weight,match,premiumEligible} from '../src/core/calculations';
import {emptyProduct} from '../src/core/types';
import {validateUrl,safeFetch,robotsAllowed} from '../server/safe-fetch';
import {parseBuyma,parseKream,candidateUrls} from '../server/adapters/parsers';
import {kream} from '../server/adapters';
import {handleApi} from '../server/api';
const p=(model:string)=>({...emptyProduct(),model});
afterEach(()=>vi.restoreAllMocks());
describe('구매 원가',()=>{
 it('일반 3.3%와 일반배송 합산',()=>expect(cost(100000,defaults,false,false,500)?.total).toBe(106800));
 it('프리미엄 2.2%와 빠른배송',()=>expect(cost(100000,defaults,true,true,0)?.total).toBe(107200));
 it('VAT 전 상한 30만원 적용',()=>expect(cost(20000000,defaults,false,false,0)?.fee).toBe(330000));
 it('VAT 포함 상한 선택',()=>expect(cost(20000000,{...defaults,capIncludesVat:true},false,false,0)?.fee).toBe(300000));
 it('미조회 가격은 비용 0으로 표시하지 않음',()=>expect(cost(null,defaults,false,false,0)).toBeNull());
 it('음수 및 NaN 거부',()=>{expect(cost(-1,defaults,false,false,0)).toBeNull();expect(cost(NaN,defaults,false,false,0)).toBeNull()});
 it('가격 수정 시 재계산',()=>expect(cost(200000,defaults,false,false,0)?.fee).toBe(6600));
 it('실제 VAT 포함 수수료를 중복 과세 없이 우선 반영',()=>{const c=cost(197000,defaults,false,false,0,4300);expect(c?.fee).toBe(4300);expect(c?.total).toBe(204300);expect(c?.feeSource).toBe('manual')});
 it('실제 수수료 0원과 자동 계산 복원 구분',()=>{expect(cost(197000,defaults,false,false,0,0)?.fee).toBe(0);expect(cost(197000,defaults,false,false,0,null)?.fee).toBe(6501)});
 it('잘못된 실제 수수료로 마진을 계산하지 않음',()=>{for(const fee of [-1,NaN,Infinity,4300.5])expect(cost(197000,defaults,false,false,0,fee)).toBeNull()});
 it('반올림 방식',()=>{expect(cost(101,{...defaults,rounding:'floor'},false,false,0)?.fee).toBe(3);expect(cost(101,{...defaults,rounding:'ceil'},false,false,0)?.fee).toBe(4)});
 it('프리미엄 범위 제한',()=>{expect(premiumEligible({...p('x'),brand:'Chanel',category:'가방'})).toBe(true);expect(premiumEligible({...p('x'),brand:'Chanel',category:'의류'})).toBe(false)});
});
describe('포장 및 일치',()=>{
 it('517g 상품 전체 합산',()=>{const x=weight({...packingDefaults('의류'),product:517});expect(x?.actual).toBe(.827);expect(x?.volumetric).toBe(1.96);expect(x?.comparison).toBe(1.96)});
 it('기본 상자 중복 계산 방지',()=>{const base=packingDefaults('신발');expect(weight({...base,included:true})!.actual).toBeCloseTo(weight(base)!.actual-.35)});
 it('0 환산계수 거부',()=>expect(weight({...packingDefaults('의류'),divisor:0})).toBeNull());
 it('품번만 같고 브랜드·색상이 없으면 가능성만 표시',()=>expect(match(p('ld0274200'),p('LD0274200')).status).toBe('일치 가능성 높음'));
 it('모델번호 다른 상품은 확정하지 않음',()=>expect(match(p('LD0274200'),p('LD0274201')).status).toBe('일치하지 않음'));
 it('하이픈 차이를 임의로 동일 품번으로 확정하지 않음',()=>expect(match(p('AB-123'),p('AB123')).status).toBe('확인 필요'));
 it('모델번호 없는 상품은 확정하지 않음',()=>expect(match(p(''),p('')).status).toBe('확인 필요'));
});
describe('안전한 외부 요청',()=>{
 it.each(['http://www.buyma.com/item/1/','https://127.0.0.1/item/1/','https://[::1]/item/1/','https://169.254.169.254/item/1/','https://www.buyma.com.evil.test/item/1/','https://u:p@www.buyma.com/item/1/','https://kream.co.kr:8443/products/1','https://kream.co.kr/api/private'])('거부: %s',u=>expect(()=>validateUrl(u)).toThrow());
 it('정상 URL 허용',()=>expect(validateUrl('https://www.buyma.com/item/137718102/?cp=35').hostname).toBe('www.buyma.com'));
 it('리다이렉트 내부 주소 차단',async()=>{const f=vi.fn().mockResolvedValue(new Response(null,{status:302,headers:{location:'http://127.0.0.1/'}}));await expect(safeFetch('https://kream.co.kr/products/1',f)).rejects.toThrow();expect(f).toHaveBeenCalledTimes(1)});
 it('응답 스트림 크기 제한',async()=>{const f=vi.fn().mockResolvedValue(new Response('x'.repeat(300),{headers:{'Content-Type':'text/html'}}));await expect(safeFetch('https://kream.co.kr/products/1',f,100)).rejects.toThrow('크기')});
 it('403 접근 제한 표시',async()=>await expect(safeFetch('https://kream.co.kr/products/1',vi.fn().mockResolvedValue(new Response('',{status:403})))).rejects.toThrow('접근 제한'));
 it('robots 가장 구체적인 규칙 적용',()=>{expect(robotsAllowed('User-agent: *\nDisallow: /\nAllow: /item/','/item/1/')).toBe(true);expect(robotsAllowed('User-agent: *\nDisallow: /','/products/1')).toBe(false)});
 it('robots 확인 불가 시 요청 중단',async()=>{vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('network')));const r=await handleApi(new Request('https://app.test/api/analyze',{method:'POST',body:JSON.stringify({url:'https://www.buyma.com/item/1/'})}));expect((await r.json() as any).error.code).toBe('ROBOTS_UNVERIFIED');vi.unstubAllGlobals()});
});
describe('공개 파서 및 API',()=>{
 const html=`<meta property="og:title" content="Salomon UNI Cross Insulation Jacket Light Grey ★人気【BUYMA】"><meta property="og:description" content="★ブランド: Salomon\n★商品名: UNI Cross Insulation Jacket Light Grey\n★色: Light Grey"><dl><dt>ブランド品番</dt><dd>LD0274200</dd></dl><script type="application/ld+json">{"@type":"ProductGroup","brand":{"name":"Salomon"},"hasVariant":[{"size":"XS"},{"size":"S"},{"size":"M"},{"size":"L"},{"size":"XL"},{"size":"XXL"}]}</script>`;
 it('BUYMA 모델, 브랜드, 색상, 사이즈',()=>{const a=parseBuyma(html,'https://www.buyma.com/item/1/');expect(a.model).toBe('LD0274200');expect(a.brand).toBe('Salomon');expect(a.color).toBe('Light Grey');expect(a.sizes).toHaveLength(6)});
 it('BUYMA 실제 옵션명을 범위 버킷보다 우선',()=>expect(parseBuyma(html+'<script>{"size_name":"XXL(在庫有無/要問合せ)"}</script>','x').sizes).toEqual(['XXL']));
 it('손상된 JSON은 나머지 추출을 중단하지 않음',()=>expect(parseBuyma('<script type="application/ld+json">{bad}</script><title>상품</title>','x').name).toBe('상품'));
 it('검색 후보 URL 중복 제거와 최대 5개',()=>expect(candidateUrls('<a href="/products/1">1</a><a href="/products/1">1</a><a href="https://evil.test">e</a>')).toEqual(['https://kream.co.kr/products/1']));
 it('체결 거래가격을 구매가로 변환하지 않음',async()=>{const p=parseKream('<title>Jacket</title><p>모델번호 LD0274200 거래가 M 360,000원</p>','https://kream.co.kr/products/1');p.sizes=['M'];const prices=await kream.prices(p);expect(prices.rows[0].amount).toBeNull();expect(prices.rows[0].observedAt).toBeNull()});
 it('잘못된 JSON 응답',async()=>{const r=await handleApi(new Request('https://app.test/api/analyze',{method:'POST',body:'{bad'}));expect(r.status).toBe(400)});
 it('다른 origin 요청 차단',async()=>{const r=await handleApi(new Request('https://app.test/api/analyze',{method:'POST',headers:{origin:'https://evil.test'},body:'{}'}));expect(r.status).toBe(403)});
 it('대용량 요청 차단',async()=>{const r=await handleApi(new Request('https://app.test/api/analyze',{method:'POST',body:'x'.repeat(13000)}));expect((await r.json() as any).error.code).toBe('BODY_LIMIT')});
});

 it('BUYMA 별표로 시작하는 상품명을 삭제하지 않음',()=>{const p=parseBuyma('<meta property="og:title" content="★送料・関税込★【Arc&#39;teryx】★Squamish Hoody★BLACK★ (ARC&#39;TERYX/マウンテンパーカー) 134780668【BUYMA】">','https://www.buyma.com/item/134780668/');expect(p.name).toContain('Squamish Hoody');expect(p.name).toContain('BLACK');expect(p.name).not.toContain('送料・関税込')});
