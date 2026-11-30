const CDN='kream-phinf.pstatic.net';
export function postURL(value){
  let u;try{u=new URL(String(value).trim());}catch{throw Error('KREAM 스타일 게시물 URL을 입력해 주세요.');}
  if(u.protocol!=='https:'||!['kream.co.kr','www.kream.co.kr'].includes(u.hostname)||u.port||u.username||u.password)throw Error('https://kream.co.kr 스타일 주소만 지원합니다.');
  const id=u.pathname.match(/^\/social\/posts\/(\d+)\/?$/)?.[1] || ( /^\/social\/(?:users\/[^/]+|products\/\d+)\/details\/?$/.test(u.pathname) ? u.searchParams.get('p') : null);
  if(!id||!/^\d+$/.test(id))throw Error('KREAM 상품 스타일 목록 또는 개별 게시물 URL을 넣어 주세요.');
  return `https://kream.co.kr/social/posts/${id}`;
}
export function styleURL(value){
 let u;try{u=new URL(String(value).trim());}catch{throw Error('KREAM 스타일 목록 URL을 입력해 주세요.');}
 if(u.protocol!=='https:'||!['kream.co.kr','www.kream.co.kr'].includes(u.hostname)||u.port||u.username||u.password)throw Error('https://kream.co.kr 스타일 주소만 지원합니다.');
 const detailId=u.pathname.match(/^\/products\/(\d+)\/?$/)?.[1];
 if(detailId)return {kind:'detail',id:detailId,url:`https://kream.co.kr/products/${detailId}`};
 const styleDetailId=u.pathname.match(/^\/social\/products\/(\d+)\/details\/?$/)?.[1];
 const id=styleDetailId||u.pathname.match(/^\/social\/products\/(\d+)\/?$/)?.[1];
 if(!id)return {kind:'post',url:postURL(value)};
 const url=new URL(`https://kream.co.kr/social/products/${id}`),sort=u.searchParams.get('sort');
 if(sort){if(!/^[a-z_]{1,30}$/.test(sort))throw Error('스타일 목록의 정렬 값이 올바르지 않습니다.');url.searchParams.set('sort',sort);}
 if(styleDetailId&&u.searchParams.has('p'))return {kind:'post',productId:id,styleUrl:url.href,url:postURL(u.href)};
 return {kind:'product',id,url:url.href};
}

