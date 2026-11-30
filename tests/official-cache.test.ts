import {it,expect,vi} from 'vitest';
import {officialDescription} from '../server/adapters/official-description';
import cache from '../server/data/official-cache.json';
it('공식 사이트 접근 제한 시 실제 확인본의 시각과 출처를 보존',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>new Response('denied',{status:403})));try{const result=await officialDescription(cache[0].sourceUrl);expect(result.retrieval).toBe('verified-cache');expect(result.description).toBe(cache[0].description);expect(result.checkedAt).toBe(cache[0].checkedAt);expect(result.refreshError).toBeTruthy();expect(result.description).toMatch(/dark grey/i);}finally{vi.unstubAllGlobals();}});
it('확인본이 없는 공식 URL의 실패를 다른 상품 자료로 대체하지 않음',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>new Response('denied',{status:403})));try{await expect(officialDescription('https://www.newbalance.com/p/unknown.pdf')).rejects.toThrow();}finally{vi.unstubAllGlobals();}});
