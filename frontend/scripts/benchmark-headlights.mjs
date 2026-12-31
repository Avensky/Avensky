// The fixture checks pixels, shader programs, shadow work and draw calls.
// Timings include readback, so they are diagnostic on shared hosts.
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0},
  optimizeDeps:{entries:['tests/fixtures/headlight-toggle.html']}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
  const url=server.resolvedUrls.local[0]+'tests/fixtures/headlight-toggle.html';
  page.on('pageerror',error=>console.error(error.message));
  for(const query of ['baseline','stable-first']){
    await page.goto(url+'?'+query);
    await page.waitForFunction(()=>document.getElementById('results').textContent.startsWith('{'));
    const {modes}=JSON.parse(await page.locator('#results').textContent());
    for(const [mode,frames] of Object.entries(modes)){
      console.log(JSON.stringify({query,mode,firstToggleMs:frames[1].ms,programs:frames[1].lit,
        maxChannelDiff:Math.max(...frames.map(f=>f.maxChannelDiff)),calls:frames[1].calls}));
    }
  }
}finally{
  await browser?.close();
  await server.close();
}
