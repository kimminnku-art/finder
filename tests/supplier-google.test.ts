import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {GoogleSupplierResults} from '../src/components/GoogleSupplierResults';
import {supplierSearchTerms} from '../src/core/supplier-query';

const {query}=supplierSearchTerms({brand:'ナイキ',name:'【ナイキ】靴',originalName:'',model:'ＨＱ－１２３ 限定',color:'블랙 ブラック'});
const widget=readFileSync(new URL('../public/supplier-google.js',import.meta.url),'utf8');
const render=(q=query)=>renderToStaticMarkup(createElement(GoogleSupplierResults,{query:q}));
afterEach(()=>vi.unstubAllGlobals());

describe('Google 판매처 결과',()=>{
 it('엔진을 설정하기 전에도 네이버와 동일한 검색어로 구글 전체 결과를 연다',()=>{
  const html=render();
  expect(html).toContain('https://www.google.com/search?'+new URLSearchParams({q:query,hl:'ko',gl:'kr'}).toString().replaceAll('&','&amp;'));
  expect(html).not.toContain('<iframe');
  expect(query).toBe('HQ-123 Nike 블랙 구매');
  expect(render('')).toBe('');
 });
 it('사용자가 연결한 엔진과 정제된 검색어만 격리 프레임으로 전달한다',()=>{
  vi.stubGlobal('localStorage',{getItem:()=> 'abcd1234'});
  const html=render();
  expect(html).toContain('/supplier-google.html#'+new URLSearchParams({q:query,cx:'abcd1234'}).toString().replaceAll('&','&amp;'));
  expect(html).not.toContain('allow-same-origin');
 });
 it('구글 엔진이 준비되면 해당 상품 검색을 실행한다',()=>{
  const execute=vi.fn(),renderElement=vi.fn(),appendChild=vi.fn();
  const context={window:{google:{search:{cse:{element:{render:renderElement,getElement:()=>({execute})}}}}},document:{getElementById:()=>({}),createElement:()=>({}),head:{appendChild}},location:{hash:'#'+new URLSearchParams({q:query,cx:'abcd1234'})},URLSearchParams,setTimeout:vi.fn(),clearTimeout:vi.fn()};
  runInNewContext(widget,context);
  runInNewContext('window.__gcse.initializationCallback()',context);
  expect(appendChild.mock.calls[0][0].src).toBe('https://cse.google.com/cse.js?cx=abcd1234&hl=ko');
  expect(renderElement).toHaveBeenCalledOnce();
  expect(execute).toHaveBeenCalledWith(query);
 });
});
