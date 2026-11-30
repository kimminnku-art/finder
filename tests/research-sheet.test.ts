import {afterEach,describe,expect,it,vi} from 'vitest';
import {readResearchSheet} from '../server/adapters/research-sheet';

const id='exampleResearchSheetId_0123456789ABCDEFGH',gid='582214194';
const url=`https://docs.google.com/spreadsheets/d/${id}/edit?gid=${gid}#gid=${gid}`;
const input={url,startRow:17,count:5};
const pairs=[['124228642','628473'],['105535356','274260'],['132456889','922914'],['123799484','632592'],['118322568','490816']];
const rows=()=>pairs.map(([buyma,kream],i)=>['',`상품 ${i+1}`,'브랜드',`https://www.buyma.com/item/${buyma}/`,`https://kream.co.kr/products/${kream}`]);
const csv=(data:string[][])=>['A,B,C,D,E',...data.map(row=>row.map(cell=>'"'+cell.replace(/"/g,'""')+'"').join(','))].join('\r\n')+'\r\n';
const response=(body:string,headers:Record<string,string>={})=>new Response(body,{headers:{'content-type':'text/csv; charset=utf-8',...headers}});
const fetchCsv=(data:string[][])=>vi.fn().mockResolvedValue(response(csv(data)));
afterEach(()=>vi.useRealTimers());

describe('anonymous research sheet range reader',()=>{
 it('reads A17:E21 only and preserves all five same-row link pairs',async()=>{
  const data=rows();data[0][4]+='?base_product_id=999999';data[0][0]='O';
  const fetcher=fetchCsv(data),result=await readResearchSheet(input,fetcher);
  const requested=fetcher.mock.calls[0][0] as URL,options=fetcher.mock.calls[0][1];
  expect(fetcher).toHaveBeenCalledTimes(1);expect(requested.origin).toBe('https://docs.google.com');expect(requested.pathname).toBe(`/spreadsheets/d/${id}/gviz/tq`);
  expect(Object.fromEntries(requested.searchParams)).toEqual({gid,range:'A17:E21',headers:'0',tqx:'out:csv',tq:"select A,B,C,D,E label A 'A', B 'B', C 'C', D 'D', E 'E'"});
  expect(options).toMatchObject({method:'GET',redirect:'manual',credentials:'omit',headers:{Accept:'text/csv'}});expect(options.headers).not.toHaveProperty('Cookie');expect(options.headers).not.toHaveProperty('Authorization');
  expect(result.sourceUrl).toBe(url);expect(result.gid).toBe(gid);expect(result.startRow).toBe(17);
  expect(result.rows.map(row=>[row.row,row.buymaUrl,row.kreamUrl,row.error])).toEqual(pairs.map(([buyma,kream],i)=>[17+i,`https://www.buyma.com/item/${buyma}/`,`https://kream.co.kr/products/${kream}`,'']));
  expect(result.warnings.join(' ')).toContain('17행');expect(result.warnings.join(' ')).toContain('원본 시트는 변경하지 않았습니다');
 });

 it('preserves quoted commas, quotes and embedded newlines without moving rows',async()=>{
  const data=rows();data[0][1]='상품, "작은 가방"\n두 번째 줄';data[1]=['','','','',''];
  const result=await readResearchSheet(input,vi.fn().mockResolvedValue(response('\uFEFF'+csv(data))));
  expect(result.rows[0].name).toBe(data[0][1]);expect(result.rows[1].row).toBe(18);expect(result.rows[1].buymaUrl).toBe('');expect(result.rows[1].error).toContain('비어');
  expect(result.rows[2].row).toBe(19);expect(result.rows[2].buymaUrl).toContain('132456889');
 });

 it('extracts literal HYPERLINK URLs and refuses display labels or calculated references',async()=>{
  const data=rows();data[0][3]='=HYPERLINK("https://buyma.com/item/124228642/?x=1","BUYMA")';data[0][4]='=HYPERLINK("https://www.kream.co.kr/products/628473/";"KREAM")';
  data[1][3]='BUYMA 열기';data[2][4]='=HYPERLINK(E1,"KREAM")';data[3][4]='https://kream.co.kr/products/632592 https://kream.co.kr/products/1';
  const result=await readResearchSheet(input,fetchCsv(data));
  expect(result.rows[0]).toMatchObject({buymaUrl:'https://www.buyma.com/item/124228642/',kreamUrl:'https://kream.co.kr/products/628473',error:''});
  for(const index of [1,2,3])expect(result.rows[index].error).toContain('실제 URL');
  expect(result.rows[4].error).toBe('');expect(result.warnings.join(' ')).toContain('표시문구');
 });

 it('rejects off-domain links, credentials and KREAM style URLs per row',async()=>{
  const data=rows();data[0][3]='https://www.buyma.com.evil.test/item/124228642/';data[1][4]='https://kream.co.kr/social/products/274260';data[2][4]='https://me:secret@kream.co.kr/products/922914';data[3][4]='https://kream.co.kr:8443/products/632592';
  const result=await readResearchSheet(input,fetchCsv(data));for(const row of result.rows.slice(0,4))expect(row.error).toContain('상품 상세 URL');expect(result.rows[4].error).toBe('');
 });

 it('marks both copies of duplicate BUYMA links and conflicting pairs',async()=>{
  const data=rows();data[1][3]=data[0][3];data[1][4]=data[0][4];data[3][3]=data[2][3];
  const result=await readResearchSheet(input,fetchCsv(data));
  for(const row of result.rows.slice(0,2))expect(row.error).toContain('중복');
  for(const row of result.rows.slice(2,4))expect(row.error).toContain('서로 다른 KREAM');
  expect(result.rows[4].error).toBe('');expect(result.warnings).toHaveLength(2);
 });

 it.each([
  'http://docs.google.com/spreadsheets/d/'+id+'/edit?gid=0',
  'https://docs.google.com.evil.test/spreadsheets/d/'+id+'/edit?gid=0',
  'https://127.0.0.1/spreadsheets/d/'+id+'/edit?gid=0',
  'https://me:secret@docs.google.com/spreadsheets/d/'+id+'/edit?gid=0',
  'https://docs.google.com:8443/spreadsheets/d/'+id+'/edit?gid=0',
  'https://docs.google.com/spreadsheets/d/'+id+'/export?gid=0',
  'https://docs.google.com/spreadsheets/d/'+id+'/edit',
  'https://docs.google.com/spreadsheets/d/'+id+'/edit?gid=0#gid=1',
  'https://docs.google.com/spreadsheets/d/'+id+'/edit?gid=0&gid=1',
  'https://docs.google.com/spreadsheets/d/'+id+'/edit?gid=0&range=A1:Z100',
 ])('rejects untrusted or ambiguous sheet input before any fetch: %s',async value=>{
  const fetcher=vi.fn();await expect(readResearchSheet({...input,url:value},fetcher)).rejects.toMatchObject({code:'SHEET_URL'});expect(fetcher).not.toHaveBeenCalled();
 });

 it.each([{startRow:0},{startRow:10001},{startRow:1.5},{count:0},{count:51},{count:1.5}])('rejects range input %o before a request',async change=>{
  const fetcher=vi.fn();await expect(readResearchSheet({...input,...change},fetcher)).rejects.toMatchObject({code:'SHEET_RANGE'});expect(fetcher).not.toHaveBeenCalled();
 });

 it.each([401,403])('explains HTTP %s anonymous permission failures without retrying',async status=>{
  const fetcher=vi.fn().mockResolvedValue(new Response('private content',{status}));
  await expect(readResearchSheet(input,fetcher)).rejects.toMatchObject({code:'SHEET_PERMISSION'});expect(fetcher).toHaveBeenCalledTimes(1);
 });

 it.each(['https://evil.test/data','http://127.0.0.1/','https://docs.google.com/spreadsheets/d/'+id+'/export'])('never follows export redirects to %s',async location=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(null,{status:302,headers:{location}}));
  await expect(readResearchSheet(input,fetcher)).rejects.toMatchObject({code:'SHEET_REDIRECT'});expect(fetcher).toHaveBeenCalledTimes(1);
 });

 it('classifies sign-in redirects and HTTP 200 login HTML as permission failures',async()=>{
  for(const result of [new Response(null,{status:302,headers:{location:'https://accounts.google.com/ServiceLogin'}}),new Response('<html>login</html>',{headers:{'content-type':'text/html'}})])await expect(readResearchSheet(input,vi.fn().mockResolvedValue(result))).rejects.toMatchObject({code:'SHEET_PERMISSION'});
 });

 it('reports rate limits without retries',async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(null,{status:429}));await expect(readResearchSheet(input,fetcher)).rejects.toMatchObject({code:'SHEET_RATE_LIMIT'});expect(fetcher).toHaveBeenCalledTimes(1);
 });

 it('bounds declared and streamed response size',async()=>{
  for(const result of [response('small',{'content-length':'1048577'}),new Response(new Uint8Array(1048577),{headers:{'content-type':'text/csv'}})])await expect(readResearchSheet(input,vi.fn().mockResolvedValue(result))).rejects.toMatchObject({code:'SHEET_SIZE'});
 });

 it('rejects malformed CSV, wrong labels and mismatched row counts instead of shifting row numbers',async()=>{
  for(const body of ['A,B,C,D,E\n"unfinished',csv(rows()).replace('A,B,C,D,E','B,C,D,E,F'),'A,B,C,D,E\na,b,c,d\n'])await expect(readResearchSheet(input,vi.fn().mockResolvedValue(response(body)))).rejects.toMatchObject({code:'SHEET_CSV'});
  await expect(readResearchSheet(input,fetchCsv(rows().slice(0,4)))).rejects.toMatchObject({code:'SHEET_RANGE_RESPONSE'});
 });

 it('times out the fetch and also a stalled response body after 15 seconds',async()=>{
  vi.useFakeTimers();
  const blocked=vi.fn((_url,options)=>new Promise<Response>((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')))));
  const first=expect(readResearchSheet(input,blocked)).rejects.toMatchObject({code:'SHEET_TIMEOUT'});await vi.advanceTimersByTimeAsync(15001);await first;
  const second=expect(readResearchSheet(input,vi.fn().mockResolvedValue(new Response(new ReadableStream(),{headers:{'content-type':'text/csv'}})))).rejects.toMatchObject({code:'SHEET_TIMEOUT'});
  await vi.advanceTimersByTimeAsync(15001);await second;
 });
});
