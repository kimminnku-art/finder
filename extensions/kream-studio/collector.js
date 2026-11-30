(() => {
 const core=globalThis.ImageStudioKreamCore;
 const productId=location.pathname.match(/^\/social\/products\/(\d+)\/details\/?$/)?.[1];
 if(!productId)return;
 const state=core.createState(productId,core.totalFromHTML(document.getElementById('__NUXT_DATA__')?.textContent,productId));
 let running=false,cancelled=false;
 chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||msg?.channel!=='image-studio-kream')return;
  if(msg.action==='ping'){respond({ready:true,productId});return;}
  if(msg.action==='cancel'){cancelled=true;respond({ok:true});return;}
  if(msg.action!=='collect'||msg.productId!==productId)return;
  if(running){respond({error:'이 탭에서 이미 사진을 수집하고 있어요.'});return;}
  running=true;cancelled=false;
  const minPosts=Math.min(2000,Math.max(20,Number(msg.minimumPosts)||20));
  (async()=>{
   const started=Date.now();let changed=started,lastCount=-1,scrollAt=0;
   while(Date.now()-started<8*60*1000){
    if(!location.pathname.startsWith(`/social/products/${productId}/details`))throw Error('KREAM 수집창의 주소가 바뀌었어요. 다시 불러와 주세요.');
    core.merge(state,core.readDOM(document));const snapshot=core.result(state);
    const count=state.posts.size+state.photos.size;if(count!==lastCount){changed=Date.now();lastCount=count;}
    chrome.runtime.sendMessage({channel:'image-studio-kream',action:'progress',productId,loadedPosts:snapshot.loadedPosts,totalPosts:snapshot.totalPosts,photos:state.photos.size}).catch(()=>{});
    if(cancelled)return core.result(state,'수집을 취소했어요. 다시 누르면 이어서 불러옵니다.');
    if(snapshot.complete||state.limited||(!msg.all&&state.posts.size>=minPosts))return snapshot;
    // A hidden/occluded window may pause lazy loading; do not mistake it for the end.
    if(document.visibilityState==='hidden')changed=Date.now();
    if(Date.now()-changed>18000)return core.result(state,state.posts.size?'새 게시물이 아직 나타나지 않았어요. KREAM 수집창을 확인하고 다시 불러올 수 있습니다.':'KREAM 수집창에서 페이지가 열렸는지 확인해 주세요. 로그인 또는 확인 화면이 있으면 직접 진행한 뒤 다시 눌러 주세요.');
    if(Date.now()-scrollAt>2000){window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});scrollAt=Date.now();}
    await new Promise(resolve=>setTimeout(resolve,700));
   }
   return core.result(state,'8분 동안 수집한 결과입니다. 다시 누르면 이어서 불러옵니다.');
  })().then(respond,error=>respond({error:error.message})).finally(()=>{running=false;});return true;
 });
})();
