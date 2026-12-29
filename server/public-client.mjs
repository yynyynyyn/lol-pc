// Read-only Node transport for the published taxilng/lol-uniapp client.
// Read only match summaries and details. No account login or asset lookups.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
export const target='最近喜欢叉烧酥#65853';
export const commit='8bbd1ca81b4a91aa623955087966cc18eb5f6ef9';
const digest={
  'axios/api':'36883DD643AD808FB37505168CB03C31AA36CAEF111B63C791E325EB02176E23',
  'utils/area':'F57628EFBB65A3D33F0F4BE8F4A3A0CA7430D75181410E224B0EE0573065E9E2',
  'utils/auth':'831F1F7C3D1A0FED31058F83EE697F4B19609A5A2B0D96B170ABF9F3635AD97E',
  'utils/md5':'1EE691408DED88B000FC0F4918AECB38864294F0C400B383111E565E9C780AD2'
};
const modules=new Map();
const root=new URL('./.client/',import.meta.url);
export const base='https://a.2025lol.top';
const context=vm.createContext({uni:{
  getStorageSync:key=>key==='baseUrl'?'2':'',
  getSystemInfoSync:()=>({platform:'node'}),
  async request({method,url,data}){
    if((method??'GET')!=='GET'||!['','/findOrderDetailInfoAll'].some(path=>url===base+'/lzyumi/lol/info'+path))throw Error('数据源超出查询范围');
    const qs=Object.entries(data).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&');
    const response=await fetch(url+'?'+qs,{redirect:'error',signal:AbortSignal.timeout(45000)});
    if(!response.ok)throw Error('HTTP '+response.status);
    const text=await response.text();
    let result;
    try{ result=JSON.parse(text) }catch{throw Error('未返回 JSON')}
    return {data:result};
  }
}},{codeGeneration:{strings:false,wasm:false}});
function preprocess(src){
  const check=[true];
  return src.split('\n').filter(line=>{
    const m=line.trim().match(/^\/\/\s*#(ifdef|ifndef|endif)\s*([\w-]*)/);
    if(!m)return check.at(-1);
    if(m[1]==='endif')check.pop();
    else check.push(check.at(-1)&&((m[1]==='ifdef')===(m[2]==='H5')));
    return false;
  }).join('\n');
}
async function load(path){
  if(path==='lodash/pick')path='unused';
  else path=path.replace(/^@\//,'').replace(/\.js$/,'');
  if(modules.has(path))return modules.get(path);
  if(!['utils/area','utils/auth','utils/md5','axios/api','unused'].includes(path))throw Error('不支持的模块');
  let src='export default ()=>{throw Error("unused dependency")}';
  if(path!=='unused'){
    const file=new URL(path.split('/')[1]+'.js',root);
    try{src=await readFile(file,'utf8')}catch{
      const r=await fetch('https://raw.githubusercontent.com/taxilng/lol-uniapp/'+commit+'/src/'+path+'.js',{signal:AbortSignal.timeout(20000)});
      if(!r.ok)throw Error('客户端源码不可用');
      src=await r.text();
      await mkdir(root,{recursive:true});
      await writeFile(file,src);
    }
    if(createHash('sha256').update(src).digest('hex').toUpperCase()!==digest[path])
      throw Error('客户端文件与已验证版本不一致 '+path);
  }
  const mod=new vm.SourceTextModule(preprocess(src),{identifier:path,context});
  modules.set(path,mod);
  return mod;
}
export async function lookup(keyword=target){
  if(!/^[^#\r\n]{1,36}#[a-zA-Z0-9]{3,8}$/.test(keyword))throw Error('请使用完整的昵称#编号');
  const api=await load('axios/api');
  if(api.status==='unlinked'){
    await api.link(load);
    await api.evaluate({timeout:2500});
  }
  const {platform2areaId,platformMap}=modules.get('utils/area').namespace;
  const areaId=platform2areaId.NJ100,areaName=platformMap.NJ100;
  const [game,tag]=keyword.split('#');
  const {data}=await api.namespace.searchPlayerAll({
    nickname:game+'*~*~*'+tag,allCount:20,areaId,areaName,seleMe:1,filter:'1',openId:'',
    ...modules.get('utils/auth').namespace.getSign()
  },base,{skipAssets:true});
  if(data?.code!==1||!data.battleInfo)throw Error('查询未成功 '+JSON.stringify([data?.code,String(data?.msg||data?.message||'').slice(0,100)]));
  return data;
}
export async function latestDetail(keyword=target){
  const list=await lookup(keyword);
  const {openId,areaId,nameInfoNew}=list.battleInfo;
  const first=list.data?.[0];
  if(nameInfoNew!==keyword||Number(areaId)!==3||!first?.gameId||!openId)throw Error('未能匹配角色或对局');
  const {data}=await modules.get('axios/api').namespace.searchPlayerHistory({
    openId,areaId,gameId:first.gameId,...modules.get('utils/auth').namespace.getSign()
  });
  if(!data?.data)throw Error('详情未返回 '+JSON.stringify([data?.code,data?.message]).slice(0,100));
  return {nameInfoNew,areaId,first,detail:data.data,retrievedAt:new Date().toISOString()};
}
