import {createTestTelegram} from './mvp-client-test-telegram.mjs';
try{
 const token=process.env.FI_TEST_TOKEN??process.env.FI_TEST_TELEGRAM_BOT_TOKEN??process.env.FI019_TEST_BOT_TOKEN;
 const result=await createTestTelegram({token}).inspect();
 console.log(JSON.stringify({result:'TEST_IDENTITY_CHECKED',...result}));
}catch(error){
 const code=typeof error.message==='string'&&/^TEST_[A-Z0-9_]+$/.test(error.message)?error.message:'TEST_PROBE_UNEXPECTED';
 console.log(JSON.stringify({result:'TEST_IDENTITY_UNCONFIRMED',code}));process.exitCode=1;
}

