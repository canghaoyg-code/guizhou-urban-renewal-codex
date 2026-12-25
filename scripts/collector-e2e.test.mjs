import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
test('真实 HTTP 演练：列表/详情/入库/去重/全失败保留数据及日期',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'collector-e2e-'));
 let down=false;
 const server=createServer((req,res)=>{
  if(down){res.writeHead(503);res.end('fail');return;}
  res.setHeader('content-type','text/html; charset=utf-8');
  if(req.url.startsWith('/news/'))res.end('<html><head><meta name="PubDate" content="2026-12-11"></head><h1>关于支持贵阳贵安高质量发展的若干政策措施</h1><p>支持贵阳贵安实施城市更新行动，推进老旧小区、老旧街区和地下管网建设改造，持续改善人民生活环境。</p><p>鼓励企业参与相关建设，依法保障项目资金与公共服务配套设施。</p><a href="file.pdf">附件</a></html>');
  else res.end('<html><body><div>公告列表</div><a href="/news/202612/t20261211_12345.html">关于支持贵阳贵安高质量发展的若干政策措施</a></body></html>');
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port+'/';
 const dataPath=join(dir,'data.json'),sourcesPath=join(dir,'sources.json');
 await writeFile(dataPath,JSON.stringify({schemaVersion:2,projects:[],policies:[],legacySamples:[],lastUpdated:null}));
 await writeFile(sourcesPath,JSON.stringify({projectSources:[],policySources:[{id:'fixture',name:'公开测试源',url,level:'省级'}]}));
 const run=async()=>{
  const child=spawn(process.execPath,['scripts/collect-public-info.mjs'],{env:{...process.env,DATA_PATH:dataPath,SOURCES_PATH:sourcesPath,SOURCE_IDS:'',MAX_LIST_PAGES:'1',MAX_DETAILS:'10'},stdio:['ignore','pipe','pipe']});
  let output='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x);
  const [status]=await once(child,'exit');return {status,output,data:JSON.parse(await readFile(dataPath,'utf8'))};
 };
 try {
  const first=await run();assert.equal(first.status,0,first.output);assert.equal(first.data.policies.length,1);assert.equal(first.data.policies[0].publishDate,'2026-12-11');assert.equal(first.data.run.newPolicies,1);assert.equal(first.data.sourceReports[0].status,'ok');
  const second=await run();assert.equal(second.status,0,second.output);assert.equal(second.data.policies.length,1);assert.equal(second.data.run.newPolicies,0);assert.equal(second.data.lastUpdated,first.data.lastUpdated);
  down=true;const third=await run();assert.equal(third.status,2,third.output);assert.equal(third.data.policies.length,1);assert.equal(third.data.lastUpdated,first.data.lastUpdated);assert.equal(third.data.sourceReports[0].status,'failed');
 } finally {server.close();await rm(dir,{recursive:true,force:true});}
});
