import {buymaTextLength,PRODUCT_COMMENT_LIMIT} from '../core/buyma-description';
import {useState} from 'react';
import type {Product} from '../core/types';
import type {DescriptionLength,ListingFact} from '../core/listing';
import {chatGptDestination,listingWritingPrompt,importedDescription,type WritingSource} from '../core/listing-handoff';
import {browserStorage} from '../core/storage';

export function ChatGptWriting({product,model,original,sources,facts,length,onApply}:{product:Product;model:string;original:string;sources:WritingSource[];facts:ListingFact[];length:DescriptionLength;onApply:(body:string)=>void}){
 const [url,setUrl]=useState(()=>browserStorage.read<string>('pf.writing.gpt-url',''));
 const [request,setRequest]=useState('소재와 디자인 디테일을 자세히 풀어서 자연스러운 일본어로 작성해줘.');
 const [result,setResult]=useState(''),[message,setMessage]=useState('');
 const destination=chatGptDestination(url),prompt=listingWritingPrompt(product,model,original,sources,facts,length,request);
 async function copy(){try{await navigator.clipboard.writeText(prompt);setMessage('원본·공식 설명과 작성 요청을 복사했습니다. ChatGPT에 붙여 넣어 요청하세요.');}catch{setMessage('자동 복사가 제한됩니다. 아래 요청문 미리보기를 열어 직접 복사하세요.');}}
 function apply(){try{onApply(importedDescription(result));setMessage('아래 등록용 설명에 적용했습니다. 내용을 확인한 뒤 복사하세요.');}catch(e){setMessage((e as Error).message);}}
 return <details className="gpt-writing"><summary>ChatGPT에서 설명 작성 · 결과 가져오기</summary>
  <p className="muted">설명은 새 창의 ChatGPT에서 생성합니다. 아래 순서대로 요청문을 복사하고, ChatGPT에 붙여 넣어 전송한 뒤 완성된 설명을 가져오세요. 추가 API 비용은 없으며 ChatGPT 계정의 이용 한도가 적용됩니다.</p>
  <label className="field"><span>내 GPT 링크 (선택)</span><input type="url" value={url} placeholder="https://chatgpt.com/g/g-…" onChange={e=>{const value=e.target.value;setUrl(value);if(!browserStorage.write('pf.writing.gpt-url',value))setMessage('GPT 링크를 저장하지 못했습니다.');}}/></label>
  {!destination&&<p className="error-text" role="alert">https://chatgpt.com/g/g-… 형식의 GPT 링크나 해당 GPT의 대화 주소를 입력하세요. 비워 두면 일반 ChatGPT를 엽니다.</p>}
  {destination&&url.includes('/c/')&&<small className="muted">대화 주소에서 GPT 주소를 확인했습니다. 기존 대화 대신 해당 GPT의 시작 화면을 엽니다.</small>}
  <label className="field"><span>추가 작성 요청</span><textarea rows={3} maxLength={2000} value={request} onChange={e=>setRequest(e.target.value)}/></label>
  <div className="inline"><button onClick={copy}>1. 자료와 작성 요청 복사</button>{destination?<a className="button-link" href={destination} target="_blank" rel="noopener noreferrer">2. {url.trim()?'내 GPT':'ChatGPT'}에서 설명 작성 ↗</a>:<button disabled>2. GPT 링크를 수정하세요</button>}</div>
  <small className="muted">2번을 누르면 새 창이 열립니다. 요청문을 붙여 넣고 전송해야 생성이 시작됩니다. 완성된 답변은 아래에 직접 붙여 넣으세요.</small>
  <details className="prompt-preview"><summary>전달할 자료·요청문 미리보기</summary><textarea aria-label="ChatGPT 전달 요청문" readOnly rows={8} value={prompt}/></details>
  <label className="field"><span>3. ChatGPT가 작성한 일본어 설명 붙여 넣기</span><textarea rows={6} value={result} onChange={e=>setResult(e.target.value)} placeholder="완성된 일본어 상품 설명을 여기에 붙여 넣으세요."/></label>
  <div className="search-bottom"><small className={buymaTextLength(result.trim())>PRODUCT_COMMENT_LIMIT?'error-text':''}>{buymaTextLength(result.trim()).toLocaleString()} / 3,000자 (반각 기준 · 商品コメント)</small><button disabled={!result.trim()||buymaTextLength(result.trim())>PRODUCT_COMMENT_LIMIT} onClick={apply}>등록용 설명에 적용</button></div>
  {message&&<p className="note" role="status">{message}</p>}
 </details>;
}
