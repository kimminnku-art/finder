import {readFile} from 'node:fs/promises';
const s=await readFile('dist/server/index.js','utf8');if(s.length<1000)throw Error('Empty build');console.log('Worker artifact ready');
