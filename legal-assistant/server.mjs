import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {timingSafeEqual} from 'node:crypto';
import pg from 'pg';
import {topicCodes} from './classifier.mjs';
const url=new URL(process.env.FI019_DATABASE_URL||'postgresql://invalid:invalid@localhost/invalid');
if(url.username!=='fi019_api'||url.hostname!==process.env.FI019_TEST_DB_HOST)throw Error('Test database guard');
const pool=new pg.Pool({connectionString:url.href,max:3,connectionTimeoutMillis:5000,statement_timeout:5000});
const auth=process.env.FI019_QA_TOKEN||'';
if(auth.length<32)throw Error('QA authorization missing');
const files={'/':'index.html','/index.html':'index.html','/core.mjs':'core.mjs','/catalog.mjs':'catalog.mjs','/classifier.mjs':'classifier.mjs'};
const reply=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'});res.end(JSON.stringify(data))};
let budget=30,windowStart=Date.now();
const authorized=req=>{const x=Buffer.from(req.headers.authorization||''),y=Buffer.from('Bearer '+auth);return x.length===y.length&&timingSafeEqual(x,y)};
const server=http.createServer(async(req,res)=>{
 try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(req.method==='GET'&&Object.hasOwn(files,path)){const f=files[path];res.writeHead(200,{'Content-Type':f.endsWith('.mjs')?'text/javascript; charset=utf-8':'text/html; charset=utf-8','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});return res.end(await readFile(new URL(f,import.meta.url)))}
 if(path!=='/api/test/register'||req.method!=='POST')return reply(res,404,{error:'not_found'});
 if(!authorized(req))return reply(res,401,{error:'unauthorized'});
 if(Date.now()-windowStart>=60000){windowStart=Date.now();budget=30}
 if(budget--<=0)return reply(res,429,{error:'rate_limit'});
 if(req.headers['content-type']!=='application/json')return reply(res,415,{error:'content_type'});
 let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>256)return reply(res,413,{error:'too_large'})}
 let body;try{body=JSON.parse(raw)}catch{return reply(res,400,{error:'invalid_json'})}
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||!topicCodes.includes(body.code))return reply(res,400,{error:'invalid_code'});
 const result=await pool.query('SELECT * FROM fi_legal_factory.register_topic($1)',[body.code]);
 return reply(res,200,result.rows[0]);
 }catch{return reply(res,503,{error:'service_unavailable'})}
});
server.requestTimeout=10000;
server.listen(Number(process.env.PORT)||10000,'0.0.0.0',async()=>{
 if(process.env.FI019_RUN_V06_QA==='1'||process.env.FI019_RUN_V07_QA==='1'||process.env.FI019_RUN_V08_QA==='1'){try{const {startupV08QA}=await import('./contractor-startup-v08.mjs');await startupV08QA()}catch(e){console.error('FI019_V08_QA FAIL '+String(e.message).replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,120))}}
 if(process.env.FI019_RUN_V06_QA==='1'||process.env.FI019_RUN_V07_QA==='1'){try{const {startupV07QA}=await import('./contractor-startup-v07.mjs');await startupV07QA()}catch(e){console.error('FI019_V07_QA FAIL '+String(e.message).replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,120))}}
 if(process.env.FI019_RUN_V06_QA==='1'){try{const {startupV06QA}=await import('./contractor-startup-v06.mjs');await startupV06QA()}catch(e){console.error('FI019_V06_QA FAIL '+String(e.message).replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,120))}}
 if(process.env.FI019_RUN_V051_QA==='1'){try{const {startupV051QA}=await import('./contractor-startup-v051.mjs');await startupV051QA()}catch(e){console.error('FI019_V051_QA FAIL '+String(e.message).replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,120))}}
 if(process.env.FI019_RUN_CBR_DIAG==='1'){const {inspectCBR}=await import('./contractor-cbr-diagnostic.mjs');await inspectCBR()}
 if(process.env.FI019_RUN_V05_QA==='1'){
  try{const {startupV05QA}=await import('./contractor-startup-v05.mjs');await startupV05QA()}catch(e){console.error('FI019_V05_NEON_QA FAIL '+String(e.message).replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,80))}
 }
 if(process.env.FI019_RUN_STARTUP_QA!=='1')return;
 try{
 const base='http://127.0.0.1:'+server.address().port;
 const before=await pool.query("SELECT coalesce((SELECT hits FROM fi_legal_factory.demand WHERE topic_code='contractor_advance'),0)::int AS hits");
 const call=(body,token=auth)=>fetch(base+'/api/test/register',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(body)});
 const denied=await call({code:'contractor_advance'},'invalid');if(denied.status!==401)throw Error('auth');
 const invalid=await call({code:'not_allowed'});if(invalid.status!==400)throw Error('validation');
 const raw=await call({code:'contractor_advance',query:'synthetic'});if(raw.status!==400)throw Error('raw');
 const responses=await Promise.all(Array.from({length:6},()=>call({code:'contractor_advance'})));
 if(responses.some(r=>r.status!==200))throw Error('http');
 const receipts=await Promise.all(responses.map(r=>r.json()));
 const after=await pool.query("SELECT (SELECT hits FROM fi_legal_factory.demand WHERE topic_code='contractor_advance')::int AS hits,(SELECT count(*) FROM fi_legal_factory.jobs WHERE topic_code='contractor_advance')::int AS jobs");
 if(after.rows[0].hits-before.rows[0].hits!==6||after.rows[0].jobs!==1||new Set(receipts.map(r=>r.hits)).size!==6)throw Error('concurrency');
 console.log('FI019_STARTUP_QA PASS auth=401 invalid=400 raw=400 parallel=6 delta=6 jobs=1');
 }catch(e){console.error('FI019_STARTUP_QA FAIL '+(e.message||'unknown').replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,40));}
});


