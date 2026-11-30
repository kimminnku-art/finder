import {it,expect,vi} from 'vitest';
import {handleApi} from '../server/api';
import {naverCandidates,naverSearch} from '../server/adapters/naver';
import {rankSearchCandidates,searchPlan,searchQueries} from '../src/core/search';
import {emptyProduct} from '../src/core/types';
import {match} from '../src/core/calculations';
const env={NAVER_CLIENT_ID:'test-id',NAVER_CLIENT_SECRET:'test-secret'};
const reply=(items:unknown[])=>new Response(JSON.stringify({items}));
const row=(id:number,title:string,description='')=>({link:`https://kream.co.kr/products/${id}`,title,description});

it('설명 품번을 브랜드 포함, 품번만, 하이픈 표기로 검색',()=>{
 expect(searchQueries({...emptyProduct(),brand:'Ferragamo',name:'財布',searchHints:['22D515 725300']}).slice(0,3))
  .toEqual(['Ferragamo 22D515 725300','22D515 725300','22D515-725300']);
});
it('직접 입력한 품번도 대체 검색어를 만들고 중복 및 호출 수를 제한',()=>{
 expect(searchPlan('Ferragamo 22D515 725300')).toEqual(['Ferragamo 22D515 725300','22D515 725300','22D515-725300']);
 expect(searchPlan('Pino',['PINO','Pino 01BR','Pino 01 BR','excess'])).toEqual(['Pino','Pino 01BR','Pino 01 BR']);
});
it('11번째 이후의 관련 상품도 잘라내기 전에 순위를 비교',()=>{
 const candidates=naverCandidates([...Array.from({length:15},(_,i)=>row(i+1,'New Balance 530')),row(70459,'페라가모 바라 동전지갑','22D515-725300')]);
 const ranked=rankSearchCandidates(candidates,'Ferragamo 22D515 725300');
 expect(ranked.map(p=>p.url)).toEqual(['https://kream.co.kr/products/70459']);
 expect(ranked[0].searchEvidence?.matchedTerms).toEqual(['22D515','725300']);
 expect(ranked[0].model).toBe('');expect(ranked[0].sizes).toEqual([]);
 expect(match({...emptyProduct(),model:'22D515 725300'},ranked[0]).status).toBe('확인 필요');
});
it('품번 일부만 일치하거나 다른 색상 코드는 후보에서 제외',()=>{
 const candidates=naverCandidates([row(1,'Ferragamo 22D515-999999'),row(2,'Ferragamo bag'),row(3,'Ferragamo 22D515 725300')]);
 expect(rankSearchCandidates(candidates,'Ferragamo 22D515 725300').map(p=>p.url)).toEqual(['https://kream.co.kr/products/3']);
});
it('띄어쓰기 다른 PINO 01 BR을 관련 후보로 유지',()=>{
 const candidates=naverCandidates([row(352204,'Gentle Monster Pino 01 BR Black Brown')]);
 expect(rankSearchCandidates(candidates,'Gentle Monster PINO 01BR')).toHaveLength(1);
});
it('첫 결과가 무관하면 대체 검색으로 진행하고 KREAM URL만 유지',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(reply([row(1,'New Balance 530')]))
  .mockResolvedValueOnce(reply([row(70459,'Ferragamo 22D515-725300'),{title:'Ferragamo 22D515 725300',link:'https://other.test/products/1'}]));
 const result=await naverSearch('Ferragamo 22D515 725300',env,fetcher);
 expect(fetcher).toHaveBeenCalledTimes(2);
 expect(fetcher.mock.calls[0][0].searchParams.get('query')).toBe('Ferragamo 22D515 725300 site:kream.co.kr');
 expect(fetcher.mock.calls[1][0].searchParams.get('query')).toBe('22D515 725300 크림');
 expect(result.candidates.map(p=>p.url)).toEqual(['https://kream.co.kr/products/70459']);
});
it('관련 상품이 첫 검색에서 명확하면 추가 호출을 하지 않음',async()=>{
 const fetcher=vi.fn().mockResolvedValue(reply([row(352204,'Gentle Monster Pino 01 BR')]));
 const result=await naverSearch('Gentle Monster Pino 01BR',env,fetcher,['Pino 01BR']);
 expect(fetcher).toHaveBeenCalledTimes(1);expect(result.attempts).toHaveLength(1);
});
it('최대 3번 검색하며 빈 결과를 상품 부재로 단정하지 않음',async()=>{
 const fetcher=vi.fn().mockImplementation(async()=>reply([]));
 const result=await naverSearch('Ferragamo 22D515 725300',env,fetcher,['22D515 725300','22D515-725300','extra']);
 expect(fetcher).toHaveBeenCalledTimes(3);expect(result.status).toBe('no-indexed-candidates');
});
it('추가 검색의 한도 오류는 앞선 후보를 유지하고 재시도하지 않음',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(reply([row(70459,'페라가모 지갑','22D515 725300')]))
  .mockResolvedValueOnce(new Response('private provider response',{status:429}));
 const result=await naverSearch('Ferragamo 22D515 725300',env,fetcher);
 expect(fetcher).toHaveBeenCalledTimes(2);expect(result.candidates).toHaveLength(1);
 expect(result.incomplete).toBe(true);expect(result.attempts[1].error).toBe('NAVER_QUOTA');
 expect(JSON.stringify(result)).not.toContain('private provider response');
});
it('빈 결과 뒤 추가 조회 실패는 검색 완료로 오인하지 않음',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(reply([])).mockRejectedValueOnce(new Error('network'));
 const result=await naverSearch('Ferragamo 22D515 725300',env,fetcher);
 expect(result.status).toBe('search-incomplete');expect(result.incomplete).toBe(true);
});
it('처음부터 인증 실패하면 다른 검색어로 반복 호출하지 않음',async()=>{
 const fetcher=vi.fn().mockResolvedValue(new Response('',{status:401}));
 await expect(naverSearch('Ferragamo 22D515 725300',env,fetcher)).rejects.toMatchObject({code:'NAVER_AUTH_FAILED'});
 expect(fetcher).toHaveBeenCalledTimes(1);
});
it('빈 제목이 있는 중복 결과가 뒤의 정상 후보를 가리지 않음',()=>{
 expect(naverCandidates([row(1,''),row(1,'Pino')])).toHaveLength(1);
});
it.each([['too-many',['a','b','c','d']],['non-array','bad'],['non-string',[{}]],['too-long',['x'.repeat(151)]]])('API에서 잘못된 검색 계획 거부: %s',async(_,alternatives)=>{
 const response=await handleApi(new Request('https://example.test/api/search',{method:'POST',body:JSON.stringify({query:'Pino',alternatives})}),env);
 expect(response.status).toBe(400);expect((await response.json()).error.code).toBe('QUERY');
});
it('추가 품번 검색에서 좁혀진 결과는 표기 미확인 후보로 보존',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(reply([row(1,'New Balance 530')]))
  .mockResolvedValueOnce(reply([row(352204,'젠틀몬스터 피노 브라운')]));
 const result=await naverSearch('Gentle Monster PINO 01BR',env,fetcher,['PINO 01BR']);
 expect(result.candidates.map(p=>p.url)).toEqual(['https://kream.co.kr/products/352204']);
 expect(result.candidates[0].searchEvidence).toMatchObject({query:'PINO 01BR',matchedTerms:[]});
 expect(match({...emptyProduct(),model:'PINO 01BR'},result.candidates[0]).status).toBe('확인 필요');
});
it('추가 검색에서도 넓고 무관한 결과는 검토용 후보로 승격하지 않음',async()=>{
 const fetcher=vi.fn().mockImplementation(async()=>reply(Array.from({length:8},(_,i)=>row(i+1,'New Balance 530'))));
 const result=await naverSearch('Gentle Monster PINO 01BR',env,fetcher,['PINO 01BR']);
 expect(result.candidates).toEqual([]);
});
it('상품 분석 없이 입력한 검색어도 사이트 제한이 없는 추가 검색을 수행',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(reply([row(1,'New Balance 530')]))
  .mockResolvedValueOnce(reply([row(352204,'KREAM')]));
 const result=await naverSearch('Gentle Monster PINO 01BR',env,fetcher);
 expect(fetcher).toHaveBeenCalledTimes(2);
 expect(fetcher.mock.calls[1][0].searchParams.get('query')).toBe('Gentle Monster PINO 01BR 크림');
 expect(result.candidates.map(p=>p.url)).toEqual(['https://kream.co.kr/products/352204']);
});
