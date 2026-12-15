import { spawn } from 'node:child_process';
import { join } from 'node:path';
export function startScannerModule(root, server, port) {
  // Under the Windows service the module is started at user logon instead (it needs the user's desktop).
  if(process.env.KONTUR_SERVICE==='1')return;
  if(process.platform!=='win32'||server.exitCode!==null||server.signalCode!==null)return;
  let stopped=false, child;
  const stop=()=>{stopped=true;child?.kill();};
  server.once('exit',stop);process.once('SIGINT',stop);process.once('SIGTERM',stop);
  (async()=>{
    for(let attempt=0;attempt<120&&!stopped;attempt++) {
      try {
        const response=await fetch(`http://127.0.0.1:${port}/scanner-setup`,{signal:AbortSignal.timeout(1000)});
        await response.arrayBuffer();
        if(response.ok) {
          if(stopped)return;
          const powershell=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
          child=spawn(powershell,['-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',join(root,'server','scanner-app','Start.ps1')],{
            cwd:join(root,'server','scanner-app'),windowsHide:true,stdio:'ignore',
            env:{...process.env,PACKING_SERVER_URL:`http://localhost:${port}`}
          });
          child.on('error',error=>console.error('[Scanners]',error.message));return;
        }
      }catch{}
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    if(!stopped)console.error('[Scanners] Start the scanner module manually: server\\scanner-app\\Start.cmd');
  })().catch(error=>console.error('[Scanners]',error.message));
}
