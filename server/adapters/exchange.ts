import {priorDailyQuote,type ExchangeQuote,koreaDate} from '../../src/core/exchange';
import {FetchError} from '../safe-fetch';
const URL='https://api.stock.naver.com/marketindex/exchange/FX_JPYKRW/prices?page=1&pageSize=20';
let cached:{quote:ExchangeQuote;day:string;until:number}|undefined;
export async function exchangeRate(fetcher:typeof fetch=fetch,now=new Date()){
 if(cached&&cached.day===koreaDate(now)&&cached.until>now.getTime())return cached.quote;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{
  const response=await fetcher(URL,{redirect:'manual',signal:controller.signal,headers:{Accept:'application/json','User-Agent':'ProductFinder/1.0'}});
  if(!response.ok||!response.headers.get('content-type')?.includes('application/json')){await response.body?.cancel();throw new Error('환율 원본 서버 응답 오류');}
  const reader=response.body?.getReader();if(!reader)throw new Error('빈 응답');const decoder=new TextDecoder();let raw='',bytes=0;
  try{while(true){const result=await reader.read();if(result.done)break;bytes+=result.value.length;if(bytes>150000)throw new Error('환율 응답 크기 초과');raw+=decoder.decode(result.value,{stream:true});}raw+=decoder.decode();}finally{await reader.cancel();}
  const quote=priorDailyQuote(JSON.parse(raw),now);cached={quote,day:koreaDate(now),until:now.getTime()+30*60000};return quote;
 }catch(e){throw new FetchError('FX_UNAVAILABLE','환율 자동 조회 실패: '+(e instanceof Error?e.message:'연결 오류')+'. 확인한 환율을 직접 입력할 수 있습니다.');}finally{clearTimeout(timer);}
}
