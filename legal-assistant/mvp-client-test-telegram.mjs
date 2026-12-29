import {createHash} from 'node:crypto';
import {isDocx} from './mvp-client-docx.mjs';
const expected='fabrikaIskovTestBot'.toLowerCase();
const expectedWebhooks=new Map([
 ['https://br-frosty-bar-bhvdo1yn-fabrika.compute.c-10.eu-central-1.aws.neon.tech/telegram','qa-fabrika'],
 ['https://br-frosty-bar-bhvdo1yn-fi013test.compute.c-10.eu-central-1.aws.neon.tech/webhook-test','qa-fi013test']
]);
const failure=code=>{throw Error(code);};
// Only the explicitly supplied TEST token is accepted. No secret or Telegram error body is logged.
export function createTestTelegram({token,chatId,fetcher=fetch}){
 if(typeof token!=='string'||!/^\d{1,16}:[A-Za-z0-9_-]{20,128}$/.test(token))failure('TEST_TOKEN_REQUIRED');
 const chat=String(chatId??'');
 async function call(method,body){
  let response;try{response=await fetcher('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',body:body??new URLSearchParams(),redirect:'error',signal:AbortSignal.timeout(20000)});}catch{failure('TEST_TELEGRAM_NETWORK');}
  if(!response.ok)failure('TEST_TELEGRAM_HTTP_'+response.status);
  let json;try{json=await response.json();}catch{failure('TEST_TELEGRAM_INVALID_RESPONSE');}
  if(json?.ok!==true||!json.result)failure('TEST_TELEGRAM_API_ERROR');return json.result;
 }
 async function inspect(){
  const me=await call('getMe');
  if(me.is_bot!==true||String(me.username??'').toLowerCase()!==expected||!Number.isSafeInteger(me.id))failure('TEST_BOT_IDENTITY_MISMATCH');
  const webhook=await call('getWebhookInfo');
  const target=expectedWebhooks.get(webhook.url)??(webhook.url===''?'unbound':'unrecognized');
  return {bot:me.username,botId:me.id,webhookTarget:target,pendingUpdateCount:Number.isSafeInteger(webhook.pending_update_count)?webhook.pending_update_count:null};
 }
 return {inspect,async sendTestDocument(owner,bytes,filename){
  if(!/^[1-9]\d{0,15}$/.test(chat)||!Number.isSafeInteger(Number(chat)))failure('TEST_PRIVATE_CHAT_REQUIRED');
  if(String(owner)!==chat||!isDocx(bytes)||!bytes.includes(Buffer.from('ТЕСТОВЫЙ ОБРАЗЕЦ. НЕ ДЛЯ ПРИМЕНЕНИЯ'))||!/^Pretenziya_vozvrat_avansa_[a-f0-9-]{36}\.docx$/.test(filename))failure('TEST_DOCUMENT_GUARD');
  const identity=await inspect();if(!['qa-fabrika','qa-fi013test'].includes(identity.webhookTarget))failure('TEST_WEBHOOK_NOT_ISOLATED');
  const form=new FormData();form.set('chat_id',chat);form.set('caption','ТЕСТОВЫЙ ОБРАЗЕЦ. НЕ ДЛЯ ПРИМЕНЕНИЯ');form.set('document',new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}),filename);
  const receipt=await call('sendDocument',form);
  if(!Number.isSafeInteger(receipt.message_id)||String(receipt.chat?.id)!==chat||receipt.chat?.type!=='private'||receipt.document?.file_name!==filename||receipt.document?.file_size!==bytes.length||typeof receipt.document?.file_unique_id!=='string')failure('TEST_RECEIPT_INVALID');
  return {message_id:receipt.message_id,chat:{id:receipt.chat.id,type:'private'},file_unique_id:receipt.document.file_unique_id,file_name:filename,file_size:bytes.length,docxHash:createHash('sha256').update(bytes).digest('hex')};
 }};
}


