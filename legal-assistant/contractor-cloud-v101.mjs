import {fixtures,qualification} from './contractor-qa-fixtures-v10.mjs';
import {templateHash,createAdapter} from './contractor-adapter-v10.1.mjs';
import assert from 'node:assert/strict';
const pay=(id,kind,amount,date)=>({id,bankId:id,kind,amount,date,contractId:'QA',document:id,line:'1',verified:true});
const facts={mode:'general_delay',qualified:true,specialCalendar:false,specialContract:false,disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,deliveryConfirmed:true,holdings:[],zeroDeductionsVerified:true,contractPenalty:'absent',contractPenaltyEvidence:'contract clause'};
const base={facts,contractId:'QA',phase:'after_delivery',asOf:'2026-12-17',noticeDate:'2026-12-01',demandDate:'2026-12-07',journal:{contractId:'QA',asOf:'2026-12-17',verified:true,payments:[pay('a','advance',5000000,'2026-12-01')]},deadline:{regime:'federal_five_day',rule:'article314',article314Applicable:true,days:7},claims:{penalties:[],interests:[],losses:[]}};
const fields={recipient:'QA',sender:'QA',contract:'QA',work:'QA',facts:'QA',basisEvidence:'QA',requisites:'QA',attachments:'QA',date:base.asOf,signature:'QA'};
const i={id:'i',document:'calc',line:'1',contractId:'QA',eligible:true,breachId:'refund',basis:'395',startVerified:true,start:'2026-12-15',end:'2026-12-17'};
const withInterest={...base,claims:{...base.claims,interests:[i]}};

const pre={...base,phase:'before_delivery',noticeDate:null,demandDate:null,claims:null,deadline:null,facts:{...facts,deliveryConfirmed:false}};
export const cases=[['before',pre],['after',withInterest]].map(([kind,x])=>{
  const input=fixtures(x),f={...fields,recipient:'QA V101 cloud '+kind,work:'QA V101 cloud'};
  const q=qualification(input,f);q.recordRef='QA-V101-CLOUD-'+kind;
  return {kind,input,fields:f,q};
});
if(process.argv.includes('--emit-synthetic'))console.log(JSON.stringify({templateHash,cases}));
export function startCloudQA(){
  const connection=process.env.FI019_V101_APP_URL;
  if(!connection)throw new Error('QA_APP_URL_REQUIRED');
  const u=new URL(connection);
  assert.equal(decodeURIComponent(u.username),'fi019_v101_app_login');
  assert.match(u.hostname,/^[a-z0-9.-]+\.neon\.tech$/);
  const endpoint='https://'+u.hostname+'/sql';
  const pool={async query(query,params=[]){
    const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Neon-Connection-String':connection},body:JSON.stringify({query,params}),signal:AbortSignal.timeout(20000),redirect:'error'});
    if(!res.ok)throw new Error('QA_SQL_HTTP_'+res.status);
    const data=await res.json(); if(!Array.isArray(data.rows))throw new Error('QA_SQL_ROWS');
    return data;
  }};
  const prepare=createAdapter(pool);
  let busy=false,done=false,attempt=0;
  async function run(){
    if(busy||done)return;busy=true;
    try{
      const ident=await pool.query('SELECT current_user::text AS role,session_user::text AS login');
      assert.equal(ident.rows[0].role,'fi019_v101_app_login');assert.equal(ident.rows[0].login,'fi019_v101_app_login');
      const results=[];
      for(const {kind,input,fields} of cases){
        const r=await prepare({input,fields});
        results.push({kind,status:r.status,reason:r.reason??null,final:r.finalReview??null,hash:r.documentHash??null,interest:r.interest??0,release:r.release,sale:r.sale});
      }
      console.log(JSON.stringify({result:'FI019_V101_CLOUD_STATE',commit:process.env.RENDER_GIT_COMMIT??null,attempt:++attempt,results}));
      if(results.every(r=>r.final==='internal_qa_approved'&&r.release===false&&r.sale===false)){
        const again=await Promise.all(cases.map(({input,fields})=>prepare({input,fields})));
        for(let i=0;i<again.length;i++){assert.equal(again[i].documentHash,results[i].hash);assert.equal(again[i].finalReview,'internal_qa_approved');}
        assert.equal(results[1].interest,5753);console.log(JSON.stringify({result:'FI019_V101_CLOUD_E2E_PASS',commit:process.env.RENDER_GIT_COMMIT??null,results,release:false,sale:false}));done=true;clearInterval(timer);
      }
    }catch{console.log('FI019_V101_CLOUD_ERROR');}
    finally{busy=false;}
  }
  const timer=setInterval(run,12000);void run();setTimeout(()=>{clearInterval(timer);},240000).unref();
}