// Read only the public, JSON-serialized Nuxt feed; never execute page scripts.
function nuxtState(html){
 const tag=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].find(m=>attrs(m[1]).id==='__NUXT_DATA__');
 let table;try{table=JSON.parse(tag?.[2]);}catch{throw Error('스타일 목록 데이터를 읽지 못했어요. 잠시 후 다시 시도해 주세요.');}
 if(!Array.isArray(table)||table.length>100000)throw Error('스타일 목록 데이터 형식이 올바르지 않습니다.');
 const get=ref=>{for(let n=0;n<12;n++){
  if(!Number.isInteger(ref)||ref<0||ref>=table.length)return undefined;
  const v=table[ref];if(Array.isArray(v)&&['Reactive','ShallowReactive','Ref','ShallowRef'].includes(v[0])){ref=v[1];continue;}return v;
 }return undefined;};
 return {get};
}
export function parseStyleList(html,productId){
 const {get}=nuxtState(html);
 const social=get(get(get(0)?.pinia)?.social);
 if(String(get(social?.feedProductId))!==String(productId))throw Error('입력한 상품과 스타일 목록이 일치하지 않습니다.');
 const feed=get(social?.feeds),items=get(feed?.items);
 if(!Array.isArray(items))throw Error('스타일 사진 목록을 읽지 못했어요.');
 const photos=[],seen=new Set();let loadedPosts=0,availablePhotos=0;
 for(const ref of items){const item=get(ref);if(get(item?.item_type)!=='social_post')continue;
  const post=get(item.social_post),id=get(post?.id),images=get(post?.images);
  if(!/^\d+$/.test(String(id))||!Array.isArray(images))continue;loadedPosts++;
  const author=get(get(post.social_user)?.username);
  images.forEach((imageRef,i)=>{const im=get(imageRef),url=imageURL(get(im?.secure_url)||get(im?.url));if(!url||seen.has(url))return;seen.add(url);availablePhotos++;
   if(photos.length<100)photos.push({url,index:photos.length,postId:String(id),imageNumber:i+1,author:typeof author==='string'?author.slice(0,80):'',postUrl:`https://kream.co.kr/social/posts/${id}`});
  });
 }
 const total=get(feed.total),totalPosts=Number.isInteger(total)&&total>=loadedPosts?total:loadedPosts;
 if(!photos.length)throw Error('이 상품의 공개 스타일 사진을 찾지 못했어요.');
 return {kind:'product',photos,loadedPosts,totalPosts,availablePhotos,partial:loadedPosts<totalPosts||availablePhotos>photos.length};
}
export function parseProductDetail(html,productId){
 const {get}=nuxtState(html),root=get(0),store=get(get(root?.pinia)?.productDetail);
 if(get(root?.path)?.split('?')[0]!==`/products/${productId}`)throw Error('입력한 상품과 상세페이지가 일치하지 않습니다.');
 const header=get(store?.productDetailHeader),series=get(get(header?.meta)?.product_series);
 const product=Array.isArray(series)?series.map(get).find(p=>String(get(p?.product_id))===String(productId)):null;
 if(!product)throw Error('이 상품의 상세 이미지 정보를 찾지 못했어요.');
 const photos=[],seen=new Set();
 const add=(value,group)=>{const url=imageURL(value);if(!url||seen.has(url))return;seen.add(url);if(photos.length>=100)return;
  photos.push({url,index:photos.length,group,imageNumber:photos.filter(p=>p.group===group).length+1});};
 for(const ref of get(product.images)||[])add(get(get(ref)?.url),'gallery');
 const content=get(store.productDetailContent),visited=new Set();
 function visit(ref,depth=0){if(depth>30||visited.size>10000||visited.has(ref))return;visited.add(ref);const node=get(ref);if(!node||typeof node!=='object')return;
  if(Array.isArray(node)){for(const child of node)visit(child,depth+1);return;}
  if(get(node.display_type)==='image_body'&&/^product_detail-detail_image_\d+$/.test(get(node.id)||'')){
   const element=get(node.image_element),variation=get(element?.default_variation);add(get(variation?.url),'description');
  }
  for(const key of ['items','content','header_item','description_item'])if(node[key]!==undefined)visit(node[key],depth+1);
 }
 visit(content?.content);
 if(!photos.length)throw Error('이 상품의 공개 이미지를 찾지 못했어요.');
 return {kind:'detail',photos,title:get(get(product.product)?.translated_name)||'',galleryCount:photos.filter(p=>p.group==='gallery').length,descriptionCount:photos.filter(p=>p.group==='description').length,partial:false};
}
export function imageURL(value){let u;try{u=new URL(value);}catch{return null;}
  if(u.protocol!=='https:'||u.hostname!==CDN||u.port||u.username||u.password||! /\.(jpe?g|png|webp)$/i.test(u.pathname))return null;
  return u.href;
}
const unescape=s=>s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
function attrs(tag){return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1].toLowerCase(),unescape(m[2])]));}
export function parsePhotos(html){
  const urls=[];for(const tag of html.match(/<img\b[^>]*>/gi)||[]){const a=attrs(tag);if(!a.alt?.includes('착용 스타일'))continue;const url=imageURL(a['data-src']||a.src);if(url)urls.push(url);}
  const photos=[...new Set(urls)].slice(0,20);let partial=false;
  if(!photos.length){for(const tag of html.match(/<meta\b[^>]*>/gi)||[]){const a=attrs(tag);if(a.property==='og:image'){const url=imageURL(a.content);if(url)photos.push(url);}}partial=!!photos.length;}
  if(!photos.length)throw Error('이 게시물에서 사진을 읽지 못했어요. 공개 사진 게시물인지 확인해 주세요.');
  return {photos:photos.map((url,index)=>({url,index})),partial};
}
