
export async function inspectCBR(){
 const url='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx';
 const xml='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><KeyRate xmlns="http://web.cbr.ru/"><fromDate>2026-12-15T00:00:00</fromDate><ToDate>2026-12-17T00:00:00</ToDate></KeyRate></soap:Body></soap:Envelope>';
 for(const [name,u,options] of [['SOAP',url,{method:'POST',headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:'"http://web.cbr.ru/KeyRate"'},body:xml}],['XSD','https://www.cbr.ru/StaticHtml/File/33109/keyrate.xsd',{}]]){
 try{const r=await fetch(u,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});const t=await r.text();console.log('FI019_CBR_DIAG '+name+' HTTP '+r.status+' LENGTH '+t.length+' XML '+t.slice(0,12000).replace(/\s+/g,' '))}catch(e){console.log('FI019_CBR_DIAG '+name+' FAIL '+e.message)}
 }
}
