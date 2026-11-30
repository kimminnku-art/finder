import {compareProducts} from '../core/product-match';
import {brandLabel} from '../core/brands';
import type {Product} from '../core/types';

export function ProductComparison({product,candidate}:{product:Product;candidate:Product}){
 const result=compareProducts(product,candidate);
 return <div className="product-comparison">
  <div className="panel-title"><h3>동일 상품 상세 비교</h3><span className={'badge '+(result.status==='정확히 일치'?'success':'warning')}>{result.status}</span></div>
  <p className="muted">{result.reason}</p>
  <div className="comparison-products">{[product,candidate].map((p,i)=><article key={i}>
   <small>{i===0?'분석한 상품':'연결한 KREAM 후보'}</small>{p.image?<img src={p.image} alt={p.name||'상품 사진'}/>:<div className="comparison-no-image">사진 미확인</div>}<b>{p.name||'상품명 미확인'}</b><span>{brandLabel(p)||'브랜드 미확인'}</span><small>{p.originalName}</small>{/^https:\/\//.test(p.url)&&<a href={p.url} target="_blank" rel="noopener noreferrer">원본에서 사진·옵션 확인 ↗</a>}
  </article>)}</div>
  <div className="table-scroll"><table aria-label="BUYMA와 KREAM 동일 상품 비교"><thead><tr><th>비교 항목</th><th>분석한 상품</th><th>KREAM 후보</th><th>판정</th></tr></thead><tbody>{result.checks.map(c=><tr key={c.label}><td>{c.label}</td><td>{c.left||'미확인'}</td><td>{c.right||'미확인'}</td><td><span className={'badge '+(c.state==='same'?'success':c.state==='different'?'warning':'neutral')}>{{same:'일치',different:'차이 있음',unknown:'미확인'}[c.state]}</span><small>{c.note}</small></td></tr>)}</tbody></table></div>
  <p className="muted">검색 후보의 정보는 일부가 생략될 수 있습니다. 이미지 유사도 점수는 사용하지 않으며, 사진은 직접 나란히 비교할 수 있습니다.</p>
 </div>;
}
