import assert from 'node:assert/strict';
import {workingDay, adjustedPeriodEnd, serverCalendar} from './contractor-calendar-v08.mjs';
import {calculate} from './contractor-calculation-v08.mjs';
import {qualification,fixtures} from './contractor-qa-fixtures-v08.mjs';
let n=0;
const eq=(a,b)=>{assert.deepEqual(a,b);n++};
const throws=(f)=>{assert.throws(f,/calendar_year_or_date/);n++};
for(const [a,b] of [['2026-12-31','2027-01-11'],['2027-01-10','2027-01-11'],['2027-02-20','2027-02-20'],['2027-02-21','2027-02-24'],['2027-03-08','2027-03-09'],['2027-05-01','2027-05-04'],['2027-05-08','2027-05-11'],['2027-06-12','2027-06-15'],['2027-11-04','2027-11-08']])eq(adjustedPeriodEnd(a),b);
eq(Object.keys(serverCalendar('2026-12-17',10)).at(-1),'2026-12-28');
eq(Object.keys(serverCalendar('2026-12-20',10)).at(-1),'2026-12-30');
eq(Object.keys(serverCalendar('2026-12-17',14)).at(-1),'2027-01-11');
eq(workingDay('2027-12-31'),false);
throws(()=>adjustedPeriodEnd('2027-12-31'));
throws(()=>workingDay('2027-02-29'));
let workCount=0; for(let t=Date.parse('2027-01-01');t<Date.parse('2028-01-01');t+=86400000)workCount+=Number(workingDay(new Date(t).toISOString().slice(0,10)));
eq(workCount,247);
// Test-only clock: model a notice actually received on 22 Dec 2026.
const RealDate=Date;globalThis.Date=class extends RealDate{constructor(...a){super(...(a.length?a:['2026-12-23T12:00:00+03:00']))}static now(){return RealDate.parse('2026-12-23T12:00:00+03:00')}};
try{
 const contractId='QA';const asOf='2026-12-23';
 const facts={mode:'consumer_delay',qualified:true,specialCalendar:false,specialContract:false,disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,deliveryConfirmed:true,holdings:[],zeroDeductionsVerified:true,contractPenalty:'absent',contractPenaltyEvidence:'fixture'};
 const input=fixtures({facts,contractId,phase:'after_delivery',asOf,noticeDate:'2026-12-22',demandDate:'2026-12-22',journal:{contractId,asOf,verified:true,payments:[{id:'p',bankId:'p',kind:'advance',amount:5000000,date:'2026-12-01',contractId,document:'p',line:'1',verified:true}]},deadline:{regime:'federal_five_day',rule:'article31',days:10},claims:{penalties:[],interests:[],losses:[]}});
 const result=calculate(input,qualification(input));eq(result.status,'draft');eq(result.due,'2027-01-11');eq(result.overdueFrom,'2027-01-12');eq(result.penalty,0);eq(result.release,false);eq(result.sale,false);
}finally{globalThis.Date=RealDate}
console.log('CALENDAR_2027_CANDIDATE PASS '+n+' checks');
