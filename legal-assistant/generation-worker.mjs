// Private V0.3 worker. Never use the public API role or a production database.
export async function processNext(db, buildDraft) {
 const claim=await db.query('SELECT * FROM fi_legal_factory.claim_generation()');
 if(!claim.rows.length)return {status:'empty'};
 const job=claim.rows[0];
 const draft=await buildDraft({code:job.topic_code,title:job.title});
 if(!draft||draft.body?.status!=='draft'||!Array.isArray(draft.sources)||!draft.sources.length)throw Error('Draft and verified sources required');
 const saved=await db.query('SELECT fi_legal_factory.save_generation($1,$2,$3::jsonb,$4::text[]) AS version',[job.topic_code,job.claim_id,JSON.stringify(draft.body),draft.sources]);
 return {status:'review',topic:job.topic_code,version:saved.rows[0].version};
}
