import {crc32} from 'node:zlib';
const xml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
// A deterministic ZIP using the standard stored method, suitable for a tiny OOXML document.
function zip(entries){
 const files=[],directory=[];let offset=0;
 for(const [name,value] of Object.entries(entries)){
  const filename=Buffer.from(name),data=Buffer.from(value,'utf8'),crc=crc32(data);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(0x21,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);
  files.push(local,filename,data);
  const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(0x800,8);central.writeUInt16LE(0x21,14);central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(filename.length,28);central.writeUInt32LE(offset,42);
  directory.push(central,filename);offset+=local.length+filename.length+data.length;
 }
 const index=Buffer.concat(directory),end=Buffer.alloc(22),count=Object.keys(entries).length;
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(index.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...files,index,end]);
}
const prefix='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const font='<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/>';
const paragraph=(text,mark=false)=>`<w:p><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/>${mark?'<w:jc w:val="center"/><w:keepNext/>':''}</w:pPr><w:r><w:rPr>${font}${mark?'<w:b/>':''}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
export function renderDocx(text,label){
 if(typeof text!=='string'||!text.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text))throw Error('invalid_document_text');
 if(label!=='ТЕСТОВЫЙ ОБРАЗЕЦ. НЕ ДЛЯ ПРИМЕНЕНИЯ')throw Error('test_mark_required');
 const body=paragraph(label,true)+text.split('\n').map(line=>paragraph(line)).join('');
 return zip({
  '[Content_Types].xml':prefix+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  '_rels/.rels':prefix+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  'word/document.xml':prefix+`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`
 });
}
export function isDocx(bytes){
 return Buffer.isBuffer(bytes)&&bytes.length>=22&&bytes.length<=2*1024*1024&&bytes.readUInt32LE(0)===0x04034b50&&bytes.readUInt32LE(bytes.length-22)===0x06054b50&&['[Content_Types].xml','_rels/.rels','word/document.xml'].every(name=>bytes.includes(Buffer.from(name)));
}

