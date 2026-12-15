// The local Workers runtime runs on demand. Wake the same code used by the
// scanner and board even when no browser is open. Do not write SQLite directly.
export function scheduleShiftClock(host,port) {
  const address=host==='0.0.0.0'?'127.0.0.1':host;
  const url='http://'+address+':'+port+'/api/packing-revision';
  let stopped=false,timer;
  async function tick(){
    let retry=false;
    try {
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!response.ok)throw Error('HTTP '+response.status);
      await response.json();
    }catch{retry=true}
    // Recalculate on each tick to follow the server clock, including after sleep.
    const delay=60000-Date.now()%60000+25;
    if(!stopped)timer=setTimeout(tick,retry?Math.min(delay,5000):delay);
  }
  timer=setTimeout(tick,1000);
  return ()=>{stopped=true;clearTimeout(timer)};
}
