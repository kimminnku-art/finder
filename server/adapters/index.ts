import {publicHtml,validateUrl,FetchError} from '../safe-fetch';
import {parseBuyma,parseKream,candidateUrls} from './parsers';
import type {Product,Price} from '../../src/core/types';
export interface SourceAdapter{supports(url:URL):boolean;analyze(url:string):Promise<Product>}
export interface MarketplaceAdapter{search(query:string):Promise<{candidates:Product[],warnings:string[]}>;product(url:string):Promise<Product>;prices(p:Product):Promise<{rows:Price[],note:string}>}
export const sourceAdapters:SourceAdapter[]=[{supports:u=>/^(www\.)?buyma\.com$/.test(u.hostname)&&/^\/item\/\d+\/?$/.test(u.pathname),analyze:async url=>parseBuyma(await publicHtml(url),url)}];
export const kream:MarketplaceAdapter={
 async product(url){const u=validateUrl(url);if(!/^(www\.)?kream\.co\.kr$/.test(u.hostname)||!/^\/products\/\d+\/?$/.test(u.pathname))throw new FetchError('INVALID_KREAM','KREAM 상품 URL을 입력하세요.');return parseKream(await publicHtml(url),url)},
 async search(query){const deadline=Date.now()+40000;const urls=candidateUrls(await publicHtml('https://kream.co.kr/search?keyword='+encodeURIComponent(query)));if(!urls.length)throw new FetchError('SEARCH_UNAVAILABLE','KREAM 공개 검색 HTML에서 후보 링크를 읽지 못했습니다. 상품이 없다는 뜻은 아닙니다. 검색어를 수정하거나 상품 URL을 직접 연결하세요.');const candidates:Product[]=[];const warnings:string[]=[];for(const url of urls){if(Date.now()>deadline-20000){warnings.push('검색 시간 제한으로 일부 후보 확인을 생략했습니다.');break;}try{candidates.push(await this.product(url))}catch(e){warnings.push((e as Error).message)}}if(!candidates.length)throw new FetchError('CANDIDATES_UNAVAILABLE','검색 링크는 찾았지만 후보 상세정보를 읽지 못했습니다. '+warnings.join(' '));return {candidates,warnings};},
 async prices(p){return {rows:p.sizes.map(size=>({size,amount:null,kind:'instant-buy',source:'unavailable',sourceUrl:p.url,observedAt:null,note:'사이즈별 현재 구매가를 검증할 공개 연동이 없습니다.'})),note:'가격 조회 불가: 공개 페이지의 대표가·최근 체결가·일부 판매 입찰을 사이즈별 즉시 구매가로 전환하지 않습니다. 원본 구매 화면에서 확인 후 입력하세요.'}}
};
export const marketplaces:Record<string,MarketplaceAdapter>={kream};
