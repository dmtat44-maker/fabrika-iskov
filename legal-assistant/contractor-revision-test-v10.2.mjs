import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createAdapter,release} from './contractor-adapter-v10.2.mjs';
const a=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('./contractor-fixtures-v10.2.mjs',import.meta.url)),'10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003'],{encoding:'utf8'}));
const x=a[0];let n=0;
for(const decision of ['qualification_stale','qualification_expired','document_revoked','reconciliation_required','period_conflict']){
 const prepare=createAdapter({query:async(sql)=>{
  assert.match(sql,/fi019_v102_review/);
  if(sql.includes('case_decisions'))return {rows:[{status:'qualified',template_hash:x.snapshot.templateHash,input_hash:x.q.inputHash,request_hash:x.q.requestHash,reviewer:'QA-facts',record_ref:x.q.recordRef,facts:x.q,review_epoch:1}]};
  if(sql.includes('snapshots'))return {rows:[{body:x.snapshot}]};
  if(sql.includes('reserve'))return {rows:[{decision}]};
  throw Error('unexpected query');
 }});
 const r=await prepare({input:x.input,fields:x.fields});assert.equal(r.reason,decision);assert.equal(r.release,false);assert.equal(r.sale,false);n++;
}
const prepare=createAdapter({query:async()=>{throw Error('must not query')}});
assert.equal((await prepare({input:{...x.input,reviewEpoch:undefined},fields:x.fields})).reason,'review_epoch_required');n++;
assert.equal(release().release,false);n++;
console.log('PASS CA V10.2 revision adapter '+n+' checks');
