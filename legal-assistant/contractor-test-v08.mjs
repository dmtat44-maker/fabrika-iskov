import assert from 'node:assert/strict';
import {ledger,calculate as rawCalculate,render,release} from './contractor-calculation-v08.mjs';
import {fixtures,qualification} from './contractor-qa-fixtures-v08.mjs';
const calculate=x=>{if(!x||!x.facts)return rawCalculate(x);const y=fixtures(x);return rawCalculate(y,qualification(y))};
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};const blocked=(x,reason)=>{eq(x.status,'review');if(reason)eq(x.reason,reason)};
const pay=(id,kind,amount,date)=>({id,bankId:'bank-'+id,kind,amount,date,contractId:'QA-1',document:'doc-'+id,line:'1',verified:true});
const payments=[pay('a','advance',6000000,'2026-12-01'),pay('r','refund',1000000,'2026-12-05')];
const facts={mode:'consumer_delay',qualified:true,specialCalendar:false,specialContract:false,disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,deliveryConfirmed:true,holdings:[]};
const base={facts,contractId:'QA-1',phase:'after_delivery',asOf:'2026-12-17',noticeDate:'2026-12-02',demandDate:'2026-12-04',journal:{contractId:'QA-1',asOf:'2026-12-17',verified:true,payments},deadline:{regime:'federal_five_day',rule:'article31',days:10},claims:{penalties:[],interests:[],losses:[]}};
const add=(x,...ps)=>({...x,journal:{...x.journal,payments:[...x.journal.payments,...ps]}});
const p={id:'p1',document:'calc',line:'1',contractId:'QA-1',eligible:true,priceVerified:true,pricePlace:'QA',priceDate:'2026-12-17',priceAssessmentBasis:'as_of_draft',priceEvidence:'QA-price',breachId:'refund-1',breach:'refund',price:10000000,priorUsed:0,rateBps:300,limitEvidence:'QA',periodVerified:true,start:'2026-12-15',end:'2026-12-17',unit:'day',previousPeriods:[]};
const claim=(x,ps=[],is=[],ls=[])=>({...x,claims:{penalties:ps,interests:is,losses:ls}});
for(const date of ['2026-12-10','2026-12-13','2026-12-14']){
 const x=add(base,pay('z','refund',5000000,date));
 blocked(calculate(claim(x,[p])),'no_remaining_claim');
 blocked(calculate(x),'no_remaining_claim');
}
blocked(calculate(claim(add(base,pay('z','refund',5000000,'2026-12-15')),[p])),'refund_penalty_payment_manual');
blocked(calculate(claim(add(base,pay('z','refund',2500000,'2026-12-16')),[p])),'refund_penalty_payment_manual');
const multi=add(base,pay('z1','refund',2000000,'2026-12-13'),pay('z2','refund',3000000,'2026-12-14'));
blocked(calculate(claim(multi,[p])),'no_remaining_claim');
const partial=calculate(claim(add(base,pay('z','refund',2500000,'2026-12-14')),[p]));
eq(partial.balanceAtDue,2500000);eq(partial.balance,2500000);eq(partial.penalty,900000);eq(partial.penaltyKind,'refund');
eq(calculate(claim(base,[p])).penalty,900000);
const work={...p,breachId:'work-1',breach:'work_end',start:'2026-12-01',end:'2026-12-02'};
const settled=calculate(claim({...multi,workEvents:{evidence:'contract',plannedStart:'2026-11-25',plannedEnd:'2026-11-30',actualStart:null,actualEnd:null,changedDemand:null}},[work]));
eq(settled.balance,0);eq(settled.balanceAtDue,0);eq(settled.penalty,600000);eq(settled.penaltyKind,'work_end');
blocked(calculate(claim({...base,workEvents:{evidence:'contract',plannedStart:'2026-11-25',plannedEnd:'2026-11-30',actualStart:null,actualEnd:null,changedDemand:null}},[{...work,end:'2026-12-03'}])));
blocked(calculate(claim(base,[{...p,priceDate:'2099-12-31'}])),'penalty_basis');
blocked(calculate(claim(base,[{...p,priceDate:'2026-12-16'}])),'penalty_basis');
blocked(calculate(claim(base,[{...p,priceEvidence:''}])),'penalty_basis');
for(const c of ['\u200b','\u200d','\ufeff','\u202e','\u00ad','\u0000']){
 blocked(calculate(add(base,{...payments[1],id:'r'+c,document:'doc-r'+c,bankId:'bank-r'+c})));
}
blocked(calculate(add(base,{...payments[1],id:'other',bankId:'other-bank',line:'01'})));
blocked(calculate(add(base,{...payments[1],id:'other',document:'other',bankId:' BANK-R '})));
blocked(calculate(add(base,{...payments[1],id:' R ',bankId:'other',document:'other'})));
blocked(calculate(add(base,{...payments[1],id:'other',bankId:'other'})));
eq(calculate(add(base,pay('unique','refund',1000000,'2026-12-05'))).balance,4000000);
blocked(calculate({...base,returned:6000000}),'parallel_payment_input');
const h={id:'w',eventId:'work',document:'act',line:'1',kind:'work',date:'2026-12-02',amount:2000000,verified:true,disputed:false};
const loss={id:'l',eventId:' WORK ',document:'receipt',line:'1',contractId:'QA-1',basis:'QA',party:'customer',amount:1000,verified:true,documented:true,causal:true,overlap:false};
blocked(calculate(claim({...base,facts:{...facts,holdings:[h]}},[],[],[loss])),'claim_evidence');
eq(calculate({...base,facts:{...facts,holdings:[h]}}).balance,5000000);
const general={...base,facts:{...facts,mode:'general_delay',zeroDeductionsVerified:true,contractPenalty:'absent',contractPenaltyEvidence:'contract clause'},deadline:{regime:'federal_five_day',rule:'article314',article314Applicable:true,days:7}};
for(const rateBps of [1400,1600,99999,0])blocked(calculate(claim(general,[],[{rates:[{from:'2026-12-12',rateBps}],ratesVerified:true,rateSource:'https://www.cbr.ru/hd_base/KeyRate/',id:'i',document:'interest',line:'1',contractId:'QA-1'}])),'client_rate_override');
for(const mode of ['consumer_voluntary','general_delay','general_voluntary']){
 blocked(calculate({...general,facts:{...facts,mode}}),'deduction_confirmation_required');
 eq(calculate({...general,facts:{...facts,mode,zeroDeductionsVerified:true}}).balance,5000000);
 blocked(calculate({...general,facts:{...facts,mode,zeroDeductionsVerified:true,holdings:[h]}}),'deduction_or_setoff_manual');
}
for(const fn of [ledger,calculate,render])for(const x of [null,undefined,[],42,'bad'])blocked(fn(x));
blocked(release({approved:true}));console.log('PASS CA V08: '+n+' assertions');


