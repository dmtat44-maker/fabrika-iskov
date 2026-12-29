import {screens,questions,conditionalGroups} from './mvp-client-content.mjs';
import {requiredGroups,assessAnswers,testTerms} from './mvp-client-v01.mjs';
import {requestDigest} from './contractor-calculation-v10.mjs';
const ids=Object.keys(questions);
const view=(id)=>({...screens[id],screen:id});
// Called by the existing authenticated webhook only after its secret and TEST identity checks.
export function createQuestionnaireRouter({store,allowedOwners,qaAnswers=null}){
 return async function handleVerifiedUpdate(update){
  const from=update.message?.from??update.callback_query?.from;
  const chat=update.message?.chat??update.callback_query?.message?.chat;
  const answer=update.message?.text??update.callback_query?.data;
  if(!Number.isSafeInteger(update.update_id)||!from||chat?.type!=='private'||String(chat.id)!==String(from.id)||!allowedOwners.has(String(from.id)))return {error:'qa_access_denied'};
  if(typeof answer!=='string'||answer.length>500)return {error:'invalid_input'};
  return store.transact(state=>{
   state.sessions??={};state.telegramUpdates??={};
   const event='telegram:'+update.update_id;
   if(Object.hasOwn(state.telegramUpdates,event))return state.telegramUpdates[event];
   const user=String(from.id),session=state.sessions[user]??{screen:'01',answers:{},groups:{},step:0};
   function save(result){state.sessions[user]=session;state.telegramUpdates[event]=result;return result;}
   function screen(id){session.screen=id;return save(view(id));}
   function question(){session.screen='question';const id=ids[session.step];return save({screen:'question',id,text:questions[id].text,buttons:[...questions[id].options,'Назад','Отмена']});}
   if(answer==='/start'||answer==='Главное меню'||answer==='Отмена'){session.answers={};session.groups={};session.step=0;return screen('01');}
   if(answer==='Юридическая помощь'||answer==='Другая проблема'||answer==='Моя ситуация другая')return save({route:'FI-022',status:'manual_review'});
   if(answer==='Поддержка')return save({route:'support',buttons:['Не получил документ','Ошибка в документе','Проблема с оплатой','Запросить возврат','Получить документ повторно','Другой вопрос']});
   if(answer==='Мои документы')return screen('11');
   if(answer==='Подобрать документ'&&session.screen==='01')return screen('02');
   if(answer==='Договоры, работы и услуги'&&session.screen==='02')return screen('03');
   if(answer==='Подрядчик не возвращает аванс'&&session.screen==='03')return screen('04');
   if(answer==='Проверить мою ситуацию'&&session.screen==='04')return screen('05');
   if(answer==='Продолжить'&&session.screen==='05'){session.step=0;return question();}
   if(answer==='Назад'){
    const prior={'02':'01','03':'02','04':'03','05':'04'}[session.screen];if(prior)return screen(prior);
    if(session.screen==='question'){session.step=Math.max(0,session.step-1);delete session.confirmation;return question();}
   }
   if(session.screen==='question'){
    const id=ids[session.step];const value=answer.replace(/\.$/,'');
    const free=['A03','A05','A06','A07','A08','A10'].includes(id);
    if(!free&&!questions[id].options.some(x=>x.replace(/\.$/,'')===value))return question();
    if(qaAnswers&&qaAnswers[id]!==value)return save({screen:'question',id,text:'ТЕСТ: используйте согласованный синтетический ответ.',buttons:[...questions[id].options,'Назад','Отмена']});
    session.answers[id]=value;delete session.confirmation;session.groups={};
    if(++session.step<ids.length)return question();
    const groups=requiredGroups(session.answers);session.screen=groups.length?'conditional':'summary';session.groupQueue=groups;
    if(groups.length)return save({screen:'conditional',group:groups[0],text:conditionalGroups[groups[0]],buttons:['Отмена']});
    return save({screen:'summary',answers:session.answers,buttons:['Всё верно','Изменить ответы','Отмена']});
   }
   if(session.screen==='conditional'){
    // Free-form evidence is not deemed verified; ambiguous A17 / changes require manual review.
    const group=session.groupQueue.shift();session.groups[group]=answer;
    if(session.groupQueue.length)return save({screen:'conditional',group:session.groupQueue[0],text:conditionalGroups[session.groupQueue[0]],buttons:['Отмена']});
    session.screen='summary';return save({screen:'summary',answers:session.answers,buttons:['Всё верно','Изменить ответы','Отмена']});
   }
   if(session.screen==='summary'&&answer==='Изменить ответы'){session.step=0;delete session.confirmation;return question();}
   if(session.screen==='summary'&&answer==='Всё верно'){
    session.confirmation=requestDigest({answers:session.answers,groups:session.groups});
    const result=assessAnswers(session.answers,session.groups);session.screen='06';return save({screen:'06',status:result.status,reason:result.reason??null,confirmation:session.confirmation});
   }
   // Commercial checkout is not enabled. The QA event service is server-side only.
   if(answer==='Оплатить'||answer==='Перейти к оплате'||answer==='Получить DOCX'||answer==='Получить PDF')return screen('12');
   return save({screen:session.screen,status:'blocked',reason:'unsupported_or_unapproved_action',testLabel:testTerms.label});
  });
 };
}



