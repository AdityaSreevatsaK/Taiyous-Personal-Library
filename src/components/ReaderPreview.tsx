import { useState, useEffect } from 'react';
import JSZip from 'jszip';
import Reader from './Reader';
import { readSettings, writeSettings } from '../lib/storage';
import { fingerprintEpub } from '../lib/epub-position';
import type { LibraryBook } from '../types';

const passages = [
  'Chapter 1: A quiet station',
  'The station was almost empty. I waited beside the window.',
  'She smiled. “Are you ready?”',
  '– Not quite.',
  '– We should hurry.',
  'Alex: The train is leaving.',
  'Sarah: Give me a minute.',
  'Wait here, she whispered.',
  'He said: The door is unlocked.',
  'Are you leaving already?',
  'Yes, I have no other choice.',
  'I walked towards the platform and listened to the rain.',
  'Why was I so anxious?',
  'The train moved slowly through the mist.',
  'Level: 42',
  'Quest: Find the missing letter.',
  '“I hope we meet again.”',
];
async function fixture(): Promise<Blob> {
  const zip=new JSZip();
  zip.file('mimetype','application/epub+zip',{compression:'STORE'});
  zip.file('META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file('OEBPS/content.opf','<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:taiyou:smart-preview</dc:identifier><dc:title>Smart Reader Sample</dc:title><dc:language>en</dc:language></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="chapter"/></spine></package>');
  zip.file('OEBPS/nav.xhtml','<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">Chapter 1</a></li></ol></nav></body></html>');
  zip.file('OEBPS/chapter.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter 1</title></head><body>'+passages.map((p,i)=>i===0?'<h2>'+p+'</h2>':'<p>'+p+'</p>').join('')+'</body></html>');
  return zip.generateAsync({type:'blob',mimeType:'application/epub+zip'});
}
export default function ReaderPreview(){
  const [settings,setSettings]=useState(readSettings);
  const [opened,setOpened]=useState<{book:LibraryBook;epub:Blob}|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>writeSettings(settings),[settings]);
  async function open(file: Blob,title:string){
    setBusy(true);setError('');
    try{
      const hash=await fingerprintEpub(await file.arrayBuffer());
      setOpened({epub:file,book:{id:hash.slice(0,24),title,author:'Local preview',originalFileName:title,importedAt:Date.now(),size:file.size,progress:0}});
    }catch{setError('Unable to open this EPUB.');}finally{setBusy(false);}
  }
  const back=()=>setOpened(null);
  if(opened)return <Reader key={opened.book.id} book={opened.book} epub={opened.epub} settings={settings} onSettings={setSettings} onBack={back} onBrowseLibrary={back} onNovelDetails={back} collections={[]} onChapterChange={()=>{}} onProgress={patch=>setOpened(current=>current?{...current,book:{...current.book,...patch}}:null)}/>;
  return <main className={'app-shell theme-'+settings.theme} style={{minHeight:'100vh',padding:'clamp(24px,6vw,80px)'}}>
    <section style={{maxWidth:680,margin:'0 auto',padding:24}}>
      <span className="section-overline">ISOLATED FEATURE PREVIEW</span><h1>Smart Reader Formatter</h1>
      <p>Compare dialogue detection modes in the actual EPUB reader. This preview cannot connect to your private library. EPUBs selected here stay in your browser.</p>
      <p>Open the original sample or select a local EPUB. Use Reading preferences to change Dialogue detection, This novel and Detection sensitivity.</p>
      <button className="primary-button" disabled={busy} onClick={()=>void fixture().then(file=>open(file,'Smart Reader Sample')).catch(()=>setError('Sample unavailable'))}>Open sample novel</button>
      <p><label htmlFor="preview-epub">Or open your own local EPUB</label></p>
      <input id="preview-epub" type="file" accept=".epub,application/epub+zip" disabled={busy} onChange={event=>{const file=event.target.files?.[0];if(file)void open(file,file.name);}}/>
      {error&&<p role="alert">{error}</p>}
      <p>Preview preferences are device-local. Reading progress is not synchronised or persisted across reloads.</p>
    </section>
  </main>;
}
