import type {Product} from './types';

export const productStorageModel=(p:Pick<Product,'model'>&Partial<Pick<Product,'provenance'>>)=>p.provenance?.importStorageModel??p.model;

export function batchSourceId(p:Product){
 if(p.platform==='kream'&&p.provenance?.importStorageModel!==undefined&&/^https:\/\/kream\.co\.kr\/products\/[1-9]\d{0,11}$/.test(p.url))return 'kream:'+p.url.split('/').pop();
 try{const u=new URL(p.url);const item=u.hostname.replace(/^www\./,'')==='buyma.com'&&u.pathname.match(/^\/item\/(\d+)\/?$/)?.[1];if(item)return 'buyma:'+item;u.search='';u.hash='';return u.toString()+'|'+p.model+'|'+p.color;}catch{return 'manual:'+p.brand+'|'+p.model+'|'+p.name+'|'+p.color;}
}
