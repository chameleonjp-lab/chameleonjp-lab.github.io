// Read only public files. Do not log names or submit plays to the games.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { games } = require('./targets.json');
const origin = 'https://chameleonjp.com';
const allowed = new Set(games.map(g => origin + '/' + g + '/'));
const countsOnly = new Set(['head_spinner','inu_to_amayadori','kubitori_hyakushou',
  'usagi_no_hoshihiroi','irregular','santa_-flyingdisc','korenanda','100m_hashigo',
  'sruatnec','bonnoumekkyaku_joyanokane']);
const special = new Set(['junglegym_onigokko','medjedshin_ha_mamotteru','haken_no_santaclaus',
  'otoshidama_chinchiro','songen_wo_kakeyouka3_online','ikagetto','inubo','chameleol']);
const independent = new Set(['porch_pirate','rotation_reversi','liquid_reversi']);
async function get(path) {
  const url = origin + '/chameleonjp_lab/' + path;
  let res;
  for(let n=0;n<2;n++){
    res = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
    if (res.status < 500) break;
    await res.body.cancel();
  }
  assert.equal(res.status,200,path);
  const doc=await res.json();
  if(path==='public-stats.json')return doc;
  assert.equal(doc.path,path);
  const data=path.startsWith('boards/') ? {generated_at:doc.generated_at,tabs:doc.tabs} : doc.data;
  const hash=createHash('sha256').update(JSON.stringify([path,doc.generated_at,data])).digest('hex');
  assert.equal(hash,doc.sha256,path);
  if(path==='ranking-index.json')console.log('Ranking snapshot',doc.generated_at);
  return data;
}
(async()=>{
  const stats=await get('public-stats.json');
  const ranking=await get('ranking-index.json');
  const catalog = new Map();
  for (const {game_slug:id,game_url:url} of stats.games) {
    assert.match(id,/^[a-z0-9_-]+$/);
    assert.ok(!catalog.has(id) && allowed.has(url),id);
    assert.ok(Number.isSafeInteger(stats.stats[id]?.total_play_count),id);
    catalog.set(id,url);
  }
  const expected=Array.from(catalog.keys()).filter(k=>!countsOnly.has(k));
  assert.deepEqual(ranking.games.map(x=>x.game_slug).sort(),expected.sort());
  assert.ok(expected.includes('otoshidama_chinchiro'));
  for(const g of ranking.games){
    assert.equal(g.game_url,catalog.get(g.game_slug),g.game_slug);
    assert.ok(ranking.stats[g.game_slug],g.game_slug);
  }
  console.log('Catalog',catalog.size,'routes',new Set(catalog.values()).size,'ranking entries',expected.length,'statistics snapshot',stats.generated_at);
  // The Lab also ships newer counts-only titles outside the frozen catalog.
  const ids = Object.keys(stats.stats);
  for (const id of countsOnly) {
    assert.ok(Number.isSafeInteger(stats.stats[id]?.total_play_count),id);
  }
  assert.deepEqual(ids.sort(),[...expected,...countsOnly].sort());
  console.log('Verified statistics',ids.length,'including',countsOnly.size,'counts-only games');
  const work=expected.filter(x=>!independent.has(x));
  const total=work.length;
  await Promise.all(Array.from({length:3},async()=>{
    while(work.length){
      const id=work.shift();
      if(special.has(id)){
        const board=await get('special/'+id+'.json');
        assert.ok(Object.keys(board).length,id);
        if(id==='otoshidama_chinchiro'){
          const keys=['rounds','streak','single','winnings','loss','net'];
          for(const key of keys){
            const rows=board[key];
            assert.ok(Array.isArray(rows) && rows.length>0 && rows.length<=100,key);
            assert.ok(rows.every((r,i)=>Number(r.rank_no)>=1 && (i===0 ? Number(r.rank_no)===1 :
              Number(r.rank_no)>=Number(rows[i-1].rank_no))),key);
          }
          console.log('Chinchiro rows',keys.map(k=>board[k].length).join('/'));
        }
      }else{
        const board=await get('boards/'+id+'.json');
        for(const k of ['best','first','plays'])assert.ok(Array.isArray(board.tabs[k]?.rows),id);
      }
    }
  }));
  console.log('Verified',total,'published ranking files and all catalog links');
})().catch(e=>{console.error(e.message.slice(0,240));process.exitCode=1});
