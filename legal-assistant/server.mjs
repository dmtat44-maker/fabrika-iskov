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
server.requestTimeout=10000;server.listen(Number(process.env.PORT)||10000,'0.0.0.0');
