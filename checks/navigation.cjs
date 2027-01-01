// Only load the old entry and its migration helper. Fetch the destination
// document but do not start its game, submit a result, or follow other hosts.
const { chromium } = require('playwright');
const { games } = require('./targets.json');
const old = 'https://chameleonjp-lab.github.io';
const site = 'https://chameleonjp.com';
if (!games.length || new Set(games).size !== games.length ||
    !games.every(n => /^[a-z0-9_-]+$/i.test(n))) throw Error('Invalid target list');

const lab='/chameleonjp_lab/';
const other=[
  ['/', lab],
  ['/Medjedshin_ha_mamotteru/', '/medjedshin_ha_mamotteru/'],
  [lab,lab], [lab+'games.html',lab+'games.html'],
  [lab+'ranking.html',lab+'ranking.html','&game=otoshidama_chinchiro&metric=net'],
  [lab+'inubo-ranking.html',lab+'inubo-ranking.html'],
  ['/ikagetto/ranking.html',lab+'ranking.html','','?game=ikagetto&lang=ja'],
  ['/chameleol/latest.html','/chameleol/'],
  ['/otoshidama_chinchiro/index.html','/otoshidama_chinchiro/']
];
async function verify(browser, name, path='/'+name+'/', dest=path, args='', query='?lang=ja'+args) {
  const ctx = await browser.newContext({serviceWorkers:'block', viewport:{width:390,height:844}});
  const page = await ctx.newPage();
  const result = {name, old:0, target:0, landed:false, writes:0};
  try {
    await ctx.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() !== 'GET') {
        result.writes++;
        return route.abort();
      }
      if (url.origin === old && req.resourceType()==='script' &&
          (url.pathname==='/entry.js' || /^\/chameleonjp_lab\/(records\/pending\.mjs|migration-retry\.mjs|play-start\.js|play-start-(batch|backup)\.mjs)$/.test(url.pathname)))
        return route.continue();
      if (!req.isNavigationRequest() || url.pathname!==(url.origin===old ? path : dest) ||
          ![site,old].includes(url.origin)) return route.abort();
      try {
        const res=await route.fetch({maxRedirects:0, timeout:10000});
        if (url.origin===old) {
          result.old=res.status();
          return route.fulfill({response:res});
        }
        result.target=res.status();
        const html=await res.text();
        if(name==='hanabin')result.version=html.match(/<meta name="release-revision" content="([0-9a-f]{40})"/)?.[1]||'absent';
        result.document=/<title[\s>]/i.test(html) && !html.includes('migration-retry.mjs');
        return route.fulfill({status:200,contentType:'text/html',body:'<title>Destination</title>'});
      } catch { await route.abort().catch(()=>{}); }
    });
    const done=page.waitForURL(site+dest+query,{timeout:18000}).then(()=>true,()=>false);
    await page.goto(old+path+'?lang=ja'+args+'&legacy=1&next=https%3A%2F%2Fexample.invalid%2F',{waitUntil:'commit',timeout:13000}).catch(()=>{});
    result.landed=await done;
    result.ok=result.landed && result.target===200 && result.document && !result.writes;
  } finally { await ctx.close(); }
  return result;
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 const queue=games.slice(), failed=[];
 try {
   await Promise.all(Array.from({length:4},async()=>{
     while (queue.length) {
       const name=queue.shift();
       let row=await verify(browser,name);
       if(!row.ok && !row.writes && (!row.old || row.target>=500)) row=await verify(browser,name);
       console.log('NAV',JSON.stringify(row));
       if(!row.ok) failed.push(name);
     }
   }));
   for(const [path, dest, args, query] of other) {
     const row=await verify(browser,path,path,dest,args,query);
     console.log('EXTRA',JSON.stringify(row));
     if(!row.ok)failed.push(path);
   }
 } finally { await browser.close(); }
 console.log('TOTAL',games.length,'EXTRA',other.length,'FAILED',failed.length,failed);
 if(failed.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
