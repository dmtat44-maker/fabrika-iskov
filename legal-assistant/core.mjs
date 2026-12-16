import {catalog} from './catalog.mjs';
export const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/[^а-яa-z0-9 ]/gu,' ').replace(/\s+/g,' ').trim();
const tokens=s=>normalize(s).split(' ').filter(x=>x.length>=3);
const stem=s=>s.length>=6?s.slice(0,5):s;
export function search(q,category=''){
 const query=normalize(q), words=tokens(q).map(stem);
 return catalog.filter(p=>!category||p.category===category).map(p=>{
 const phrases=[p.title,...p.keywords].map(normalize);
 const vocabulary=new Set(phrases.flatMap(tokens).map(stem));
 const score=query?Math.max(0,...phrases.map(x=>query.includes(x)?10+x.split(' ').length:0))+words.filter(w=>vocabulary.has(w)).length:1;
 return {...p,score};
 }).filter(p=>p.score>0).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
}
// Only controlled vocabulary can enter the local registry. Never persist raw query or personal data.
export const topics=['Строительство','Жильё и ЖКХ','Потребители','Трудовое право','Суды и приставы','Банки и кредиты','Семья','Наследство','Земля','Бизнес и налоги','Другое'];
export const intents=['Нарушение сроков','Возврат денег','Недостатки качества','Возмещение ущерба','Оспаривание решения','Подготовка документа','Другое'];
export function register(rows,category,intent,day=new Date().toISOString().slice(0,10)){
 if(!topics.includes(category)||!intents.includes(intent))throw Error('Недопустимая категория');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Недопустимая дата');
 const key=category+' / '+intent;
 const previous=rows.find(x=>x.key===key);
 return previous?rows.map(x=>x.key===key?{...x,count:x.count+1,lastSeen:day}:x):[...rows,{key,category,intent,count:1,firstSeen:day,lastSeen:day,status:'draft_request'}];
}
export const canRelease=p=>p.status==='approved'&&!!p.version&&!!p.approvalRef&&!!p.assetRef&&!!p.reviewDate;
