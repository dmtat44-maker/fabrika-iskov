import assert from 'node:assert/strict';
import {ledger,calculate as rawCalculate,render,release} from './contractor-calculation-v10.mjs';
import {fixtures,qualification} from './contractor-qa-fixtures-v10.mjs';
const calculate=x=>{if(!x||!x.facts)return rawCalculate(x);const y=fixtures(x);return rawCalculate(y,qualification(y))};
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};const blocked=(x,reason)=>{eq(x.status,'review');if(reason)eq(x.reason,reason)};
const pay=(id,kind,amount,date)=>({id,bankId:'bank-'+id,kind,amount,date,contractId:'QA-1',document:'doc-'+id,line:'1',verified:true});
const payments=[pay('a','advance',6000000,'2026-12-01'),pay('r','refund',1000000,'2026-12-05')];
const facts={mode:'consumer_delay',qualified:true,specialCalendar:false,specialContract:false,disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,deliveryConfirmed:true,holdings:[]};
const base={facts,contractId:'QA-1',phase:'after_delivery',asOf:'2026-12-17',noticeDate:'2026-12-02',demandDate:'2026-12-04',journal:{contractId:'QA-1',asOf:'2026-12-17',verified:true,payments},deadline:{regime:'federal_five_day',rule:'article31',days:10},claims:{penalties:[],interests:[],losses:[]}};
const add=(x,...ps)=>({...x,journal:{...x.journal,payments:[...x.journal.payments,...ps]}});
const p={id:'p1',document:'calc',line:'1',contractId:'QA-1',eligible:true,priceVerified:true,pricePlace:'QA',priceDate:'2026-12-17',priceAssessmentBasis:'as_of_draft',priceEvidence:'QA-price',breachId:'refund-1',breach:'refund',price:10000000,priorUsed:0,rateBps:300,limitEvidence:'QA',periodVerified:true,start:'2026-12-15',end:'2026-12-17',unit:'day',previousPeriods:[]};
const claim=(x,ps=[],is=[],ls=[])=>({...x,claims:{penalties:ps,interests:is,losses:ls}});



import {renderServer,requestDigest} from './contractor-calculation-v10.mjs';
import {templateHash,bodyText} from './contractor-adapter-v10.mjs';
const variants=[];
for(const [workId,tag] of [['QA-A','first'],['QA-B','second']]){
 const input=fixtures(claim(base,[p]));input.workEvents.workId=workId;input.claims.penalties[0].priceBasis.workId=workId;
 const fields={recipient:'QA '+tag,sender:'QA',contract:input.contractId,work:'QA '+tag,facts:'QA',basisEvidence:'QA',requisites:'QA',attachments:'QA',date:input.asOf,signature:'QA'};
 const q=qualification(input,fields);
 q.penaltyHistory.entries=[{id:'old',document:'old-penalty',line:'1',contractId:input.contractId,transactionId:'settlement-old',workId:'another-order-work',priceScope:'order',breachId:'work-start-1',start:'2026-12-01',end:'2026-12-03',amount:9750000,verified:true}];
 Object.assign(q,{ledgerPriceScope:'order',ledgerPrice:10000000,ledgerHistoricalUsed:9750000,recordRef:'QA-'+tag});
 const snapshot=await renderServer({input,fields,bodyText,expectedHash:templateHash},q);
 assert.equal(snapshot.penalty,250000);assert.equal(snapshot.release,false);
 variants.push({q,snapshot,rawRequest:{input,fields}});
}
if(process.argv.includes('--emit-synthetic'))console.log(JSON.stringify(variants));
