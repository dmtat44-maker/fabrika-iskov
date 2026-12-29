import {createHmac} from 'node:crypto';
import {requestDigest} from './contractor-calculation-v10.mjs';
import {templateHash} from './contractor-adapter-v10.3.mjs';
export const qaAnswers=Object.freeze({A01:'Предпринимательских',A02:'Организация',A03:'2026-12-01',A04:'Письменный договор',A05:'QA V104 synthetic',A06:'100000',A07:'50000',A08:'2026-12-01',A09:'Да',A10:'2026-12-17',A11:'Нет',A12:'Нет',A13:'Отказываюсь от договора',A14:'Нет',A15:'Нет',A16:'Нет',A17:'Нет',A18:'Нет',A19:'Нет'});
export const ownerBinding=(token,owner)=>createHmac('sha256',token).update('FI019-MVP-CLIENT-QA:'+String(owner)).digest('hex');
// Reads only the independently recorded facts-role qualification. No client answer creates trusted facts.
export function createQaReviewLookup({pool,scope,token}){
 if(!/^qa-v01-integration-final-[a-z0-9-]{1,30}$/.test(scope)||!token)throw Error('QA_REVIEW_CONFIGURATION');
 return async (owner,answersHash)=>{
  if(answersHash!==requestDigest({answers:qaAnswers,groups:{}}))return null;
  const result=await pool.query("SELECT input_hash,request_hash,review_epoch,facts FROM fi019_v103_review.case_decisions WHERE template_hash=$1 AND status='qualified' AND expires_at>clock_timestamp() AND facts#>>'{qaClientReview,scope}'=$2 AND facts#>>'{qaClientReview,ownerBinding}'=$3 AND facts#>>'{qaClientReview,answersHash}'=$4",[templateHash,scope,ownerBinding(token,owner),answersHash]);
  if(result.rows.length!==1)return null;const row=result.rows[0],review=row.facts?.qaClientReview,input=review?.input,fields=review?.fields;
  if(!input||!fields||requestDigest(input)!==row.input_hash||requestDigest({input,fields})!==row.request_hash||String(input.reviewEpoch)!==String(row.review_epoch))return null;
  return {answersHash,verified:true,reviewEpoch:input.reviewEpoch,contractId:input.contractId,asOf:input.asOf,fields,facts:input.facts,journal:input.journal};
 };
}
// Called solely by the protected QA setup runner after verifying the rollback gate.
export async function prepareQaCase({factsPool,appPool,finalPool,fixture,scope,owner,token,runId}){
 const roleChecks=[[factsPool,'fi019_v101_facts_login'],[appPool,'fi019_v101_app_login'],[finalPool,'fi019_v101_final_login']];
 for(const [pool,role] of roleChecks){const r=await pool.query('SELECT current_user::text AS role,session_user::text AS login');if(r.rows.length!==1||r.rows[0].role!==role||r.rows[0].login!==role)throw Error('QA_SETUP_ROLE_MISMATCH');}
 if(!/^\d{1,20}$/.test(String(runId))||scope!=='qa-v01-integration-final-'+runId)throw Error('QA_SETUP_SCOPE_INVALID');
 const {createHash}=await import('node:crypto');const {renderServer}=await import('./contractor-calculation-v10.mjs');const {bodyText}=await import('./contractor-adapter-v10.3.mjs');
 const contractId='QA-V104-DEC025-INTEGRATION-'+runId,hash=value=>createHash('sha256').update(value).digest('hex');
 const input=structuredClone(fixture.input),fields=structuredClone(fixture.fields);input.contractId=contractId;input.journal.contractId=contractId;for(const payment of input.journal.payments)payment.contractId=contractId;fields.contract=contractId;fields.recipient=contractId;
 const q={...structuredClone(fixture.q),inputHash:requestDigest(input),requestHash:requestDigest({input,fields}),recordRef:contractId,reviewerRef:'fi019_v101_facts_login',reviewEpoch:1};
 const draft=await renderServer({input,fields,bodyText,expectedHash:templateHash},q);
 if(draft.status!=='draft'||draft.release!==false||draft.sale!==false||draft.balance!==5000000)throw Error('QA_SYNTHETIC_DRAFT_INVALID');
 const reg=await factsPool.query('SELECT fi019_v103_review.register_contract($1) AS legacy,fi019_v104_review.register_contract($1,$2) AS canonical',[hash(contractId),draft.advance]);
 if(reg.rows.length!==1||!reg.rows[0].legacy||!reg.rows[0].canonical)throw Error('QA_REGISTER_FAILED');
 const {legacy,canonical}=reg.rows[0];q.canonicalContractKey=legacy;q.qaClientReview={scope,ownerBinding:ownerBinding(token,owner),answersHash:requestDigest({answers:qaAnswers,groups:{}}),input,fields};
 const ids=[templateHash,q.inputHash,q.requestHash];
 await factsPool.query("INSERT INTO fi019_v103_review.case_decisions(template_hash,input_hash,request_hash,record_ref,status,facts,contract_key,review_epoch) VALUES ($1,$2,$3,$4,'qualified',$5::jsonb,$6,1)",[...ids,q.recordRef,JSON.stringify(q),legacy]);
 const snap=await appPool.query('SELECT fi019_v103_review.stage_snapshot($1,$2,$3,$4,$5::jsonb) AS body',[...ids,draft.documentHash,JSON.stringify(draft)]);if(snap.rows[0]?.body?.documentHash!==draft.documentHash)throw Error('QA_STAGE_FAILED');
 await finalPool.query("INSERT INTO fi019_v103_review.document_decisions(template_hash,input_hash,request_hash,document_hash,record_ref,status) VALUES($1,$2,$3,$4,$5,'approved_for_internal_qa')",[...ids,draft.documentHash,contractId+'-review']);
 await factsPool.query("INSERT INTO fi019_v104_review.proposals(document_hash,contract_id,predecessor,phase,returned_total,principal,evidence) VALUES($1,$2,NULL,'demand',0,$3,$4)",[draft.documentHash,canonical,draft.balance,hash(contractId+'-evidence')]);
 const reconcile=await finalPool.query('SELECT fi019_v104_review.reconcile($1) AS decision',[draft.documentHash]);if(reconcile.rows[0]?.decision!=='internal_qa_recorded')throw Error('QA_RECONCILE_FAILED');
 const link=await finalPool.query('SELECT fi019_v104_review.link_snapshot($1) AS decision',[draft.documentHash]);if(link.rows[0]?.decision!=='internal_qa_linked')throw Error('QA_LINK_FAILED');
 // The actual client path performs the first reserve_checked invocation; setup does not reserve.
 return {scope,contractId,documentHash:draft.documentHash,requestHash:q.requestHash,release:false,sale:false};
}

