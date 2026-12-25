import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const original=JSON.parse(await readFile('public/data/public-info.json','utf8'));
const published=JSON.parse(await readFile('dist/data/public-info.json','utf8'));
assert.equal(published.schemaVersion,2);
assert.deepEqual(published,original);
for(const x of ['dist/index.html','dist/mobile.html'])assert.match(await readFile(x,'utf8'),/assets\//);
console.log('数据文件与构建产物完全一致；桌面版和移动版入口均存在。');
