import {fixtures,qualification} from './contractor-qa-fixtures-v10.mjs';
import {templateHash,createAdapter} from './contractor-adapter-v10.3.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const hash=x=>createHash('sha256').update(x).digest('hex');
const pay=(id,kind,amount,date,contractId)=>({id,bankId:id,kind,amount,date,contractId,document:id,line:'1',verified:true});
const facts={mode:'general_delay',qualified:true,specialCalendar:false,specialContract:false,disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,deliveryConfirmed:true,holdings:[],zeroDeductionsVerified:true,contractPenalty:'absent',contractPenaltyEvidence:'contract clause'};
const base=(contractId)=>({facts:{...facts},contractId,reviewEpoch:1,phase:'after_delivery',asOf:'2026-12-17',noticeDate:'2026-12-01',demandDate:'2026-12-07',journal:{contractId,asOf:'2026-12-17',verified:true,payments:[pay('a','advance',5000000,'2026-12-01',contractId)]},deadline:{regime:'federal_five_day',rule:'article314',article314Applicable:true,days:7},claims:{penalties:[],interests:[],losses:[]}});
export const cases=[];
for(const group of ['principal','interest','penalty','loss'])for(const tag of ['A','B']){
 const contractId='QA-V103-'+group,x=base(contractId);
 let balance=5000000,interest=0,penalty=0,losses=0;
 if(group==='principal'&&tag==='A'){x.phase='before_delivery';x.noticeDate=null;x.demandDate=null;x.deadline=null;x.claims=null;x.facts.deliveryConfirmed=false;}
 if(group==='interest'){
  x.journal.payments.push(pay('r','refund',5000000,'2026-12-15',contractId));
  x.claims.interests=[{id:'i',document:'calc',line:'1',contractId,eligible:true,breachId:'refund',basis:'395',startVerified:true,start:'2026-12-15',end:'2026-12-17'}];balance=0;interest=1918;
 }
 if(group==='penalty'||group==='loss'){
  x.facts.mode='consumer_delay';x.noticeDate='2026-12-02';x.demandDate='2026-12-04';x.deadline={regime:'federal_five_day',rule:'article31',days:10};
  if(group==='penalty'){x.claims.penalties=[{id:'p1',document:'calc',line:'1',contractId,eligible:true,priceVerified:true,pricePlace:'QA',priceDate:'2026-12-17',priceAssessmentBasis:'as_of_draft',priceEvidence:'QA-price',breachId:'refund-1',breach:'refund',price:10000000,priorUsed:0,rateBps:300,limitEvidence:'QA',periodVerified:true,start:'2026-12-15',end:'2026-12-17',unit:'day',previousPeriods:[]}];penalty=900000;}
  else{x.claims.losses=[{id:'loss',eventId:'loss-event',document:'loss-doc',line:'1',contractId,party:'customer',verified:true,documented:true,causal:true,overlap:false,basis:'ZPP28',amount:100000,independentBasisVerified:true,violationEvidence:'act',causationEvidence:'cause',amountEvidence:'receipt'}];losses=100000;}
 }
 const input=fixtures(x),fields={recipient:'QA V103 '+group+' '+tag,sender:'QA',contract:contractId,work:'QA V103',facts:'QA synthetic',basisEvidence:'QA evidence',requisites:'QA',attachments:'QA',date:input.asOf,signature:'QA'};
 const q=qualification(input,fields);Object.assign(q,{recordRef:'QA-V103-'+group+'-'+tag,reviewEpoch:1,reviewedMoney:{phase:x.phase,balance,interest,penalty,losses},ledgerPriceScope:'order',ledgerPrice:10000000,ledgerHistoricalUsed:0});
 cases.push({group,tag,input,fields,q,identity:hash('fi019-v103-synthetic-'+group),lossIdentity:group==='loss'?hash('fi019-v103-synthetic-loss-event'):null});
}
if(process.argv.includes('--emit-synthetic'))console.log(JSON.stringify({templateHash,cases}));
export function startCloudQA(){
 const connection=process.env.FI019_V101_APP_URL;if(!connection)throw Error('QA_APP_URL_REQUIRED');
 const u=new URL(connection);assert.equal(decodeURIComponent(u.username),'fi019_v101_app_login');assert.match(u.hostname,/^[a-z0-9.-]+\.neon\.tech$/);
 const endpoint='https://'+u.hostname+'/sql';
 const pool={async query(query,params=[]){const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Neon-Connection-String':connection},body:JSON.stringify({query,params}),signal:AbortSignal.timeout(20000),redirect:'error'});if(!res.ok)throw Error('QA_SQL_HTTP_'+res.status);const data=await res.json();if(!Array.isArray(data.rows))throw Error('QA_SQL_ROWS');return data;}};
 const prepare=createAdapter(pool);let busy=false,done=false,attempt=0;
 const runCases=()=>Promise.all(cases.map(async ({group,tag,input,fields})=>{const r=await prepare({input,fields});return {group,tag,status:r.status,reason:r.reason??null,final:r.finalReview??null,hash:r.documentHash??null,balance:r.balance??null,interest:r.interest??null,penalty:r.penalty??null,losses:r.losses??null,release:r.release,sale:r.sale};}));
 async function run(){if(busy||done)return;busy=true;try{
 const ident=await pool.query('SELECT current_user::text AS role,session_user::text AS login');assert.equal(ident.rows[0].role,'fi019_v101_app_login');assert.equal(ident.rows[0].login,'fi019_v101_app_login');
 const results=await runCases();
 console.log(JSON.stringify({result:'FI019_V103_CLOUD_STATE',commit:process.env.RENDER_GIT_COMMIT??null,attempt:++attempt,results}));
 const groups=['principal','interest','penalty','loss'];
 const ready=groups.every(g=>{const a=results.filter(x=>x.group===g);return a.filter(x=>x.final==='internal_qa_approved').length===1&&a.filter(x=>['monetary_reconciliation_required','period_conflict','loss_conflict'].includes(x.reason)).length===1;});
 if(ready){assert(results.every(x=>x.release===false&&x.sale===false));const again=await runCases();for(const r of results){const t=again.find(x=>x.group===r.group&&x.tag===r.tag);assert.equal(t.final,r.final);assert.equal(t.reason,r.reason);assert.equal(t.hash,r.hash);}const ok=results.filter(x=>x.final==='internal_qa_approved');assert.equal(ok.find(x=>x.group==='interest').interest,1918);assert.equal(ok.find(x=>x.group==='penalty').penalty,900000);assert.equal(ok.find(x=>x.group==='loss').losses,100000);console.log(JSON.stringify({result:'FI019_V103_CLOUD_E2E_PASS',commit:process.env.RENDER_GIT_COMMIT??null,results,release:false,sale:false}));done=true;clearInterval(timer);}
 }catch{console.log('FI019_V103_CLOUD_ERROR');}finally{busy=false;}}
 const timer=setInterval(run,12000);void run();setTimeout(()=>{clearInterval(timer);},300000).unref();
}
