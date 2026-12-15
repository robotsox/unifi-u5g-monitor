import { isIPv4 } from "node:net";
import { request } from "node:https";
import type { TLSSocket } from "node:tls";
import { z } from "zod";

export function macOf(v: unknown) {
  const hex = String(v ?? "").trim().toLowerCase().replace(/[:-]/g, "");
  return /^[\da-f]{12}$/.test(hex) && hex !== "000000000000" && !(parseInt(hex.slice(0,2),16) & 1)
    ? hex.match(/../g)!.join(":") : "";
}
export function samePin(a:string,b:string){
  const base=(v:string)=>/^[a-f0-9]{64}$/i.test(v.trim())?Buffer.from(v.trim(),"hex").toString("base64").replace(/=+$/,""):v.trim().replace(/^SHA256:/i,"").replace(/=+$/,"");
  return !!a && !!b && base(a)===base(b);
}
export function usable(ip: string) {
  return typeof ip === "string" && isIPv4(ip) && !/^(0|127|169\.254)\./.test(ip) && Number(ip.split(".")[0]) < 224;
}
export function origin(host: string) {
  const raw = host.trim().replace(/\/$/, "");
  if (!/^(https:\/\/)?[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(raw)) throw Error("Controller als HTTPS-Host mit optionalem Port angeben.");
  const url = new URL(raw.startsWith("https:") ? raw : "https://" + raw);
  if (!url.hostname || url.port === "0") throw Error("Ungültige Controller-Adresse.");
  return url.origin;
}
export const schema = z.object({
  method: z.enum(["controller","gateway"]),
  mac: z.string().transform(macOf).refine(Boolean),
  fingerprint: z.string().trim().regex(/^(SHA256:[A-Za-z0-9+/]{43}=?|[a-fA-F0-9]{64})$/),
  interval: z.number().int().min(15).max(900).default(60),
  controller: z.string().trim().max(260).default(""),
  site: z.string().trim().max(100).default(""),
  standalone: z.boolean().default(false),
  cert: z.string().trim().transform(v=>v.replace(/:/g,"").toLowerCase()).refine(v=>!v||/^[a-f0-9]{64}$/.test(v)).default(""),
  key: z.string().trim().max(4096).default(""),
});
export type Profile = z.infer<typeof schema>;

export function profile(input: unknown, saved?: Profile): Profile {
  const parsed=schema.safeParse(input);
  if(!parsed.success) throw Error("MAC, SHA256-Fingerabdruck, Zertifikat oder Intervall prüfen.");
  const p=parsed.data;
  if(p.method==="gateway") return {...p,key:"",cert:"",controller:"",site:"",standalone:false};
  p.controller=origin(p.controller);
  if(!p.key && saved?.method==="controller" && saved.controller===p.controller && saved.cert===p.cert && saved.standalone===p.standalone) p.key=saved.key;
  if(!/^[\x21-\x7e]+$/.test(p.key)) throw Error("API-Key des Controllers eintragen. Bei einem Wechsel des Ziels oder Zertifikats erneut eingeben.");
  return p;
}

export function uniqueIP(ips:string[]) {
  const unique=[...new Set(ips)];
  if(unique.length!==1 || !usable(unique[0])) throw Error(unique.length>1 ? "Mehrere IPs für diese MAC. Keine Verbindung." : "Keine eindeutige aktive IPv4 für diese MAC gefunden.");
  return unique[0];
}

// Only use entries the gateway has already learned. Never probe addresses.
export function neighborMac(text:string, host:string){
  const found=new Set<string>();
  for(const line of text.split(/\r?\n/)){
    const parts=line.trim().split(/\s+/);
    const i=parts.indexOf("lladdr");
    const mac=i>0?macOf(parts[i+1]):"";
    if(mac && parts[0]===host && neighborIP(line,mac)===host)found.add(mac);
  }
  return found.size===1?[...found][0]:"";
}
export function neighborIP(text:string, mac:string) {
  const ips:string[]=[], reachable:string[]=[];
  for(const line of text.split(/\r?\n/)){
    const fields=line.trim().split(/\s+/);
    const i=fields.indexOf("lladdr");
    if(i>0 && mac && macOf(fields[i+1])===mac && fields.some(v=>["REACHABLE","DELAY","PROBE","STALE","PERMANENT"].includes(v))) {
      ips.push(fields[0]);
      if(fields.includes("REACHABLE"))reachable.push(fields[0]);
    }
  }
  return uniqueIP(reachable.length?reachable:ips);
}

type Page={data:Record<string,unknown>[];totalCount?:number};
type Reader=(p:Profile, path:string)=>Promise<Page>;
export const fetchPage: Reader = (p, path) => new Promise((resolve,reject)=>{
  const base=p.standalone?"/integration/v1":"/proxy/network/integration/v1";
  // A fresh TLS socket per request. Queue no HTTP headers before validation.
  const req=request(p.controller+base+path,{method:"GET",agent:false,rejectUnauthorized:!p.cert},res=>{
    if(res.statusCode!==200){
      res.resume();
      reject(Error("UniFi HTTP "+res.statusCode+" – API-Pfad, Key und Leserechte prüfen."));return;
    }
    const chunks:Buffer[]=[];let size=0;
    res.on("data",(buf:Buffer)=>{
      size+=buf.length;
      if(size>2097152){req.destroy(Error("UniFi-Antwort zu groß."));return;}
      chunks.push(buf);
    });
    res.on("error",()=>reject(Error("UniFi-Antwort unterbrochen.")));
    res.on("end",()=>{
      try{resolve(JSON.parse(Buffer.concat(chunks).toString()));}
      catch{reject(Error("Controller liefert kein JSON. API-Pfad prüfen."));}
    });
  });
  const timer=setTimeout(()=>req.destroy(Error("Zeitüberschreitung beim Controller.")),6500);
  req.on("close",()=>clearTimeout(timer));
  req.on("error",e=>reject(Error(/cert|ssl|tls/i.test(e.message) ? "TLS-Zertifikat prüfen. Bei lokaler CA den geprüften SHA256-Zertifikatfingerabdruck eintragen." : "Controller nicht erreichbar oder TLS-Prüfung fehlgeschlagen.")));
  req.on("socket",socket=>{
    const tls=socket as TLSSocket;
    tls.once("secureConnect",()=>{
      const digest=tls.getPeerCertificate()?.fingerprint256?.replace(/:/g,"").toLowerCase();
      if(p.cert ? digest!==p.cert : !tls.authorized){req.destroy(Error("TLS certificate mismatch"));return;}
      req.setHeader("Accept","application/json");
      req.setHeader("X-API-Key",p.key);
      req.end();
    });
  });
});

export async function controllerIP(p:Profile, get:Reader=fetchPage) {
  const until=Date.now()+14000;
  async function all(path:string){
    const rows:Page["data"]=[];
    for(let page=0;page<50;page++){
      if(Date.now()>until)throw Error("Controller-Abfrage zu langsam. Standort eingrenzen.");
      const r=await get(p,path+"?offset="+rows.length+"&limit=100");
      if(!Array.isArray(r?.data))throw Error("Unerwartete Antwort des UniFi Controllers.");
      rows.push(...r.data);
      if(r.totalCount==null ? r.data.length<100 : rows.length>=r.totalCount)return rows;
      if(!r.data.length)break;
    }
    throw Error("Unvollständige UniFi-Geräteliste.");
  }
  const sites=(await all("/sites")).filter(s=>!p.site || s.id===p.site || s.name===p.site || s.internalReference===p.site);
  if(!sites.length || (p.site && sites.length!==1))throw Error("UniFi-Standort nicht eindeutig gefunden.");
  const devices:Page["data"]=[];
  for(const s of sites){
    if(typeof s.id!=="string"||!/^[a-zA-Z0-9_-]+$/.test(s.id))throw Error("Ungültige Standort-ID.");
    const entries=await all("/sites/"+s.id+"/devices");
    devices.push(...entries.filter(d=>macOf(d.macAddress)===p.mac));
  }
  if(devices.length!==1)throw Error("Genau ein adoptiertes Gerät mit dieser MAC erforderlich. Standort und MAC prüfen.");
  if(devices[0].state!=="ONLINE")throw Error("U5G laut UniFi nicht online.");
  return uniqueIP([String(devices[0].ipAddress??"")]);
}

export function resolver(lookup:(p:Profile)=>Promise<string>, now=Date.now){
  let value="", expires=0, pending:Promise<string>|undefined;
  let active:Profile|undefined;
  function reset(){active=undefined;value="";expires=0;pending=undefined;}
  return {
    reset,
    current:()=>value,
    async address(p:Profile,force=false){
      if(active!==p){reset();active=p;}
      if(pending)return pending;
      if(!force && value && now()<expires)return value;
      value="";
      const task=lookup(p).then(ip=>{
        if(active!==p || pending!==task)throw Error("Einstellungen geändert. Erkennung erneut starten.");
        value=uniqueIP([ip]);expires=now()+p.interval*1000;return value;
      }).finally(()=>{if(task===pending)pending=undefined;});
      pending=task;
      return task;
    }
  };
}
