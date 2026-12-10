import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const source='https://trendshift.io/developers/13899';

function parse(html){
  const unique=new Map();
  const pattern=/"trending_language"\s*:\s*(null|"[^"]*")\s*,\s*"trend_date"\s*:\s*"(\d{4}-\d{2}-\d{2})[^"]*"\s*,\s*"rank"\s*:\s*(\d+)/g;
  for(const m of html.replace(/\\+"/g,'"').matchAll(pattern)){
    const language=m[1]==='null'?null:m[1].slice(1,-1).toLowerCase();
    const date=m[2],rank=Number(m[3]),key=JSON.stringify([language,date]);
    if(rank<1||rank>25||!Number.isFinite(Date.parse(date)))continue;
    if(!unique.has(key)||unique.get(key).rank>rank)unique.set(key,{language,date,rank});
  }
  return [...unique.values()].sort((a,b)=>a.date.localeCompare(b.date)||(a.language||'').localeCompare(b.language||''));
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function svg(entries,dark){
  const [bg,border,fg,muted,accent]=dark?['#0d1117','#30363d','#e6edf3','#8b949e','#58a6ff']:['#fff','#d0d7de','#24292f','#57606a','#0969da'];
  const counts=new Map();
  for(const e of entries)if(e.language)counts.set(e.language,(counts.get(e.language)||0)+1);
  const series=[null,...[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,2).map(x=>x[0])].filter(l=>entries.some(e=>e.language===l));
  const w=960,h=78+210*series.length;
  const min=Date.parse(entries[0].date),max=Date.parse(entries.at(-1).date);
  const x=d=>min===max?500:64+(Date.parse(d)-min)/(max-min)*860;
  let b='<text x="24" y="30" fill="'+fg+'" font-size="20" font-weight="600">GitHub Trending history</text><text x="24" y="51" fill="'+muted+'" font-size="12">Trendshift · Best recorded daily rank · '+entries.length+' observations</text>';
  series.forEach((l,i)=>{
    const top=82+i*210,y=r=>top+24+(r-1)/24*132,points=entries.filter(e=>e.language===l);
    b+='<text x="24" y="'+(top+6)+'" fill="'+fg+'" font-weight="600" font-size="14">'+esc(l||'All languages')+' · Best #'+Math.min(...points.map(e=>e.rank))+'</text>';
    for(const r of [1,5,10,15,20,25]){
      b+='<line x1="64" x2="924" y1="'+y(r)+'" y2="'+y(r)+'" stroke="'+border+'" stroke-dasharray="3 4"/><text x="53" y="'+(y(r)+4)+'" text-anchor="end" fill="'+muted+'" font-size="11">#'+r+'</text>';
    }
    for(const p of points)b+='<circle cx="'+x(p.date).toFixed(2)+'" cy="'+y(p.rank).toFixed(2)+'" r="4" fill="'+accent+'"><title>'+p.date+' · #'+p.rank+'</title></circle>';
    b+='<text x="64" y="'+(top+178)+'" fill="'+muted+'" font-size="11">'+entries[0].date+'</text>';
    if(min!==max)b+='<text x="924" y="'+(top+178)+'" text-anchor="end" fill="'+muted+'" font-size="11">'+entries.at(-1).date+'</text>';
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="GitHub Trending history"><rect x=".5" y=".5" width="'+(w-1)+'" height="'+(h-1)+'" rx="10" fill="'+bg+'" stroke="'+border+'"/><g font-family="system-ui,-apple-system,sans-serif">'+b+'</g></svg>\n';
}
if(process.argv.includes('--self-test')){
  const f='{"trending_language":null,"trend_date":"2026-01-02","rank":5},{"trending_language":null,"trend_date":"2026-01-02","rank":2},{"trending_language":"php","trend_date":"2026-01-03","rank":7}';
  const p=parse(f);
  assert.equal(p.length,2);assert.equal(p[0].rank,2);assert.deepEqual(parse(f.replaceAll('"','\\"')),p);assert.equal(parse('no data').length,0);assert.match(svg(p,false),/Best #2/);assert.match(svg(p,true),/php/);
  console.log('Parser and SVG tests passed');process.exit(0);
}
const res=await fetch(source,{headers:{'User-Agent':'hoangsvit-profile/1.0 (+https://github.com/hoangsvit/hoangsvit)',Accept:'text/html'},signal:AbortSignal.timeout(30000)});
if(!res.ok)throw Error('Trendshift HTTP '+res.status+'; previous charts preserved');
const entries=parse(await res.text());
if(!entries.length)throw Error('No ranking entries found; previous charts preserved');
await mkdir('generated',{recursive:true});
for(const [name,content] of [['trendshift-history.json',JSON.stringify({source,entries},null,2)+'\n'],['trendshift-history.svg',svg(entries,false)],['trendshift-history-dark.svg',svg(entries,true)]]){
  const p='generated/'+name;
  if(await readFile(p,'utf8').catch(()=>null)!==content)await writeFile(p,content);
}
console.log('Generated '+entries.length+' ranking observations');
