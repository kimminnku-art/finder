import {describe,it,expect,vi,afterEach} from 'vitest';
import {prepareCsvPhotoExports,publishCsvPhoto,imageSha256,CSV_IMAGE_MAX_BYTES,type CsvExportPhoto,type CsvPhotoRequest} from '../src/core/csv-photo-export';
import {emptyProduct} from '../src/core/types';
// @ts-ignore Shared browser module.
import {productPhotoKey} from '../public/studio/product-store.mjs';
const request=(id='1'):CsvPhotoRequest=>({managementNumber:'PF-'+id,label:'상품 '+id,product:{...emptyProduct(),platform:'BUYMA',url:'https://www.buyma.com/item/'+id+'/',name:'상품 '+id}});
const png=(text:string)=>new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),text],{type:'image/png'});
const photo=(r:CsvPhotoRequest,id='original',extra:Partial<CsvExportPhoto>={}):CsvExportPhoto=>({id,productKey:productPhotoKey(r.product),blob:png(id),selected:true,hidden:false,order:0,createdAt:1,...extra});
const publish=()=>vi.fn(async(blob:Blob)=>{const sha256=await imageSha256(blob);return {url:'https://public-images.example.com/'+sha256+'.png',sha256};});
afterEach(()=>vi.unstubAllGlobals());
describe('등록 준비 사진을 실제 CSV 이미지로 게시',()=>{
 it('이전 사진이 선택된 오래된 데이터도 편집본만 CSV에 포함',async()=>{
  const r=request(),original=photo(r,'original'),first=photo(r,'first-edit',{kind:'edited',parentId:'original'}),latest=photo(r,'latest-edit',{kind:'edited',parentId:'first-edit'}),untouched=photo(r,'untouched',{order:2}),pub=publish();
  const result=await prepareCsvPhotoExports([r],{readPhotos:async()=>[original,first,latest,untouched],publish:pub});
  expect(pub.mock.calls.map(call=>call[0])).toEqual([latest.blob,untouched.blob]);expect(result.total).toBe(2);expect(original.selected).toBe(true);expect(first.selected).toBe(true);
 });
 it('명시적으로 다시 넣은 이전 사진만 편집본과 함께 CSV에 포함',async()=>{
  const r=request(),a=photo(r,'original',{keepInCurrent:true}),b=photo(r,'other'),edit=photo(r,'edit',{kind:'edited',parentId:'original',order:1}),otherEdit=photo(r,'other-edit',{kind:'edited',parentId:'other',order:2}),pub=publish();
  const result=await prepareCsvPhotoExports([r],{readPhotos:async()=>[a,b,edit,otherEdit],publish:pub});
  expect(result.total).toBe(3);expect(pub.mock.calls.map(c=>c[0])).toEqual([a.blob,edit.blob,otherEdit.blob]);
 });
 it('편집본의 포함을 해제하거나 빼도 이전 원본을 다시 출품하지 않음',async()=>{
  const r=request(),original=photo(r,'original'),pub=publish();
  for(const flag of [{selected:false},{hidden:true}]){
   const edit=photo(r,'edit',{kind:'edited',parentId:'original',...flag});
   const result=await prepareCsvPhotoExports([r],{readPhotos:async()=>[original,edit],publish:pub});
   expect(result.total).toBe(0);expect(pub).not.toHaveBeenCalled();
  }
 });
 it('현재 선택과 순서를 읽고 편집본 Blob을 원본 sourceUrl로 대체하지 않음',async()=>{
  const r=request(),edited=photo(r,'edited',{kind:'edited',sourceUrl:'https://original.example.com/original.jpg',order:0}),original=photo(r,'original',{order:2}),unselected=photo(r,'unchecked',{selected:false,blob:new Blob()}),hidden=photo(r,'hidden',{hidden:true,blob:new Blob()}),pub=publish(),read=vi.fn(async()=>[original,unselected,edited,hidden]);
  const result=await prepareCsvPhotoExports([r],{readPhotos:read,publish:pub});
  expect(read).toHaveBeenCalledWith(productPhotoKey(r.product));expect(pub.mock.calls.map(c=>c[0])).toEqual([edited.blob,original.blob]);
  expect(await pub.mock.calls[0][0].text()).toContain('edited');expect(result.total).toBe(2);expect(result.imageUrlsByManagementNumber.get('PF-1')).toEqual([`https://public-images.example.com/${await imageSha256(edited.blob)}.png`,`https://public-images.example.com/${await imageSha256(original.blob)}.png`]);
 });
 it('각 상품 키를 새로 조회하고 관리번호별 사진 순서를 분리',async()=>{
  const a=request('1'),b=request('2'),pub=publish(),read=vi.fn(async(key:string)=>key===productPhotoKey(a.product)?[photo(a,'A')]:[photo(b,'B')]);
  const result=await prepareCsvPhotoExports([a,b],{readPhotos:read,publish:pub});expect(read.mock.calls.map(c=>c[0])).toEqual([productPhotoKey(a.product),productPhotoKey(b.product)]);
  expect(result.imageUrlsByManagementNumber.size).toBe(2);expect(result.imageUrlsByManagementNumber.get('PF-1')).not.toEqual(result.imageUrlsByManagementNumber.get('PF-2'));expect(result.total).toBe(2);
 });
 it('선택 사진이 없으면 외부 게시하지 않고 안내 전용 fallback을 명시',async()=>{
  const r=request(),pub=publish(),result=await prepareCsvPhotoExports([r],{readPhotos:async()=>[photo(r,'hidden',{hidden:true})],publish:pub});
  expect(pub).not.toHaveBeenCalled();expect(result.total).toBe(0);expect(result.emptyProducts).toEqual(['상품 1']);expect(result.imageUrlsByManagementNumber.get('PF-1')).toEqual([]);
 });
 it('모든 상품의 개수·형식을 업로드 전에 검사하고 20장 선택을 자르지 않고 중단',async()=>{
  const a=request('1'),b=request('2'),pub=publish();
  await expect(prepareCsvPhotoExports([a,b],{readPhotos:async key=>key===productPhotoKey(a.product)?[photo(a)]:Array.from({length:20},(_,i)=>photo(b,String(i))),publish:pub})).rejects.toThrow('19장 이하');expect(pub).not.toHaveBeenCalled();
 });
 it('잘못된 상품 키의 사진과 중복 관리번호를 섞어 내보내지 않음',async()=>{
  const a=request('1'),b=request('2'),pub=publish();await expect(prepareCsvPhotoExports([a],{readPhotos:async()=>[photo(b)],publish:pub})).rejects.toThrow('다른 상품');expect(pub).not.toHaveBeenCalled();
  await expect(prepareCsvPhotoExports([a,{...b,managementNumber:a.managementNumber}],{readPhotos:async()=>[],publish:pub})).rejects.toThrow('중복');
 });
 it('중간 게시 실패 시 다음 사진 게시와 CSV 결과 생성을 중단',async()=>{
  const r=request(),pub=vi.fn().mockImplementationOnce(async(blob:Blob)=>({url:'https://public-images.example.com/first.png',sha256:await imageSha256(blob)})).mockRejectedValueOnce(Error('저장 공간 한도'));
  await expect(prepareCsvPhotoExports([r],{readPhotos:async()=>[photo(r,'1'),photo(r,'2'),photo(r,'3')],publish:pub})).rejects.toThrow('상품 1 · 2번 사진: 저장 공간 한도');expect(pub).toHaveBeenCalledTimes(2);
 });
 it('서버가 다른 바이트의 URL을 돌려주면 결과를 사용하지 않음',async()=>{
  const r=request();await expect(prepareCsvPhotoExports([r],{readPhotos:async()=>[photo(r)],publish:async()=>({url:'https://public-images.example.com/wrong.png',sha256:'0'.repeat(64)})})).rejects.toThrow('내용이 일치하지');
 });
 it('WebP만 PNG로 변환하고 JPG·PNG는 입력 Blob 그대로 전달',async()=>{
  const r=request(),webp=new Blob(['RIFF1234WEBPbits'],{type:'image/webp'}),jpg=new Blob([new Uint8Array([255,216,255]),'jpeg'],{type:'image/jpeg'}),converted=png('converted'),convert=vi.fn(async()=>converted),pub=publish();
  await prepareCsvPhotoExports([r],{readPhotos:async()=>[photo(r,'webp',{blob:webp}),photo(r,'jpg',{blob:jpg,order:1})],publish:pub,convertWebp:convert});expect(convert).toHaveBeenCalledExactlyOnceWith(webp);expect(pub.mock.calls.map(c=>c[0])).toEqual([converted,jpg]);
 });
 it('파일 MIME과 바이트가 다르거나 변환 뒤 10MB가 넘으면 게시하지 않음',async()=>{
  const r=request(),pub=publish();await expect(prepareCsvPhotoExports([r],{readPhotos:async()=>[photo(r,'bad',{blob:new Blob(['not-png'],{type:'image/png'})})],publish:pub})).rejects.toThrow('실제 형식');expect(pub).not.toHaveBeenCalled();
  const webp=new Blob(['RIFF1234WEBPbits'],{type:'image/webp'});await expect(prepareCsvPhotoExports([r],{readPhotos:async()=>[photo(r,'webp',{blob:webp})],publish:pub,convertWebp:async()=>new Blob([new Uint8Array(CSV_IMAGE_MAX_BYTES+1)],{type:'image/png'})})).rejects.toThrow('10MB');expect(pub).not.toHaveBeenCalled();
 });
 it('진행 중 원래 상품 정보가 바뀌어도 시작 당시 스냅샷 키를 사용',async()=>{
  const a=request('1'),b=request('2'),read=vi.fn(async(_key:string)=>{b.product.url='https://www.buyma.com/item/999/';return [];});
  await prepareCsvPhotoExports([a,b],{readPhotos:read,publish:publish()});expect(read.mock.calls[1][0]).toBe(productPhotoKey(request('2').product));
 });
 it('취소된 업로드 응답을 무시하고 다음 사진을 전송하지 않음',async()=>{
  const r=request(),controller=new AbortController(),pub=vi.fn(async(blob:Blob)=>{controller.abort();return {url:'https://public-images.example.com/a.png',sha256:await imageSha256(blob)};});
  await expect(prepareCsvPhotoExports([r],{readPhotos:async()=>[photo(r,'a'),photo(r,'b')],publish:pub,signal:controller.signal})).rejects.toMatchObject({name:'AbortError'});expect(pub).toHaveBeenCalledTimes(1);
 });
 it('실제 게시 API에 원본 바이트와 MIME을 보내고 실패 상세 메시지를 유지',async()=>{
  const blob=png('exact'),sha256=await imageSha256(blob),fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({url:'https://public-images.example.com/a.png',sha256}),{status:200})).mockResolvedValueOnce(new Response(JSON.stringify({error:'사진 서비스가 아직 연결되지 않았습니다.'}),{status:503}));vi.stubGlobal('fetch',fetcher);
  expect(await publishCsvPhoto(blob)).toMatchObject({sha256});expect(fetcher.mock.calls[0][0]).toBe('/api/listing-images');expect(fetcher.mock.calls[0][1]).toMatchObject({method:'POST',body:blob,headers:{'Content-Type':'image/png'},credentials:'same-origin'});
  await expect(publishCsvPhoto(blob)).rejects.toThrow('사진 서비스가 아직 연결되지');
 });
});
