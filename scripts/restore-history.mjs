import { readFile,writeFile } from 'node:fs/promises';
import { mergeRecords } from './collector-core.mjs';
const path='public/data/public-info.json';
const current=JSON.parse(await readFile(path,'utf8'));
try {
  const prior=JSON.parse(await readFile('/tmp/previous-public-info.json','utf8'));
  if(prior.schemaVersion!==2){console.log('首次迁移，旧数据仅作样例保留');process.exit(0);}
  const projects=mergeRecords(current.projects,prior.projects).rows;
  const policies=mergeRecords(current.policies,prior.policies).rows;
  const next={...prior,...current,projects,policies,sourceReports:prior.sourceReports||[],lastUpdated:[prior.lastUpdated,current.lastUpdated].filter(Boolean).sort().at(-1)||null,lastCheckedAt:prior.lastCheckedAt};
  await writeFile(path,JSON.stringify(next,null,2)+'\n');
  console.log('恢复历史:',projects.length,policies.length);
}catch(e){console.error('历史数据读取失败，停止发布以防覆盖:',e.message);process.exitCode=1;}
