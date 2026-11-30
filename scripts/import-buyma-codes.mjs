// Read-only conversion of the official ZIP downloaded by the site owner.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {unzipSync} from 'fflate';
function csv(text){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
  else if(!quoted&&(c===','||c==='\n'||c==='\r')){row.push(cell);cell='';if(c!==','){rows.push(row);row=[];if(c==='\r'&&text[i+1]==='\n')i++;}}
  else cell+=c;
 }
 if(quoted)throw new Error('Unclosed CSV quote');
 if(cell||row.length){row.push(cell);rows.push(row);}
 return rows.filter(r=>r.some(Boolean));
}
const input=readFileSync(process.argv[2]),files=unzipSync(input);
function read(name){let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(files[name]);}catch{text=new TextDecoder('shift_jis',{fatal:true}).decode(files[name]);}return csv(text.replace(/^\uFEFF/,''));}
const [themeHeader,...themeRows]=read('themes.csv');
if(themeHeader.join('|')!=='テーマID|テーマ名'||themeRows.some(row=>row.length!==2||!/^\d+$/.test(row[0])||!row[1])||new Set(themeRows.map(row=>row[0])).size!==themeRows.length)throw new Error('Unexpected theme headers or rows');
const themes=themeRows.map(([id,name])=>({id,name}));
mkdirSync('src/data',{recursive:true});
writeFileSync('src/data/buyma-themes.json',JSON.stringify({source:'BUYMA ID表 / buyma_id_list.zip / themes.csv',sourceUrl:'https://www.buyma.com/my/sell/bulk/',importedAt:'2026-11-08',extractedAt:'2026-11-20',sha256:createHash('sha256').update(input).digest('hex'),themes},null,2)+'\n');
if(process.argv.includes('--themes-only')){console.log(JSON.stringify({themes:themes.length}));process.exit(0);}
const [brandHeader,...brandRows]=read('brands.csv'),[areaHeader,...areaRows]=read('areas.csv'),[colorHeader,...colorRows]=read('colors.csv');
if(brandHeader.join('|')!=='ブランドID|ブランド名|制限'||areaHeader.length!==5||colorHeader.join('|')!=='色の系統ID|色の系統名')throw new Error('Unexpected official headers');
const brands=brandRows.map(([id,name,restriction])=>[id,name,!!restriction]);
const areas=areaRows.map(([area,city,group,country,name])=>({area,city,group,country,name}));
const colors=colorRows.map(([id,name])=>({id,name}));
const [categoryHeader,...categoryRows]=read('categories.csv'),[sizeHeader,...sizeRows]=read('sizes.csv');
if(categoryHeader[0]!=='カテゴリID'||sizeHeader[0]!=='サイズの種類ID')throw new Error('Unexpected category or size headers');
const categories=categoryRows.map(([id,path,name,restriction])=>({id,path,name,restricted:!!restriction}));
const sizes={};for(const [id,name,category] of sizeRows)(sizes[category]??=[]).push({id,name});
mkdirSync('src/data',{recursive:true});
writeFileSync('src/data/buyma-brands.json',JSON.stringify(brands)+'\n');
writeFileSync('src/data/buyma-codes.json',JSON.stringify({source:'BUYMA ID表 / buyma_id_list.zip',sourceUrl:'https://www.buyma.com/my/sell/bulk/',importedAt:'2026-11-08',sha256:createHash('sha256').update(input).digest('hex'),brandCount:brands.length,areas,colors},null,2)+'\n');
writeFileSync('src/data/buyma-categories.json',JSON.stringify({categories,sizes})+'\n');
console.log(JSON.stringify({brands:brands.length,areas:areas.length,colors:colors.length}));
