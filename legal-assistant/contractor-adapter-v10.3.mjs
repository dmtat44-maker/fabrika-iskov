import {createHash} from 'node:crypto';
import {renderServer,requestDigest,documentIdentity} from './contractor-calculation-v10.mjs';
import {templates} from './contractor-templates-v10.mjs';
export const bodyText=JSON.stringify({version:'V10',status:'draft',templates});
export const templateHash=createHash('sha256').update(bodyText).digest('hex');
const block=reason=>({status:'review',reason,release:false,sale:false});
const ref=x=>typeof x==='string'&&x.length>0&&x.length<=128;
export function createAdapter(pool){
 return async function prepare(request){
  try{
   if(!request||typeof request!=='object'||Array.isArray(request)||Object.keys(request).sort().join(',')!=='fields,input'||!request.input||!request.fields)return block('request_schema');
   if(typeof pool?.query!=='function')return block('server_qualification_required');
   const {input,fields}=structuredClone(request);
   if(!Number.isSafeInteger(input.reviewEpoch)||input.reviewEpoch<1)return block('review_epoch_required');
   const inputHash=requestDigest(input), requestHash=requestDigest({input,fields});
   const args=[templateHash,inputHash,requestHash];
   const q=await pool.query('SELECT * FROM fi019_v103_review.case_decisions WHERE template_hash=$1 AND input_hash=$2 AND request_hash=$3',args);
   const row=q.rows.length===1?q.rows[0]:null;
   if(!row||row.status!=='qualified'||row.template_hash!==templateHash||row.input_hash!==inputHash||row.request_hash!==requestHash||!ref(row.reviewer)||!ref(row.record_ref)||!row.facts||typeof row.facts!=='object'||Array.isArray(row.facts))return block('server_qualification_required');
   if(String(row.review_epoch)!==String(input.reviewEpoch))return block('qualification_stale');
   const get=await pool.query('SELECT body FROM fi019_v103_review.snapshots WHERE template_hash=$1 AND input_hash=$2 AND request_hash=$3',args);
   if(get.rows.length>1)return block('snapshot_ambiguous');
   let draft=get.rows[0]?.body;
   if(!draft){
    const rendered=await renderServer({input,fields,bodyText,expectedHash:templateHash},{...row.facts,inputHash,requestHash,reviewerRef:row.reviewer,recordRef:row.record_ref});
    if(rendered.status!=='draft')return rendered;
    const s=await pool.query('SELECT fi019_v103_review.stage_snapshot($1,$2,$3,$4,$5::jsonb) AS body',[...args,rendered.documentHash,JSON.stringify(rendered)]);
    draft=s.rows[0]?.body;
    if(draft?.documentHash!==rendered.documentHash)return block('snapshot_conflict');
   }
   if(draft?.status!=='draft'||draft.requestHash!==requestHash||draft.templateHash!==templateHash||draft.qualificationRef!==row.record_ref||draft.documentHash!==documentIdentity(draft,requestHash))return block('snapshot_integrity');
   const a=await pool.query('SELECT fi019_v103_review.reserve($1,$2,$3,$4) AS decision',[...args,draft.documentHash]);
   const decision=a.rows[0]?.decision;
   if(decision==='pending')return {...draft,documentReviewRequired:true,finalReview:'pending',release:false,sale:false,internalOnly:true};
   if(decision!=='reserved')return block(['cap_conflict','period_conflict','scope_conflict','loss_conflict','qualification_changed','qualification_stale','qualification_expired','document_revoked','reconciliation_required','monetary_reconciliation_required','money_vector_mismatch','document_rejected'].includes(decision)?decision:'reservation_unavailable');
   return {...draft,documentReviewRequired:false,finalReview:'internal_qa_approved',release:false,sale:false,internalOnly:true};
  }catch{return block('database_or_render_unavailable')}
 };
}
export function release(){return block('V10_not_approved')}

