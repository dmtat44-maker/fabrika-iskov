import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {createAdapter} from './contractor-adapter-v10.4.mjs';
import assert from 'node:assert/strict';
const request = {
  "input": {
    "facts": {
      "mode": "general_voluntary",
      "qualified": true,
      "specialCalendar": false,
      "specialContract": false,
      "disputed": false,
      "acceptance": "none",
      "customerFault": false,
      "forceMajeure": false,
      "price": 10000000,
      "deliveryConfirmed": false,
      "holdings": [],
      "zeroDeductionsVerified": true,
      "contractPenalty": "absent",
      "contractPenaltyEvidence": "contract clause"
    },
    "contractId": "QA-V104-DEC018-CLOUD-20261228",
    "reviewEpoch": 1,
    "phase": "before_delivery",
    "asOf": "2026-12-17",
    "noticeDate": null,
    "demandDate": null,
    "journal": {
      "contractId": "QA-V104-DEC018-CLOUD-20261228",
      "asOf": "2026-12-17",
      "verified": true,
      "payments": [
        {
          "id": "a",
          "bankId": "a",
          "kind": "advance",
          "amount": 5000000,
          "date": "2026-12-01",
          "contractId": "QA-V104-DEC018-CLOUD-20261228",
          "document": "a",
          "line": "1",
          "verified": true
        }
      ]
    },
    "deadline": null,
    "claims": null
  },
  "fields": {
    "recipient": "QA-V104-DEC018-CLOUD-20261228",
    "sender": "QA",
    "contract": "QA-V104-DEC018-CLOUD-20261228",
    "work": "QA V104 synthetic",
    "facts": "QA synthetic",
    "basisEvidence": "QA evidence",
    "requisites": "QA",
    "attachments": "QA",
    "date": "2026-12-17",
    "signature": "QA"
  }
};
const sha256 = value => createHash('sha256').update(value).digest('hex');
export function startV104CloudQA(){
 let proof = {result:'FI019_V104_CLOUD_PENDING',release:false,sale:false};
 createServer((req,res)=>{if(req.url!=='/'){res.statusCode=404;res.end();return;}res.setHeader('content-type','application/json');res.end(JSON.stringify(proof));}).listen(Number(process.env.PORT)||10000,'0.0.0.0');
 void (async()=>{
  const commit=process.env.RENDER_GIT_COMMIT??null;
  try {
   const connection=process.env.FI019_V101_APP_URL;
   assert(connection,'QA_APP_URL_REQUIRED');
   const url=new URL(connection);
   assert.equal(decodeURIComponent(url.username),'fi019_v101_app_login');
   assert.match(url.hostname,/^[a-z0-9.-]+\\.neon\\.tech$/);
   const pool={async query(query,params=[]){
    const response=await fetch('https://'+url.hostname+'/sql',{method:'POST',headers:{'Content-Type':'application/json','Neon-Connection-String':connection},body:JSON.stringify({query,params}),signal:AbortSignal.timeout(20000),redirect:'error'});
    if(!response.ok)throw Error('QA_SQL_HTTP_'+response.status);
    const result=await response.json();if(!Array.isArray(result.rows))throw Error('QA_SQL_ROWS');return result;
   }};
   const identity=(await pool.query('SELECT current_user::text AS role,session_user::text AS login')).rows[0];
   assert.equal(identity.role,'fi019_v101_app_login');assert.equal(identity.login,'fi019_v101_app_login');
   const draft=await createAdapter(pool)(request);
   assert.equal(draft.release,false);assert.equal(draft.sale,false);
   proof={result:draft.finalReview==='internal_qa_v104_linked'&&draft.status==='draft'?'FI019_V104_CLOUD_E2E_PASS':'FI019_V104_CLOUD_E2E_FAIL',commit,identity,status:draft.status,reason:draft.reason??null,finalReview:draft.finalReview??null,documentHash:draft.documentHash??null,textSha256:typeof draft.text==='string'?sha256(draft.text):null,balance:draft.balance??null,release:draft.release,sale:draft.sale};
  }catch{proof={result:'FI019_V104_CLOUD_E2E_FAIL',commit,reason:'QA_CONNECTION_OR_ASSERTION',release:false,sale:false};}
  console.log(JSON.stringify(proof));
 })();
}
