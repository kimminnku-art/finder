import {describe,expect,it} from 'vitest';
// @ts-ignore shared browser module
import {assignPhotoOrders} from '../public/studio/product-store.mjs';
const photo=(id:string,order:number,extra:object={})=>({id,productKey:'product-a',kind:'original',order,selected:true,blob:new Blob([id],{type:'image/png'}),...extra});
describe('edited photo registration order',()=>{
 it('keeps the edited representative ahead of the second selected photo without modifying originals',()=>{
  const originals=[photo('a',0),photo('b',1)],edited=photo('a-edited',99,{kind:'edited',parentId:'a'});
  const [saved]=assignPhotoOrders(originals,[edited],['a']);
  expect([originals[1],saved].sort((a,b)=>a.order-b.order).map(p=>p.id)).toEqual(['a-edited','b']);
  expect(originals[0].order).toBe(0);expect(originals[0].selected).toBe(true);expect(edited.order).toBe(99);expect(saved.blob).toBe(edited.blob);
 });
 it('preserves source order even when batch results arrive in another order',()=>{
  const originals=[photo('a',0),photo('b',1)],edits=[photo('b-edited',0,{kind:'edited',parentId:'b'}),photo('a-edited',0,{kind:'edited',parentId:'a'})];
  expect(assignPhotoOrders(originals,edits,['a','b']).sort((a:{order:number},b:{order:number})=>a.order-b.order).map((p:{id:string})=>p.id)).toEqual(['a-edited','b-edited']);
 });
 it('appends a newly imported original and gives its edited result the same position',()=>{
  const incoming=[photo('new',0,{selected:false}),photo('new-edited',0,{kind:'edited',parentId:'new'})];
  expect(assignPhotoOrders([photo('a',0),photo('b',1)],incoming,['new']).map((p:{order:number})=>p.order)).toEqual([2,2]);
 });
 it('does not inherit another product’s order or replace a source outside the deselection set',()=>{
  const other=photo('foreign',70,{productKey:'product-b'}),originals=[photo('a',0),other];
  const edits=[photo('foreign-edited',0,{kind:'edited',parentId:'foreign'}),photo('a-copy',0,{kind:'edited',parentId:'a'})];
  expect(assignPhotoOrders(originals,edits,['foreign']).map((p:{order:number})=>p.order)).toEqual([1,2]);
 });
});
