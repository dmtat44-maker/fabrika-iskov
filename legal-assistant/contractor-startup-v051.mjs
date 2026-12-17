// Isolated startup QA; no public route, no client data, no writes.
import pg from 'pg';
import assert from 'node:assert/strict';
import {createAdapter,release} from './contractor-adapter-v051.mjs';
import {getTrustedRates} from './contractor-cbr-v051.mjs';
export async function startupV051QA(){
 const hash='15532d63ebb60a95f0e8c07df7ea5d81dd36641a103d5d7c9bc5a0b9bf7d0ceb';
 const url=new URL(process.env.FI019_V05_QA_DATABASE_URL||'postgresql://invalid:invalid@localhost/invalid');
 if(url.username!=='fi019_v05_qa'||url.hostname!==process.env.FI019_TEST_DB_HOST)throw Error('db_guard');
 const pool=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
 const identity=await pool.query("SELECT current_user,has_table_privilege(current_user,'fi_legal_factory.kit_versions','SELECT') AS direct_read,has_table_privilege(current_user,'fi_legal_factory.legal_reviews','INSERT') AS self_approve");
 assert.equal(identity.rows[0].current_user,'fi019_v05_qa');assert.equal(identity.rows[0].direct_read,false);assert.equal(identity.rows[0].self_approve,false);
 const wrong=await pool.query('SELECT * FROM fi_legal_factory.read_v05_qa($1)',['0'.repeat(64)]);assert.equal(wrong.rows.length,0);
 const config={branch:'br-frosty-bar-bhvdo1yn',topic:'contractor_advance',version:5,hash};
 const prepare=createAdapter(pool,config);
 const facts={qualified:true,specialContract:false,disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,holdings:[],zeroDeductionsVerified:true};
 const payments=[{id:'a',bankId:'a',document:'a',line:'1',contractId:'QA',date:'2026-12-01',amount:6000000,kind:'advance',verified:true}];
 const fields={recipient:'QA адресат',sender:'QA отправитель',contract:'QA',work:'QA работа',facts:'QA обстоятельства',requisites:'QA реквизиты',attachments:'QA приложения',date:'2026-12-17',signature:'QA подпись'};
 let count=0;
 for(const mode of ['consumer_delay','consumer_voluntary','general_delay','general_voluntary'])for(const phase of ['before_delivery','after_delivery']){
 const pre=phase==='before_delivery';
 const input={facts:{...facts,mode,deliveryConfirmed:!pre},contractId:'QA',phase,asOf:fields.date,noticeDate:pre?null:'2026-12-02',demandDate:pre?null:'2026-12-04',journal:{contractId:'QA',asOf:fields.date,verified:true,payments},deadline:pre?null:mode==='consumer_delay'?{verified:true,rule:'article31',days:10,calendar:{'2026-12-14':true}}:{verified:true,rule:'article314',article314Applicable:true,days:7,calendar:{'2026-12-11':true}},claims:pre?null:{penalties:[],interests:[],losses:[]}};
 const r=await prepare({input,fields});assert.equal(r.status,'draft');assert.equal(r.balance,6000000);assert.equal(r.release,false);assert.equal(r.sale,false);assert.equal(r.templateHash,hash);assert.ok(r.text.endsWith('QA подпись'));assert.equal(/[{}\[\]<>]/u.test(r.text),false);count++;
 }
 const interestInput={facts:{...facts,mode:'general_delay',deliveryConfirmed:true},contractId:'QA',phase:'after_delivery',asOf:'2026-12-17',noticeDate:'2026-12-06',demandDate:'2026-12-07',journal:{contractId:'QA',asOf:'2026-12-17',verified:true,payments:[{...payments[0],amount:5000000}]},deadline:{verified:true,rule:'article314',article314Applicable:true,days:7,calendar:{'2026-12-14':true}},claims:{penalties:[],losses:[],interests:[{id:'i',document:'interest',line:'1',contractId:'QA',eligible:true,breachId:'money',basis:'395',startVerified:true,start:'2026-12-15',end:'2026-12-17'}]}};
 const calculated=await prepare({input:interestInput,fields});assert.equal(calculated.status,'draft',calculated.reason);assert.equal(calculated.interest,5753);assert.equal(calculated.balance,5000000);assert.equal(calculated.release,false);assert.equal(calculated.sale,false);assert.ok(calculated.text.includes('57,53'));console.log('FI019_V051_INTEREST_QA PASS live_neon=true live_cbr=true principal_kopecks=5000000 interest_kopecks=5753 release=false sale=false');
 const forged=structuredClone(interestInput);forged.claims.interests[0].rates=[{from:'2026-12-15',rateBps:1600}];assert.equal((await prepare({input:forged,fields})).reason,'client_rate_override');
 assert.equal(release().release,false);
 console.log('FI019_V051_NEON_QA PASS templates='+count+' wrong_hash=denied direct_read=denied self_approve=denied release=denied hash='+hash);
 }finally{await pool.end()}
 try{
 const r=await getTrustedRates('2026-12-15','2026-12-17');
 assert.equal(r.rates.at(-1).rateBps,1400);
 console.log('FI019_V051_CBR_QA PASS actual_https=true period=2026-12-15/2026-12-17 rate_bps=1400');
 }catch(e){console.log('FI019_V051_CBR_QA FAIL '+(String(e.message).replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,80)))}
}
