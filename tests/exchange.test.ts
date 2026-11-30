import {describe,it,expect} from 'vitest';
import {priorDailyQuote,koreaDate,previousDate} from '../src/core/exchange';
import {exchangeRate} from '../server/adapters/exchange';
describe('이전 거래일 환율',()=>{
 const rows=[{localTradedAt:'2026-10-29',closePrice:'849.34'},{localTradedAt:'2026-10-28',closePrice:'851.31'},{localTradedAt:'2026-10-27',closePrice:'840.85'}];
 it('KST 새벽에 계속 변하는 전날 날짜 최신 행을 종가로 오인하지 않는다',()=>{const q=priorDailyQuote(rows,new Date('2026-10-29T17:00:00Z'));expect(q.requestedDate).toBe('2026-10-29');expect(q.date).toBe('2026-10-28');expect(q.krwPer100Jpy).toBe(851.31);expect(q.note).toContain('진행 중');});
 it('새 거래일이 생기면 바로 이전 날짜를 선택',()=>{const q=priorDailyQuote([{localTradedAt:'2026-10-30',closePrice:'850'},...rows],new Date('2026-10-30T04:00:00Z'));expect(q.date).toBe('2026-10-29');});
 it('휴일에는 실제 날짜를 보존하고 콤마 파싱',()=>{const q=priorDailyQuote([{localTradedAt:'2026-10-30',closePrice:'850'},{localTradedAt:'2026-10-29',closePrice:'1,001.20'}],new Date('2026-11-01T03:00:00Z'));expect(q.date).toBe('2026-10-29');expect(q.krwPer100Jpy).toBe(1001.2);});
 it('미확인·오래된 응답을 0원 환율로 쓰지 않음',()=>{expect(()=>priorDailyQuote([],new Date('2026-10-30'))).toThrow();expect(()=>priorDailyQuote(rows,new Date('2026-12-30'))).toThrow();});
 it('한국 날짜의 월 경계 처리',()=>{const now=new Date('2026-10-31T16:00:00Z');expect(koreaDate(now)).toBe('2026-11-01');expect(previousDate(now)).toBe('2026-10-31');});
});
describe('환율 서버 통신',()=>{
 it('Worker에서 지원하는 manual 모드로 리디렉션을 거부한다',async()=>{
  let mode:RequestRedirect|undefined;
  const fetcher:typeof fetch=async(_url,options)=>{mode=options?.redirect;return new Response(null,{status:302,headers:{location:'https://example.com/'}});};
  await expect(exchangeRate(fetcher,new Date('2026-10-30T00:00:00Z'))).rejects.toThrow('환율 원본 서버 응답 오류');
  expect(mode).toBe('manual');
 });
 it('정상 JSON 응답에서 이전 거래일 환율을 반환한다',async()=>{
  const fetcher:typeof fetch=async()=>Response.json([{localTradedAt:'2026-10-30',closePrice:'850'},{localTradedAt:'2026-10-29',closePrice:'849.34'}]);
  const quote=await exchangeRate(fetcher,new Date('2026-10-30T00:00:00Z'));expect(quote.date).toBe('2026-10-29');expect(quote.krwPer100Jpy).toBe(849.34);
 });
});
