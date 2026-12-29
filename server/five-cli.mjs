import { connect, discover, safeError } from './lcu-connector.mjs';
import { openStore } from './match-store.mjs';
import { five } from './five.mjs';
import { writeFileSync } from 'node:fs';

const store=openStore();
try{
  const match=store.db.prepare('SELECT context FROM live_sessions JOIN matches USING(mid) ORDER BY started DESC LIMIT 1').get();
  if(!match)throw Error('NO_REPLAY');
  const credentials=await discover();
  if(!credentials) throw Error('WAITING_FOR_CLIENT');
  const result=await five(connect(credentials),JSON.parse(match.context));
  console.table(result.cards.map(c=>({slot:c.pid,recent:c.recent,prior:c.prior,valid:c.analysis?.effective.games,
    solo:c.rank?.solo?.tier,flex:c.rank?.flex?.tier,mastery:c.mastery?.level,
    tags:c.analysis?.tags.map(t=>t.label).join(','),errors:Object.values(c.errors).join(',')})));
  console.log('Repeated pairs',result.links.length);
  const partial=result.cards.some(c=>Object.keys(c.errors).length);
  const suffix=partial?'.partial':'';
  writeFileSync(new URL('./data/five-'+result.start+suffix+'.json',import.meta.url),JSON.stringify(result));
  if(partial)process.exitCode=1;
}catch(e){console.error(safeError(e));process.exitCode=1;}
finally{store.close();}
