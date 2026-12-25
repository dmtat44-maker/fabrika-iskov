import {cases as oldCases} from './contractor-cloud-v103.mjs';
import {fixtures,qualification} from './contractor-qa-fixtures-v10.mjs';
import {bodyText,templateHash} from './contractor-adapter-v10.3.mjs';
import {renderServer} from './contractor-calculation-v10.mjs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const hash=s=>createHash('sha256').update(s).digest('hex');
const run=process.argv[2];
assert.match(run,/^QA-V104-[A-Za-z0-9-]{8,64}$/);
const result=[];
const coverage=process.argv.includes('--template-coverage');
const groups=coverage?['consumer_voluntary','general_voluntary']:['principal','interest','penalty','loss'];
for(const group of groups)for(const tag of ['A','B']){
 const old=oldCases.find(c=>c.group===(coverage?'principal':group)&&c.tag==='B');
 const input=structuredClone(old.input), contractId=run+'-'+group;
 input.contractId=contractId;input.journal.contractId=contractId;
 if(coverage){input.facts.mode=group;delete input.workEvents;}
 for(const row of input.journal.payments)row.contractId=contractId;
 for(const kind of ['interests','penalties','losses'])for(const row of input.claims[kind])row.contractId=contractId;
 if(tag==='A'){
  input.phase='before_delivery';input.noticeDate=null;input.demandDate=null;input.deadline=null;input.claims=null;
  input.facts.deliveryConfirmed=false;input.journal.payments=input.journal.payments.filter(x=>x.kind==='advance');
 }else if(group==='principal'||coverage){
  input.journal.payments.push({id:'refund-partial',bankId:'refund-partial',kind:'refund',amount:2000000,date:'2026-12-15',contractId,document:'refund-partial',line:'1',verified:true});
 }
 const fixed=fixtures(input),fields={...old.fields,recipient:run+' '+group+' '+tag,contract:contractId,work:'QA V104 synthetic'};
 const q=qualification(fixed,fields);Object.assign(q,{recordRef:run+'-'+group+'-'+tag,reviewEpoch:1,ledgerPriceScope:'order',ledgerPrice:10000000,ledgerHistoricalUsed:0});
 const draft=await renderServer({input:fixed,fields,bodyText,expectedHash:templateHash},q);
 assert.equal(draft.status,'draft',group+tag+': '+draft.reason);
 q.reviewedMoney={phase:fixed.phase,balance:draft.balance,interest:draft.interest??0,penalty:draft.penalty??0,losses:draft.losses??0};
 result.push({group,tag,input:fixed,fields,q,draft,anchor:hash(run+'-'+group),alias:hash(run+'-alias-'+group),lossIdentity:hash(run+'-loss-'+group),evidence:hash(run+'-evidence-'+group+'-'+tag)});
}
assert.equal(result.length,coverage?4:8);
assert.equal(new Set(result.map(x=>x.draft.documentHash)).size,result.length);
console.log(JSON.stringify({run,templateHash,cases:result}));
