import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import {createNeonQaStore} from './mvp-client-neon-store.mjs';
import {createClient,testTerms} from './mvp-client-v01.mjs';
import {renderDocx} from './mvp-client-docx.mjs';
import {requestDigest} from './contractor-calculation-v10.mjs';
const [fixturePath,relayDir,scope,output]=process.argv.slice(2);
await mkdir(relayDir,{recursive:true});let sequence=0;
const relay={async query(sql,args){
 const id=++sequence;await writeFile(join(relayDir,`${id}.request.json`),JSON.stringify({id,sql,args}));
 for(let tick=0;tick<1200;tick++){
  try{const response=JSON.parse(await readFile(join(relayDir,`${id}.response.json`),'utf8'));assert.equal(response.id,id);if(response.error)throw Error(response.error);return response.result;}
  catch(error){if(error.code!=='ENOENT')throw error;await delay(200);}
 }
 throw Error('relay_timeout');
}};
const f=JSON.parse((await readFile(fixturePath,'utf8')).replace(/^\uFEFF/,'')).fixture;
const a={A01:'Предпринимательских',A02:'Организация',A03:'2026-12-01',A04:'Письменный договор',A05:'QA V104 synthetic',A06:'100000',A07:'50000',A08:'2026-12-01',A09:'Да',A10:'2026-12-17',A11:'Нет',A12:'Нет',A13:'Отказываюсь от договора',A14:'Нет',A15:'Нет',A16:'Нет',A17:'Нет',A18:'Нет',A19:'Нет'};
const confirmed=requestDigest({answers:a,groups:{}});
const review={answersHash:confirmed,verified:true,reviewEpoch:1,contractId:f.input.contractId,asOf:f.input.asOf,fields:f.fields,facts:f.input.facts,journal:f.input.journal};
// The previously accepted legal snapshot is simulated; the client store is actual Neon QA.
const pool={async query(sql){if(sql.includes('case_decisions'))return {rows:[{status:'qualified',template_hash:f.templateHash,input_hash:f.q.inputHash,request_hash:f.q.requestHash,reviewer:'fi019_v101_facts_login',record_ref:f.q.recordRef,facts:f.q,review_epoch:1}]};if(sql.includes('snapshots'))return {rows:[{body:f.draft}]};if(sql.includes('reserve_checked'))return {rows:[{decision:'reserved'}]};if(sql.includes('checked_money'))return {rows:[{principal:5000000,interest:0,penalty:0,losses:0}]};throw Error('unexpected SQL');}};
const client=()=>createClient({store:createNeonQaStore(relay,scope),pool,renderDocx,transport:{async sendTestDocument(owner){return {message_id:1,chat:{id:owner}};}},allowedOwners:new Set(['101','102']),reviewLookup:async()=>review});
const first=client();const id=await first.createOrder('101',a,{},confirmed,'neon-targeted-1');
const second=client();assert.equal((await second.get('101',id)).status,'checkout_ready');
const payment={provider:'qa_simulator',amount:testTerms.amount,currency:testTerms.currency,owner:'101',orderId:id,id:'neon-payment-1',status:'confirmed'};
assert.equal(await second.payment('101',id,payment),'paid');
await second.generate('101',id);
const third=client();const after=await third.get('101',id);assert.equal(after.status,'document_ready');assert.equal(after.release,false);assert.equal(after.sale,false);
assert.equal(await third.payment('101',id,payment),'paid');
await assert.rejects(third.get('102',id),/access_denied/);
const store=createNeonQaStore(relay,scope);
const bytes=await store.transact(state=>Buffer.from(state.orders[id].docx,'base64').toString('base64'));
const doc=Buffer.from(bytes,'base64');assert.equal(createHash('sha256').update(doc).digest('hex'),after.docxHash);await writeFile(output,doc);
const test=await Promise.all([store.transact(state=>{state.tickets['race-a']={orderId:id,category:'test'};return 'a';}),createNeonQaStore(relay,scope).transact(state=>{state.tickets['race-b']={orderId:id,category:'test'};return 'b';})]);
assert.deepEqual(test,['a','b']);assert.equal(await store.transact(state=>Object.keys(state.tickets).length),2);
await writeFile(join(relayDir,'DONE.json'),JSON.stringify({result:'NEON_CLIENT_PERSISTENCE_PASS',scope,id,documentHash:f.draft.documentHash,docxHash:after.docxHash,status:after.status,release:after.release,sale:after.sale,queryCount:sequence,notes:'actual Neon for storage; legal snapshot and transport simulated'}));

