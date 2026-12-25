import {createAdapter as previous} from './contractor-adapter-v10.3.mjs';
const block=reason=>({status:'review',reason,release:false,sale:false});
export function createAdapter(pool){
 return async request=>{
  let gateDecision;
  const prepare=previous({query:async(sql,args)=>{
   if(!sql.includes('fi019_v103_review.reserve('))return pool.query(sql,args);
   const result=await pool.query(sql.replace('fi019_v103_review.reserve(', 'fi019_v104_review.reserve_checked('),args);
   gateDecision=result.rows[0]?.decision;
   return result;
  }});
  try{
   const draft=await prepare(request);
   if(draft.status!=='draft')return block(gateDecision==='v104_money_review_required'?gateDecision:draft.reason||'prior_review_required');
   if(draft.finalReview!=='internal_qa_approved')return block('prior_final_review_required');
   const q=await pool.query('SELECT * FROM fi019_v104_review.checked_money($1)',[draft.documentHash]);
   const row=q.rows.length===1?q.rows[0]:null;
   if(!row||!['principal','interest','penalty','losses'].every(k=>String(row[k])===String(draft[k==='principal'?'balance':k]??0)))return block('v104_money_review_required');
   return {...draft,internalOnly:true,release:false,sale:false,finalReview:'internal_qa_v104_linked'};
  }catch{return block('v104_unavailable')}
 };
}
export function release(){return block('V10_not_approved')}
