import {afterEach,describe,it,expect,vi} from 'vitest';
// @ts-ignore shared browser module
import {prepareSearchLogoRecord,logoSourceMetadata} from '../public/studio/logo-search-save.mjs';
const candidate={source:'https://commons.wikimedia.org/wiki/File:Stone-Island-Logo.svg',title:'Stone-Island-Logo.svg',license:'Public domain'};
afterEach(()=>vi.unstubAllGlobals());
function browser(width=1000,height=500,failAt=0){
 const image={width,height,close:vi.fn()},canvases:any[]=[];
 vi.stubGlobal('createImageBitmap',vi.fn().mockResolvedValue(image));
 vi.stubGlobal('document',{createElement:vi.fn((tag:string)=>{
  expect(tag).toBe('canvas');const ctx={drawImage:vi.fn(),fillRect:vi.fn()},index=canvases.length+1;
  const canvas={width:0,height:0,ctx,getContext:vi.fn(()=>ctx),toBlob:vi.fn((done:(b:Blob|null)=>void,type:string)=>done(index===failAt?null:new Blob(['png '+index],{type})))};canvases.push(canvas);return canvas;
 })});return {image,canvases};
}
describe('검색 로고 보관용 픽셀 변환',()=>{
 it.each(['image/png','image/jpeg','image/webp'])('%s를 실제 해상도 PNG와 240px 썸네일로 저장하며 투명 배경을 덮어쓰지 않음',async type=>{
  const {image,canvases}=browser();const original=new Blob(['source'],{type}),record=await prepareSearchLogoRecord(original,'스톤 아일랜드',candidate);
  expect(record.name).toBe('스톤 아일랜드 로고');expect(record.width).toBe(1000);expect(record.height).toBe(500);expect(record.blob.type).toBe('image/png');expect(record.thumbnail.type).toBe('image/png');expect(record.metadata).toEqual(candidate);
  expect(canvases[0].ctx.drawImage).toHaveBeenCalledWith(image,0,0);expect(canvases[1].ctx.drawImage).toHaveBeenCalledWith(image,0,0,240,120);expect(canvases.every(c=>!c.ctx.fillRect.mock.calls.length)).toBe(true);
  expect(image.close).toHaveBeenCalledOnce();expect(canvases.every(c=>c.width===1&&c.height===1)).toBe(true);expect(await original.text()).toBe('source');
 });
 it('작은 이미지는 확대하지 않고 80자 보관명 제한을 적용',async()=>{
  const {image,canvases}=browser(32,16);const r=await prepareSearchLogoRecord(new Blob(['x'],{type:'image/png'}),'A'.repeat(80),candidate);
  expect(r.name).toHaveLength(80);expect(canvases[1].ctx.drawImage).toHaveBeenCalledWith(image,0,0,32,16);
 });
 it('원본 SVG·빈 파일·초과 파일을 디코딩 전에 거절',async()=>{
  browser();for(const blob of [new Blob(['<svg/>'],{type:'image/svg+xml'}),new Blob([],{type:'image/png'}),new Blob([new Uint8Array(5*1024*1024+1)],{type:'image/png'})])await expect(prepareSearchLogoRecord(blob,'logo',candidate)).rejects.toThrow();
  expect(createImageBitmap).not.toHaveBeenCalled();
 });
 it('너무 큰 해상도는 캔버스 생성 전에 거절하고 비트맵을 정리',async()=>{
  const {image,canvases}=browser(8000,8000);await expect(prepareSearchLogoRecord(new Blob(['x'],{type:'image/png'}),'logo',candidate)).rejects.toThrow('3,200만');expect(canvases).toHaveLength(0);expect(image.close).toHaveBeenCalledOnce();
 });
 it.each([1,2])('PNG 변환 %s단계 실패를 호출자에게 전달하고 임시 자원 정리',async fail=>{
  const {image,canvases}=browser(1000,500,fail);await expect(prepareSearchLogoRecord(new Blob(['x'],{type:'image/png'}),'logo',candidate)).rejects.toThrow('저장 형식');expect(image.close).toHaveBeenCalledOnce();expect(canvases.every(c=>c.width===1&&c.height===1)).toBe(true);
 });
 it('디코딩 실패를 저장 성공으로 처리하지 않음',async()=>{
  const {canvases}=browser();vi.mocked(createImageBitmap).mockRejectedValueOnce(Error('decode failed'));await expect(prepareSearchLogoRecord(new Blob(['bad'],{type:'image/png'}),'logo',candidate)).rejects.toThrow('decode failed');expect(canvases).toHaveLength(0);
 });
 it('출처는 Commons HTTPS만 허용하고 저장된 문자열 길이를 제한',()=>{
  for(const source of ['javascript:alert(1)','https://evil.example/x','https://user@commons.wikimedia.org/x','http://commons.wikimedia.org/x'])expect(logoSourceMetadata({...candidate,source})).toBeUndefined();
  expect(logoSourceMetadata(undefined)).toBeUndefined();const metadata=logoSourceMetadata({...candidate,title:'x'.repeat(400),license:'y'.repeat(300)});expect(metadata.title).toHaveLength(300);expect(metadata.license).toHaveLength(200);
 });
});
