(() => {
 const channel='image-studio-kream-v1',origin=location.origin;
 if(!((origin==='https://image-studio.example.chatgpt.site'&&location.pathname==='/editor')||(origin==='https://product-finder.example.chatgpt.site'&&['/studio/editor','/studio/editor.html'].includes(location.pathname))))return;
 const ports=new Map();
 const send=(id,type,payload)=>window.postMessage({channel,from:'extension',id,type,...payload},origin);
 window.addEventListener('message',event=>{
  const m=event.data;if(event.source!==window||event.origin!==origin||m?.channel!==channel||m.from!=='editor'||typeof m.id!=='string'||m.id.length>80)return;
  if(m.action==='hello'){send(m.id,'result',{data:{version:chrome.runtime.getManifest().version}});return;}
  if(m.action==='cancel'){ports.get(m.id)?.postMessage({action:'cancel'});return;}
  if(m.action!=='collect'||ports.has(m.id))return;
  if(ports.size){send(m.id,'error',{error:'다른 수집이 진행 중입니다. 잠시 후 다시 눌러 주세요.'});return;}
  let port;try{port=chrome.runtime.connect({name:'image-studio-kream'});}catch{send(m.id,'error',{error:'연결 확장을 새로고침한 뒤 에디터도 새로고침해 주세요.'});return;}
  ports.set(m.id,port);let finished=false;
  port.onMessage.addListener(res=>{send(m.id,res.type,res);if(res.type==='result'||res.type==='error'){finished=true;ports.delete(m.id);port.disconnect();}});
  port.onDisconnect.addListener(()=>{ports.delete(m.id);if(!finished)send(m.id,'error',{error:'Chrome 연결이 끊겼어요. 사진 선택은 유지됩니다. 다시 불러와 주세요.'});});
  port.postMessage({action:'collect',url:m.url,session:m.session,all:m.all===true,minimumPosts:m.minimumPosts});
 });
})();
