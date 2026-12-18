// Isolated startup QA; no public route, no client data, no writes.
import pg from 'pg';
import assert from 'node:assert/strict';
import {createAdapter,release} from './contractor-adapter-v08.mjs';
import {fixtures,syntheticProvider} from './contractor-qa-fixtures-v08.mjs';
import {getTrustedRates} from './contractor-cbr-v08.mjs';
export async function startupV08QA(){
 const hash='42bdc92c76dea2ef8bc21adea3f473d37d1d00fad477d90a2ed6e187ec7c9ed3';
 const url=new URL(process.env.FI019_V05_QA_DATABASE_URL||'postgresql://invalid:invalid@localhost/invalid');
 if(url.username!=='fi019_v05_qa'||url.hostname!==process.env.FI019_TEST_DB_HOST)throw Error('db_guard');
 const pool=new pg.Pool({connectionString:url.href,max:1,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
 const identity=await pool.query("SELECT current_user,has_table_privilege(current_user,'fi_legal_factory.kit_versions','SELECT') AS direct_read,has_table_privilege(current_user,'fi_legal_factory.legal_reviews','INSERT') AS self_approve");
 assert.equal(identity.rows[0].current_user,'fi019_v05_qa');assert.equal(identity.rows[0].direct_read,false);assert.equal(identity.rows[0].self_approve,false);
 const wrong=await pool.query('SELECT * FROM fi_legal_factory.read_v08_qa($1)',['0'.repeat(64)]);assert.equal(wrong.rows.length,0);
 const config={branch:'br-frosty-bar-bhvdo1yn',topic:'contractor_advance',version:8,hash};
 const adapter=createAdapter(pool,config,syntheticProvider);
 const prepare=({input,fields})=>adapter({input:fixtures(input),fields});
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
 const q={input:fixtures(interestInput),fields};
 const noProvider=createAdapter(pool,config);
 assert.equal((await noProvider(q)).reason,'server_qualification_required');
 assert.equal((await noProvider({...q,qualification:{caseFacts:'checked'}})).reason,'request_schema');
 const work={...interestInput,facts:{...facts,mode:'consumer_delay',deliveryConfirmed:true},noticeDate:'2026-12-02',demandDate:'2026-12-04',deadline:{regime:'federal_five_day',rule:'article31',days:10},workEvents:{plannedStart:'2026-11-25',actualStart:'2026-11-25',plannedEnd:'2026-11-29',actualEnd:null,changedDemand:null,evidence:'QA contract'},claims:{interests:[],losses:[],penalties:[{id:'p',document:'calc',line:'1',contractId:'QA',eligible:true,priceVerified:true,pricePlace:'QA',priceDate:'2026-12-17',priceAssessmentBasis:'as_of_draft',priceEvidence:'QA estimate',breachId:'work',breach:'work_end',price:10000000,priorUsed:0,rateBps:300,limitEvidence:'QA',periodVerified:true,start:'2026-12-01',end:'2026-12-02',unit:'day',previousPeriods:[]}]}};
 const w=await prepare({input:work,fields});assert.equal(w.status,'draft',w.reason);assert.equal(w.penalty,600000);assert.equal(w.workPeriod.adjusted,'2026-11-30');
 const separate=structuredClone(work);Object.assign(separate.claims.penalties[0],{price:2000000,priceBasis:{workId:'QA-work',scope:'separate',orderPrice:10000000,workPrice:2000000,noSeparatePrice:false}});
 const sp=await prepare({input:separate,fields});assert.equal(sp.status,'draft',sp.reason);assert.equal(sp.penalty,120000);
 separate.claims.penalties[0].price=10000000;assert.equal((await prepare({input:separate,fields})).status,'review');
 const completed=structuredClone(work);completed.workEvents.actualEnd='2026-11-30';assert.equal((await prepare({input:completed,fields})).status,'review');
 console.log('FI019_V08_FIXES_QA PASS adjusted_due=2026-11-30 whole_order_penalty=600000 separate_work_penalty=120000 wrong_price=review timely_end=review missing_qualification=review forged_qualification=denied');
 const calculated=await prepare({input:interestInput,fields});assert.equal(calculated.status,'draft',calculated.reason);assert.equal(calculated.interest,5753);assert.equal(calculated.balance,5000000);assert.equal(calculated.release,false);assert.equal(calculated.sale,false);assert.ok(calculated.text.includes('57,53'));console.log('FI019_V08_INTEREST_QA PASS live_neon=true live_cbr=true principal_kopecks=5000000 interest_kopecks=5753 release=false sale=false');
 const full=structuredClone(interestInput);full.journal.payments.push({...payments[0],id:'r',bankId:'r',document:'r',kind:'refund',date:'2026-12-15',amount:5000000});
 const f=await prepare({input:full,fields});assert.equal(f.status,'draft',f.reason);assert.equal(f.interest,1918);assert.equal(f.interestDetails.end,'2026-12-15');console.log('FI019_V08_PAYOFF_QA PASS interest=1918 actual_end=2026-12-15');
 const {serverCalendar}=await import('./contractor-calendar-v08.mjs');assert.equal(Object.keys(serverCalendar('2025-12-22',10)).at(-1),'2026-01-12');
 const holiday=await getTrustedRates('2026-05-09','2026-05-11');assert.deepEqual(holiday.rates,[{from:'2026-05-09',rateBps:1450}]);console.log('FI019_V08_HOLIDAY_QA PASS due=2026-01-12 holiday_rate=1450');
 const forged=structuredClone(interestInput);forged.claims.interests[0].rates=[{from:'2026-12-15',rateBps:1600}];assert.equal((await prepare({input:forged,fields})).reason,'client_rate_override');
 const historical=structuredClone(interestInput);
 historical.asOf='2026-04-28';historical.noticeDate='2026-04-15';historical.demandDate='2026-04-16';historical.journal.asOf=historical.asOf;
 historical.journal.payments=[{...payments[0],date:'2026-04-01',amount:5000000},{...payments[0],id:'r',bankId:'r',document:'r',date:'2026-04-27',kind:'refund',amount:2500000}];
 historical.claims.interests[0].start='2026-04-24';historical.claims.interests[0].end=historical.asOf;
 const h=await prepare({input:historical,fields:{...fields,date:historical.asOf}});
 assert.equal(h.status,'draft',h.reason);assert.equal(h.interest,9144);assert.equal(h.balance,2500000);assert.equal(h.release,false);assert.equal(h.sale,false);assert.ok(h.text.includes('91,44'));
 assert.deepEqual(h.interestDetails.rates,[{from:'2026-04-24',rateBps:1500},{from:'2026-04-27',rateBps:1450}]);assert.match(h.interestDetails.responseSha256,/^[a-f0-9]{64}$/);
 console.log('FI019_V08_HISTORICAL_QA PASS weekend=true transition=1500/1450 partial=2500000 balance=2500000 interest=9144 response_sha256='+h.interestDetails.responseSha256);
 assert.equal(release().release,false);
 console.log('FI019_V08_NEON_QA PASS templates='+count+' wrong_hash=denied direct_read=denied self_approve=denied release=denied hash='+hash);
 }finally{await pool.end()}
 try{
 const r=await getTrustedRates('2026-12-15','2026-12-17');
 assert.equal(r.rates.at(-1).rateBps,1400);
 console.log('FI019_V08_CBR_QA PASS actual_https=true period=2026-12-15/2026-12-17 rate_bps=1400');
 }catch(e){console.log('FI019_V08_CBR_QA FAIL '+(String(e.message).replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,80)))}
}

