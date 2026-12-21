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
for(const [kind,tag,epoch,k] of [['penalty','revoke',1,process.argv[2]],['penalty','change',1,process.argv[3]],['penalty','fresh',2,process.argv[3]],['penalty','wrongentity',1,process.argv[4]],['penalty','expiry',1,process.argv[4]]]){
 const input=fixtures(claim(base,[p]));input.reviewEpoch=epoch;
 const fields={recipient:'QA V102 '+tag,sender:'QA',contract:input.contractId,work:'QA '+tag,facts:'QA revision independent synthetic',basisEvidence:'QA',requisites:'QA',attachments:'QA',date:input.asOf,signature:'QA'};
 const q=qualification(input,fields);Object.assign(q,{reviewEpoch:epoch,canonicalContractKey:k,ledgerPriceScope:'order',ledgerPrice:10000000,ledgerHistoricalUsed:0,recordRef:'QA-V102-'+tag});
 const snapshot=await renderServer({input,fields,bodyText,expectedHash:templateHash},q);
 assert.equal(snapshot.status,'draft');variants.push({q,snapshot,kind,tag,input,fields,k,epoch});
}
console.log(JSON.stringify(variants));
