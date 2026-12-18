// Isolated startup QA; no public route, no client data, no writes.
import pg from 'pg';
import assert from 'node:assert/strict';
import {createAdapter,release} from './contractor-adapter-v07.mjs';
import {getTrustedRates} from './contractor-cbr-v07.mjs';
export async function startupV07QA(){
 const hash='4343eb33ca078fcc4a7b07a0896394eb610f139c388c5e8b26341ccbf38e7581';
 const url=new URL(process.env.FI019_V05_QA_DATABASE_URL||'postgresql://invalid:invalid@localhost/invalid');
 if(url.username!=='fi019_v05_qa'||url.hostname!==process.env.FI019_TEST_DB_HOST)throw Error('db_guard');
 const pool=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
 const identity=await pool.query("SELECT current_user,has_table_privilege(current_user,'fi_legal_factory.kit_versions','SELECT') AS direct_read,has_table_privilege(current_user,'fi_legal_factory.legal_reviews','INSERT') AS self_approve");
 assert.equal(identity.rows[0].current_user,'fi019_v05_qa');assert.equal(identity.rows[0].direct_read,false);assert.equal(identity.rows[0].self_approve,false);
 const wrong=await pool.query('SELECT * FROM fi_legal_factory.read_v07_qa($1)',['0'.repeat(64)]);assert.equal(wrong.rows.length,0);
 const config={branch:'br-frosty-bar-bhvdo1yn',topic:'contractor_advance',version:7,hash};
 const prepare=createAdapter(pool,config);
 const facts={qualified:true,specialCalendar:false,specialContract:false,contractPenalty:'absent',contractPenaltyEvidence:'QA clause',disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,holdings:[],zeroDeductionsVerified:true};
 const payments=[{id:'a',bankId:'a',document:'a',line:'1',contractId:'QA',date:'2026-12-01',amount:6000000,kind:'advance',verified:true}];
 const fields={recipient:'QA адресат',sender:'QA отправитель',contract:'QA',work:'QA работа',facts:'QA обстоятельства',basisEvidence:'QA evidence',requisites:'QA реквизиты',attachments:'QA приложения',date:'2026-12-17',signature:'QA подпись'};
 let count=0;
 for(const mode of ['consumer_delay','consumer_voluntary','general_delay','general_voluntary'])for(const phase of ['before_delivery','after_delivery']){
 const pre=phase==='before_delivery';
 const input={facts:{...facts,mode,deliveryConfirmed:!pre},contractId:'QA',phase,asOf:fields.date,noticeDate:pre?null:'2026-12-02',demandDate:pre?null:'2026-12-04',journal:{contractId:'QA',asOf:fields.date,verified:true,payments},deadline:pre?null:mode==='consumer_delay'?{regime:'federal_five_day',rule:'article31',days:10}:{regime:'federal_five_day',rule:'article314',article314Applicable:true,days:7},claims:pre?null:{penalties:[],interests:[],losses:[]}};
 const r=await prepare({input,fields});assert.equal(r.status,'draft');assert.equal(r.balance,6000000);assert.equal(r.release,false);assert.equal(r.sale,false);assert.equal(r.templateHash,hash);assert.ok(r.text.endsWith('QA подпись'));assert.equal(/[{}\[\]<>]/u.test(r.text),false);count++;
 }
 const interestInput={facts:{...facts,mode:'general_delay',deliveryConfirmed:true},contractId:'QA',phase:'after_delivery',asOf:'2026-12-17',noticeDate:'2026-12-06',demandDate:'2026-12-07',journal:{contractId:'QA',asOf:'2026-12-17',verified:true,payments:[{...payments[0],amount:5000000}]},deadline:{regime:'federal_five_day',rule:'article314',article314Applicable:true,days:7},claims:{penalties:[],losses:[],interests:[{id:'i',document:'interest',line:'1',contractId:'QA',eligible:true,breachId:'money',basis:'395',startVerified:true,start:'2026-12-15',end:'2026-12-17'}]}};
 const calculated=await prepare({input:interestInput,fields});assert.equal(calculated.status,'draft',calculated.reason);assert.equal(calculated.interest,5753);assert.equal(calculated.balance,5000000);assert.equal(calculated.release,false);assert.equal(calculated.sale,false);assert.ok(calculated.text.includes('57,53'));console.log('FI019_V07_INTEREST_QA PASS live_neon=true live_cbr=true principal_kopecks=5000000 interest_kopecks=5753 release=false sale=false');
 const full=structuredClone(interestInput);full.journal.payments.push({...payments[0],id:'r',bankId:'r',document:'r',kind:'refund',date:'2026-12-15',amount:5000000});
 const f=await prepare({input:full,fields});assert.equal(f.status,'draft',f.reason);assert.equal(f.interest,1918);assert.equal(f.interestDetails.end,'2026-12-15');console.log('FI019_V07_PAYOFF_QA PASS interest=1918 actual_end=2026-12-15');
 const {serverCalendar}=await import('./contractor-calendar-v07.mjs');assert.equal(Object.keys(serverCalendar('2025-12-22',10)).at(-1),'2026-01-12');
 const holiday=await getTrustedRates('2026-05-09','2026-05-11');assert.deepEqual(holiday.rates,[{from:'2026-05-09',rateBps:1450}]);console.log('FI019_V07_HOLIDAY_QA PASS due=2026-01-12 holiday_rate=1450');
 const forged=structuredClone(interestInput);forged.claims.interests[0].rates=[{from:'2026-12-15',rateBps:1600}];assert.equal((await prepare({input:forged,fields})).reason,'client_rate_override');
 const historical=structuredClone(interestInput);
 historical.asOf='2026-04-28';historical.noticeDate='2026-04-15';historical.demandDate='2026-04-16';historical.journal.asOf=historical.asOf;
 historical.journal.payments=[{...payments[0],date:'2026-04-01',amount:5000000},{...payments[0],id:'r',bankId:'r',document:'r',date:'2026-04-27',kind:'refund',amount:2500000}];
 historical.claims.interests[0].start='2026-04-24';historical.claims.interests[0].end=historical.asOf;
 const h=await prepare({input:historical,fields:{...fields,date:historical.asOf}});
 assert.equal(h.status,'draft',h.reason);assert.equal(h.interest,9144);assert.equal(h.balance,2500000);assert.equal(h.release,false);assert.equal(h.sale,false);assert.ok(h.text.includes('91,44'));
 assert.deepEqual(h.interestDetails.rates,[{from:'2026-04-24',rateBps:1500},{from:'2026-04-27',rateBps:1450}]);assert.match(h.interestDetails.responseSha256,/^[a-f0-9]{64}$/);
 console.log('FI019_V07_HISTORICAL_QA PASS weekend=true transition=1500/1450 partial=2500000 balance=2500000 interest=9144 response_sha256='+h.interestDetails.responseSha256);
 assert.equal(release().release,false);
 console.log('FI019_V07_NEON_QA PASS templates='+count+' wrong_hash=denied direct_read=denied self_approve=denied release=denied hash='+hash);
 }finally{await pool.end()}
 try{
 const r=await getTrustedRates('2026-12-15','2026-12-17');
 assert.equal(r.rates.at(-1).rateBps,1400);
 console.log('FI019_V07_CBR_QA PASS actual_https=true period=2026-12-15/2026-12-17 rate_bps=1400');
 }catch(e){console.log('FI019_V07_CBR_QA FAIL '+(String(e.message).replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,80)))}
}
