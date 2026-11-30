import {afterEach,describe,expect,it,vi} from 'vitest';
// @ts-ignore shared browser code
import {importLogoRecordsAtomic,saveLogoRecord,validateLogoPng,validateStoredLogo} from '../public/studio/logo-library.mjs';

const pngBytes=()=>new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/QmQAAAAASUVORK5CYII=','base64'));
const png=(bytes:Uint8Array=pngBytes())=>new Blob([new Uint8Array(bytes)],{type:'image/png'});
const logo=(extra:Record<string,unknown>={})=>({id:'test-logo',name:'Logo',blob:png(),width:1,height:1,...extra});

afterEach(()=>vi.unstubAllGlobals());

describe('stored logo PNG validation',()=>{
 it('rejects PNG-shaped objects, invalid names, dimensions and thumbnails',()=>{
  for(const change of [{blob:{type:'image/png',size:10}},{name:{}},{width:0},{height:1.5},{width:32000001},{thumbnail:{type:'image/png',size:10}}])expect(()=>validateStoredLogo(logo(change))).toThrow();
 });

 it('rejects mislabeled and truncated PNG bytes before image decoding or storage',async()=>{
  const decode=vi.fn(),open=vi.fn();vi.stubGlobal('createImageBitmap',decode);vi.stubGlobal('indexedDB',{open});
  for(const blob of [new Blob(['not png'],{type:'image/png'}),png(pngBytes().slice(0,25))])await expect(saveLogoRecord(logo({blob}))).rejects.toThrow('PNG');
  expect(decode).not.toHaveBeenCalled();expect(open).not.toHaveBeenCalled();
 });

 it('validates PNG signature, IHDR and dimensions before decoding',async()=>{
  const decode=vi.fn();vi.stubGlobal('createImageBitmap',decode);
  for(const index of [0,11,12]){const bytes=pngBytes();bytes[index]^=1;await expect(validateLogoPng(logo({blob:png(bytes)}))).rejects.toThrow('PNG');}
  await expect(validateLogoPng(logo({width:2}))).rejects.toThrow('PNG');
  const bytes=pngBytes();new DataView(bytes.buffer).setUint32(16,32000001);
  await expect(validateLogoPng(logo({blob:png(bytes)}))).rejects.toThrow('PNG');
  expect(decode).not.toHaveBeenCalled();
 });

 it('rejects a PNG that the browser cannot decode and releases decoded mismatches',async()=>{
  vi.stubGlobal('createImageBitmap',vi.fn().mockRejectedValue(new Error('corrupt image data')));
  await expect(validateLogoPng(logo())).rejects.toThrow('PNG');
  const close=vi.fn();vi.stubGlobal('createImageBitmap',vi.fn().mockResolvedValue({width:2,height:1,close}));
  await expect(validateLogoPng(logo())).rejects.toThrow('PNG');expect(close).toHaveBeenCalledOnce();
 });

 it('preserves the original bytes and separately validates the PNG thumbnail',async()=>{
  const thumbnail=png(),record=logo({thumbnail}),before=await record.blob.arrayBuffer(),close=vi.fn();
  const decode=vi.fn().mockResolvedValue({width:1,height:1,close});vi.stubGlobal('createImageBitmap',decode);
  await validateLogoPng(record);
  expect(await record.blob.arrayBuffer()).toEqual(before);expect(decode).toHaveBeenNthCalledWith(1,record.blob);expect(decode).toHaveBeenNthCalledWith(2,thumbnail);expect(close).toHaveBeenCalledTimes(2);
 });

 it('accepts the original 4283×4285 dimensions without resizing',async()=>{
  const bytes=pngBytes(),header=new DataView(bytes.buffer);header.setUint32(16,4283);header.setUint32(20,4285);
  const record=logo({blob:png(bytes),width:4283,height:4285}),close=vi.fn();
  vi.stubGlobal('createImageBitmap',vi.fn().mockResolvedValue({width:4283,height:4285,close}));
  await validateLogoPng(record);expect(new Uint8Array(await record.blob.arrayBuffer())).toEqual(bytes);expect(close).toHaveBeenCalledOnce();
 });

 it('validates every imported file before opening the atomic write transaction',async()=>{
  const open=vi.fn(),close=vi.fn();vi.stubGlobal('indexedDB',{open});vi.stubGlobal('createImageBitmap',vi.fn().mockResolvedValue({width:1,height:1,close}));
  await expect(importLogoRecordsAtomic([logo(),logo({id:'bad',blob:new Blob(['not png'],{type:'image/png'})})])).rejects.toThrow('PNG');
  expect(open).not.toHaveBeenCalled();expect(close).toHaveBeenCalledOnce();
 });
});
