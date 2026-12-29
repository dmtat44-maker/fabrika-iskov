import {createHash} from 'node:crypto';
import {isDocx} from './mvp-client-docx.mjs';
const expected='fabrikaIskovTestBot'.toLowerCase();
const webhook='https://br-frosty-bar-bhvdo1yn-fi013test.compute.c-10.eu-central-1.aws.neon.tech/webhook-test';
const marker='ТЕСТОВЫЙ ОБРАЗЕЦ. НЕ ДЛЯ ПРИМЕНЕНИЯ';
const mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const fail=code=>{throw Error(code);};
const nonempty=value=>typeof value==='string'&&value.length>0;
const sizeStatus=(value,expectedSize)=>value===undefined?'not_reported':Number.isSafeInteger(value)&&value>=0?(value===expectedSize?'match':'mismatch'):'invalid';
const nameStatus=(value,filename)=>value===undefined?'not_reported':value===filename?'exact':value===filename.replaceAll('-','_')?'normalized_uuid_separators':'unexpected';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function createTestTelegram({token,chatId,fetcher=fetch}){
 if(typeof token!=='string'||!/^\d{1,16}:[A-Za-z0-9_-]{20,128}$/.test(token))fail('TEST_TOKEN_REQUIRED');
 const chat=String(chatId??'');
 const requireOwner=owner=>{if(!/^[1-9]\d{0,15}$/.test(chat)||!Number.isSafeInteger(Number(chat))||String(owner)!==chat)fail('TEST_PRIVATE_CHAT_REQUIRED');};
 async function request(url,options,code){
  let response;try{response=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(25000)});}catch{fail(code+'_NETWORK_OR_TIMEOUT');}
  if(!response.ok)fail(code+'_HTTP_'+response.status);return response;
 }
 async function call(method,body){
  const response=await request('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',body:body??new URLSearchParams()},'TEST_TELEGRAM_'+method.toUpperCase());
  let json;try{json=await response.json();}catch{fail('TEST_TELEGRAM_INVALID_RESPONSE');}
  if(json?.ok!==true||json.result===undefined)fail('TEST_TELEGRAM_API_ERROR');return json.result;
 }
 async function inspect(){
  const me=await call('getMe');
  if(me.is_bot!==true||String(me.username??'').toLowerCase()!==expected||!Number.isSafeInteger(me.id))fail('TEST_BOT_IDENTITY_MISMATCH');
  const info=await call('getWebhookInfo');
  if(info.url!==webhook||!Array.isArray(info.allowed_updates)||!info.allowed_updates.includes('message')||!info.allowed_updates.includes('callback_query'))fail('TEST_WEBHOOK_NOT_ISOLATED');
  return {bot:me.username,webhookTarget:'qa-fi013test',message:true,callbackQuery:true};
 }
 function checkMessage(message){
  const metadata={messageIdValid:Number.isSafeInteger(message?.message_id)&&message.message_id>0,recipientMatches:String(message?.chat?.id)===chat,privateChat:message?.chat?.type==='private'};
  if(!metadata.messageIdValid||!metadata.recipientMatches||!metadata.privateChat)fail('TEST_RECEIPT_CHAT_MISMATCH');
  return metadata;
 }
 return {inspect,async sendTestMessage(owner,text,keyboard){
  requireOwner(owner);await inspect();const body=new URLSearchParams({chat_id:chat,text});if(keyboard)body.set('reply_markup',JSON.stringify(keyboard));const message=await call('sendMessage',body);checkMessage(message);return {message_id:message.message_id,privateRecipientVerified:true};
 },async answerCallback(owner,callbackId){requireOwner(owner);if(typeof callbackId!=='string'||!callbackId)fail('TEST_CALLBACK_INVALID');await call('answerCallbackQuery',new URLSearchParams({callback_query_id:callbackId}));},async sendTestDocument(owner,bytes,filename,{onProgress=async()=>{}}={}){
  requireOwner(owner);if(!isDocx(bytes)||!bytes.includes(Buffer.from(marker))||!/^Pretenziya_vozvrat_avansa_[a-f0-9-]{36}\.docx$/.test(filename))fail('TEST_DOCUMENT_GUARD');
  await inspect();const expectedHash=sha(bytes);
  const form=new FormData();form.set('chat_id',chat);form.set('caption',marker);form.set('document',new Blob([bytes],{type:mime}),filename);
  const message=await call('sendDocument',form);const chatMetadata=checkMessage(message);const doc=message.document;
  const metadata={...chatMetadata,documentPresent:!!doc&&typeof doc==='object'&&!Array.isArray(doc),fileName:nameStatus(doc?.file_name,filename),fileSize:sizeStatus(doc?.file_size,bytes.length),fileIdPresent:nonempty(doc?.file_id),fileUniqueIdPresent:nonempty(doc?.file_unique_id),mimeType:doc?.mime_type===undefined?'not_reported':doc.mime_type===mime?'expected':'other'};
  const receipt={messageId:message.message_id,requestedFileName:filename,fileSize:bytes.length,privateRecipientVerified:true,status:'telegram_response_received',metadata,downloadVerified:false,docxHash:null};await onProgress(receipt);
  if(!metadata.documentPresent)fail('TEST_RECEIPT_DOCUMENT_MISSING');
  if(metadata.fileName==='unexpected')fail('TEST_RECEIPT_FILENAME_UNEXPECTED');
  if(!['match','not_reported'].includes(metadata.fileSize))fail('TEST_RECEIPT_SIZE_MISMATCH');
  if(!metadata.fileIdPresent)fail('TEST_RECEIPT_FILE_ID_MISSING');if(!metadata.fileUniqueIdPresent)fail('TEST_RECEIPT_FILE_UNIQUE_ID_MISSING');
  const file=await call('getFile',new URLSearchParams({file_id:doc.file_id}));
  const pathValid=typeof file.file_path==='string'&&/^documents\/[A-Za-z0-9_.-]+$/.test(file.file_path)&&!file.file_path.includes('..');
  receipt.downloadMetadata={pathValid,reportedSize:sizeStatus(file.file_size,bytes.length)};await onProgress(receipt);
  if(!pathValid||!['match','not_reported'].includes(receipt.downloadMetadata.reportedSize))fail('TEST_DOWNLOAD_METADATA_INVALID');
  const response=await request('https://api.telegram.org/file/bot'+token+'/'+file.file_path,{},'TEST_TELEGRAM_DOWNLOAD');
  const returned=Buffer.from(await response.arrayBuffer());receipt.downloadMetadata.actualSizeMatches=returned.length===bytes.length;receipt.downloadMetadata.actualHashMatches=sha(returned)===expectedHash;await onProgress(receipt);
  if(!receipt.downloadMetadata.actualSizeMatches||!receipt.downloadMetadata.actualHashMatches)fail('TEST_DOWNLOAD_HASH_MISMATCH');
  receipt.docxHash=expectedHash;receipt.downloadVerified=true;receipt.status='verified';await onProgress(receipt);return receipt;
 }};
}

