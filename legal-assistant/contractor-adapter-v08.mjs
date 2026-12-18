// Private adapter; never expose via public HTTP routes. Pool must use dedicated QA role.
import {createHash} from 'node:crypto';
import {renderServer} from './contractor-calculation-v08.mjs';
const blocked=reason=>({status:'review',reason,release:false,sale:false});
export function createAdapter(pool,config,resolveQualification){
 if(!pool||typeof pool.query!=='function'||config?.branch!=='br-frosty-bar-bhvdo1yn'||config?.topic!=='contractor_advance'||config?.version!==8||!/^[a-f0-9]{64}$/.test(config?.hash||''))throw Error('adapter_config');
 const hash=config.hash;
 return async function prepare(request){
  try{
   if(!request||typeof request!=='object'||Array.isArray(request)||Object.keys(request).some(k=>!['input','fields'].includes(k)))return blocked('request_schema');
   const q=await pool.query('SELECT * FROM fi_legal_factory.read_v08_qa($1)',[hash]);
   if(q.rows.length!==1)return blocked('version_unavailable');
   const r=q.rows[0];
   if(r.version!==8||r.content_hash!==hash||typeof r.body_text!=='string'||createHash('sha256').update(r.body_text).digest('hex')!==hash)return blocked('template_integrity');
   const qualification=typeof resolveQualification==='function'?await resolveQualification(structuredClone(request)):null;
   return await renderServer({...request,bodyText:r.body_text,expectedHash:hash},qualification);
  }catch{return blocked('database_or_render_unavailable')}
 };
}
export function release(){return blocked('V08_not_approved')}


