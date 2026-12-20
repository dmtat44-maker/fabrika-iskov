// Synthetic only. Never connect this provider to a public or real-case adapter.
import {requestDigest,penaltyScopeHash} from './contractor-calculation-v10.mjs';
export function fixtures(x){
 const y=structuredClone(x);
 if(!y||typeof y!=='object'||!y.facts)return y;
 const cutoff=y.noticeDate||y.asOf;
 const earlier=n=>new Date(Date.parse(cutoff)-n*86400000).toISOString().slice(0,10);
 if(!y.workEvents&&['consumer_delay','general_delay'].includes(y.facts.mode))y.workEvents={workId:'QA-work',termKind:'period_days',evidence:'QA contract',plannedStart:earlier(15),plannedEnd:earlier(10),actualStart:null,actualEnd:null,changedDemand:null};
 if(y.workEvents){y.workEvents.workId??='QA-work';y.workEvents.termKind??='period_days';}
 for(const p of y.claims?.penalties??[])if(!p.priceBasis)p.priceBasis={workId:y.workEvents?.workId,scope:'order',orderPrice:y.facts.price,workPrice:null,noSeparatePrice:true};
 return y;
}
export function qualification(input,fields){
 const pb=input.claims?.penalties?.[0]?.priceBasis;
 return {penaltyHistory:pb?{complete:true,asOf:input.asOf,scopeHash:penaltyScopeHash(input,pb),recordRef:'QA fixture history',entries:[]}:null,inputHash:requestDigest(input),requestHash:requestDigest({input,fields}),caseFacts:'checked',reviewerRef:'QA synthetic only',recordRef:'QA fixture',priceBasisHash:input.claims?.penalties?.[0]?.priceBasis?requestDigest(input.claims.penalties[0].priceBasis):null,moneyPenalty:'absent_same_obligation',moneyPenaltyPeriod:input.asOf,otherInterestRate:false,statutoryPenalty:false,interestOverlap:false,lossPenaltyType:'none',priorRecovery:0,lossOverlap:false,lossBasisHash:input.claims?.losses?.[0]?requestDigest(input.claims.losses[0]):null};
}
export function syntheticProvider({input,fields}){return qualification(input,fields)}
