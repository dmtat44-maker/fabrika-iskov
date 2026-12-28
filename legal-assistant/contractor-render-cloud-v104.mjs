import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {createAdapter} from './contractor-adapter-v10.4.mjs';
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
class QaError extends Error {
 constructor(code){super(code);this.code=code;}
}
const requireQA=(condition,code)=>{if(!condition)throw new QaError(code);};
export function startV104CloudQA(){
 let proof={result:'FI019_V104_CLOUD_PENDING',release:false,sale:false};
 createServer((req,res)=>{if(req.url!=='/'){res.statusCode=404;res.end();return;}res.setHeader('content-type','application/json');res.end(JSON.stringify(proof));}).listen(Number(process.env.PORT)||10000,'0.0.0.0');
 void (async()=>{
  const commit=process.env.RENDER_GIT_COMMIT??null;
  let stage='QA_CONFIGURATION', sqlFailure=null, identity=null;
  try {
   const connection=process.env.FI019_V101_APP_URL;
   requireQA(connection,'QA_APP_URL_REQUIRED');
   let url;
   try{url=new URL(connection);}catch{throw new QaError('QA_APP_URL_INVALID');}
   requireQA(['postgres:','postgresql:'].includes(url.protocol),'QA_APP_URL_PROTOCOL');
   let login;
   try{login=decodeURIComponent(url.username);}catch{throw new QaError('QA_APP_URL_USERNAME_INVALID');}
   requireQA(login==='fi019_v101_app_login','QA_APP_URL_ROLE_MISMATCH');
   requireQA(/^[a-z0-9.-]+\.neon\.tech$/.test(url.hostname),'QA_APP_URL_HOST_INVALID');
   const pool={async query(query,params=[]){
    try{
     let response;
     try {response=await fetch('https://'+url.hostname+'/sql',{method:'POST',headers:{'Content-Type':'application/json','Neon-Connection-String':connection},body:JSON.stringify({query,params}),signal:AbortSignal.timeout(20000),redirect:'error'});}
     catch(error){throw new QaError(error.name==='TimeoutError'?'QA_SQL_TIMEOUT':'QA_SQL_NETWORK');}
     requireQA(response.ok,'QA_SQL_HTTP_'+response.status);
     let result;
     try{result=await response.json();}catch{throw new QaError('QA_SQL_JSON_INVALID');}
     requireQA(Array.isArray(result.rows),'QA_SQL_ROWS_INVALID');
     return result;
    }catch(error){sqlFailure=error instanceof QaError?error.code:'QA_SQL_UNEXPECTED';throw error;}
   }};
   stage='QA_ROLE_QUERY';
   const rows=(await pool.query('SELECT current_user::text AS role,session_user::text AS login')).rows;
   stage='QA_ROLE_CHECK';
   requireQA(rows.length===1,'QA_ROLE_ROWS_INVALID');
   requireQA(rows[0].role==='fi019_v101_app_login','QA_CURRENT_ROLE_MISMATCH');
   requireQA(rows[0].login==='fi019_v101_app_login','QA_SESSION_ROLE_MISMATCH');
   identity=rows[0];
   stage='QA_ADAPTER_EXECUTION';
   const draft=await createAdapter(pool)(request);
   requireQA(draft.release===false&&draft.sale===false,'QA_ADAPTER_RELEASE_SALE_INVALID');
   const linked=draft.finalReview==='internal_qa_v104_linked'&&draft.status==='draft';
   if(linked)requireQA(/^[0-9a-f]{64}$/.test(draft.documentHash)&&typeof draft.text==='string','QA_ADAPTER_DOCUMENT_INVALID');
   proof={result:linked?'FI019_V104_CLOUD_E2E_PASS':'FI019_V104_CLOUD_E2E_FAIL',commit,stage,identity,status:draft.status,reason:sqlFailure??draft.reason??(linked?null:'QA_ADAPTER_NOT_LINKED'),finalReview:draft.finalReview??null,documentHash:draft.documentHash??null,textSha256:typeof draft.text==='string'?sha256(draft.text):null,balance:draft.balance??null,release:false,sale:false};
  }catch(error){proof={result:'FI019_V104_CLOUD_E2E_FAIL',commit,stage,identity,reason:error instanceof QaError?error.code:stage+'_UNEXPECTED',release:false,sale:false};}
  console.log(JSON.stringify(proof));
 })();
}
