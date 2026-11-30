import {buymaUrl,type ImportBatch} from './buyma-import';

export type SheetRow={row:number;name:string;brand:string;buymaUrl:string;kreamUrl:string;error:string};
export type SheetSource={url:string;row:number;kreamUrl:string};
export function sheetUrl(value:unknown){
 if(typeof value!=='string'||value.length>2048)throw Error('Google 스프레드시트 주소를 입력하세요.');
 const u=new URL(value),id=u.pathname.match(/^\/spreadsheets\/d\/([\w-]{20,120})(?:\/edit|\/)?$/)?.[1];
 const hashGid=new URLSearchParams(u.hash.slice(1)).get('gid'),queryGid=u.searchParams.get('gid'),gid=hashGid||queryGid;
 if(hashGid&&queryGid&&hashGid!==queryGid)throw Error('주소에 서로 다른 탭 번호(gid)가 있습니다. 리서치 탭 주소를 다시 복사하세요.');
 if(u.origin!=='https://docs.google.com'||u.username||u.password||!id||!gid||!/^\d{1,12}$/.test(gid))throw Error('탭 번호(gid)가 포함된 Google 스프레드시트 주소를 입력하세요.');
 return `https://docs.google.com/spreadsheets/d/${id}/edit?gid=${gid}#gid=${gid}`;
}
export function kreamProductUrl(value:unknown){
 if(typeof value!=='string'||value.length>2048)throw Error('KREAM 상품 주소를 확인하세요.');
 const u=new URL(value),id=u.pathname.match(/^\/products\/(\d{1,12})\/?$/)?.[1];
 if(u.protocol!=='https:'||!['kream.co.kr','www.kream.co.kr'].includes(u.hostname)||u.port||u.username||u.password||!id)throw Error('KREAM 상품 상세 주소만 사용할 수 있습니다.');
 return 'https://kream.co.kr/products/'+id;
}
export function validateSheetSource(value:unknown):SheetSource{
 const s=value as SheetSource;if(!s||!Number.isInteger(s.row)||s.row<1||s.row>10000)throw Error('시트 행 번호를 확인하세요.');
 return {url:sheetUrl(s.url),row:s.row,kreamUrl:kreamProductUrl(s.kreamUrl)};
}
export function pastedSheetRows(text:string,startRow:number):SheetRow[]{
 if(text.length>100000||!Number.isInteger(startRow)||startRow<1||startRow>10000)throw Error('붙여넣기 크기 또는 시작 행 번호를 확인하세요.');
 const rows=text.replace(/\r?\n$/,'').split(/\r?\n/);if(rows.length>50||startRow+rows.length-1>10000)throw Error('한 번에 최대 50행, 시트 10000행 이내로 붙여넣으세요.');
 const seen=new Set<string>();
 return rows.map((line,i)=>{const cols=line.split('\t'),offset=cols.length===5?1:0;let error='',buyma='',kream='';
  try{if(cols.length!==4&&cols.length!==5)throw Error('B~E열의 상품명·브랜드·BUYMA·KREAM 셀 4개를 함께 복사하세요.');buyma=buymaUrl(cols[offset+2]?.trim());kream=kreamProductUrl(cols[offset+3]?.trim());if(seen.has(buyma))throw Error('같은 BUYMA 상품이 중복되어 있습니다.');seen.add(buyma);}catch(e){error=(e as Error).message;}
  return {row:startRow+i,name:(cols[offset]||'').trim().slice(0,600),brand:(cols[offset+1]||'').trim().slice(0,200),buymaUrl:buyma,kreamUrl:kream,error};
 });
}
export function sheetBatch(url:string,rows:SheetRow[]):ImportBatch{
 const source=sheetUrl(url),now=new Date().toISOString();
 if(!rows.length||rows.length>50||rows.some(r=>r.error))throw Error('링크가 확인된 상품을 1~50개 선택하세요.');
 return {version:1,id:crypto.randomUUID(),createdAt:now,items:rows.map(r=>{
  const canonical=buymaUrl(r.buymaUrl),id=canonical.split('/')[4],sheet=validateSheetSource({url:source,row:r.row,kreamUrl:r.kreamUrl});
  return {id,url:canonical,name:r.name||'BUYMA #'+id,brand:r.brand,image:'',priceJpy:null,category:'',seller:'Google 시트 · '+r.row+'행',sourceUrl:source,capturedAt:now,sheet};
 })};
}
