const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const mode=q=>({420:'单双',440:'灵排',450:'乱斗',2400:'海乱',400:'匹配',430:'匹配'}[q]||'其他');
const art=n=>'style="--x:'+((n-1)*25)+'%"';
const states={LOADING:'读取中',HIDDEN:'匿名玩家',UNCONFIRMED:'可见性未知',NO_ID:'身份不可用',DENIED:'访问受限',TIMEOUT:'读取超时',EMPTY:'暂无战绩',PLAYER_MISMATCH:'身份不符',HTTP_429:'请求限流'};
let preview=location.hash==='#demo',state,signature='',pending=false,sequence=0;
const positions=['TOP','JUNGLE','MIDDLE','CARRY','SUPPORT'];
let order=localStorage.getItem('radar.order')==='slot'?'slot':'role';
function sortCards(){
  for(const b of $('sort').children)b.setAttribute('aria-pressed',String(b.dataset.order===order));
  for(const el of document.querySelectorAll('article')){
    const pos=positions.indexOf(el.dataset.role);
    el.style.order=(order==='slot'?0:(pos<0?5:pos)*10)+Number(el.dataset.slot);
  }
}
for(const b of $('sort').children)b.onclick=()=>{
  const before=[...document.querySelectorAll('article')].map(el=>[el,el.getBoundingClientRect().left]);
  order=b.dataset.order;
  localStorage.setItem('radar.order',order);
  sortCards();
  if(!reduce.matches)for(const [el,left] of before){
    const delta=left-el.getBoundingClientRect().left;
    if(delta)el.animate([{transform:'translateX('+delta+'px)',opacity:.45},{transform:'none',opacity:1}],{duration:320,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
};
sortCards();
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const lists=()=>[...document.querySelectorAll('article .history')].filter(l=>l.querySelector('.row'));
let peek=null;
function strike(el,frames,duration){
  el.motion?.cancel();
  if(!reduce.matches)el.motion=el.animate(frames,{duration,easing:'linear'});
}
function moveList(list,to,animate=true){
  const size=+list.dataset.size,track=list.firstElementChild,count=track.children.length;
  const offset=+list.dataset.start||0;
  const start=Math.max(0,Math.min(to,Math.floor((count-1)/size)*size));
  const col=list.closest('article'),step=list.clientHeight/size;
  const y=-step*start,dir=Math.sign(start-offset);
  list.dataset.start=start;
  track.style.transform='translateY('+y+'px)';
  if(dir && animate){
    const at=d=>'translateY('+(y+d*dir)+'px)';
    const distance=Math.min(Math.abs(start-offset)*step,85);
    strike(track,[
      {transform:at(distance),opacity:.12},
      {transform:at(16),opacity:.84,offset:.26},
      {transform:at(-5),opacity:1,offset:.46},
      {transform:at(-5),opacity:1,offset:.54},
      {transform:at(1.4),opacity:1,offset:.76},
      {transform:at(0),opacity:1}
    ],300);
  }else if(!animate)track.motion?.cancel();
  const tabs=col.querySelector('.segments');
  const current=start+size>=count?Math.floor((count-1)/size):Math.floor(start/size);
  tabs.style.setProperty('--active',current);
  for(const btn of tabs.children)btn.setAttribute('aria-pressed',String(+btn.dataset.index===current));
  col.querySelectorAll('.strip button').forEach((b,i)=>b.classList.toggle('lit',i>=start&&i<start+size));
  col.querySelector('.range').textContent=(start+1)+' – '+Math.min(count,start+size)+' / '+count;
}
function layoutList(list){
  const col=list.closest('article'),rows=[...list.querySelectorAll('.row')];
  const size=list.clientHeight>=330?10:list.clientHeight>=210?7:5;
  list.dataset.size=size;
  list.style.setProperty('--size',size);
  const tabs=col.querySelector('.segments'),strip=col.querySelector('.strip');
  const n=Math.ceil(rows.length/size);
  tabs.style.setProperty('--pages',n);
  tabs.innerHTML=Array.from({length:n},(_,i)=>'<button data-index="'+i+'">'+(i*size+1)+'–'+Math.min(rows.length,(i+1)*size)+'</button>').join('');
  strip.innerHTML=rows.map((r,i)=>{
    const tip='第 '+(i+1)+' 场 · '+r.title+' · '+r.querySelector('span b').textContent+' '+r.querySelector(':scope > b').textContent;
    return '<button class="'+(r.classList.contains('remake')?'neutral':r.classList.contains('loss')?'red':'mint')+'" data-index="'+Math.floor(i/size)+'" aria-label="'+esc(tip)+'" data-tip="'+esc(tip)+'" tabindex="-1"></button>';
  }).join('');
  for(const bar of [tabs,strip])bar.onclick=e=>{
    const btn=e.target.closest('button');
    if(!peek&&btn)moveList(list,+btn.dataset.index*size);
  };
  strip.onpointerover=e=>{if(e.target.dataset.tip)strip.dataset.tip=e.target.dataset.tip};
  moveList(list,peek?Math.max(0,rows.length-size):+list.dataset.start||0,false);
}
function bindScroll(list){
  let delta=0,last=0,at=-Infinity;
  list.addEventListener('wheel',e=>{
    if(e.ctrlKey||!e.deltaY||peek)return;
    e.preventDefault();
    const now=performance.now();
    if(now-last>180||e.deltaY*delta<0)delta=0;
    last=now;
    delta+=e.deltaY*(e.deltaMode?32:1);
    if(Math.abs(delta)<36||now-at<135)return;
    const size=+list.dataset.size,count=list.firstElementChild.children.length;
    const end=Math.max(0,count-size),start=+list.dataset.start;
    moveList(list,delta<0?start-3:Math.max(start,Math.min(end,start+3)));
    delta=0;at=now;
  },{passive:false});
}
function finishPeek(){
  if(!peek)return;
  const saved=peek;
  peek=null;
  document.body.classList.remove('peeking');
  $('shortcut').lastElementChild.textContent='按住速览全队更早战绩';
  for(const list of lists())moveList(list,saved.get(list.closest('article').dataset.slot)||0);
}
window.addEventListener('resize',()=>{finishPeek();lists().forEach(layoutList)});
window.addEventListener('blur',finishPeek);
document.addEventListener('visibilitychange',()=>{if(document.hidden)finishPeek()});
document.addEventListener('keyup',e=>{if(e.code==='Space'||e.key===' ')finishPeek()});
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||e.target.matches?.('input,select,textarea,[contenteditable]')||e.altKey||e.ctrlKey||e.metaKey||!lists().length)return;
  if(e.code==='Space'||e.key===' '){
    if(e.target.matches?.('button:focus-visible')&&!peek)return;
    e.preventDefault();
    if(peek||e.repeat)return;
    peek=new Map();
    document.body.classList.add('peeking');
    $('shortcut').lastElementChild.textContent='正在速览 · 松开恢复';
    for(const l of lists()){
      peek.set(l.closest('article').dataset.slot,+l.dataset.start);
      const count=l.firstElementChild.children.length;
      moveList(l,Math.max(0,count-l.dataset.size));
    }
  }else if(!peek&&['Home','ArrowLeft','ArrowRight','PageUp','PageDown'].includes(e.key)){
    e.preventDefault();
    const dir=['ArrowRight','PageDown'].includes(e.key)?1:-1;
    for(const l of lists()){
      const size=+l.dataset.size;
      moveList(l,e.key==='Home'?0:(Math.floor((+l.dataset.start+size>=l.firstElementChild.children.length?l.firstElementChild.children.length-1:l.dataset.start)/size)+dir)*size);
    }
  }
});
function cardStatus(c){
  if(c.state==='OK')return '暂无有效战绩';
  if(c.state==='INCOMPLETE')return '开局前未读完';
  if(!state.frozen && !['HIDDEN','DENIED','PLAYER_MISMATCH','HTTP_429','LOADING'].includes(c.state))
    return (states[c.state]||'战绩暂不可用')+'，自动重试中';
  return states[c.state]||'未获取战绩';
}
const suffix=()=>preview?'?demo':'';
async function post(path,body){
  const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'操作未完成');
  return data;
}
function row(r){
  const duration=Math.floor(r.seconds/60)+':'+String(r.seconds%60).padStart(2,'0');
  const title=[r.name,r.lane,mode(r.queue),r.spell1===4?'D 闪':r.spell2===4?'F 闪':'',duration].filter(Boolean).join(' · ');
  return '<div class="row '+(r.remake?'remake':r.win?'':'loss')+'" title="'+esc(title)+'"><img src="/champion-icons/'+Number(r.champion)+'" alt="'+esc(r.name.slice(0,1))+'"><span><b class="'+(r.win?'mint':'red')+'">'+(r.remake?'重开':r.win?'胜':'负')+'</b> '+mode(r.queue)+'</span><b>'+r.kills+'/'+r.deaths+'/'+r.assists+'</b><small>'+duration+'</small></div>';
}
function historyMode(){window.history.replaceState(null,'',location.pathname+(preview?'#demo':''))}
function history(c,filter){
  return c.rows.filter(r=>!filter||mode(r.queue)===filter).map(row).join('')||'<p>暂无对应战绩</p>';
}
function card(c){
  const a=c.headline;
  const rank=state.queue==='灵排'?c.flex:state.queue==='单双排'?c.solo:null;
  const rankText=rank?.label??(['灵排','单双排'].includes(state.queue)?'段位未知':'排位档案');
  const overall=c.effective;
  const name=c.name||(states[c.state]||'玩家 '+c.slot+'L');
  const avatar=Number.isInteger(c.icon)?'<img class="avatar" src="/profile-icons/'+c.icon+'" alt="">':'';
  const pick=c.champion?'<img class="pick" src="/champion-icons/'+Number(c.champion)+'" title="'+esc(c.pick)+'" alt="'+esc(c.pick)+'">':avatar;
  const mastery=c.mastery&&c.champion?'<span class="mastery" title="'+esc(c.pick)+' · 熟练度 '+c.mastery.level+' 级'+(Number.isFinite(c.mastery.points)?' · '+c.mastery.points+' 积分':'')+'">Lv.'+c.mastery.level+'</span>':'';
  const title='<div class="banner"><div class="portrait art '+(c.locked===false?'tentative':'')+'" '+art(c.slot)+'>'+pick+mastery+'</div><div class="role">'+c.slot+'L　'+esc(c.lane)+'</div></div>';
  const head='<div class="identity"><div class="line"><b class="name" title="'+esc(name)+'">'+esc(name)+'</b>'+(c.mine?'<em>我</em>':'')+'</div><button class="rank" title="点击查看玩家档案" aria-haspopup="dialog" data-tier="'+esc(rank?.tier)+'">'+(c.champion?avatar:'')+(rank?'◈ ':'')+esc(rankText)+'　›</button></div>';
  const scope=esc(a.label)+(a.games?' · '+a.games+' 场':' · 暂无样本');
  const rate=a.games?Math.round(a.winRate)+'<small>%</small>':'—';
  const stats='<div class="scope">'+scope+(a.games>0&&a.games<5?'　样本较少':'')+'</div>'+
    '<div class="metrics"><div><strong>'+rate+'</strong><small>'+(a.games?a.wins+'胜 '+a.losses+'负':'')+'</small></div><div><strong>'+(a.games?a.kda.toFixed(2):'—')+'</strong><small>KDA</small></div></div>';
  const tags='<div class="tags">'+c.tags.map(t=>'<span class="tag '+t.tone+'" title="'+esc(t.label+' · '+t.detail)+'">'+esc(t.label)+'</span>').join('')+(c.tags.length>2?'<span class="more" title="'+esc(c.tags[2].label+' · '+c.tags[2].detail)+'">+1</span>':'')+'</div>';
  const select='<div class="line filterbar"><select aria-label="'+c.slot+'楼战绩筛选" class="filter"><option value="">全部</option>'+[...new Set(c.rows.map(r=>mode(r.queue)))].map(s=>'<option>'+s+'</option>').join('')+'</select><div class="segments"></div></div><div class="strip" aria-label="按下方战绩跳转，左侧最新"></div>';
  return '<article data-slot="'+c.slot+'" data-role="'+esc(c.role)+'" class="'+(c.mine?'mine':'')+'">'+title+'<div class="summary">'+head+(overall.games?stats+tags+select:'<p>'+esc(cardStatus(c))+'</p>')+'</div><div class="history" tabindex="0"><div class="track">'+(overall.games?history(c,''):'')+'</div></div><small class="range"></small></article>';
}
const dossier=$('dossier');
const crest='<svg class="crest" viewBox="0 0 96 80" fill="currentColor" aria-hidden="true"><path d="M2 12 32 24 42 54 13 32 25 33Z M94 12 64 24 54 54 83 32 71 33Z" opacity=".8"/><path d="M14 40 37 52 48 73 59 52 82 40 61 61 48 79 35 61Z"/><path d="M48 2 67 31 48 62 29 31Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M48 10 60 31 48 51 36 31Z" opacity=".5"/><path d="M48 10 48 31 36 31ZM60 31H48V51Z"/></svg>';
function openProfile(c,col){
  finishPeek();
  if(dossier.open)return;
  const tiers=[['单双排',c.solo],['灵活组排',c.flex]];
  const portrait=col.querySelector('.portrait').cloneNode(true);
  portrait.classList.remove('locked');
  const recent=c.rows.filter(r=>!r.remake).slice(0,5);
  const wins=recent.reduce((n,r)=>n+r.win,0);
  const sum=k=>recent.reduce((n,r)=>n+r[k],0);
  const compare=c.effective.games===c.headline.games&&recent.length
    ?{label:'最近',games:recent.length,wins,losses:recent.length-wins,winRate:100*wins/recent.length,kda:(sum('kills')+sum('assists'))/Math.max(1,sum('deaths'))}
    :{...c.effective,label:'全部模式'};
  const stats=[c.headline,compare].map(a=>'<div class="record"><small>'+esc(a.label)+' · '+a.games+' 场</small><b>'+(a.games?Math.round(a.winRate)+'%':'—')+'</b><span>'+(a.games?a.wins+' 胜 '+a.losses+' 负　KDA '+a.kda.toFixed(2):'暂无有效样本')+'</span></div>').join('');
  const favorites=c.favorites.map(h=>'<div class="favorite"><img src="/champion-icons/'+Number(h.id)+'" alt="'+esc(h.name)+'"><b>'+esc(h.name)+'</b><div class="bar"><i style="width:'+100*h.wins/h.games+'%"></i></div><span>'+h.wins+' 胜 '+(h.games-h.wins)+' 负</span><b>'+Math.round(h.wins*100/h.games)+'%</b></div>').join('');
  $('bio').innerHTML='<section class="hero"><div class="sigil">峡 谷 雷 达　 /　 玩 家 档 案</div>'+portrait.outerHTML+
    '<h2 id="playerName">'+esc(c.name||c.slot+'L 玩家')+'</h2><div>'+c.slot+'L　·　'+esc(c.lane)+'　·　'+esc(c.pick)+'</div>'+
    (c.mastery?'<p>熟练度 '+c.mastery.level+' 级'+(Number.isFinite(c.mastery.points)?'　'+c.mastery.points.toLocaleString()+' 积分':'')+'</p>':'')+
    '</section><section class="sheet"><div class="emblems">'+tiers.map(([label,r])=>'<div class="league" data-tier="'+esc(r?.tier)+'">'+crest+'<div><small>'+label+'</small><b>'+esc(r?.label||'段位未知')+'</b></div></div>').join('')+
    '</div><h3>近期表现 <small>近 '+c.rows.length+' 场内 · 已排除疑似重开</small></h3><div class="records">'+stats+
    '</div><h3>'+esc(c.headline.label)+'常用英雄</h3>'+(favorites||'<p>暂无对应模式记录</p>')+'</section>';
  dossier.classList.remove('leaving');
  dossier.showModal();
  dossier.scrollTop=0;
  dossier.dataset.slot=c.slot;
  const start=col.querySelector('.portrait').getBoundingClientRect();
  const end=$('bio').querySelector('.portrait').getBoundingClientRect();
  strike($('bio').querySelector('.portrait'),[
    {transform:'translate('+(start.x+start.width/2-end.x-end.width/2)+'px,'+(start.y+start.height/2-end.y-end.height/2)+'px) scale(.62)',opacity:0},
    {transform:'scale(1.095)',opacity:1,offset:.52},
    {transform:'scale(.97)',offset:.68},{transform:'scale(.97)',offset:.76},{transform:'scale(1)'}
  ],435);
}
function closeProfile(){
  if(dossier.classList.contains('leaving'))return;
  if(reduce.matches)return dossier.close();
  dossier.classList.add('leaving');
  const exit=dossier.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'translateY(12px) scale(.962)'}],{duration:165,easing:'ease-in'});
  exit.onfinish=()=>{if(dossier.classList.contains('leaving'))dossier.close()};
}
dossier.oncancel=e=>{e.preventDefault();closeProfile()};
dossier.onclick=e=>{if(e.target===dossier)closeProfile()};
function showReport(report){
  const people=state.cards.filter(c=>!c.mine).map(c=>({...c,position:positions.indexOf(c.role)}));
  people.sort((a,b)=>(order==='role'?(a.position<0?5:a.position)-(b.position<0?5:b.position):0)||a.slot-b.slot);
  const missing=people.filter(c=>!report.players.some(a=>a.slot===c.slot));
  $('results').innerHTML='<div class="context">'+(state.demo?'模拟数据 · ':'')+esc(state.queue)+'　·　'+report.players.length+' 位队友　·　本人不参与评级</div>'+
    people.map((c,i)=>{
      const a=report.players.find(x=>x.slot===c.slot);
      if(!a)return '';
      return `<section class="rating" data-grade="${esc(a.grade)}" style="--delay:${i*65}ms">
        <div class="art" ${art(c.slot)}></div>
        <div class="who"><b title="${esc(c.name)}">${esc(c.name||c.slot+'L')}</b><small>${c.slot}L · ${esc(a.lane)}</small></div>
        <div class="grade"><strong>${esc(a.grade)}</strong>${esc(a.title)}</div>
        <div class="assessment"><p>${esc(a.text)}</p>
        <details><summary>${esc(a.summary)} <span>查战绩</span></summary>${a.evidence.map(row).join('')}</details></div>
      </section>`;
    }).join('')+
    (missing.length?'<small>未评级　'+missing.map(c=>c.slot+'L '+esc(cardStatus(c))).join(' · ')+'</small>':'')+
    '<small>按点击时的战绩分析 · 场均击杀 / 死亡 / 助攻 · '+esc(report.model)+' · '+esc(report.tokens)+' tokens · 仅供参考</small>';
  $('report').scrollTop=0;
}
async function poll(){
  const seq=++sequence;
  try{
    const res=await fetch('/state'+suffix());
    const data=await res.json();
    if(seq!==sequence)return;
    if(state?.id!==data.id){finishPeek();$('dossier').close();$('report').close();signature=''}
    state=data;preview=data.demo;
    if(!preview&&location.hash==='#demo')historyMode();
    $('status').textContent=data.status==='CONNECTED'?'● 客户端已连接':'○ 等待客户端';
    $('status').className=data.status==='CONNECTED'?'mint':'';
    const stage=({GameStart:'加载中',InProgress:'游戏中',Reconnect:'重连中',WaitingForStats:'结算中',PreEndOfGame:'结算中',EndOfGame:'已结束'})[data.phase];
    document.querySelector('h1').textContent=data.frozen?'赛前快照':'选人实况';
    $('mode').textContent=data.id?(preview?'模拟 · ':data.frozen?stage+' · ':'')+data.queue:(stage||{Lobby:'大厅',Matchmaking:'排队中',ReadyCheck:'准备确认'}[data.phase]||'待机');
    $('demo').hidden=!!data.id&&!preview;
    $('demo').textContent=preview?'返回实况':'模拟预览';
    $('cost').textContent=data.report?'本局已缓存':data.id&&!data.available?'等待可分析的队友':data.configured?data.available+' 位队友 · 点击调用 1 次 AI':'请先设置密钥';
    $('check').disabled=pending||data.busy||data.partial||!data.available;
    $('check').textContent=data.report?'✦ 查看成分':data.busy?'分析中…':'✦ 检查成分';
    $('foot').textContent=(preview?'模拟战绩 · 点击分析将真实调用模型':'仅分析可见席位')+'　·　排位胜率和 KDA 只算本局排位队列，筛选只影响明细　·　疑似重开不计入分析';
    if(data.frozen)$('foot').textContent='本局开战前的最后一次记录 · 已停止选人轮询 · 返回大厅后清空';
    if(data.error)$('foot').textContent='选人信息暂时不可用，正在重试。已读到的战绩暂时保留。';
    $('foot').title=$('foot').textContent;
    $('foot').textContent=data.error?'正在重试 · 保留已读战绩':data.frozen?'赛前快照 · 回房后清空':preview?'模拟数据 · 分析将调用真实模型':'排位分队列统计 · 左侧最新';
    document.body.classList.toggle('idle',!data.cards.length);
    const sig=JSON.stringify([data.phase,data.cards,data.queue,data.error,data.id,data.status,data.frozen]);
    if(signature===sig)return;
    const prev=!signature?[]:[...document.querySelectorAll('article')].map(el=>({filter:el.querySelector('select')?.value,start:el.querySelector('.history').dataset.start,pick:el.querySelector('.pick')?.src,tentative:!!el.querySelector('.tentative')}));
    signature=sig;
    $('grid').innerHTML=data.cards.length?data.cards.map(card).join(''):'<div class="empty"><div class="radar"><i></i></div><h2>'+(data.error?'暂时无法读取选人，正在重试':data.id?'正在读取队友战绩…':'等待进入选人')+'</h2><p>进入选人后自动展示五人战绩</p><button class="preview">查看模拟阵容　→</button></div>';
    if(!data.cards.length){const btn=$('grid').querySelector('.preview');btn.hidden=!!data.id;btn.onclick=()=>$('demo').click()}
    if(!data.cards.length && stage && !preview && !data.id){
      $('grid').querySelector('h2').textContent=stage+' · 未捕获本局选人记录';
      $('grid').querySelector('p').textContent='请在下次选人前启动雷达，开局后会保留本局战绩。';
    }
    sortCards();
    document.querySelectorAll('article').forEach((el,i)=>{
      const select=el.querySelector('select'),list=el.querySelector('.history');
      const pick=el.querySelector('.pick');
      if(pick && data.cards[i].locked && prev[i] && (prev[i].tentative||prev[i].pick!==pick.src))
        el.querySelector('.portrait').classList.add('locked');
      el.querySelector('.rank').onclick=()=>openProfile(data.cards[i],el);
      if(!select)return;
      bindScroll(list);
      list.dataset.start=prev[i]?.start||0;
      select.onchange=()=>{
        finishPeek();
        list.firstElementChild.innerHTML=history(data.cards[i],select.value);
        list.dataset.start=0;
        layoutList(list);
        select.blur();
      };
      if(prev[i]?.filter){
        select.value=prev[i].filter;
        if(select.value)list.firstElementChild.innerHTML=history(data.cards[i],select.value);
        else select.selectedIndex=0;
      }
    });
    lists().forEach(layoutList);
  }catch{ $('status').textContent='本地服务断开';$('check').disabled=true }
}
$('demo').onclick=()=>{preview=!preview;historyMode();poll()};
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog')===$('dossier')?closeProfile():b.closest('dialog').close());
document.addEventListener('click',e=>{if(e.detail&&e.target.closest('button'))e.target.closest('button').blur()});
document.addEventListener('pointerdown',finishPeek,true);
$('settings').onclick=()=>{
  $('configured').textContent=state?.stored?'当前密钥已加密保存在本机':state?.configured?'本次运行已配置密钥':'尚未配置密钥';
  $('key').value='';$('err').textContent='';$('model').value=state?.model||'deepseek-flash';
  $('remember').checked=!!state?.stored;$('config').showModal();
};
$('config').onclose=()=>$('key').value='';
async function settings(clear){
  try{
    await post('/settings',{clear,key:$('key').value.trim(),remember:$('remember').checked,model:$('model').value});
    $('config').close();poll();
  }catch(e){$('err').textContent=e.message}
}
$('save').onclick=()=>settings(false);
$('clear').onclick=()=>{if(confirm('清除当前密钥及本机加密副本？'))settings(true)};
$('check').onclick=async()=>{
  if(pending)return;
  if(!state.report&&!state.configured)return $('settings').click();
  const id=state.id;
  $('report').showModal();
  if(state.report)return showReport(state.report);
  pending=true;$('check').disabled=true;
  $('results').innerHTML='<p>正在核对队友近 20 场战绩，分析本局能否依赖…</p>';
  try{
    const result=await post('/check'+suffix(),{id});
    if(state.id===id)showReport(result);
  }catch(e){$('results').textContent=e.message}
  finally{pending=false;poll()}
};
document.addEventListener('error',e=>{if(e.target.className==='avatar'||e.target.className==='pick')e.target.hidden=true;else if(e.target.matches?.('.row img')){const fallback=document.createElement('span');fallback.className=e.target.className==='pick'?'waiting':'missing';fallback.textContent=e.target.alt.slice(0,2);e.target.replaceWith(fallback)}},true);
poll();setInterval(poll,900);
