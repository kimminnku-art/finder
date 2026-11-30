// Independently implemented from observed KREAM DOM, not Imageye source.
(() => {
  const MAX_POSTS=2000,MAX_PHOTOS=10000;
  function originalURL(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='kream-phinf.pstatic.net'||u.port||u.username||u.password||! /\.(jpe?g|png|webp)$/i.test(u.pathname))return null;u.searchParams.delete('type');return u.href;}catch{return null;}}
  function totalFromHTML(text,productId){try{
    if(!text||text.length>8*1024*1024)return null;
    const table=JSON.parse(text);if(!Array.isArray(table)||table.length>200000)return null;
    const get=ref=>{for(let i=0;i<12;i++){if(!Number.isInteger(ref)||ref<0||ref>=table.length)return undefined;const v=table[ref];if(Array.isArray(v)&&['Reactive','ShallowReactive','Ref','ShallowRef'].includes(v[0])){ref=v[1];continue;}return v;}};
    const social=get(get(get(0)?.pinia)?.social);if(String(get(social?.feedProductId))!==productId)return null;
    const total=get(get(social?.feeds)?.total);return Number.isInteger(total)&&total>=0?total:null;
  }catch{return null;}}
  function createState(productId,totalPosts){return {productId,totalPosts,posts:new Set(),videos:new Set(),photos:new Map(),limited:false};}
  function merge(state,records){for(const post of records){if(!/^\d+$/.test(post.id))continue;if(state.posts.size>=MAX_POSTS&&!state.posts.has(post.id)){state.limited=true;break;}state.posts.add(post.id);if(post.video)state.videos.add(post.id);
    let number=0;const seen=new Set();for(const raw of post.images||[]){const url=originalURL(raw);if(!url||seen.has(url))continue;seen.add(url);number++;const key=post.id+'|'+url;if(state.photos.has(key))continue;if(state.photos.size>=MAX_PHOTOS){state.limited=true;break;}state.photos.set(key,{url,postId:post.id,imageNumber:number,author:String(post.author||'').slice(0,80)});}
  }return state;}
  function result(state,reason=''){
    const complete=Number.isInteger(state.totalPosts)&&state.posts.size>=state.totalPosts&&!state.limited;
    return {productId:state.productId,totalPosts:state.totalPosts,loadedPosts:state.posts.size,videoPosts:state.videos.size,photos:[...state.photos.values()],complete,reason:state.limited?'안전한 처리 한도에 도달했어요. 최대 2,000개 게시물·10,000장입니다.':reason};
  }
  function readDOM(doc){return [...doc.querySelectorAll('[data-post-id]')].map(el=>({id:el.getAttribute('data-post-id'),video:el.getAttribute('data-post-type')==='video',author:el.querySelector('.profile_info .user_name')?.textContent||'',images:[...el.querySelectorAll('img[alt*="착용 스타일"]')].map(img=>img.getAttribute('src')||img.getAttribute('data-src')||img.currentSrc)}));}
  globalThis.ImageStudioKreamCore={originalURL,totalFromHTML,createState,merge,result,readDOM};
})();
