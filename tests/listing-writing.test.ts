import {describe,it,expect} from 'vitest';
import cache from '../server/data/official-cache.json';
import {emptyProduct} from '../src/core/types';
import {factsFromSources,descriptionDraft,extractListingFacts} from '../src/core/listing';
import {chatGptDestination,listingWritingPrompt,importedDescription} from '../src/core/listing-handoff';
const product={...emptyProduct(),brand:'New Balance',name:'New Balance x Stone Island 574 GHOST',model:'574',color:'Dark Grey',category:'신발' as const,url:'https://www.buyma.com/item/122837656/'};
describe('자세한 일본어 설명',()=>{
 it('실제 공식 원문에서 디테일을 확장하고 분량을 구별한다',()=>{const facts=factsFromSources(product,'ENCAP',cache);const short=descriptionDraft(product,'574 GHOST',facts,'concise'),detailed=descriptionDraft(product,'574 GHOST',facts),long=descriptionDraft(product,'574 GHOST',facts,'extended');expect(detailed.length).toBeGreaterThan(short.length);expect(long.length).toBeGreaterThan(detailed.length);expect(detailed.length).toBeGreaterThan(700);expect(long.length).toBeLessThanOrEqual(3000);expect(detailed).toContain('ステッチ＆ターン');expect(detailed).toContain('カスタムシューレース');expect(detailed).not.toMatch(/September|2025|Made in USA|送料無料|正規品|在庫あり|Italy|10,000|1982/);});
 it('자료가 빈약하면 소재·기능을 추측해서 분량을 늘리지 않는다',()=>{const facts=extractListingFacts(product,'','','');const body=descriptionDraft(product,'574 GHOST',facts,'extended');expect(body).not.toMatch(/ENCAP|EVA|スエード|パディング|シューレース/);expect(body.length).toBeLessThan(600);});
 it('선택하지 않은 근거를 장문에도 포함하지 않는다',()=>{const facts=factsFromSources(product,'',cache).map(f=>({...f,selected:!['padding','laces'].includes(f.key)}));expect(descriptionDraft(product,'574 GHOST',facts,'extended')).not.toMatch(/パディング|シューレース/);});
 it('새 디테일도 부정문을 상품 사양으로 바꾸지 않는다',()=>{const facts=extractListingFacts(product,'No custom ridged laces.','','');expect(facts.some(f=>f.key==='laces')).toBe(false);});
});
describe('ChatGPT 자료 전달',()=>{
 it('사용자가 복사한 GPT 대화 링크는 대화 ID 없이 해당 GPT 시작 주소로 연다',()=>{
  const base='https://chatgpt.com/g/g-6879a41e989c8191b41011ab9b0f0088';
  expect(chatGptDestination(base+'/c/6a2669cc-97f0-83a9-a153-5e2b885acebc?utm=test#result')).toBe(base);
  expect(chatGptDestination(base+'/')).toBe(base);
  for(const path of ['/c/','/c/id/extra','/settings','/c/%2Fother'])expect(chatGptDestination(base+path)).toBeNull();
 });
 it('선택된 공식 본문과 URL 원본, 모든 협업 브랜드를 담는다',()=>{const facts=factsFromSources(product,'원본 상세 설명',cache),prompt=listingWritingPrompt(product,'574 GHOST','원본 상세 설명',cache,facts,'extended','소재 중심으로');expect(prompt).toContain('원본 상세 설명');expect(prompt).toContain(cache[0].sourceUrl);expect(prompt).toContain('stitch-and-turn');expect(prompt).toContain('Stone Island');expect(prompt).toContain('소재 중심으로');expect(prompt).toContain('800〜950字');});
 it('공식 자료가 없는 경우 출처를 만들어 넣지 않는다',()=>{const prompt=listingWritingPrompt(product,'574','',[],[],'detailed','');expect(JSON.parse(prompt.split('【商品資料JSON】\n')[1]).officialSources).toEqual([]);expect(prompt).toContain('公式原文が空の場合');});
 it('ChatGPT 및 GPT HTTPS 링크만 사용하고 쿼리를 전달하지 않는다',()=>{expect(chatGptDestination('')).toBe('https://chatgpt.com/');expect(chatGptDestination('https://chatgpt.com/g/g-abc123-writer?utm=test')).toBe('https://chatgpt.com/g/g-abc123-writer');for(const url of ['javascript:alert(1)','https://chatgpt.com.evil.test/g/g-abc','https://evil.test/','https://user@chatgpt.com/g/g-abc','http://chatgpt.com/','https://chatgpt.com/c/private'])expect(chatGptDestination(url)).toBeNull();});
 it('붙여 넣은 설명은 공백 제거 후 그대로 보존하며 빈 값과 초과는 거부한다',()=>{expect(importedDescription('  説明\n本文  ')).toBe('説明\n本文');expect(()=>importedDescription(' ')).toThrow();expect(()=>importedDescription('あ'.repeat(3001))).toThrow();expect(importedDescription('あ'.repeat(1500))).toHaveLength(1500);expect(()=>importedDescription('あ'.repeat(1501))).toThrow('3,000');});
});
