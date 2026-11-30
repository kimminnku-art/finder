import {describe,expect,it} from 'vitest';
// @ts-ignore Shared browser module.
import {partitionProductPhotos} from '../public/studio/photo-versions.mjs';
const photo=(id:string,extra:Record<string,unknown>={})=>({id,productKey:'product-a',kind:'original',hidden:false,selected:true,order:0,blob:new Blob([id],{type:'image/png'}),...extra});
const ids=(photos:ReturnType<typeof photo>[])=>photos.map(photo=>photo.id);

describe('saved photo version visibility',()=>{
 it('restores only explicitly chosen ancestors alongside their edited versions',()=>{
  const a=photo('a',{keepInCurrent:true}),b=photo('b'),editA=photo('a-edit',{kind:'edited',parentId:'a'}),editB=photo('b-edit',{kind:'edited',parentId:'b'});
  expect(partitionProductPhotos([a,b,editA,editB])).toEqual({current:[a,editA,editB],previous:[b]});
  expect(partitionProductPhotos([{...a,hidden:true},editA]).current).toEqual([editA]);
  expect(partitionProductPhotos([{...a,keepInCurrent:false},editA]).previous).toEqual([{...a,keepInCurrent:false}]);
 });
 it('moves only edited sources into history, including existing saved records',()=>{
  const a=photo('a'),b=photo('b'),edit=photo('a-edit',{kind:'edited',parentId:'a'});
  const result=partitionProductPhotos([a,edit,b]);
  expect(ids(result.current)).toEqual(['a-edit','b']);expect(result.previous).toEqual([a]);
 });
 it('retains every untouched image when a batch only saves a subset',()=>{
  const all=[photo('a'),photo('b'),photo('c'),photo('b-edit',{kind:'edited',parentId:'b'})];
  expect(ids(partitionProductPhotos(all).current)).toEqual(['a','c','b-edit']);
  expect(ids(partitionProductPhotos(all.slice(0,3)).current)).toEqual(['a','b','c']);
 });
 it('hides all ancestors of a repeatedly edited photo while retaining separate variants',()=>{
  const all=[photo('original'),photo('edit-1',{kind:'edited',parentId:'original'}),photo('edit-2',{kind:'edited',parentId:'edit-1'}),photo('variant',{kind:'edited',parentId:'original'})];
  const result=partitionProductPhotos(all);
  expect(ids(result.current)).toEqual(['edit-2','variant']);expect(ids(result.previous)).toEqual(['original','edit-1']);
 });
 it('does not infer a relationship from matching filenames or source URLs',()=>{
  const common={name:'same.jpg',sourceUrl:'https://images.example.com/same.jpg'};
  const all=[photo('a',common),photo('b',{...common,kind:'edited'})];
  expect(partitionProductPhotos(all)).toEqual({current:all,previous:[]});
 });
 it('does not follow missing or foreign product parents even when IDs overlap',()=>{
  const a=photo('a'),foreign=photo('a',{productKey:'product-b'}),edit=photo('edit',{kind:'edited',parentId:'a',productKey:'product-b'}),missing=photo('missing',{kind:'edited',parentId:'unknown'}),cross=photo('cross',{kind:'edited',parentId:'edit'});
  const result=partitionProductPhotos([a,foreign,edit,missing,cross]);
  expect(result.current).toEqual([a,edit,missing,cross]);expect(result.previous).toEqual([foreign]);
 });
 it('preserves corrupt cycles, self links and ambiguous duplicate IDs',()=>{
  const all=[photo('a',{kind:'edited',parentId:'b'}),photo('b',{kind:'edited',parentId:'a'}),photo('self',{kind:'edited',parentId:'self'}),photo('self-child',{kind:'edited',parentId:'self'}),photo('child',{kind:'edited',parentId:'a'}),photo('duplicate'),photo('duplicate'),photo('ambiguous',{kind:'edited',parentId:'duplicate'})];
  expect(partitionProductPhotos(all)).toEqual({current:all,previous:[]});
 });
 it('keeps manually hidden records hidden without resurrecting their ancestors',()=>{
  const original=photo('original'),edit=photo('edited',{kind:'edited',parentId:'original',hidden:true}),hidden=photo('hidden',{hidden:true});
  expect(partitionProductPhotos([original,edit,hidden])).toEqual({current:[],previous:[original]});
 });
 it('preserves order, identity, blobs and all persisted flags without modifying input',()=>{
  const a=Object.freeze(photo('a',{order:4})),edit=Object.freeze(photo('edit',{kind:'edited',parentId:'a',order:4,selected:false})),b=Object.freeze(photo('b',{order:1}));
  const all=Object.freeze([a,edit,b]),result=partitionProductPhotos(all);
  expect(result.current).toEqual([edit,b]);expect(result.previous[0]).toBe(a);expect(result.previous[0].blob).toBe(a.blob);expect(a.selected).toBe(true);expect(a.hidden).toBe(false);expect(edit.selected).toBe(false);
 });
});
