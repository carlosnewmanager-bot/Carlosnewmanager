import { readFile,mkdir,writeFile,readdir,copyFile } from 'node:fs/promises';
import { extname,join } from 'node:path';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'};
const assets={};
for(const file of await readdir('web',{recursive:true,withFileTypes:true})){
 if(!file.isFile())continue;
 const path=join(file.parentPath,file.name);
 assets['/'+path.slice(4)]={type:types[extname(file.name)]||'application/octet-stream',data:(await readFile(path)).toString('base64')};
}
const modules=await Promise.all(['web/rules.js','web/batch.js','worker/destination.mjs','worker/instagram.mjs','worker/notion.mjs','worker/search.mjs','worker/index.mjs'].map(path=>readFile(path,'utf8')));
const source=modules.map(text=>text.replace(/^import .*;\n/gm,'').replace(/^export (?=(?:async )?function|class|const)/gm,'')).join('\n');
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
await writeFile('dist/server/index.js','const ASSETS='+JSON.stringify(assets)+';\n'+source);
console.log('Built Carlos ReelNote Worker.');
