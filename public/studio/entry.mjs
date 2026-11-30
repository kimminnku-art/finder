export async function launchEditor({embedded,redirect,load}){
 if(!embedded){redirect('/#image-studio');return;}
 await load();
}

if(typeof window!=='undefined')await launchEditor({
 embedded:window.top!==window,
 redirect:url=>location.replace(url),
 load:async()=>{
  document.documentElement.classList.add('pf-embedded');
  document.title='이미지 편집 · Product Finder';
  await import('./app.mjs');
 },
});
