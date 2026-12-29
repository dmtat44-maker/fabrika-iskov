import {createHash,randomUUID} from 'node:crypto';
import {topicCodes} from './classifier.mjs';
import {requestDigest,documentIdentity} from './contractor-calculation-v10.mjs';
import {createAdapter} from './contractor-adapter-v10.4.mjs';
import {isDocx} from './mvp-client-docx.mjs';
import {questions,screens,conditionalGroups} from './mvp-client-content.mjs';
export {questions,screens,conditionalGroups};
export const product=Object.freeze({code:topicCodes.find(x=>x==='contractor_advance'),version:'V10.4',release:false,sale:false});
export const testTerms=Object.freeze({version:'QA-DEC021-V01',amount:100,currency:'TEST',label:'ТЕСТ. Реальная оплата не производится'});
const hash=value=>createHash('sha256').update(value).digest('hex');
const fail=code=>{throw Error(code);};
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value).toJSON()?.slice(0,10)===value;
export function kopecks(value){
 if(typeof value!=='string'||!/^\d{1,12}([.,]\d{1,2})?$/.test(value))fail('invalid_amount');
 const [whole,fraction='']=value.replace(',','.').split('.');const n=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n<=0)fail('invalid_amount');return n;
}
const option=(id,value)=>questions[id].options.some(x=>x.replace(/\.$/,'')===value);
export function requiredGroups(a,verifiedChangedTerm=false){
 return [a.A08==='Несколько платежей'&&1,a.A16==='Да'&&2,a.A11==='Частично'&&3,a.A14==='Да'&&4,a.A15==='Да'&&5,a.A17==='Да'&&6,verifiedChangedTerm&&7].filter(Boolean);
}
export function assessAnswers(a,groups={},verifiedChangedTerm=false){
 if(Object.keys(questions).some(k=>typeof a[k]!=='string'||!a[k].trim()))return {status:'clarify',reason:'missing_answers'};
 for(const [id,value] of Object.entries(a)){if(!questions[id])return {status:'clarify',reason:'unknown_question'};if(!['A03','A05','A06','A07','A08','A10'].includes(id)&&!option(id,value))return {status:'clarify',reason:'invalid_option'};}
 if(requiredGroups(a,verifiedChangedTerm).some(g=>!groups[g]))return {status:'clarify',reason:'conditional_group_required'};
 if(a.A18==='Да'||a.A11==='Полностью'||a.A12==='Да')return {status:'not_applicable',reason:'court_or_completed'};
 if(a.A17!=='Нет'||verifiedChangedTerm||a.A19!=='Нет'||a.A11!=='Нет'||a.A12!=='Нет'||a.A14!=='Нет'||a.A15!=='Нет'||a.A16!=='Нет'||a.A13!=='Отказываюсь от договора')return {status:'manual_review',reason:'independent_review_required'};
 if(!['Личных','Предпринимательских'].includes(a.A01)||!['Организация','ИП'].includes(a.A02)||a.A04==='Нет'||a.A09!=='Да'||![a.A03,a.A08,a.A10].every(date))return {status:'clarify',reason:'incomplete_evidence'};
 let price,advance;try{price=kopecks(a.A06);advance=kopecks(a.A07);}catch{return {status:'clarify',reason:'invalid_amount'};}
 if(advance>price||a.A08<a.A03||a.A10<a.A03)return {status:'clarify',reason:'contradictory_answers'};
 return {status:'applicability_pending',price,advance,mode:a.A01==='Личных'?'consumer_voluntary':'general_voluntary'};
}
// Independently reviewed server evidence is supplied by the existing QA backend, not Telegram answers.
export function mapToAdapter(answers,groups,review){
 const decision=assessAnswers(answers,groups,review?.changedTerm===true);
 if(decision.status!=='applicability_pending')return decision;
 if(!review||review.answersHash!==requestDigest({answers,groups})||review.verified!==true||!Number.isSafeInteger(review.reviewEpoch)||review.reviewEpoch<1)return {status:'manual_review',reason:'server_review_required'};
 const {contractId,asOf,fields,facts,journal}=review;
 if(!date(asOf)||answers.A08>asOf||!facts||!journal||journal.contractId!==contractId||facts.qualified!==true||journal.verified!==true||facts.mode!==decision.mode||facts.price!==decision.price||journal.payments.length!==1||journal.payments[0].amount!==decision.advance||journal.payments[0].date!==answers.A08||journal.payments[0].kind!=='advance'||journal.payments[0].verified!==true||fields?.contract!==contractId||fields?.date!==asOf)return {status:'manual_review',reason:'review_mismatch'};
 return {status:'applicability_pending',request:{input:{contractId,asOf,reviewEpoch:review.reviewEpoch,phase:'before_delivery',facts:structuredClone(facts),journal:structuredClone(journal),noticeDate:null,demandDate:null,deadline:null,claims:null},fields:structuredClone(fields)}};
}
export function createClient({store,pool,renderDocx,transport,allowedOwners,reviewLookup}){
 const adapter=createAdapter(pool);
 function guard(owner){if(!allowedOwners.has(String(owner)))fail('qa_owner_required');}
 function order(state,owner,id){guard(owner);const o=state.orders[id];if(!o||o.owner!==String(owner))fail('access_denied');return o;}
 function event(o,id,f){if(typeof id!=='string'||!id)fail('event_required');if(Object.hasOwn(o.events,id))return o.events[id];const result=f();o.events[id]=result;return result;}
 const checkDraft=(draft,request)=>draft.status==='draft'&&draft.finalReview==='internal_qa_v104_linked'&&draft.release===false&&draft.sale===false&&draft.internalOnly===true&&draft.requestHash===requestDigest(request)&&draft.documentHash===documentIdentity(draft,draft.requestHash)&&typeof draft.text==='string'&&!/[{}<>]/u.test(draft.text);
 return {
  async qualify(owner,answers,groups){guard(owner);const review=await reviewLookup(owner,requestDigest({answers,groups}));const mapped=mapToAdapter(answers,groups,review);if(!mapped.request)return mapped;const draft=await adapter(mapped.request);if(!checkDraft(draft,mapped.request))return {status:'manual_review',reason:draft.reason??'not_linked'};return {status:'applicable_qa',draft,requestHash:draft.requestHash};},
  async createOrder(owner,answers,groups,confirmation,updateId){
   guard(owner);if(confirmation!==requestDigest({answers,groups})||typeof updateId!=='string'||!updateId)fail('confirmation_required');
   const key=String(owner)+':'+updateId;
   const claim=await store.transact(state=>{
    const existing=state.updates[key];if(existing)return {existing};
    const id=randomUUID();state.updates[key]={status:'pending',id};return {id};
   });
   if(claim.existing){if(typeof claim.existing==='string')return claim.existing;if(claim.existing.status==='done')return claim.existing.id;fail('order_pending_reconciliation');}
   try{
    const q=await this.qualify(owner,answers,groups);if(q.status!=='applicable_qa')fail('qualification_required');
    return await store.transact(state=>{
     const pending=state.updates[key];if(pending?.status!=='pending'||pending.id!==claim.id)fail('order_claim_lost');
     const id=claim.id;state.orders[id]={id,owner:String(owner),product:product.code,version:product.version,terms:testTerms,qualification:q.draft,answerHash:confirmation,status:'checkout_ready',events:{},release:false,sale:false};state.updates[key]={status:'done',id};return id;
    });
   }catch(error){await store.transact(state=>{if(state.updates[key]?.id===claim.id&&state.updates[key].status==='pending')state.updates[key].status='uncertain';});throw error;}
  },
  realPayment(){fail('commercial_payment_blocked');},realDelivery(){fail('commercial_delivery_blocked');},
  async payment(owner,id,e){return store.transact(state=>{const o=order(state,owner,id);if(e.provider!=='qa_simulator'||e.amount!==o.terms.amount||e.currency!==o.terms.currency||e.orderId!==id||e.owner!==String(owner))fail('payment_mismatch');return event(o,'payment:'+e.id,()=>{if(!['checkout_ready','payment_pending'].includes(o.status))fail('payment_state');if(o.status==='payment_pending'&&o.pendingPayment!==e.id&&e.reconciles!==o.pendingPayment)fail('payment_reconciliation_required');if(e.status==='uncertain'){o.pendingPayment=e.id;o.status='payment_pending';}else if(e.status==='declined'){o.status='checkout_ready';delete o.pendingPayment;}else if(e.status==='confirmed'){if(state.payments[e.id])fail('payment_duplicate');state.payments[e.id]=id;o.paymentId=e.id;o.status='paid';}else fail('invalid_payment_status');return o.status;});});},
  async generate(owner,id){const draft=await store.transact(state=>{const o=order(state,owner,id);if(o.status==='document_ready'||o.status==='delivered')return null;if(o.status!=='paid')fail('generation_state');o.status='generating';return o.qualification;});if(!draft)return;try{const bytes=await renderDocx(draft.text,'ТЕСТОВЫЙ ОБРАЗЕЦ. НЕ ДЛЯ ПРИМЕНЕНИЯ');if(!isDocx(bytes))fail('invalid_docx');await store.transact(state=>{const o=order(state,owner,id);o.docx=bytes.toString('base64');o.docxHash=hash(bytes);o.documentHash=draft.documentHash;o.status='document_ready';});}catch{await store.transact(state=>{order(state,owner,id).status='blocked';});fail('generation_failed');}},
  async deliver(owner,id,eventId){
   if(typeof eventId!=='string'||!eventId)fail('delivery_event_required');
   const key='delivery:'+eventId;
   const payload=await store.transact(state=>{
    const o=order(state,owner,id),existing=o.events[key];
    if(existing)return {cached:existing};
    if(!['document_ready','delivered'].includes(o.status)||!o.paymentId||o.refundStatus||o.release!==false||o.sale!==false||o.terms.currency!=='TEST')fail('delivery_state');
    const bytes=Buffer.from(o.docx,'base64');if(hash(bytes)!==o.docxHash)fail('docx_integrity');
    const attemptId=randomUUID();const entry={status:'pending',attemptId,docxHash:o.docxHash,createdAt:new Date().toISOString()};
    o.events[key]=entry;o.status='delivery_pending';return {bytes:bytes.toString('base64'),filename:`Pretenziya_vozvrat_avansa_${id}.docx`,hash:o.docxHash,attemptId};
   });
   if(payload.cached)return payload.cached;
   const checkpoint=async receipt=>store.transact(state=>{
    const o=order(state,owner,id),entry=o.events[key];if(o.status!=='delivery_pending'||entry?.attemptId!==payload.attemptId)fail('delivery_claim_lost');
    if(!receipt.privateRecipientVerified||!Number.isSafeInteger(receipt.messageId)||receipt.messageId<=0)fail('receipt_invalid');
    entry.receipt=structuredClone(receipt);entry.status='telegram_response_received';return entry;
   });
   try{
    const receipt=await transport.sendTestDocument(owner,Buffer.from(payload.bytes,'base64'),payload.filename,{onProgress:checkpoint});
    if(receipt?.status!=='verified'||receipt.downloadVerified!==true||receipt.privateRecipientVerified!==true||receipt.docxHash!==payload.hash||!Number.isSafeInteger(receipt.messageId))fail('receipt_invalid');
    return await store.transact(state=>{
     const o=order(state,owner,id),entry=o.events[key];if(o.status!=='delivery_pending'||entry?.attemptId!==payload.attemptId||entry.receipt?.messageId!==receipt.messageId)fail('delivery_claim_lost');
     o.status='delivered';entry.status='verified';entry.receipt=structuredClone(receipt);entry.completedAt=new Date().toISOString();return entry;
    });
   }catch(error){
    const code=typeof error.message==='string'&&/^[A-Z0-9_]{3,80}$/.test(error.message)?error.message:'DELIVERY_UNCERTAIN';
    try{return await store.transact(state=>{const o=order(state,owner,id),entry=o.events[key];if(entry?.attemptId!==payload.attemptId)fail('delivery_claim_lost');if(entry.status==='verified')return entry;o.status='delivery_uncertain';entry.status='uncertain';entry.errorCode=code;return entry;});}catch{return {status:'uncertain',errorCode:'DELIVERY_STATE_UNCERTAIN'};}
   }
  },
  async support(owner,id,category,eventId){return store.transact(state=>{const o=order(state,owner,id);return event(o,'support:'+eventId,()=>{const ticket=randomUUID();state.tickets[ticket]={orderId:id,category};return {ticket,status:'registered'};});});},
  async refund(owner,id,eventId){return store.transact(state=>{const o=order(state,owner,id);return event(o,'refund:'+eventId,()=>{if(!o.paymentId||o.refundStatus||['generating','delivery_pending','delivery_uncertain'].includes(o.status))fail('refund_state');o.refundStatus='pending';o.status='refund_pending';return {status:o.status};});});},
  async confirmRefund(owner,id,eventId,confirmation){return store.transact(state=>{const o=order(state,owner,id);return event(o,'refund_confirmation:'+eventId,()=>{if(o.refundStatus!=='pending'||confirmation.provider!=='qa_simulator'||confirmation.amount!==o.terms.amount||confirmation.currency!==o.terms.currency||confirmation.orderId!==id||!confirmation.operationId)fail('refund_mismatch');o.refundStatus='confirmed';o.status='refunded';o.refundId=confirmation.operationId;return {status:o.status,operationId:o.refundId,amount:o.terms.amount};});});},
  async get(owner,id){return store.transact(state=>{const o=order(state,owner,id);return {id,status:o.status,product:o.product,version:o.version,docxHash:o.docxHash,release:o.release,sale:o.sale};});},
  async list(owner){guard(owner);return store.transact(state=>Object.values(state.orders).filter(o=>o.owner===String(owner)).map(o=>({id:o.id,status:o.status,docxHash:o.docxHash})));}
 };
}



