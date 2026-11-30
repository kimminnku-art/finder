import {readFile,mkdir,writeFile,readdir,copyFile,cp} from 'node:fs/promises';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
const assets={},binaryAssets={};
async function collect(dir,prefix=''){for(const ent of await readdir(dir,{withFileTypes:true})){if(ent.name.startsWith('.')||(!prefix&&['server','client'].includes(ent.name)))continue;if(ent.isDirectory())await collect(dir+'/'+ent.name,prefix+'/'+ent.name);else if(!ent.name.startsWith('_')){if(ent.name.endsWith('.zip'))binaryAssets[prefix+'/'+ent.name]=(await readFile(dir+'/'+ent.name)).toString('base64');else if(/\.(html|js|mjs|css|json|svg|txt)$/.test(ent.name))assets[prefix+'/'+ent.name]=await readFile(dir+'/'+ent.name,'utf8');}}}
await collect('dist');await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});await mkdir('dist/client',{recursive:true});await cp('dist/studio','dist/client/studio',{recursive:true});
const csp="default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' https: data: blob:; frame-src 'self'; connect-src 'self' https://cdn.jsdelivr.net https://tessdata.projectnaptha.com https://commons.wikimedia.org https://upload.wikimedia.org https://r.jina.ai; object-src 'none'; base-uri 'self'; frame-ancestors 'self'";
// The embedded Google script runs in an opaque origin, outside the listing editor.
const googleBootstrap=assets['/supplier-google.js'].replace(/\r\n/g,'\n');
assets['/supplier-google.html']=assets['/supplier-google.html'].replace('<script src="/supplier-google.js"></script>',()=>'<script>'+googleBootstrap+'</script>');
const bootstrapHash=createHash('sha256').update(googleBootstrap).digest('base64');
const googleSources='https://*.google.com https://*.gstatic.com https://*.googleapis.com https://*.googlesyndication.com https://*.doubleclick.net https://*.googleadservices.com';
const googleWidgetCsp=[
 "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
 "default-src 'none'",
 // Google evaluates its result templates inside this isolated, opaque-origin document.
 "script-src 'unsafe-eval' 'sha256-"+bootstrapHash+"' "+googleSources,
 "style-src 'unsafe-inline' "+googleSources,
 "connect-src "+googleSources,
 "frame-src "+googleSources,
 "img-src https: data:",
 "font-src https://fonts.gstatic.com data:",
 "frame-ancestors 'self'",
 "base-uri 'none'",
 "form-action 'none'"
].join('; ');
const code=`import {handleApi} from './server/api';const assets=${JSON.stringify(assets)},binaryAssets=${JSON.stringify(binaryAssets)};export default {async fetch(request,env){const u=new URL(request.url);if(u.pathname==='/supplier-google.html')return new Response(assets[u.pathname],{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':${JSON.stringify(googleWidgetCsp)},'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});if(u.pathname.startsWith('/api/'))return handleApi(request,env);if(Object.hasOwn(binaryAssets,u.pathname))return new Response(Uint8Array.from(atob(binaryAssets[u.pathname]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'application/zip','X-Content-Type-Options':'nosniff'}});if(u.pathname.startsWith('/studio/')&&!Object.hasOwn(assets,u.pathname))return env.ASSETS?env.ASSETS.fetch(request):new Response('Asset not found',{status:404});const key=Object.hasOwn(assets,u.pathname)?u.pathname:'/index.html';let body=assets[key];const engine=env?.GOOGLE_SUPPLIER_ENGINE_ID;if(key==='/index.html'&&typeof engine==='string'&&/^[A-Za-z0-9_-]{4,64}(?::[A-Za-z0-9_-]{2,40})?$/.test(engine))body=body.replace('</head>','<meta name="supplier-google-engine" content="'+engine+'"></head>');const type=/\\.m?js$/.test(key)?'application/javascript':key.endsWith('.css')?'text/css':key.endsWith('.svg')?'image/svg+xml':key.endsWith('.json')?'application/json':'text/html; charset=utf-8';return new Response(body,{headers:{'Content-Type':type,'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':${JSON.stringify(csp)}}})}};`;
await build({stdin:{contents:code,resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:'dist/server/index.js',minify:true});await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
await writeFile('dist/server/wrangler.json',JSON.stringify({name:'product-finder',main:'index.js',compatibility_date:'2026-05-15',compatibility_flags:['nodejs_compat'],no_bundle:true,assets:{directory:'../client',binding:'ASSETS'},rules:[{type:'ESModule',globs:['**/*.js','**/*.mjs']}]}));
await writeFile('dist/client/_headers','/studio/*\n  X-Content-Type-Options: nosniff\n  Content-Security-Policy: '+csp+'\n');
