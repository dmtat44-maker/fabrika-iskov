import {randomUUID} from 'node:crypto';
export function createFi017Qa({store,transport,owner}){
 const authorized=String(owner);
 return async (recipient,eventId)=>{
  if(String(recipient)!==authorized||typeof eventId!=='string'||!eventId)throw Error('FI017_QA_OWNER_REQUIRED');
  const key='fi017:'+eventId;
  const claim=await store.transact(state=>{
   state.fi017Events??={};const old=state.fi017Events[key];if(old)return {cached:state.tickets[old]};
   const ticket=randomUUID();state.fi017Events[key]=ticket;state.tickets[ticket]={ticket,route:'FI-017',category:'synthetic_support',status:'pending',createdAt:new Date().toISOString()};return {ticket};
  });
  if(claim.cached)return claim.cached;
  try{
   const receipt=await transport.sendTestMessage(authorized,'ТЕСТ FI-017. Синтетическое обращение № '+claim.ticket+'. Реальная заявка не создаётся.');
   if(!Number.isSafeInteger(receipt?.message_id)||receipt.privateRecipientVerified!==true)throw Error('FI017_RECEIPT_INVALID');
   return await store.transact(state=>{const t=state.tickets[claim.ticket];if(t.status!=='pending')throw Error('FI017_STATE');t.status='verified';t.receipt={messageId:receipt.message_id,privateRecipientVerified:true};t.completedAt=new Date().toISOString();return t;});
  }catch{try{return await store.transact(state=>{const t=state.tickets[claim.ticket];if(t.status!=='verified')t.status='uncertain';return t;});}catch{return {status:'uncertain',ticket:claim.ticket};}}
 };
}

