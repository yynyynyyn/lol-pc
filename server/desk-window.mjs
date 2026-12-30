import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {spawn} from 'node:child_process';

export function openWindow(){
  const url='http://127.0.0.1:17654';
  const roots=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean);
  const browser=['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe']
    .flatMap(file=>roots.map(root=>join(root,file))).find(existsSync);
  const child=spawn(browser||'explorer.exe',browser?['--app='+url,'--window-size=1440,900']:[url],
    {detached:true,stdio:'ignore'});
  child.on('error',()=>console.warn('Open '+url));
  child.unref();
}
