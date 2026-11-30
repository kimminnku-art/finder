import {describe,expect,it,vi} from 'vitest';
// @ts-ignore shared browser module
import {launchEditor} from '../public/studio/entry.mjs';
describe('unified editor entry',()=>{
 it('replaces a direct editor page with the Product Finder route before initialization',async()=>{
  const redirect=vi.fn(),load=vi.fn();await launchEditor({embedded:false,redirect,load});
  expect(redirect).toHaveBeenCalledWith('/#image-studio');expect(load).not.toHaveBeenCalled();
 });
 it('retains the iframe editor path and initializes its tools',async()=>{
  const redirect=vi.fn(),load=vi.fn().mockResolvedValue(undefined);await launchEditor({embedded:true,redirect,load});
  expect(redirect).not.toHaveBeenCalled();expect(load).toHaveBeenCalledOnce();
 });
});
