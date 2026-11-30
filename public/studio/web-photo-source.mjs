const NAVER=new Set(['blog.naver.com','m.blog.naver.com']);
const IMAGE_HOSTS=new Set(['postfiles.pstatic.net','cdn-images.buyma.com']);
const invalid=()=>Error('네이버 블로그 게시물 또는 BUYMA 상품의 HTTPS 주소를 입력해 주세요.');
export function normalizeWebPhotoSource(value){
 let u;try{u=new URL(String(value).trim());}catch{throw invalid();}
 if(u.protocol!=='https:'||u.port||u.username||u.password)throw invalid();
 if(NAVER.has(u.hostname)){
  const path=u.pathname.match(/^\/([a-zA-Z0-9_-]{1,64})\/(\d{1,20})\/?$/);
  const view=/^\/PostView\.naver$/.test(u.pathname);
  const blogId=path?.[1]||(view&&u.searchParams.get('blogId')),id=path?.[2]||(view&&u.searchParams.get('logNo'));
  if(!blogId||!id||! /^[a-zA-Z0-9_-]{1,64}$/.test(blogId)||! /^\d{1,20}$/.test(id))throw invalid();
  return {kind:'naver',url:'https://blog.naver.com/'+blogId+'/'+id,blogId,id};
 }
 if(['buyma.com','www.buyma.com'].includes(u.hostname)){
  const id=u.pathname.match(/^\/item\/(\d{1,12})\/?$/)?.[1];if(!id)throw invalid();
  return {kind:'buyma',url:'https://www.buyma.com/item/'+id+'/',id};
 }
 throw Error('현재 KREAM, 네이버 블로그 게시물, BUYMA 상품 사진을 지원합니다. 다른 사이트 사진은 파일로 추가해 주세요.');
}
export function webImageURL(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.port||u.username||u.password||!IMAGE_HOSTS.has(u.hostname))return null;if(u.hostname==='cdn-images.buyma.com'&&!u.pathname.startsWith('/imgdata/item/'))return null;if(! /\.(jpe?g|png|webp)$/i.test(u.pathname))return null;u.hash='';return u.href;}catch{return null;}}
