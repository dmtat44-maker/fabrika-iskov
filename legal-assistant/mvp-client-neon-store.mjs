// The transaction callback must be synchronous and side-effect free. External I/O belongs after commit.
const empty=()=>({mode:'qa',orders:{},updates:{},payments:{},tickets:{},sessions:{},telegramUpdates:{}});
export function createNeonQaStore(pool,scope){
 if(!/^qa-v01-[a-z0-9-]{1,60}$/.test(scope))throw Error('invalid_qa_scope');
 return {async transact(callback){
  for(let attempt=0;attempt<12;attempt++){
   const {rows}=await pool.query('SELECT * FROM fi019_mvp_client_qa.read_state($1)',[scope]);
   if(rows.length>1)throw Error('qa_state_ambiguous');
   const revision=rows.length?String(rows[0].revision):'-1';
   const state=rows.length?structuredClone(rows[0].body):empty();
   if(state.mode!=='qa')throw Error('invalid_qa_state');
   const previous=JSON.stringify(state);
   const result=callback(state);
   if(result&&typeof result.then==='function')throw Error('async_transaction_callback');
   const next=JSON.stringify(state);
   if(next===previous)return structuredClone(result);
   const written=await pool.query('SELECT fi019_mvp_client_qa.write_state($1,$2::bigint,$3::jsonb) AS revision',[scope,revision,next]);
   if(written.rows.length!==1)throw Error('qa_write_uncertain');
   if(written.rows[0].revision!==null)return structuredClone(result);
  }
  throw Error('qa_write_conflict');
 }};
}

