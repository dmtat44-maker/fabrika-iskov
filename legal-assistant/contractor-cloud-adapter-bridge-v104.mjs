// QA adapter executes genuine SQL through an explicitly scoped external relay.
// This file-only bridge never receives credentials and starts no listener.
import fs from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createAdapter} from './contractor-adapter-v10.4.mjs';
import assert from 'node:assert/strict';
const {cases}=JSON.parse(await fs.readFile(process.argv[2],'utf8'));
const dir=path.resolve(process.argv[3]);await fs.mkdir(dir);
let id=0;
const pool={async query(sql,args=[]){
 const queryId=++id,request=path.join(dir,queryId+'.request.json'),response=path.join(dir,queryId+'.response.json');
 await fs.writeFile(request,JSON.stringify({id:queryId,sql,args}),'utf8');
 for(let tick=0;tick<600;tick++){
  try{const message=JSON.parse(await fs.readFile(response,'utf8'));assert.equal(message.id,queryId);if(message.error)throw Error('QA_SQL_ERROR');return message.result;}
  catch(e){if(e.code!=='ENOENT')throw e;await delay(200);}
 }
 throw Error('QA_RELAY_TIMEOUT');
}};
const adapter=createAdapter(pool);
const results=await Promise.all(cases.map(async c=>{const d=await adapter({input:c.input,fields:c.fields});assert.equal(d.release,false);assert.equal(d.sale,false);return {group:c.group,tag:c.tag,status:d.status,reason:d.reason??null,finalReview:d.finalReview??null,documentHash:d.documentHash??null,balance:d.balance??null,interest:d.interest??null,penalty:d.penalty??null,losses:d.losses??null};}));
await fs.writeFile(path.join(dir,'RESULT.json'),JSON.stringify(results,null,2)+'\n');
console.log('QA_ADAPTER_RELAY_COMPLETE '+results.length);
