import {createRequire} from 'node:module';
const heroes=createRequire(import.meta.url)('./heroes.json');
export const stamp=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(x=>String(x).padStart(2,'0')).join(':');
const amount=x=>Math.abs(x).toLocaleString('en-US');
const balance=x=>x===0?'持平':(x>0?'领先':'落后')+amount(x)+' 金';
const roleName={TOP:'上路',JUNGLE:'打野',MIDDLE:'中路',CARRY:'下路',BOTTOM:'下路',UTILITY:'辅助',SUPPORT:'辅助'};
const named=id=>heroes[id]?.split(' · ').at(-1)??'未知英雄';

export function judge(match, roster, samples, events) {
  const {me,started,seconds,queue,remake}=match;
  const self=roster.find(p=>p.pid===me);
  if(!self||roster.length!==10||new Set(roster.map(p=>p.pid)).size!==10||
    [100,200].some(team=>roster.filter(p=>p.team===team).length!==5))throw Error('INVALID_ROSTER');
  const win=!!self.win;
  const teamOf=id=>roster.find(p=>p.pid===id)?.team;
  const name=id=>id?named(roster.find(p=>p.pid===id)?.champion):'无玩家归属';
  const frames=new Map();
  for(const r of samples){
    if(!frames.has(r.ms)) frames.set(r.ms,new Map());
    frames.get(r.ms).set(r.pid,r);
  }
  const curve=[];
  for(const [ms,rows] of frames){
    if(!roster.every(p=>Number.isFinite(rows.get(p.pid)?.gold)))continue;
    const delta=roster.reduce((n,p)=>n+(p.team===self.team?1:-1)*rows.get(p.pid).gold,0);
    curve.push({ms,delta});
  }
  curve.sort((a,b)=>a.ms-b.ms);
  const last=curve.at(-1);
  const intact=!!match.complete && curve.length>=2 && curve[0].ms<=1000 &&
    Math.abs(last.ms-seconds*1000)<=5000 && curve.every((f,i)=>!i||f.ms-curve[i-1].ms<75000);
  const at14=curve.find(f=>Math.abs(f.ms-840000)<=1000);
  const kills=events.filter(e=>e.kind==='CHAMPION_KILL').map(({ms,actor,victim})=>({ms,actor,victim}))
    .sort((a,b)=>a.ms-b.ms);
  const verified=!!match.complete&&roster.every(p=>kills.filter(e=>e.victim===p.pid).length===p.deaths&&
    kills.filter(e=>e.actor===p.pid).length===p.kills);
  const side=win?1:-1;
  const players=roster.map(p=>{
    const team=roster.filter(q=>q.team===p.team);
    const sum=k=>team.every(q=>Number.isFinite(q[k]))?team.reduce((n,q)=>n+q[k],0):null;
    const percent=(a,b)=>b&&Number.isFinite(a)?Math.round(a*1000/b)/10:null;
    const role=roleName[p.role];
    const same=role?roster.filter(q=>roleName[q.role]===role):[];
    const other=same.length===2?same.find(q=>q.team!==p.team):null;
    const row=frames.get(at14?.ms);
    const diff=other&&row?row.get(p.pid).gold-row.get(other.pid).gold:null;
    return {pid:p.pid,name:name(p.pid),ally:p.team===self.team,role:role??'未知',k:p.kills,d:p.deaths,a:p.assists,
      gold:p.gold,damage:p.damage,vision:p.vision,turret:p.turret,wards:p.wards,diff,
      participation:percent(p.kills+p.assists,sum('kills')),damageShare:percent(p.damage,sum('damage')),
      goldShare:percent(p.gold,sum('gold')),opponent:other?name(other.pid):null};
  });
  const base={started,seconds,queue,me,win,players,curve,kills,verified,at14:at14?.ms,remake:!!remake};
  if(remake||!intact||seconds<300)return {...base,type:remake?'疑似重开':'样本不足',
    title:'本局暂不判定走势',summary:'短局或连续经济帧不足。保留可核对的统计，不补算缺失记录。',facts:[]};
  const extreme=(a,sign)=>a.reduce((x,y)=>x.delta*sign>=y.delta*sign?x:y);
  const peak=extreme(curve,-side);
  const flipped=peak.delta*side<=-2500;
  const behind=last.delta*side<0;
  const switches=curve.reduce((a,f)=>{
    const s=Math.sign(f.delta);if(Math.abs(f.delta)>=1000&&a.at(-1)!==s)a.push(s);
    return a;
  },[]).length-1;
  let type=behind?(win?'经济落后取胜':'经济领先落败'):flipped?(win?'逆风翻盘':'优势被翻盘'):
    switches>=2?'反复拉锯':last.delta*side>=10000?(win?'大幅领先取胜':'大幅落后落败'):(win?'稳步取胜':'落败');
  let a,b;
  if(behind) {
    a=curve.find(f=>f.ms>=last.ms-301000); b=last;
  } else if(flipped) {
    a=peak;b=curve.find(f=>f.ms>a.ms&&side*f.delta>=0)??last;
  } else {
    let best=-Infinity;
    for(const x of curve)for(const y of curve){
      if(y.ms<=x.ms||y.ms-x.ms>301000)continue;
      const value=side*(y.delta-x.delta);
      if(value>best){a=x;b=y;best=value;}
    }
  }
  const from=a.ms,to=b.ms;
  const inWindow=kills.filter(e=>e.ms>from&&e.ms<=to);
  const deaths=inWindow.filter(e=>teamOf(e.victim)===self.team).length;
  const facts=[{from,to,label:'经济走势',title:balance(a.delta)+' → '+balance(b.delta),
    text:stamp(from)+' 至 '+stamp(to)+'，己方相对经济'+(b.delta>=a.delta?'增加':'减少')+amount(b.delta-a.delta)+' 金。'+
      (verified?'双方阵亡分别为 '+deaths+' 和 '+(inWindow.length-deaths)+' 人次。':'事件不完整。')}];
  const loser=roster.find(p=>!!p.win===false).team;
  const finalDeaths=kills.filter(e=>teamOf(e.victim)===loser&&e.ms>=last.ms-300000).slice(-8);
  const leaders=players.filter(p=>teamOf(p.pid)!==loser).map(p=>({...p,count:finalDeaths.filter(e=>e.actor===p.pid).length})).sort((p,q)=>q.count-p.count);
  const lead=leaders[0];
  const focus=verified&&finalDeaths.length>=3&&lead.count>=2&&lead.count>leaders[1].count;
  const whose=win?'敌方':'己方';
  const start=finalDeaths[0]?.ms??0;
  const repeated=[];
  if(focus){
    for(const p of players)if(finalDeaths.filter(e=>e.actor===lead.pid&&e.victim===p.pid).length>=2) repeated.push(p.name);
    facts.push({from:start,to:last.ms,label:'末段击杀',title:lead.name+' 拿到其中 '+lead.count+' 次击杀',
      text:'末 5 分钟内'+whose+'最后 '+finalDeaths.length+' 次阵亡中，'+lead.count+' 次由'+lead.name+'击杀。'+
      (repeated.length?repeated.join('、')+(repeated.length>1?'均':'')+'至少两次被其击杀。':'')});
  } else if(verified){
    facts.push({from:Math.max(0,last.ms-300000),to:last.ms,label:'终局观察',title:'最后五分钟的减员',
      text:whose+'共阵亡 '+kills.filter(e=>teamOf(e.victim)===loser&&e.ms>=last.ms-300000).length+' 人次。没有足够证据突出单一收割者。'});
  }
  const title=behind?'终局'+balance(last.delta)+'，却'+(win?'赢了':'输了'):
    flipped?(win?'一度落后 ':'一度领先 ')+amount(peak.delta)+' 金，'+(win?'最终逆转':'最终落败'):
    stamp(from)+' 至 '+stamp(to)+'，经济差变化 '+amount(b.delta-a.delta)+' 金';
  const counter=behind?'终局总经济和比赛结果方向相反。仅凭金币无法解释基地失守，也无法判断当时的兵线与技能状态。':
    focus&&start>to?lead.name+'在上述经济变化期间只有 '+inWindow.filter(e=>e.actor===lead.pid).length+' 次击杀。后期收割与前段经济变化要分开看。':
    '经济差同时受补刀、防御塔和地图资源影响。击杀发生在同一时间段，不能单独解释经济变化。';
  const own=players.find(p=>p.pid===me);
  const personal=verified?kills.filter(e=>e.victim===me&&e.ms>=last.ms-300000):[];
  const question=personal.length?'最后五分钟你阵亡 '+personal.length+' 次。回看 '+stamp(personal[0].ms)+' 前，进场时队友能否跟上？':
    '回看 '+stamp(from)+' 后的第一波交锋，你当时是在跟团、发育，还是换取地图资源？';
  return {...base,type,title,repeatCount:repeated.length,summary:behind?'最后一帧经济差与胜负方向相反。':stamp(from)+' → '+stamp(to)+'　'+balance(a.delta)+' 变为'+balance(b.delta)+'。',
    facts,counter,question,personal:own.k+' 杀 '+own.d+' 死 '+own.a+' 助攻'+(own.participation!=null?'，参团率 '+own.participation+'%。':'。')};
}
