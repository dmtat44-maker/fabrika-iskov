import {createNeonQaStore} from './mvp-client-neon-store.mjs';
import {createQuestionnaireRouter} from './mvp-client-router.mjs';
import {createClient,testTerms,screens} from './mvp-client-v01.mjs';
import {createQaReviewLookup,qaAnswers} from './mvp-client-qa-review.mjs';
import {createTestTelegram} from './mvp-client-test-telegram.mjs';
import {createFi017Qa} from './mvp-client-fi017-qa.mjs';
import {renderDocx} from './mvp-client-docx.mjs';
const button=(text,callback_data)=>({text,callback_data});
const inline=(...rows)=>({inline_keyboard:rows});
const keyboard=buttons=>({keyboard:buttons.map(text=>[{text}]),resize_keyboard:true});
const reserved=/^\/(?:start|tasks|organizer|hold|resume|reserve)(?:@[A-Za-z0-9_]+)?(?:\s|$)/i;
const explicit=/^\/fi019qa(?:@[A-Za-z0-9_]+)?$/i;
const exit=/^\/fi019end(?:@[A-Za-z0-9_]+)?$/i;
const safeCode=error=>typeof error?.message==='string'&&/^[A-Z0-9_]{3,80}$/.test(error.message)?error.message:'QA_CLIENT_OPERATION_BLOCKED';
// Executed only after the existing fi013test webhook secret and branch gates, and after organizer dispatch.
export function createMvpQaRuntime({pool,scope,token,until,resolveOwner,transportFactory=createTestTelegram}){
 if(!/^qa-v01-integration-final-[a-z0-9-]{1,30}$/.test(scope)||!Number.isFinite(Date.parse(until))||!token)throw Error('QA_CLIENT_CONFIGURATION');
 const store=createNeonQaStore(pool,scope);
 return async function handle(update){
  const from=update.message?.from??update.callback_query?.from,chat=update.message?.chat??update.callback_query?.message?.chat;
  const text=update.message?.text,callback=update.callback_query?.data;
  const requested=typeof text==='string'&&(explicit.test(text)||exit.test(text))||typeof callback==='string'&&/^(fi019|fi017):/.test(callback);
  if(typeof text==='string'&&reserved.test(text)||typeof callback==='string'&&!/^(fi019|fi017):/.test(callback))return false;
  if(!from||chat?.type!=='private'||String(chat.id)!==String(from.id)||from.is_bot===true||!Number.isSafeInteger(update.update_id))return requested;
  const actualOwner=String(await resolveOwner());if(String(from.id)!==actualOwner)return requested;
  const sessionState=await store.transact(state=>({active:state.sessions[actualOwner]?.integrationActive===true,closed:state.qaClosed===true}));const active=sessionState.active;
  if(!requested&&!active)return false;
  if(sessionState.closed||Date.now()>Date.parse(until))return true;
  const transport=transportFactory({token,chatId:actualOwner});await transport.inspect();
  const key='update:'+update.update_id;
  const claimed=await store.transact(state=>{state.integrationEvents??={};if(state.integrationEvents[key])return false;state.integrationEvents[key]={status:'pending'};return true;});
  if(!claimed)return true;
  const allowedOwners=new Set([actualOwner]);
  const client=createClient({store,pool,renderDocx,transport,allowedOwners,reviewLookup:createQaReviewLookup({pool,scope,token})});
  const router=createQuestionnaireRouter({store,allowedOwners,qaAnswers});const fi017=createFi017Qa({store,transport,owner:actualOwner});
  const send=(message,markup)=>transport.sendTestMessage(actualOwner,message,markup);
  const show=screen=>send(screen.text??screen.title??'ТЕСТ. Проверка ситуации.',screen.buttons?keyboard(screen.buttons):undefined);
  const showOrder=async id=>{const o=await client.get(actualOwner,id);const rows=[];if(o.status==='delivered')rows.push([button('Получить повторно','fi019:repeat:'+id)]);if(o.status==='document_ready')rows.push([button('Получить DOCX','fi019:initial:'+id)]);if(o.status==='checkout_ready')rows.push([button('Тестовая оплата','fi019:pay:'+id)]);rows.push([button('Тестовое обращение FI-017','fi017:submit')]);return send('Заказ № '+id+'\nСтатус: '+o.status+'\n'+testTerms.label,inline(...rows));};
  try{
   if(update.callback_query)await transport.answerCallback(actualOwner,update.callback_query.id);
   if(explicit.test(text??'')){
    await store.transact(state=>{state.sessions[actualOwner]={screen:'01',answers:{},groups:{},step:0,integrationActive:true};});
    const result=await router({...update,message:{...update.message,text:'/start'}});await show(result);
   }else if(exit.test(text??'')){
    await store.transact(state=>{if(state.sessions[actualOwner])state.sessions[actualOwner].integrationActive=false;});await send('Тестовая сессия завершена.');
   }else if(!active){throw Error('QA_CLIENT_SESSION_REQUIRED');}
   else if(callback==='fi017:submit'){
    const ticket=await fi017(actualOwner,'integration-final');await send('ТЕСТ FI-017. Статус обращения: '+ticket.status+'; № '+ticket.ticket);
   }else if(typeof callback==='string'){
    const match=/^fi019:(order|pay|initial|repeat):([a-f0-9-]{36})$/.exec(callback);if(!match)throw Error('QA_CALLBACK_INVALID');const [,action,id]=match;
    if(action==='order')await showOrder(id);
    else if(action==='pay'){
     await client.payment(actualOwner,id,{provider:'qa_simulator',id:'qa-payment:'+id,orderId:id,owner:actualOwner,amount:testTerms.amount,currency:testTerms.currency,status:'confirmed'});
     await client.generate(actualOwner,id);await client.deliver(actualOwner,id,'initial:'+id);await showOrder(id);
    }else{
     const order=await client.get(actualOwner,id);if(action==='repeat'&&order.status!=='delivered')throw Error('QA_REPEAT_STATE');
     await client.deliver(actualOwner,id,action+':'+id);await showOrder(id);
    }
   }else if(text==='Мои документы'){
    const orders=await client.list(actualOwner);await send('ТЕСТ. Мои документы',inline(...orders.map(o=>[button('Заказ '+o.id,'fi019:order:'+o.id)]),[button('Тестовое обращение FI-017','fi017:submit')]));
   }else if(text==='Перейти к оплате'){
    const session=await store.transact(state=>state.sessions[actualOwner]);if(session?.applicability!=='applicable_qa')throw Error('QA_QUALIFICATION_REQUIRED');
    const id=await client.createOrder(actualOwner,session.answers,session.groups,session.confirmation,'checkout:'+session.confirmation);await showOrder(id);
   }else if(text==='Поддержка'||text==='Запросить обращение FI-017'){
    await send('ТЕСТ. Отдельное обращение FI-017.',inline([button('Тестовое обращение FI-017','fi017:submit')]));
   }else if(text==='Что входит в комплект'){
    await send('ТЕСТ. Редактируемый DOCX и инструкция. Коммерческая выдача недоступна.',keyboard(['Проверить мою ситуацию','Назад']));
   }else if(text==='Политика обработки данных'||text==='Условия обработки данных'){
    await send('ТЕСТ: только согласованные синтетические данные. Не отправляйте сведения о реальных людях.',keyboard(['Продолжить','Отмена']));
   }else{
    const result=await router(update);
    if(text==='Всё верно'&&result.status==='applicability_pending'){
     const session=await store.transact(state=>state.sessions[actualOwner]);const qualification=await client.qualify(actualOwner,session.answers,session.groups);
     await store.transact(state=>{state.sessions[actualOwner].applicability=qualification.status;});
     if(qualification.status==='applicable_qa')await send(screens['07'].text.replace('[утверждённая цена]','100 TEST').replace('[утверждённый срок]','тестовая подготовка')+'\n'+testTerms.label,keyboard(['Перейти к оплате','Отмена']));
     else await show(screens['12']);
    }else if(result.route==='FI-022')await send('В TEST-режиме индивидуальная юридическая помощь передаётся по отдельному маршруту FI-022.');
    else await show(result.screen==='summary'?{text:'ТЕСТ. Сводка согласованных синтетических ответов: '+Object.entries(qaAnswers).map(([k,v])=>k+' '+v).join('\n'),buttons:result.buttons}:result.text?result:screens[result.screen]??screens['12']);
   }
   await store.transact(state=>{state.integrationEvents[key].status='done';});return true;
  }catch(error){try{await store.transact(state=>{state.integrationEvents[key]={status:'uncertain',code:safeCode(error)};});}catch{};return true;}
 };
}


