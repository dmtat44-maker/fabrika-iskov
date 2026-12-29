import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {requestDigest} from './contractor-calculation-v10.mjs';
import {createClient,product,questions,screens,requiredGroups,assessAnswers,mapToAdapter,kopecks,testTerms} from './mvp-client-v01.mjs';
import {renderDocx} from './mvp-client-docx.mjs';
const f=JSON.parse((await readFile(process.argv[2],'utf8')).replace(/^\uFEFF/,'')).fixture;
const a={A01:'Предпринимательских',A02:'Организация',A03:'2026-12-01',A04:'Письменный договор',A05:'QA V104 synthetic',A06:'100000',A07:'50000',A08:'2026-12-01',A09:'Да',A10:'2026-12-17',A11:'Нет',A12:'Нет',A13:'Отказываюсь от договора',A14:'Нет',A15:'Нет',A16:'Нет',A17:'Нет',A18:'Нет',A19:'Нет'};
const confirmed=requestDigest({answers:a,groups:{}});
const review={answersHash:confirmed,verified:true,reviewEpoch:1,contractId:f.input.contractId,asOf:f.input.asOf,fields:f.fields,facts:f.input.facts,journal:f.input.journal};
const state={orders:{},updates:{},payments:{},tickets:{}};
let tail=Promise.resolve();const store={transact(fn){const next=tail.then(()=>fn(state));tail=next.catch(()=>{});return next;}};
const pool={async query(sql,args){if(sql.includes('case_decisions'))return {rows:[{status:'qualified',template_hash:f.templateHash,input_hash:f.q.inputHash,request_hash:f.q.requestHash,reviewer:'fi019_v101_facts_login',record_ref:f.q.recordRef,facts:f.q,review_epoch:1}]};if(sql.includes('snapshots'))return {rows:[{body:f.draft}]};if(sql.includes('reserve_checked'))return {rows:[{decision:'reserved'}]};if(sql.includes('checked_money'))return {rows:[{principal:5000000,interest:0,penalty:0,losses:0}]};throw Error('unexpected SQL');}};
const sent=[];let failDelivery=false;const transport={async sendTestDocument(owner,bytes,filename){if(failDelivery)throw Error('simulated timeout');sent.push({owner,hash:createHash('sha256').update(bytes).digest('hex'),filename});return {message_id:sent.length,chat:{id:owner}};}};
const client=createClient({store,pool,renderDocx,transport,allowedOwners:new Set(['101','102']),reviewLookup:async()=>review});
const checks=[];function check(n,label){checks.push({criterion:n,scope:'local',result:'PASS',label});console.log('PASS '+n+' '+label);}
assert.equal(product.code,'contractor_advance');assert.equal(Object.keys(screens).length,12);check(1,'catalog and screens');
assert.equal(Object.keys(questions).length,19);assert.deepEqual(requiredGroups({...a,A08:'Несколько платежей',A16:'Да',A11:'Частично',A14:'Да',A15:'Да',A17:'Да'},true),[1,2,3,4,5,6,7]);assert.equal(kopecks('12,34'),1234);check(2,'questionnaire groups');
assert.equal(mapToAdapter(a,{},null).status,'manual_review');assert.equal((await client.qualify('101',a,{})).status,'applicable_qa');check(3,'existing adapter via captured QA snapshot and simulated SQL');
assert.equal(assessAnswers({...a,A18:'Да'}).status,'not_applicable');assert.equal(assessAnswers({...a,A17:'Не знаю'}).status,'manual_review');check(4,'denial');
await assert.rejects(client.createOrder('101',a,{},'incorrect','u1'),/confirmation_required/);check(5,'confirmation');
const id=await client.createOrder('101',a,{},confirmed,'u1');assert.equal(await client.createOrder('101',a,{},confirmed,'u1'),id);check(6,'synthetic order and update idempotency');
const evt={provider:'qa_simulator',amount:testTerms.amount,currency:testTerms.currency,owner:'101',orderId:id};
assert.equal(await client.payment('101',id,{...evt,id:'declined',status:'declined'}),'checkout_ready');check(8,'declined');
assert.equal(await client.payment('101',id,{...evt,id:'uncertain',status:'uncertain'}),'payment_pending');await assert.rejects(client.payment('101',id,{...evt,id:'new',status:'confirmed'}),/payment_reconciliation_required/);check(10,'uncertainty');
const success={...evt,id:'success',status:'confirmed',reconciles:'uncertain'};assert.equal(await client.payment('101',id,success),'paid');check(7,'confirmed simulated payment');assert.equal(await client.payment('101',id,success),'paid');check(9,'duplicate payment');
await client.generate('101',id);const bytes=Buffer.from(state.orders[id].docx,'base64');await writeFile(process.argv[3],bytes);check(11,'real local DOCX');assert.equal(createHash('sha256').update(bytes).digest('hex'),state.orders[id].docxHash);check(12,'DOCX SHA256');
await assert.rejects(client.get('102',id),/access_denied/);check(15,'cross-owner');
const first=await client.deliver('101',id,'d1');assert.equal(first.status,'delivered');assert.deepEqual(await client.deliver('101',id,'d1'),first);assert.equal(sent.length,1);assert.equal(sent[0].filename,`Pretenziya_vozvrat_avansa_${id}.docx`);const again=await client.deliver('101',id,'d2');assert.equal(first.docxHash,again.docxHash);check(14,'repeat same bytes via simulated transport');
failDelivery=true;assert.equal((await client.deliver('101',id,'d3')).status,'delivery_uncertain');await assert.rejects(client.deliver('101',id,'d4'),/delivery_state/);check(16,'delivery uncertainty');
const id2=await client.createOrder('101',a,{},confirmed,'u2');await client.payment('101',id2,{...evt,orderId:id2,id:'second',status:'confirmed'});await client.refund('101',id2,'r1');const refund={provider:'qa_simulator',amount:testTerms.amount,currency:testTerms.currency,orderId:id2,operationId:'refund-qa-1'};assert.equal((await client.confirmRefund('101',id2,'r2',refund)).status,'refunded');assert.deepEqual(await client.confirmRefund('101',id2,'r2',refund),{status:'refunded',operationId:'refund-qa-1',amount:100});check(18,'simulated refund');
assert.throws(()=>client.realPayment(),/commercial_payment_blocked/);assert.throws(()=>client.realDelivery(),/commercial_delivery_blocked/);check(20,'server operation gates');
await writeFile(process.argv[4],JSON.stringify({checks,transport:'simulated',docxHash:state.orders[id].docxHash},null,2));




