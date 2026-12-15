import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config, dataDir } from "./config.js";
import { exec, withGateway } from "./ssh-jump.js";
import { controllerIP, neighborIP, profile, resolver, type Profile } from "./discovery.js";

const file=path.join(dataDir,"discovery.json");
let active:Profile|undefined;
let invalid=false;
if(existsSync(file)){
  try{
    const stored=JSON.parse(readFileSync(file,"utf8"));
    if(stored!==null) active=profile(stored);
  }catch{invalid=true;}
}
export function discovery(){
  if(invalid)throw Error("IP-Erkennung beschädigt. Bitte in Settings neu einrichten.");
  return active;
}
export async function neighbors(){
  return withGateway(config.connection.gateway,async client=>{
    const result=await exec(client,"ip -4 neigh show",5000);
    if(result.code!==0)throw Error("Gateway kann die lokale Nachbartabelle nicht lesen.");
    return result.stdout;
  });
}
export async function lookup(p:Profile){
  return p.method==="controller"?controllerIP(p):neighborIP(await neighbors(),p.mac);
}
export const addresses=resolver(lookup);
export function modemHost(){
  return invalid ? "—" : active ? addresses.current()||"—" : config.connection.modem.host;
}
export function publishProfile(p?:Profile){
  writeFileSync(file+".tmp",JSON.stringify(p??null),{mode:0o600});
  renameSync(file+".tmp",file);
  active=p;
  invalid=false;
  addresses.reset();
}
export function summary(){
  const {key,...data}=active??{} as Partial<Profile>;
  return { ...data, enabled:!!active, invalid, keySet:!!key, address:addresses.current() };
}

// Retry only transport setup. Once work begins, never replay commands or SMS.
export async function runResolved<T>(p:Profile, connect:(host:string,begin:()=>void)=>Promise<T>, cache=addresses){
  const first=await cache.address(p);
  let started=false;
  const mark=()=>{started=true;};
  try{return await connect(first,mark);}
  catch(e){
    if(started || /authentication methods failed/i.test(String(e)))throw e;
    const updated=await cache.address(p,true);
    if(updated===first)throw e;
    return connect(updated,mark);
  }
}
