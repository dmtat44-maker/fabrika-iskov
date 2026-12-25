import assert from 'node:assert/strict';
import {cases} from './contractor-cloud-v103.mjs';
import {renderServer} from './contractor-calculation-v10.mjs';
import {bodyText,templateHash} from './contractor-adapter-v10.3.mjs';
import {createAdapter,release} from './contractor-adapter-v10.4.mjs';
let n=0;
for(const c of cases.filter(x=>x.group!=='interest')){
 const draft=await renderServer({input:c.input,fields:c.fields,bodyText,expectedHash:templateHash},c.q);
 assert.equal(draft.status,'draft');
 const vector={principal:draft.balance,interest:draft.interest??0,penalty:draft.penalty??0,losses:draft.losses??0};
 for(const scenario of ['linked','missing','mismatch','ambiguous','settled','pending','gate_denied','error']){
  const adapter=createAdapter({query:async(sql,args)=>{
   if(sql.includes('case_decisions'))return {rows:[{status:'qualified',template_hash:templateHash,input_hash:c.q.inputHash,request_hash:c.q.requestHash,reviewer:'QA-facts',record_ref:c.q.recordRef,facts:c.q,review_epoch:1}]};
   if(sql.includes('snapshots'))return {rows:[{body:draft}]};
   if(sql.includes('reserve'))return {rows:[{decision:scenario==='pending'?'pending':scenario==='gate_denied'?'v104_money_review_required':'reserved'}]};
   assert.equal(sql,'SELECT * FROM fi019_v104_review.checked_money($1)');assert.equal(args[0],draft.documentHash);
   if(scenario==='error')throw Error('offline');
   return {rows:['missing','settled'].includes(scenario)?[]:scenario==='ambiguous'?[vector,vector]:[scenario==='mismatch'?{...vector,principal:vector.principal+1}:vector]};
  }});
  const result=await adapter({input:c.input,fields:c.fields});
  assert.equal(result.release,false);assert.equal(result.sale,false);
  if(scenario==='linked'){assert.equal(result.finalReview,'internal_qa_v104_linked');assert.equal(result.internalOnly,true);}
  else {assert.equal(result.status,'review');assert.equal(result.reason,scenario==='pending'?'prior_final_review_required':scenario==='error'?'v104_unavailable':'v104_money_review_required');}
  n++;
 }
}
assert.equal(release().release,false);assert.equal(release().sale,false);
console.log('PASS CA V10.4 adapter '+(n+1)+' cases (mock DB)');
