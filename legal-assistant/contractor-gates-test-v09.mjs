import assert from 'node:assert/strict';
import {ledger,calculate as rawCalculate,render,release} from './contractor-calculation-v09.mjs';
import {fixtures,qualification} from './contractor-qa-fixtures-v09.mjs';
const calculate=x=>{if(!x||!x.facts)return rawCalculate(x);const y=fixtures(x);return rawCalculate(y,qualification(y))};
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};const blocked=(x,reason)=>{eq(x.status,'review');if(reason)eq(x.reason,reason)};
const pay=(id,kind,amount,date)=>({id,bankId:'bank-'+id,kind,amount,date,contractId:'QA-1',document:'doc-'+id,line:'1',verified:true});
const payments=[pay('a','advance',6000000,'2026-12-01'),pay('r','refund',1000000,'2026-12-05')];
const facts={mode:'consumer_delay',qualified:true,specialCalendar:false,specialContract:false,disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,deliveryConfirmed:true,holdings:[]};
const base={facts,contractId:'QA-1',phase:'after_delivery',asOf:'2026-12-17',noticeDate:'2026-12-02',demandDate:'2026-12-04',journal:{contractId:'QA-1',asOf:'2026-12-17',verified:true,payments},deadline:{regime:'federal_five_day',rule:'article31',days:10},claims:{penalties:[],interests:[],losses:[]}};
const add=(x,...ps)=>({...x,journal:{...x.journal,payments:[...x.journal.payments,...ps]}});
const p={id:'p1',document:'calc',line:'1',contractId:'QA-1',eligible:true,priceVerified:true,pricePlace:'QA',priceDate:'2026-12-17',priceAssessmentBasis:'as_of_draft',priceEvidence:'QA-price',breachId:'refund-1',breach:'refund',price:10000000,priorUsed:0,rateBps:300,limitEvidence:'QA',periodVerified:true,start:'2026-12-15',end:'2026-12-17',unit:'day',previousPeriods:[]};
const claim=(x,ps=[],is=[],ls=[])=>({...x,claims:{penalties:ps,interests:is,losses:ls}});

import {createAdapter,release as releaseAdapter,templateHash} from './contractor-adapter-v09.mjs';
import {requestDigest} from './contractor-calculation-v09.mjs';
const a=fixtures(claim(base,[p])), aq=qualification(a);
const entry={id:'old',document:'old-penalty',line:'1',contractId:'QA-1',transactionId:'settlement-old',workId:'another-order-work',priceScope:'order',breachId:'work-start-1',start:'2026-12-01',end:'2026-12-03',amount:9750000,verified:true};
const H=(entries,other={})=>({...aq,penaltyHistory:{...aq.penaltyHistory,entries,...other}});
eq(rawCalculate(a,aq).penalty,900000);
eq(rawCalculate(a,H([entry])).penalty,250000);
eq(rawCalculate(a,H([entry])).penaltyDetails.priorUsed,9750000);
eq(rawCalculate(a,{...aq,penaltyHistory:undefined}).reason,'penalty_history_required');
eq(rawCalculate(a,H([], {complete:false})).reason,'penalty_history_required');
eq(rawCalculate(a,H([], {scopeHash:'stale'})).reason,'penalty_history_required');
eq(rawCalculate(a,H([], {asOf:'2026-12-16'})).reason,'penalty_history_required');
eq(rawCalculate(a,H([{...entry,amount:10000000}])).reason,'penalty_cap_exhausted');
eq(rawCalculate(a,H([{...entry,amount:10000001}])).reason,'penalty_cap_exhausted');
eq(rawCalculate(a,H([{...entry,start:p.start,end:p.start}])).reason,'penalty_history_overlap');
eq(rawCalculate(a,H([{...entry,priceScope:'separate'}])).reason,'penalty_history_invalid');
eq(rawCalculate(a,H([{...entry,contractId:'SECOND CONTRACT'}])).reason,'penalty_history_invalid');
eq(rawCalculate(a,H([{...entry,transactionId:'bank-a'}])).reason,'penalty_history_invalid');
eq(rawCalculate(a,H([{...entry,document:'calc'}])).reason,'penalty_history_invalid');
eq(rawCalculate(a,H([{...entry,verified:false}])).reason,'penalty_history_invalid');
eq(rawCalculate(a,H([entry,{...entry,id:'new',document:'other',start:'2026-12-04',end:'2026-12-04'}])).reason,'penalty_history_duplicate');
eq(rawCalculate(a,H([entry,{...entry,id:'new',document:'other',transactionId:'other',start:'2026-12-03',end:'2026-12-04'}])).reason,'penalty_history_overlap');
const forged=fixtures(claim(base,[{...p,priorUsed:1}]));
eq(rawCalculate(forged,qualification(forged)).reason,'penalty_basis');

