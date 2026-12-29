import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {validate} from './latest.mjs';
import {target} from './public-client.mjs';

const root=new URL('./out/',import.meta.url);
const snapshots=[];
for(const dir of await readdir(root)){
  if(!/^\d{4}-\d{2}-\d{2}T/.test(dir))continue;
  const read=name=>readFile(new URL(dir+'/'+name,root),'utf8');
  const report=JSON.parse(await read('matches.json'));
  if(report.riotId!==target)continue;
  const raw=JSON.parse(await read('source.json'));
  const when=new Date(report.retrievedAt);
  const check=validate(raw,target,when);
  assert.deepEqual(check.matches,report.matches);
  assert.deepEqual(check.all,report.all);
  assert.equal((await read('matches.csv')).trim().split(/\r?\n/).length,21);
  assert.throws(()=>validate(raw,'其他玩家#00000',when),/不匹配/);
  const bad=structuredClone(raw);bad.data[1]=bad.data[0];
  assert.throws(()=>validate(bad,target,when),/重复/);
  assert.throws(()=>validate({...raw,data:raw.data.slice(1)},target,when),/20/);
  snapshots.push(check);
}
assert.ok(snapshots.length,'未找到该角色的查询结果');
console.log('通过校验的快照数',snapshots.length);
if(snapshots.length>=2){
  const [a,b]=snapshots.slice(-2);
  console.log('最近两份快照同位置逐字段相同的对局数',a.matches.filter((m,i)=>JSON.stringify(m)===JSON.stringify(b.matches[i])).length);
}
