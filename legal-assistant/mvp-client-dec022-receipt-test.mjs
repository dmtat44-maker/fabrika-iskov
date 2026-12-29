import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createClient} from './mvp-client-v01.mjs';
import {renderDocx} from './mvp-client-docx.mjs';
const id='46e72abf-62ab-479d-969c-2470e189eef2',owner='101';
const bytes=renderDocx('Синтетический текст','ТЕСТОВЫЙ ОБРАЗЕЦ. НЕ ДЛЯ ПРИМЕНЕНИЯ');const hash=createHash('sha256').update(bytes).digest('hex');
const state={orders:{[id]:{owner,status:'document_ready',paymentId:'test',docx:bytes.toString('base64'),docxHash:hash,events:{}}}};
let sent=0;let corrupt=false;
const client=createClient({store:{transact:fn=>fn(state)},pool:{query:async()=>{throw Error('not called');}},renderDocx,transport:{async sendTestDocument(who,document,name){assert.equal(who,owner);assert.deepEqual(document,bytes);return{message_id:++sent,chat:{id:101},file_unique_id:'synthetic-unique-id',file_name:name,file_size:bytes.length,docxHash:corrupt?'wrong':hash};}},allowedOwners:new Set([owner]),reviewLookup:async()=>null});
const first=await client.deliver(owner,id,'event1');assert.equal(first.fileUniqueId,'synthetic-unique-id');assert.equal(first.docxHash,hash);assert.equal(first.fileSize,bytes.length);assert.equal(first.fileName,`Pretenziya_vozvrat_avansa_${id}.docx`);
assert.deepEqual(await client.deliver(owner,id,'event1'),first);assert.equal(sent,1);
const again=await client.deliver(owner,id,'event2');assert.equal(again.docxHash,first.docxHash);assert.equal(again.fileUniqueId,first.fileUniqueId);assert.notEqual(again.messageId,first.messageId);
corrupt=true;assert.equal((await client.deliver(owner,id,'event3')).status,'delivery_uncertain');await assert.rejects(client.deliver(owner,id,'event4'),/delivery_state/);
console.log('PASS changed receipt persistence, duplicate event, repeat document hash, mismatched receipt fail-closed (synthetic transport)');

