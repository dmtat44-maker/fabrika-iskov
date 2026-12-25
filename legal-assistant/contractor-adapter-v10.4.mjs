import {createAdapter as previous} from './contractor-adapter-v10.3.mjs';
const block=reason=>({status:'review',reason,release:false,sale:false});
export function createAdapter(pool){
 const prepare=previous(pool);
 return async request=>{
  try{
   const draft=await prepare(request);
   if(draft.status!=='draft')return block(draft.reason||'prior_review_required');
   if(draft.finalReview!=='internal_qa_approved')return block('prior_final_review_required');
   const q=await pool.query('SELECT c.principal,m.interest,m.penalty,m.losses FROM fi019_v104_review.chain c JOIN fi019_v104_review.money_links m USING(document_hash) WHERE c.document_hash=$1',[draft.documentHash]);
   const row=q.rows.length===1?q.rows[0]:null;
   if(!row||!['principal','interest','penalty','losses'].every(k=>String(row[k])===String(draft[k==='principal'?'balance':k]??0)))return block('v104_money_review_required');
   return {...draft,internalOnly:true,release:false,sale:false,finalReview:'internal_qa_v104_linked'};
  }catch{return block('v104_unavailable')}
 };
}
export function release(){return block('V10_not_approved')}
