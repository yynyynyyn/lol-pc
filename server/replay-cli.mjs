import { openStore } from './match-store.mjs';
import { readReplay } from './live-store.mjs';
import { writeReport } from './replay-report.mjs';
import { fileURLToPath } from 'node:url';
import {readFileSync,existsSync} from 'node:fs';
const store=openStore();
try {
  const replay=readReplay(store);
  for(const suffix of ['','.partial']){
    const path=new URL('./data/five-'+replay.started+suffix+'.json',import.meta.url);
    if(!existsSync(path))continue;
    const five=JSON.parse(readFileSync(path,'utf8'));
    if(five.start===replay.started && five.cards.length===10 && replay.roster.every(p=>
      five.cards.some(c=>c.pid===p.pid&&c.team===p.team&&c.champion===p.champion))) {
      replay.five=five;
      break;
    }
  }
  const output=fileURLToPath(new URL('./data/replay-'+replay.started+'.html',import.meta.url));
  console.log({output,checks:writeReport(replay,output)});
} finally {store.close();}
