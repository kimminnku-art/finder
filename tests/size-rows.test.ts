import {describe,it,expect} from 'vitest';
import {cleanSizeLabel,editSizeRows,sortSizeItems,moveSizeItem,remapSizeState} from '../src/core/size-rows';
import {imagePriceChange,matchImageSize,type ImagePrice} from '../src/core/price-image';
import {registrationPrices,registrationPriceText} from '../src/core/registration';
import {defaults} from '../src/core/calculations';
import {saleDefaults} from '../src/core/sales';
import type {Price} from '../src/core/types';
const row=(size:string,amount=100000):Price=>({size,amount,feeOverride:4300,kind:'instant-buy',source:'manual',sourceUrl:'https://kream.co.kr/products/1',observedAt:'2026-11-07T12:00:00Z',note:'확인한 가격'});
const item=(size:string,amount:number,existing:string[]=[]):ImagePrice=>({id:size,size,...matchImageSize(size,existing),amount,confidence:99,selected:true});
describe('사이즈명과 순서 보존',()=>{
 it('사용자 캡처: XXS를 첫 행으로 반영하고 추가요금 삭제를 기존 행에 적용',()=>{
  const names=['XS','S','M +20000YEN','L','XL +35000YEN','XXL','XXXL +30000YEN'];const rows=names.map(s=>row(s));
  const sizes=['XXS','XS','S','M','L','XL','XXL','XXXL'],amounts=[1126000,879000,1150000,999000,1599000,1700000,1599000,1375000];
  const change=imagePriceChange(rows,sizes.map((s,i)=>item(s,amounts[i],names)),'source','capture.png','now');
  expect(change.rows.map(r=>r.size)).toEqual(sizes);expect(change.rows.map(r=>r.amount)).toEqual(amounts);expect(change.rows).toHaveLength(8);
  expect(change.renames).toEqual({'M +20000YEN':'M','XL +35000YEN':'XL','XXXL +30000YEN':'XXXL'});
  expect(change.rows.every(r=>r.source==='image'&&r.feeOverride===undefined)).toBe(true);expect(rows.map(r=>r.size)).toEqual(names);
 });
 it('수정한 이름·순서를 사용하고 선택하지 않은 기존 행은 값 그대로 뒤에 보존',()=>{
  const rows=[row('XS'),row('M +20000YEN',999000),row('L',1599000)];const m={...item('M',999000,rows.map(r=>r.size)),target:'M (KR)'};
  const change=imagePriceChange(rows,[item('XXS',1126000),m,{...item('XS',123456),selected:false}],'source','prices.png','now');
  expect(change.rows.map(r=>r.size)).toEqual(['XXS','M (KR)','XS','L']);expect(change.rows.slice(2)).toEqual([rows[0],rows[2]]);expect(change.renames).toEqual({'M +20000YEN':'M (KR)'});
 });
 it('임의 이름 변경도 최초 연결한 행에 적용하고 반복 적용 시 중복을 만들지 않음',()=>{
  const input=[{...item('S',200000,['S']),target:'Small / KR'}];const first=imagePriceChange([row('S')],input,'','','');
  expect(first.rows.map(r=>r.size)).toEqual(['Small / KR']);expect(imagePriceChange(first.rows,input,'','','').rows).toHaveLength(1);
 });
 it('cm/mm 연결과 사용자가 고친 단위를 같은 행에 적용',()=>{
  const input=[{...item('245',300000,['24.5 +20000YEN']),target:'245mm'}];const change=imagePriceChange([row('24.5 +20000YEN')],input,'','','');
  expect(change.rows).toHaveLength(1);expect(change.rows[0].size).toBe('245mm');expect(change.renames).toEqual({'24.5 +20000YEN':'245mm'});
 });
 it('빈 이름·중복 대상·한 기존 행을 두 번 변경하는 경우 전체 적용 차단',()=>{
  expect(()=>imagePriceChange([row('M')],[item('',123000)],'','','')).toThrow('비어');
  expect(()=>imagePriceChange([row('M')],[item('M',123000),item('M',222000)],'','','')).toThrow('중복');
  expect(()=>imagePriceChange([row('M')],[{...item('M',123000,['M']),target:'Medium'},{...item('M',222000,['M']),target:'M (KR)'}],'','','')).toThrow('여러 행');
 });
 it('수동 편집으로 이름과 순서를 바꿔도 원가·실제 수수료·출처를 보존',()=>{
  const rows=[row('M +20000YEN',999000),row('XXS',1126000)];const change=editSizeRows(rows,[{original:'XXS',name:'XXS'},{original:'M +20000YEN',name:'M'}]);
  expect(change.rows).toEqual([rows[1],{...rows[0],size:'M'}]);expect(change.renames).toEqual({'M +20000YEN':'M'});expect(rows[0].size).toBe('M +20000YEN');
 });
 it('중복·빈 이름과 편집 중 바뀐 목록은 기존 값 변경 없이 거절',()=>{
  const rows=[row('S'),row('M')];expect(()=>editSizeRows(rows,[{original:'S',name:'M'},{original:'M',name:'m'}])).toThrow('중복');
  expect(()=>editSizeRows(rows,[{original:'S',name:' '},{original:'M',name:'M'}])).toThrow('빈칸');
  expect(()=>editSizeRows(rows,[{original:'S',name:'S'}])).toThrow('목록');
 });
 it('선택·직접 판매가·등록 제외 선택이 이름 변경과 함께 이동하며 이름 교환도 지원',()=>{
  const change=editSizeRows([row('S'),row('M')],[{original:'S',name:'M'},{original:'M',name:'S'}]);
  expect(remapSizeState(change,'S',{S:50000,M:60000},['M'])).toEqual({selected:'M',prices:{M:50000,S:60000},excluded:['S']});
 });
 it('의류·숫자 사이즈는 자연 순서로 정렬하고 알 수 없는 이름은 상대 순서를 보존',()=>{
  expect(sortSizeItems(['XL +35000YEN','XXS','M','XS','XXL','S','L','XXXL'],s=>s)).toEqual(['XXS','XS','S','M','L','XL +35000YEN','XXL','XXXL']);
  expect(sortSizeItems(['27','24.5 +20000YEN','25','26.5','직접 B','직접 A'],s=>s)).toEqual(['24.5 +20000YEN','25','26.5','27','직접 B','직접 A']);
  expect(moveSizeItem(['S','M','L'],1,-1)).toEqual(['M','S','L']);expect(moveSizeItem(['S'],0,-1)).toEqual(['S']);
 });
 it('추가요금만 지우며 사이즈·단위·괄호 설명은 유지',()=>{expect(cleanSizeLabel('M +20,000YEN')).toBe('M');expect(cleanSizeLabel('XL ＋35000円')).toBe('XL');expect(cleanSizeLabel('245mm (KR)')).toBe('245mm (KR)');});
 it('수정된 순서와 이름으로 BUYMA 등록용 가격을 복사',()=>{
  const change=editSizeRows([row('M +20000YEN'),row('XS')],[{original:'XS',name:'XS'},{original:'M +20000YEN',name:'M'}]);
  const linked=remapSizeState(change,'M +20000YEN',{'M +20000YEN':40000,XS:35000},[]);
  const prices=registrationPrices(change.rows,{costs:defaults,premium:false,fast:false,extra:0,shippingKrw:16950,rate:860.6,settings:{...saleDefaults,mode:'price'},prices:linked.prices});
  expect(registrationPriceText(prices,linked.excluded)).toBe('XS：35,000円\nM：40,000円');
 });
});
