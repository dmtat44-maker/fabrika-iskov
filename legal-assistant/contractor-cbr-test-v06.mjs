import assert from 'node:assert/strict';
import {parseRateResponse} from './contractor-cbr-v06.mjs';
import {interest} from './contractor-calculation-v03.mjs';
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};
const wrap=rows=>'<diffgr:diffgram><KeyRate>'+rows.map(([d,r],i)=>'<KR diffgr:id="KR'+(i+1)+'"><DT>'+d+'T00:00:00+03:00</DT><Rate>'+r+'</Rate></KR>').join('')+'</KeyRate></diffgr:diffgram>';
const start='2026-04-24',end='2026-04-28';
const rows=[[end,'14.50'],['2026-04-27','14.50'],[start,'15.00']];
const r=parseRateResponse(wrap(rows),start,end);eq(r.rates,[{from:start,rateBps:1500},{from:'2026-04-27',rateBps:1450}]);eq(r.responseSha256.length,64);
eq(parseRateResponse(wrap(rows.map(([d])=>[d,'15.00'])),start,end).rates,[{from:start,rateBps:1500}]);
for(const bad of [rows.slice(1),[rows[0],rows[2]], [...rows,rows[0]],rows.map(([d,r])=>[d,r==='14.50'?'14.00':r])]){assert.throws(()=>parseRateResponse(wrap(bad),start,end));n++}
const i={eligible:true,breachId:'qa',basis:'395',startVerified:true,sameBreachPenalty:false,principal:5000000,rates:r.rates,payments:[{id:'p',date:'2026-04-27',amount:2500000}],ratesVerified:true,rateSource:r.source,paymentsVerified:true,start,end};
const result=interest(i);eq(result.status,'draft');eq(result.amount,9144);eq(result.balance,2500000);
eq(interest({...i,payments:[]}).amount,10137);
console.log('PASS CA V06 '+n+' assertions');
