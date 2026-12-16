import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 const name=path==='/'?'index.html':path.slice(1);
 if(!['index.html','catalog.mjs','core.mjs','classifier.mjs'].includes(name)){res.writeHead(404);res.end();return}
 try{const data=await readFile(new URL(name,import.meta.url));res.writeHead(200,{'Content-Type':name.endsWith('.mjs')?'text/javascript; charset=utf-8':'text/html; charset=utf-8'});res.end(data)}catch{res.writeHead(500);res.end()}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
try{
 for(const width of [1440,390,320]){
 const page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.waitForFunction(()=>document.querySelectorAll('.item').length===10);
 await page.locator('#q').fill('затопили соседи');
 assert.match(await page.locator('.item').first().innerText(),/PRODUCT-001/);
 assert.match(await page.locator('#classification').innerText(),/Залив квартиры/);
 await page.locator('#q').fill('Строитель взял деньги и пропал');
 assert.equal(await page.locator('#candidate').inputValue(),'contractor_advance');
 await page.locator('#q').fill('Затопили соседи, задерживают зарплату');
 assert.equal(await page.locator('#candidate option').count(),2);
 await page.locator('#q').fill('');await page.locator('#cat').selectOption('Строительство');
 assert.equal(await page.locator('.item').count(),3);
 await page.locator('#cat').selectOption('');await page.locator('#q').fill('неизвестноxyz');
 assert.equal(await page.locator('.item').count(),0);
 await page.locator('#q').fill('Иван Иванов 123456789');
 await page.locator('#topic').selectOption('Строительство');await page.locator('#intent').selectOption('Нарушение сроков');
 await page.locator('#add').click();await page.locator('#add').click();
 assert.match(await page.locator('#registry').innerText(),/2/);
 const saved=await page.evaluate(()=>localStorage.getItem('fi019-topics-v01'));assert.ok(!saved.includes('Иван')&&!saved.includes('123456789'));
 await page.reload();assert.match(await page.locator('#registry').innerText(),/2/);
 const dl=page.waitForEvent('download');await page.locator('#export').click();assert.equal((await dl).suggestedFilename(),'fi019-topics.json');
 await page.locator('#clear').click();assert.equal(await page.locator('#registry').innerText(),'');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);await page.close();console.log('PASS browser viewport '+width);
 }
}finally{await browser.close();server.close()}
