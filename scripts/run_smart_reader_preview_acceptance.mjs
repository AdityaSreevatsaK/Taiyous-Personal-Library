import { spawn } from 'node:child_process';
import { once } from 'node:events';
const origin='http://127.0.0.1:4174';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4174','--strictPort'],{stdio:'inherit'});
try{
  let ready=false;
  for(let i=0;i<40;i++){
    if(server.exitCode!==null)throw Error('Preview server exited');
    try{const r=await fetch(origin,{signal:AbortSignal.timeout(2000)});if(r.ok){ready=true;break;}}catch{}
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  if(!ready)throw Error('Preview server unavailable');
  const check=spawn(process.execPath,['scripts/browser_smart_reader_preview.mjs'],{stdio:'inherit',env:{...process.env,SMOKE_URL:origin}});
  const [code]=await once(check,'exit');
  if(code!==0)throw Error('Browser preview acceptance failed: '+code);
}finally{server.kill();}
