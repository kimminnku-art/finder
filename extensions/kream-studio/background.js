const ORIGIN='https://image-studio.example.chatgpt.site';
const active=new Map();
function sourceURL(value){const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='kream.co.kr'||u.port||u.username||u.password)throw Error('KREAM 상품 스타일 URL만 사용할 수 있어요.');const id=u.pathname.match(/^\/social\/products\/(\d+)(?:\/details)?\/?$/)?.[1];if(!id)throw Error('상품별 스타일 목록 주소가 필요해요.');const sort=['popular','newest'].includes(u.searchParams.get('sort'))?u.searchParams.get('sort'):'newest';return {id,url:`https://kream.co.kr/social/products/${id}/details?sort=${sort}`};}
chrome.runtime.onMessage.addListener((m,sender)=>{
 if(m?.channel!=='image-studio-kream'||m.action!=='progress')return;
 const task=active.get(sender.tab?.id);if(!task||task.productId!==m.productId)return;
 try{task.port.postMessage({type:'progress',data:{loadedPosts:m.loadedPosts,totalPosts:m.totalPosts,photos:m.photos}});}catch{}
});
chrome.runtime.onConnect.addListener(port=>{
 let sender;try{sender=new URL(port.sender.url);}catch{return port.disconnect();}
 if(port.name!=='image-studio-kream'||!((sender.origin===ORIGIN&&sender.pathname==='/editor'&&port.sender.frameId===0)||(sender.origin==='https://product-finder.example.chatgpt.site'&&['/studio/editor','/studio/editor.html'].includes(sender.pathname)))||!Number.isInteger(port.sender.tab?.id))return port.disconnect();
 const editorTabId=port.sender.tab.id;let running=false,tabId=null,cancelled=false;
 const send=(type,payload)=>{try{port.postMessage({type,...payload});}catch{}};
 const cancel=()=>{cancelled=true;if(tabId!==null)chrome.tabs.sendMessage(tabId,{channel:'image-studio-kream',action:'cancel'}).catch(()=>{});};
 port.onDisconnect.addListener(cancel);
 port.onMessage.addListener(m=>{
  if(m.action==='cancel'){cancel();return;}if(m.action!=='collect'||running)return;
  running=true;
  (async()=>{
   const source=sourceURL(m.url);let token=typeof m.session==='string'&&/^[a-f0-9-]{36}$/.test(m.session)?m.session:null;
   let saved=token?(await chrome.storage.session.get(token))[token]:null;
   if(saved?.editorTabId===editorTabId&&saved.url===source.url){try{const tab=await chrome.tabs.get(saved.tabId);const u=new URL(tab.url);if(u.origin==='https://kream.co.kr'&&u.pathname===`/social/products/${source.id}/details`&&u.searchParams.get('sort')===new URL(source.url).searchParams.get('sort'))tabId=tab.id;}catch{}}
   let collectionWindow=null;
   if(tabId!==null){
    const tab=await chrome.tabs.get(tabId);
    try{const existing=await chrome.windows.get(tab.windowId);if(existing.type==='popup'&&saved.windowId===existing.id)collectionWindow=existing;}catch{}
    // Move only this session's validated collector tab, never the editor or an unrelated tab.
    if(!collectionWindow)collectionWindow=await chrome.windows.create({tabId,type:'popup',focused:false,width:1000,height:800});
   }else{
    token=crypto.randomUUID();collectionWindow=await chrome.windows.create({url:source.url,type:'popup',focused:false,width:1000,height:800});
    const tab=collectionWindow?.tabs?.[0]??(Number.isInteger(collectionWindow?.id)?(await chrome.tabs.query({windowId:collectionWindow.id}))[0]:null);
    if(!Number.isInteger(tab?.id))throw Error('KREAM 수집창을 열지 못했어요. 확장을 새로고침한 뒤 다시 시도해 주세요.');
    tabId=tab.id;
   }
   if(!Number.isInteger(collectionWindow?.id))throw Error('KREAM 수집창을 확인하지 못했어요. 다시 시도해 주세요.');
   if(collectionWindow.state==='minimized')await chrome.windows.update(collectionWindow.id,{state:'normal'});
   await chrome.tabs.update(tabId,{active:true});
   await chrome.storage.session.set({[token]:{editorTabId,tabId,windowId:collectionWindow.id,url:source.url}});
   active.set(tabId,{port,productId:source.id});send('session',{session:token});
   let ready=false;for(let i=0;i<60&&!cancelled;i++){try{const r=await chrome.tabs.sendMessage(tabId,{channel:'image-studio-kream',action:'ping'});if(r?.ready&&r.productId===source.id){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}
   if(cancelled)throw Error('수집을 취소했습니다.');if(!ready)throw Error('KREAM 수집창을 읽지 못했어요. 로그인·확인 화면 또는 주소를 확인해 주세요.');
   const result=await chrome.tabs.sendMessage(tabId,{channel:'image-studio-kream',action:'collect',productId:source.id,all:m.all===true,minimumPosts:m.minimumPosts});
   if(result?.error)throw Error(result.error);if(result?.productId!==source.id)throw Error('상품이 일치하지 않습니다.');
   send('result',{data:{...result,session:token}});
   // Keep the user in their current window/tab when collection finishes.
  })().catch(e=>send('error',{error:e.message||'KREAM 연결에 실패했어요.'})).finally(()=>{if(tabId!==null)active.delete(tabId);running=false;});
 });
});
