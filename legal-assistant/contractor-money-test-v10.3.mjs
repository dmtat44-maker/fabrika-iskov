import assert from 'node:assert/strict';
import {cases} from './contractor-cloud-v103.mjs';
import {renderServer} from './contractor-calculation-v10.mjs';
import {bodyText,templateHash,createAdapter,release} from './contractor-adapter-v10.3.mjs';
let n=0;
for(const c of cases.filter(x=>x.group!=='interest')){
 const r=await renderServer({input:c.input,fields:c.fields,bodyText,expectedHash:templateHash},c.q);
 assert.equal(r.status,'draft');
 assert.deepEqual({phase:r.phase,balance:r.balance,penalty:r.penalty??0,interest:r.interest??0,losses:r.losses??0},c.q.reviewedMoney);
 n++;
 for(const decision of ['monetary_reconciliation_required','money_vector_mismatch','reserved']){
  const mock=createAdapter({query:async(sql)=>{
   assert.match(sql,/fi019_v103_review/);
   if(sql.includes('case_decisions'))return {rows:[{status:'qualified',template_hash:templateHash,input_hash:c.q.inputHash,request_hash:c.q.requestHash,reviewer:'QA-facts',record_ref:c.q.recordRef,facts:c.q,review_epoch:1}]};
   if(sql.includes('snapshots'))return {rows:[{body:r}]};
   if(sql.includes('reserve'))return {rows:[{decision}]};
   throw Error('unexpected query');
  }});
  const result=await mock({input:c.input,fields:c.fields});assert.equal(result.release,false);assert.equal(result.sale,false);
  if(decision==='reserved')assert.equal(result.finalReview,'internal_qa_approved');else assert.equal(result.reason,decision);n++;
 }
}
assert.equal(release().release,false);n++;
console.log('PASS CA V10.3 monetary adapter '+n+' checks');
