import {createHash} from 'node:crypto';
import {renderServer,requestDigest} from './contractor-calculation-v09.mjs';
import {templates} from './contractor-templates-v09.mjs';
export const bodyText=JSON.stringify({version:'V09',status:'draft',templates});
export const templateHash=createHash('sha256').update(bodyText).digest('hex');
const block=reason=>({status:'review',reason,release:false,sale:false});
const ref=x=>typeof x==='string'&&x.length>0&&x.length<=128;
export function createAdapter(readOnlyPool){
 return async function prepare(request){
  try{
   if(!request||typeof request!=='object'||Array.isArray(request)||Object.keys(request).sort().join(',')!=='fields,input'||!request.input||!request.fields)return block('request_schema');
   if(typeof readOnlyPool?.query!=='function')return block('server_qualification_required');
   const {input,fields}=structuredClone(request);
   const inputHash=requestDigest(input), requestHash=requestDigest({input,fields});
   const q=await readOnlyPool.query('SELECT * FROM fi019_v09_review.case_decisions WHERE template_hash=$1 AND input_hash=$2 AND request_hash=$3',[templateHash,inputHash,requestHash]);
   const row=q.rows.length===1?q.rows[0]:null;
   if(!row||row.status!=='qualified'||row.template_hash!==templateHash||row.input_hash!==inputHash||row.request_hash!==requestHash||!ref(row.reviewer)||!ref(row.record_ref)||!row.facts||typeof row.facts!=='object'||Array.isArray(row.facts))return block('server_qualification_required');
   const rendered=await renderServer({input,fields,bodyText,expectedHash:templateHash},{...row.facts,inputHash,requestHash,reviewerRef:row.reviewer,recordRef:row.record_ref});
   if(rendered.status!=='draft')return rendered;
   const d=await readOnlyPool.query('SELECT * FROM fi019_v09_review.document_decisions WHERE template_hash=$1 AND input_hash=$2 AND request_hash=$3 AND document_hash=$4',[templateHash,inputHash,requestHash,rendered.documentHash]);
   if(d.rows.length>1)return block('document_decision_ambiguous');
   const final=d.rows[0];
   const accepted=final?.status==='approved_for_internal_qa'&&final.template_hash===templateHash&&final.input_hash===inputHash&&final.request_hash===requestHash&&final.document_hash===rendered.documentHash&&ref(final.reviewer)&&ref(final.record_ref)&&final.reviewer!==row.reviewer;
   return {...rendered,documentReviewRequired:!accepted,finalReview:accepted?'internal_qa_approved':'pending',release:false,sale:false,internalOnly:true};
  }catch{return block('database_or_render_unavailable')}
 };
}
export function release(){return block('V09_not_approved')}
