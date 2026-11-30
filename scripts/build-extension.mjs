import {build} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {zipSync} from 'fflate';

const root=fileURLToPath(new URL('../',import.meta.url));
export const ZIP_PATHS=[
 'public/downloads/product-finder-extension.zip',
 'public/downloads/product-finder-buyma-extension.zip',
 'public/studio/kream-connector.zip',
];

export async function createUnifiedFiles(){
 const entries={
  'buyma-background.js':'extensions/buyma-importer/src/background.ts',
  'buyma-content.js':'extensions/buyma-importer/src/content.ts',
  'buyma-bridge.js':'extensions/buyma-importer/src/bridge.ts',
  'kream-background.js':'extensions/kream-studio/background.js',
  'kream-recheck.js':'extensions/unified/kream-recheck.ts',
  'unified-popup.js':'extensions/unified/popup.ts',
 };
 const compiled=await Promise.all(Object.entries(entries).map(async([name,entry])=>{
  const result=await build({absWorkingDir:root,entryPoints:[entry],bundle:true,format:'iife',platform:'browser',target:'chrome109',write:false,minify:false});
  return [name,result.outputFiles[0].contents];
 }));
 const copied={
  'manifest.json':'extensions/unified/manifest.json',
  'background.js':'extensions/unified/background.js',
  'popup.html':'extensions/unified/popup.html',
  'unified-popup.css':'extensions/buyma-importer/popup.css',
  'README.txt':'extensions/unified/README.txt',
  '설치방법.txt':'extensions/unified/README.txt',
  'kream-collector-core.js':'extensions/kream-studio/collector-core.js',
  'kream-collector.js':'extensions/kream-studio/collector.js',
  'kream-editor-bridge.js':'extensions/kream-studio/editor-bridge.js',
 };
 return Object.fromEntries([...compiled,...await Promise.all(Object.entries(copied).map(async([name,path])=>[name,new Uint8Array(await readFile(resolve(root,path)))]))]);
}

export async function buildUnifiedExtension({destinationRoot=root}={}){
 const files=await createUnifiedFiles();
 const bytes=zipSync(files,{level:9,mtime:new Date('2026-01-01T00:00:00Z')});
 const out=resolve(destinationRoot,'../product-finder-extension');
 await mkdir(out,{recursive:true});
 for(const [name,data]of Object.entries(files))await writeFile(resolve(out,name),data);
 // Every public download, including legacy links, must contain the same package.
 for(const path of [...ZIP_PATHS,'../product-finder-extension.zip','../product-finder-buyma-extension.zip']){
  const destination=resolve(destinationRoot,path);await mkdir(dirname(destination),{recursive:true});await writeFile(destination,bytes);
 }
 console.log(`Unified extension ${JSON.parse(new TextDecoder().decode(files['manifest.json'])).version}: ${out} (${bytes.length} bytes)`);
 return {out,bytes,files};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await buildUnifiedExtension();
