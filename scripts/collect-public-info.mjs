import { readFile, writeFile, rename } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listCandidates,listPages,parseDetail,mergeRecords,priority } from './collector-core.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const dataPath=process.env.DATA_PATH||resolve(root,'public/data/public-info.json');
const config=JSON.parse(await readFile(process.env.SOURCES_PATH||resolve(root,'scripts/sources.json'),'utf8'));
const now=new Date().toISOString();
const selected=process.env.SOURCE_IDS?.split(',').filter(Boolean);
const limited=Boolean(selected?.length);
const maxPages=Number(process.env.MAX_LIST_PAGES||3);
const maxDetails=Number(process.env.MAX_DETAILS||60);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function fetchHtml(url){
  let error;
  for(let i=0;i<2;i++){try{
    const res=await fetch(url,{signal:AbortSignal.timeout(12000),headers:{'user-agent':'PublicNoticeRegistry/2.0 (public government documents; daily collection)','accept':'text/html,application/xhtml+xml'}});
    if(!res.ok)throw Error('HTTP '+res.status);
    const bytes=await res.arrayBuffer();if(bytes.byteLength>8_000_000)throw Error('页面过大');
    const head=new TextDecoder().decode(bytes.slice(0,4096));const encoding=(res.headers.get('content-type')||'').match(/charset=([^;\s]+)/i)?.[1]||head.match(/charset=["']?([\w-]+)/i)?.[1]||'utf-8';
    const html=new TextDecoder(/gbk|gb2312|gb18030/i.test(encoding)?'gb18030':'utf-8').decode(bytes);
    if(html.length<100||/验证码|访问过于频繁|Access Denied|人机验证/i.test(html.slice(0,2000)))throw Error('页面为空或访问受限');
    return html;
  }catch(e){error=e;if(i===0)await pause(500);}}
  throw Error(error?.cause?.code||error?.message||'请求失败');
}
async function runSource(source){
  const stat={id:source.id,name:source.name,status:'unknown',listPages:0,candidates:0,parsed:0,irrelevant:0,detailFailed:0,errors:[]};
  const records=[];const queue=[source.url];const seenPages=new Set();const candidates=new Map();
  while(queue.length&&seenPages.size<maxPages){
    const url=queue.shift();if(seenPages.has(url))continue;seenPages.add(url);
    try{const html=await fetchHtml(url);stat.listPages++;for(const l of listCandidates(html,url,source))candidates.set(l.url,l);for(const l of listPages(html,url))if(!seenPages.has(l.url))queue.push(l.url);}
    catch(e){stat.errors.push('列表 '+url+': '+e.message);}
  }
  stat.candidates=candidates.size;
  const chosen=[...candidates.values()].sort((a,b)=>priority(b)-priority(a)).slice(0,maxDetails);
  if(candidates.size>maxDetails)stat.errors.push('达到详情处理上限，仍有 '+(candidates.size-maxDetails)+' 条待抓取');
  for(const link of chosen){try{const html=await fetchHtml(link.url);const parsed=parseDetail(html,link,source,now);if(parsed.record){records.push(parsed);stat.parsed++;}else if(parsed.irrelevant)stat.irrelevant++;else{stat.detailFailed++;if(stat.errors.length<8)stat.errors.push(link.url+': '+parsed.error);}}
    catch(e){stat.detailFailed++;if(stat.errors.length<8)stat.errors.push(link.url+': '+e.message);}await pause(100);}
  stat.status=!stat.listPages?'failed':!stat.candidates?'needs_review':stat.detailFailed||stat.errors.length?'partial':'ok';
  if(stat.status==='needs_review')stat.errors.push('未识别到详情链接；可能无公告、页面结构变化或需专用接口');
  console.log(source.name,stat.status,'候选',stat.candidates,'解析',stat.parsed,'失败',stat.detailFailed);
  return {stat,records};
}
let seed=JSON.parse(await readFile(dataPath,'utf8'));
const all=[...config.projectSources,...config.policySources];
const byId=[...new Map(all.map(s=>[s.id,s])).values()];
const chosen=byId.filter(s=>!limited||selected.includes(s.id));
const result=[];let ix=0;
await Promise.all(Array.from({length:Math.min(4,chosen.length)},async()=>{while(ix<chosen.length){const source=chosen[ix++];result.push(await runSource(source));}}));
const legacy=seed.schemaVersion===2?seed.legacySamples||[]:[...seed.projects,...seed.policies].filter(r=>!r.verification);
const verified=seed.schemaVersion===2?seed: {...seed,projects:[],policies:[],lastUpdated:null};
// Independently verified discoveries from the official-web search fallback.
let fallback={projects:[],policies:[]};
try { if (!process.env.DATA_PATH) fallback=JSON.parse(await readFile(resolve(root,'scripts/verified-discoveries.json'),'utf8')); } catch(e) {if(e.code!=='ENOENT') throw e;}
function validFallback(r){try{const u=new URL(r.sourceUrl); return u.protocol==='https:' && /(?:^|\.)gov\.cn$|(?:^|\.)court\.gov\.cn$/.test(u.hostname)&&r.title&&r.verification&&r.id&&r.summary;}catch{return false;}}
const liveRecords=result.flatMap(x=>x.records);
const seenLive=new Set(liveRecords.map(x=>x.record.sourceUrl));
const fallbackRecords=['projects','policies'].flatMap(k=>(fallback[k]||[]).filter(validFallback).filter(r=>!seenLive.has(r.sourceUrl)).map(record=>({category:k==='projects'?'project':'policy',record})));
const records=[...fallbackRecords,...liveRecords];

const projects=mergeRecords(verified.projects,records.filter(x=>x.category==='project').map(x=>x.record));
const policies=mergeRecords(verified.policies,records.filter(x=>x.category==='policy').map(x=>x.record));
const sourceReports=[...new Map([...(seed.sourceReports||[]),...result.map(x=>({...x.stat,checkedAt:now}))].map(r=>[r.id,r])).values()];
const checks=result.map(x=>x.stat);
const next={...verified,...config,schemaVersion:2,legacySamples:legacy,projects:projects.rows,policies:policies.rows,lastCheckedAt:now,lastUpdated:projects.added+projects.changed+policies.added+policies.changed?now:verified.lastUpdated,sourceReports,run:{checked:checks.length,ok:checks.filter(x=>x.status==='ok').length,partial:checks.filter(x=>x.status==='partial').length,failed:checks.filter(x=>x.status==='failed').length,needsReview:checks.filter(x=>x.status==='needs_review').length,fallbackVerified:fallbackRecords.length,newProjects:projects.added,newPolicies:policies.added,changed:projects.changed+policies.changed,limited}};
await writeFile(dataPath+'.tmp',JSON.stringify(next,null,2)+'\n');await rename(dataPath+'.tmp',dataPath);
console.log(JSON.stringify(next.run));
if(checks.length&&checks.every(s=>s.status!=='ok'&&s.status!=='partial'))process.exitCode=2;
