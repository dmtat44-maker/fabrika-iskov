import assert from 'node:assert/strict';
import {parseRateResponse} from './contractor-cbr-v05.mjs';
import {createAdapter,release} from './contractor-adapter-v05.mjs';
import {templates} from './contractor-templates-v05.mjs';
import {createHash} from 'node:crypto';
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};
const xml='<KR><DT>2026-12-15T00:00:00</DT><Rate>14</Rate></KR><KR><DT>2026-12-17T00:00:00</DT><Rate>14</Rate></KR>';
eq(parseRateResponse(xml,'2026-12-15','2026-12-17').rates,[{from:'2026-12-15',rateBps:1400}]);
for(const bad of ['',xml+xml,'<!DOCTYPE x>'+xml,xml.replaceAll('14','0')]){assert.throws(()=>parseRateResponse(bad,'2026-12-15','2026-12-17'));n++}
assert.throws(()=>parseRateResponse(xml,'2026-12-15','2026-12-18'));n++;
const bodyText=JSON.stringify({version:'V05',status:'draft',templates}),hash=createHash('sha256').update(bodyText).digest('hex');
const config={branch:'br-frosty-bar-bhvdo1yn',topic:'contractor_advance',version:5,hash};
const db={query:async(sql,args)=>{eq(args,[hash]);return {rows:[{version:5,content_hash:hash,body_text:bodyText}]}}};
const adapter=createAdapter(db,config);
const facts={qualified:true,specialContract:false,disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,holdings:[],zeroDeductionsVerified:true};
const payments=[{id:'a',bankId:'a',document:'a',line:'1',contractId:'QA',date:'2026-12-01',amount:6000000,kind:'advance',verified:true}];
const fields={recipient:'QA адресат',sender:'QA отправитель',contract:'QA',work:'QA работа',facts:'QA обстоятельства',requisites:'QA реквизиты',attachments:'QA приложения',date:'2026-12-17',signature:'QA подпись'};
for(const mode of ['consumer_delay','consumer_voluntary','general_delay','general_voluntary'])for(const phase of ['before_delivery','after_delivery']){
 const pre=phase==='before_delivery';
 const input={facts:{...facts,mode,deliveryConfirmed:!pre},contractId:'QA',phase,asOf:fields.date,noticeDate:pre?null:'2026-12-02',demandDate:pre?null:'2026-12-04',journal:{contractId:'QA',asOf:fields.date,verified:true,payments},deadline:pre?null:mode==='consumer_delay'?{verified:true,rule:'article31',days:10,calendar:{'2026-12-14':true}}:{verified:true,rule:'article314',article314Applicable:true,days:7,calendar:{'2026-12-11':true}},claims:pre?null:{penalties:[],interests:[],losses:[]}};
 const r=await adapter({input,fields});eq(r.status,'draft');eq(r.balance,6000000);eq(r.release,false);eq(r.sale,false);eq(r.text.endsWith('QA подпись'),true);eq(/[{}]/.test(r.text),false);
}
eq((await adapter({input:{},fields,hash:'x'})).reason,'request_schema');
eq((await createAdapter({query:async()=>{throw Error('offline')}},config)({input:{},fields})).reason,'database_or_render_unavailable');
eq((await createAdapter({query:async()=>({rows:[]})},config)({input:{},fields})).reason,'version_unavailable');
eq((await createAdapter({query:async()=>({rows:[{version:4,content_hash:hash,body_text:bodyText}]})},config)({input:{},fields})).reason,'template_integrity');
eq(release().release,false);
console.log('PASS CA V05 ADAPTER MOCK AND RATE PARSER: '+n+' assertions');
