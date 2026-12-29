import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {createHash} from 'node:crypto';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const [historicalWorkflow,sourceRoot,outRoot]=process.argv.slice(2);
if(!historicalWorkflow||!sourceRoot||!outRoot)throw Error('usage: build historical.yml legal-assistant output');
const source=await readFile(historicalWorkflow,'utf8');const lines=source.replace(/\r\n/g,'\n').split('\n');
const start=lines.findIndex(x=>x.includes("cat > index.mjs <<'JS'"))+1,end=lines.findIndex((x,i)=>i>=start&&x.trim()==='JS');
const encoded=lines.find(x=>x.includes('base64 -d > organizer.mjs'))?.match(/'([A-Za-z0-9+/=]+)' \| base64/)?.[1];
if(start<1||end<start||!encoded)throw Error('BASELINE_SOURCE_MISSING');
const original=lines.slice(start,end).map(x=>x.slice(10)).join('\n')+'\n',organizer=Buffer.from(encoded,'base64');
const baselineIndexHash='9409db0e0fce6c65d82b4d1d9ab6ff188977151ce27befe432108639164ec9d5',organizerHash='d36d0c5f1d08ac2a2c63a20065c54cc868f3a8277aa95efea5d325e20619f8e3';
if(sha(original)!==baselineIndexHash||sha(organizer)!==organizerHash)throw Error('BASELINE_SOURCE_HASH_MISMATCH');
const baseline=resolve(outRoot,'baseline'),candidate=resolve(outRoot,'candidate');await mkdir(baseline,{recursive:true});await mkdir(candidate,{recursive:true});
await writeFile(join(baseline,'index.mjs'),original);await writeFile(join(baseline,'organizer.mjs'),organizer);await writeFile(join(candidate,'organizer.mjs'),organizer);
const preamble=`import {createMvpQaRuntime} from './legal-assistant/mvp-client-webhook-qa.mjs';
let fi019Runtime;
function fi019QaRuntime(){
 if(process.env.NEON_BRANCH_ID!=='br-frosty-bar-bhvdo1yn'||process.env.FI019_MVP_QA_ENABLED!=='true')return null;
 if(fi019Runtime)return fi019Runtime;
 const uri=process.env.FI019_V101_APP_URL;const db=new URL(uri);
 if(db.hostname!=='ep-steep-sunset-bha555bk.c-10.eu-central-1.aws.neon.tech'||decodeURIComponent(db.username)!=='fi019_v101_app_login'||db.pathname!=='/neondb')throw Error('FI019_QA_CONNECTION_GUARD');
 const clientPool=new pg.Pool({connectionString:uri,max:3,connectionTimeoutMillis:5000,statement_timeout:15000});clientPool.on('error',()=>{});
 fi019Runtime=createMvpQaRuntime({pool:clientPool,scope:process.env.FI019_MVP_QA_SCOPE,token:process.env.FI_TEST_TOKEN,until:process.env.FI019_MVP_QA_UNTIL,resolveOwner:()=>resolveOwnerId(orgPool)});
 return fi019Runtime;
}
`;
const anchor="     const kinds=['channel_post','edited_channel_post','message'].filter(k=>u[k]!=null);";
if(original.split(anchor).length!==2)throw Error('BASELINE_DISPATCH_ANCHOR_MISMATCH');
const insert=`     // FI-019 opt-in only, after unchanged FI-024 dispatch and before existing FI-013 generic handling.
     try{const fi019=fi019QaRuntime();if(fi019&&await fi019(u))return reply({ok:true,result:'fi019-qa-handled'});}
     catch{if(/^\\/fi019(?:qa|end)/.test(u.message?.text??'')||/^(fi019|fi017):/.test(u.callback_query?.data??''))return reply({ok:false,stage:'fi019-qa-unavailable'},503);}
`;
const patched=preamble+original.replace(anchor,insert+anchor);
if(patched.slice(preamble.length).replace(insert,'')!==original)throw Error('UNRELATED_SOURCE_CHANGE');await writeFile(join(candidate,'index.mjs'),patched);
const copied=new Set();async function copyModule(name){
 if(copied.has(name))return;if(!/^[A-Za-z0-9_.-]+\.mjs$/.test(name))throw Error('UNEXPECTED_IMPORT');copied.add(name);
 const sourceFile=resolve(sourceRoot,name),dest=join(candidate,'legal-assistant',name);await mkdir(dirname(dest),{recursive:true});await copyFile(sourceFile,dest);
 const body=await readFile(sourceFile,'utf8');for(const m of body.matchAll(/['"]\.\/([A-Za-z0-9_.-]+\.mjs)['"]/g))await copyModule(m[1]);
}
await copyModule('mvp-client-webhook-qa.mjs');
const manifest={baselineIndexHash,organizerHash,candidateIndexHash:sha(patched),historicalCommit:'a5e33ca077b0b6a166a9a73975963219312a6c55',historicalWorkflowBlob:'bf4117c1bf3b50e17725538a5f2a75df358a7b02',baselineActiveDeployment:17,baselineSourceReconstructed:true,exactDeployedBundleVerified:false,modules:[...copied].sort()};
await writeFile(join(outRoot,'BUILD-MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify(manifest));

