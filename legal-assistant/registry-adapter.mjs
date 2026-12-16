import {confirmedCode} from './classifier.mjs';
// Inject a parameterized database executor bound to the isolated test branch.
// Deliberately no credentials, no public API, no raw query passed to database.
export async function registerConfirmed(execute,result,chosen){
 if(typeof execute!=='function')throw Error('Missing test database executor');
 const code=confirmedCode(result,chosen);
 return execute('SELECT * FROM fi_legal_factory.register_topic($1)',[code]);
}
