import assert from 'node:assert/strict';
import {createTestTelegram} from './mvp-client-test-telegram.mjs';
import {renderDocx} from './mvp-client-docx.mjs';
const token='123456:synthetic_test_token_1234567890',chatId='101',filename='Pretenziya_vozvrat_avansa_46e72abf-62ab-479d-969c-2470e189eef2.docx';
const bytes=renderDocx('Синтетический текст','ТЕСТОВЫЙ ОБРАЗЕЦ. НЕ ДЛЯ ПРИМЕНЕНИЯ');
let calls=[],name='FabrikaIskovTestBot',url='https://br-frosty-bar-bhvdo1yn-fi013test.compute.c-10.eu-central-1.aws.neon.tech/webhook-test',badReceipt=false;
const fetcher=async(uri,options)=>{const method=new URL(uri).pathname.split('/').at(-1);calls.push(method);assert.equal(options.redirect,'error');if(method==='getMe')return Response.json({ok:true,result:{is_bot:true,id:123456,username:name}});if(method==='getWebhookInfo')return Response.json({ok:true,result:{url,pending_update_count:0}});if(method==='sendDocument'){assert.equal(options.body.get('chat_id'),chatId);const part=options.body.get('document');assert.equal(part.name,filename);assert.deepEqual(Buffer.from(await part.arrayBuffer()),bytes);return Response.json({ok:true,result:{message_id:1,chat:{id:badReceipt?102:101,type:'private'},document:{file_name:filename,file_size:bytes.length,file_unique_id:'synthetic-file-id'}}});}throw Error('unexpected api');};
const api=createTestTelegram({token,chatId,fetcher});assert.equal((await api.inspect()).webhookTarget,'qa-fi013test');
await assert.rejects(api.sendTestDocument('102',bytes,filename),/TEST_DOCUMENT_GUARD/);
name='FabrikaIskovBot';await assert.rejects(api.sendTestDocument(chatId,bytes,filename),/TEST_BOT_IDENTITY_MISMATCH/);assert.equal(calls.filter(x=>x==='sendDocument').length,0);
name='FabrikaIskovTestBot';url='https://br-sweet-mouse-bh0z013y-fabrika.compute.c-10.eu-central-1.aws.neon.tech/telegram';await assert.rejects(api.sendTestDocument(chatId,bytes,filename),/TEST_WEBHOOK_NOT_ISOLATED/);assert.equal(calls.filter(x=>x==='sendDocument').length,0);
url='https://br-frosty-bar-bhvdo1yn-fi013test.compute.c-10.eu-central-1.aws.neon.tech/webhook-test';const receipt=await api.sendTestDocument(chatId,bytes,filename);assert.equal(receipt.file_unique_id,'synthetic-file-id');badReceipt=true;await assert.rejects(api.sendTestDocument(chatId,bytes,filename),/TEST_RECEIPT_INVALID/);assert.ok(calls.every(x=>['getMe','getWebhookInfo','sendDocument'].includes(x)));console.log('PASS synthetic Telegram transport: identity, isolated webhook, private owner, same bytes, response validation, no webhook mutation');