const loss={id:'loss',eventId:'loss-event',contractId:'QA-1',document:'loss-doc',line:'1',party:'customer',verified:true,documented:true,causal:true,overlap:false,basis:'ZPP28',amount:100000,independentBasisVerified:true,violationEvidence:'act',causationEvidence:'cause',amountEvidence:'receipt'};
for(const mode of ['consumer_delay','general_delay']){
 const lx=fixtures(claim({...base,facts:{...facts,mode,zeroDeductionsVerified:true,contractPenalty:'absent'},deadline:mode==='general_delay'?{regime:'federal_five_day',rule:'article314',article314Applicable:true,days:7}:base.deadline},[],[],[{...loss,basis:mode==='consumer_delay'?'ZPP28':'GK715_393'}]));
 const lq=qualification(lx);
 eq(rawCalculate(lx,{...lq,lossPenaltyType:mode==='consumer_delay'?'statutory':'none'}).losses,100000);
 for(const partial of [1,100000,100001,undefined])eq(rawCalculate(lx,{...lq,priorRecovery:partial}).reason,'loss_recovery_manual');
 for(const overlap of [true,undefined])eq(rawCalculate(lx,{...lq,lossOverlap:overlap}).reason,'loss_recovery_manual');
 if(mode==='general_delay')eq(rawCalculate(lx,{...lq,lossPenaltyType:'statutory'}).reason,'loss_contract_manual');
}

const input=fixtures(base), fields={recipient:'QA',sender:'QA',contract:input.contractId,work:'QA',facts:'QA',basisEvidence:'QA',requisites:'QA',attachments:'QA',date:input.asOf,signature:'QA'};
const req={input,fields}, inputHash=requestDigest(input), requestHash=requestDigest(req);
const row={status:'qualified',template_hash:templateHash,input_hash:inputHash,request_hash:requestHash,reviewer:'QA-facts',record_ref:'QA-record',facts:qualification(input,fields)};
let finals=[], called=0;
const pool={query:async(sql,params)=>{
 if(sql.includes('case_decisions')){eq(params[0],templateHash);return {rows:[row]};}
 called++;eq(params.slice(0,3),[templateHash,inputHash,requestHash]);eq(params[3].length,64);return {rows:finals};
}};
eq((await createAdapter()(req)).reason,'server_qualification_required');
eq((await createAdapter(pool)({...req,qualification:row.facts})).reason,'request_schema');
eq((await createAdapter(pool)({...req,fields:{...fields,recipient:'different'}})).reason,'server_qualification_required');
eq(called,0);
const first=await createAdapter(pool)(req);
eq(first.status,'draft');eq(first.documentReviewRequired,true);eq(first.release,false);
const final={status:'approved_for_internal_qa',template_hash:templateHash,input_hash:inputHash,request_hash:requestHash,document_hash:first.documentHash,reviewer:'QA-final',record_ref:'QA-final-record'};
for(const stale of [{...final,document_hash:'other'},{...final,input_hash:'other'},{...final,request_hash:'other'},{...final,template_hash:'other'},{...final,reviewer:row.reviewer}]){
 finals=[stale];eq((await createAdapter(pool)(req)).documentReviewRequired,true);
}
finals=[final];const last=await createAdapter(pool)(req);
eq(last.finalReview,'internal_qa_approved');eq(last.documentReviewRequired,false);eq(last.release,false);eq(last.sale,false);eq(last.internalOnly,true);
finals=[final,final];eq((await createAdapter(pool)(req)).reason,'document_decision_ambiguous');
eq((await createAdapter({query:async()=>{throw Error('offline')}})(req)).reason,'database_or_render_unavailable');
eq(releaseAdapter().release,false);
console.log('PASS CA V09 Legal gates '+n+' assertions');
