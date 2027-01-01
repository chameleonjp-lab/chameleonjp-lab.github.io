// Limit the public game to its own static files. No real score writes.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const site='https://chameleonjp.com',game=site+'/otoshidama_chinchiro/';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try {
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:402,height:874},locale:'ja-JP'});
  const messages=[];
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()==='POST' && url.origin==='https://mlpnjgezrnhdxsxolyzj.supabase.co' &&
      /^\/rest\/v1\/rpc\/chinchiro_(start|finish)_v1$/.test(url.pathname)){
    messages.push({endpoint:url.pathname.split('/').pop(),data:req.postDataJSON()});
    return route.fulfill({status:200,contentType:'application/json',body:'true',headers:{'Access-Control-Allow-Origin':site}});
   }
   if(req.method()==='GET' && url.href.startsWith(game) &&
      ['document','script','stylesheet','image'].includes(req.resourceType())) {
     try {const res=await route.fetch({maxRedirects:0});return await route.fulfill({response:res})}catch{}
   }
   await route.abort().catch(()=>{});
  });
  const page=await ctx.newPage();
  page.setDefaultTimeout(25000);
  await page.goto(game+'?lang=ja',{waitUntil:'domcontentloaded'});
  const checkLink=async id=>{
    const u=new URL(await page.locator('#'+id).getAttribute('href'));
    assert.equal(u.origin+u.pathname,site+'/chameleonjp_lab/ranking.html');
    assert.equal(u.searchParams.get('game'),'otoshidama_chinchiro');
  };
  await checkLink('homeRanking');
  assert.equal(messages.length,0);
  await page.locator('#startGameBtn').click();
  const until=Date.now()+120000;
  while(!await page.locator('#finish').isVisible() && Date.now()<until){
    for(const id of ['understood','pushJudgeBtn','act']){
      const btn=page.locator('#'+id);
      if(await btn.isVisible() && await btn.isEnabled() && !await page.locator('#finish').isVisible()){
        await btn.click({timeout:1500}).catch(()=>{});break;
      }
    }
    await page.waitForTimeout(300);
  }
  await page.locator('#finish').click();
  await checkLink('resultRanking');
  await page.locator('#playerNameInput').fill('MockPlayer');
  await page.locator('#playerNameSave').click();
  for(let i=0;i<50&&messages.length<2;i++)await page.waitForTimeout(100);
  assert.deepEqual(messages.map(m=>m.endpoint),['chinchiro_start_v1','chinchiro_finish_v1']);
  assert.ok(messages[0].data.p_play_id && messages[0].data.p_play_id===messages[1].data.p_play_id);
  assert.equal(messages[1].data.p_name,'MockPlayer');
  console.log('Verified home, one start, one matching finish and both ranking links with mock transport.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
