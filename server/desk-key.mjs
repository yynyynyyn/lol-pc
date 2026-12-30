import {spawnSync} from 'node:child_process';
import {existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
const path=join(process.env.LOCALAPPDATA||'.','RiftRadar','bp.key');
function vault(command,input){
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop';$path=Join-Path $env:LOCALAPPDATA 'RiftRadar/bp.key';"+command],
    {env:{...process.env,PSModulePath:undefined},input,windowsHide:true,encoding:'utf8'});
  if(result.status!==0)throw Error('VAULT_ERROR');
  return result.stdout.trim();
}
export function readKey(){
  return existsSync(path)?vault("[Net.NetworkCredential]::new('',(Get-Content $path|ConvertTo-SecureString)).Password"):'';
}
export function saveKey(key){
  if(!key) return rmSync(path,{force:true});
  vault("New-Item -ItemType Directory -Force (Split-Path $path)|Out-Null;ConvertTo-SecureString ([Console]::In.ReadToEnd()) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -Encoding ascii $path",key);
}
