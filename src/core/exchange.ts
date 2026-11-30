export type ExchangeQuote={krwPer100Jpy:number;date:string;requestedDate:string;checkedAt:string;source:string;sourceUrl:string;note:string;method:'prior-daily'|'manual'};
export function koreaDate(now=new Date()){return new Date(now.getTime()+9*3600000).toISOString().slice(0,10);}
export function previousDate(now=new Date()){return new Date(Date.parse(koreaDate(now)+'T00:00:00Z')-86400000).toISOString().slice(0,10);}
export function priorDailyQuote(input:unknown,now=new Date()):ExchangeQuote{
 if(!Array.isArray(input))throw new Error('환율 응답 형식이 바뀌었습니다.');
 const rows=input.map(r=>({date:typeof r?.localTradedAt==='string'?r.localTradedAt:'',rate:typeof r?.closePrice==='string'?Number(r.closePrice.replace(/,/g,'')):NaN})).filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isFinite(Date.parse(r.date))&&new Date(r.date+'T00:00:00Z').toISOString().slice(0,10)===r.date&&r.date<=koreaDate(now)&&Number.isFinite(r.rate)&&r.rate>0).sort((a,b)=>b.date.localeCompare(a.date));
 const requestedDate=previousDate(now),latest=rows[0]?.date;
 // The newest dated Hana/NAVER row continues moving after Korean midnight.
 const row=rows.find(r=>r.date<latest&&r.date<=requestedDate);
 if(!row)throw new Error('이전 거래일의 환율을 확인하지 못했습니다.');
 if(Date.parse(requestedDate)-Date.parse(row.date)>14*86400000)throw new Error('조회된 환율이 14일 이상 오래됐습니다.');
 return {krwPer100Jpy:row.rate,date:row.date,requestedDate,checkedAt:now.toISOString(),source:'하나은행 · NAVER 일별 매매기준율',sourceUrl:'https://stock.naver.com/marketindex/exchange/FX_JPYKRW/price',method:'prior-daily',note:`${latest} 최신 거래일 고시는 진행 중일 수 있어 제외했습니다. 이전 거래일(${row.date}) 고시환율을 적용합니다. 휴일에는 기준일이 더 앞설 수 있습니다.`};
}
