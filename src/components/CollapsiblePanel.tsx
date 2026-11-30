import type {ReactNode} from 'react';

export function CollapsiblePanel({id,title,number,badge,className='',children}:{id?:string;title:string;number?:string;badge?:ReactNode;className?:string;children:ReactNode}){
 return <details id={id} className={'panel collapsible-panel '+className}>
  <summary className="collapsible-heading"><h2>{number&&<span className="section-number">{number}</span>}{title}</h2><span className="collapsible-meta">{badge}<span className="collapse-action"><span className="when-closed">펼치기</span><span className="when-open">접기</span><span className="collapse-chevron" aria-hidden="true">⌄</span></span></span></summary>
  <div className="collapsible-content">{children}</div>
 </details>;
}
