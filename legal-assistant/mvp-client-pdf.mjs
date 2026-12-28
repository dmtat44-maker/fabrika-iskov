import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
export function localPdf(executable,font){return async (text,label)=>{
 const dir=await mkdtemp(join(tmpdir(),'fi019-pdf-'));
 try{
  const input=join(dir,'input.json'),pdf=join(dir,'document.pdf');
  await writeFile(input,JSON.stringify({text,label}),'utf8');
  await run(executable,[fileURLToPath(new URL('./mvp-client-pdf.py',import.meta.url)),input,pdf,font],{timeout:30000,windowsHide:true});
  return await readFile(pdf);
 }finally{await rm(dir,{recursive:true,force:true});}
};}

