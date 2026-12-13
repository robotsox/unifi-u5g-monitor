// Home Assistant adapter for U5G-Max radio preferences. Protocol reference:
// https://github.com/ManuelDrescher/u5gmax-bandfixer/tree/f06792bd63217e51c70daf45efce87bd8eb50bc3
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Client } from "ssh2";
import { dataDir } from "./config.js";
import { withModem } from "./u5g.js";
import { exec } from "./ssh-jump.js";

const list = z.array(z.number().int().min(1).max(255)).max(255)
  .transform(ns => [...new Set(ns)].sort((a,b) => a-b));
const profile = z.object({
  // The modem may return an empty default or additional RATs. Preserve its
  // value for rollback only. User-selected modes remain restricted in target.
  mode: z.string().max(120).regex(/^[a-zA-Z0-9_,. +:/-]*$/).refine(v=>!/\d{8}/.test(v)),
  lte: list, sa: list, nsa: list,
}).strict();
type Profile = z.infer<typeof profile>;
const target = profile.refine(p => p.lte.length > 0 && (
  p.mode === "lte" ? !p.sa.length && !p.nsa.length :
  p.mode === "5gnr,lte" && (p.sa.length + p.nsa.length > 0)
));
const trialSchema = z.object({ previous:profile, choice:target, expires:z.number(), persistent:z.boolean() });
const saved = z.object({
  key:z.string().regex(/^[a-f0-9]{64}$/), original:profile, active:target.nullable(),
  trial:trialSchema.nullable(), revision:z.string(), lastWrite:z.number(),
});
type Saved = z.infer<typeof saved>;
const change = z.object({ action:z.enum(["trial","keep","undo","restore","stop","check"]),
  token:z.string().max(80), choice:target.optional(), persistent:z.boolean().optional(), confirm:z.literal(true) }).strict();
type Action = z.infer<typeof change>;
type Result = Record<string,unknown>;
type Radio = {
  key:string; current:Profile; rat:string; supported:{lte:number[];nr:number[]};
  write:(p:Profile)=>Promise<Profile>;
};
type Connect = <T>(use:(radio:Radio)=>Promise<T>)=>Promise<T>;
type Log = (msg:string, warn?:boolean)=>void;
class Notice extends Error {}
function fail(message:string):never { throw new Notice(message); }
const digest = (v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function same(a:Profile,b:Profile) {
  const normalized = (s:string)=>s.toLowerCase().split(",").map(t=>t.trim()).sort().join(",");
  return normalized(a.mode) === normalized(b.mode) && a.lte.join() === b.lte.join() &&
    (a.mode === "lte" || (a.sa.join() === b.sa.join() && a.nsa.join() === b.nsa.join()));
}
function numbers(value:unknown):number[] {
  if (value === undefined || value === null || value === "") return [];
  const parts = Array.isArray(value) ? value : String(value).split(",");
  if (!parts.every(n => /^\d{1,3}$/.test(String(n).trim()))) fail("Unbekanntes Bandformat. Keine Änderung möglich.");
  return list.parse(parts.map(Number));
}
export function decode(r:Result):Profile {
  if (typeof r.mode !== "string" || !Object.hasOwn(r,"lte_band")) fail("Keine vollständigen Funkparameter vom Modem.");
  const p = profile.safeParse({mode:r.mode, lte:numbers(r.lte_band),
    sa:numbers(r.nr5g_sa_band), nsa:numbers(r.nr5g_nsa_band)});
  if (!p.success) fail("Ungültiges Modusformat. Die App hat keine Bänder geändert.");
  return p.data;
}
export function encode(p:Profile) {
  return { mode:p.mode, lte_band:p.lte.join(","), ...(p.mode === "lte" ? {} :
    { nr5g_sa_band:p.sa.join(","), nr5g_nsa_band:p.nsa.join(",") }) };
}
function supported(input:unknown) {
  if (!Array.isArray(input)) return [];
  const parsed = list.safeParse(input.map(v => Number(String(v).replace(/^[bn]/i,""))));
  return parsed.success ? parsed.data : [];
}
const wait = (ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

// A constant executable and JSON on stdin keep SIM identifiers out of command lines.
async function call(client:Client, method:"get-sim-state"|"get-radio-pref"|"set-radio-pref", params?:Result):Promise<Result> {
  const result = await exec(client,"uiwwand-ctl",12000,JSON.stringify({method,params})+"\n");
  if (result.code !== 0) fail("Modemaufruf fehlgeschlagen ("+method+"). Firmware und SSH-Rechte prüfen.");
  let reply;
  try { reply=JSON.parse(result.stdout); } catch { fail("Ungültige Modemantwort ("+method+")."); }
  if (reply?.error || !reply?.result || typeof reply.result !== "object" || Array.isArray(reply.result))
    fail("Das Modem hat "+method+" nicht bestätigt.");
  return reply.result;
}

export const liveRadio:Connect = use => withModem(async client=>{
  const dump=await exec(client,"mca-dump",15000);
  if(dump.code!==0) fail("Gerätekennung nicht verfügbar.");
  const device=JSON.parse(dump.stdout);
  const model=[device.model,device.model_display].join(" ");
  const id=device.serial || device.mac;
  if(!/UMBBE|U5G[ _-]*MAX/i.test(model) || !id) fail("Bandsteuerung nur für ein erkanntes U5G Max.");
  const sim=async()=>{
    const iccid=String((await call(client,"get-sim-state")).iccid ?? "").trim();
    if(!/^\d{18,20}$/.test(iccid)) fail("Keine aktive SIM erkannt. Später erneut lesen.");
    return iccid;
  };
  const iccid=await sim();
  const read=async()=>decode(await call(client,"get-radio-pref",{iccid}));
  const current=await read();
  const radio=device.mbb?.radio ?? {};
  return use({
    key:digest([id,iccid]), current, rat:String(radio.rat_mode_active || radio.rat || ""),
    supported:{lte:supported(radio.lte_bands),nr:supported(radio.nr5g_bands)},
    async write(p) {
      if(await sim()!==iccid) fail("SIM gewechselt. Vorgang abgebrochen.");
      await call(client,"set-radio-pref",{iccid,...encode(p)});
      for(const delay of [2000,3000]){
        await wait(delay);
        const actual=await read();
        if(same(actual,p)) return actual;
      }
      fail("Das Modem meldet nach dem Schreiben andere Bänder. Bitte erneut lesen.");
    }
  });
});

function validateChoice(radio:Radio,p:Profile) {
  for(const [bands,caps,prefix] of [[p.lte,radio.supported.lte,"B"],[p.sa,radio.supported.nr,"n"],[p.nsa,radio.supported.nr,"n"]] as const){
    const unknown=bands.find(n=>caps.length && !caps.includes(n));
    if(unknown) fail(prefix+unknown+" wird vom Modem nicht als unterstützt gemeldet.");
  }
}

export function bandManager(connect:Connect, log:Log, file=path.join(dataDir,"bands.json"), now=Date.now) {
  let state:Saved|null=null, corrupt=false, busy=false, lastCheck=0, lastError="";
  try { if(existsSync(file)) state=saved.nullable().parse(JSON.parse(readFileSync(file,"utf8"))); }
  catch { corrupt=true; }
  function commit(value:Saved|null) {
    const next=value ? saved.parse({...value,revision:randomUUID()}) : null;
    writeFileSync(file+".tmp",JSON.stringify(next),{mode:0o600});
    renameSync(file+".tmp",file);
    state=next;
  }
  async function run(input?:unknown, background=false) {
    if(corrupt) fail("Gespeichertes Bandprofil ist beschädigt. Keine automatische Änderung.");
    if(busy) fail("Bandprüfung läuft bereits. Bitte kurz warten.");
    const request = input===undefined ? undefined : change.safeParse(input);
    if(request && !request.success) fail("Auswahl ungültig. Mindestens ein LTE-Band und gültige Bandnummern (1–255) wählen.");
    const action:Action|undefined=request?.data;
    busy=true;
    try {
      return await connect(async r=>{
        if(state && state.key!==r.key) fail("Andere SIM oder anderes Modem erkannt. Das gespeicherte Profil wird nicht übertragen.");
        const revision=()=>digest([r.key,r.current,state?.revision]);
        if(action && action.token!==revision()) fail("Modem oder Profil hat sich geändert. Bitte neu einlesen.");
        const write=async(p:Profile,force=false)=>{
          if(force || !same(p,r.current)) r.current=await r.write(p);
          if(!same(p,r.current)) fail("Rückleseprüfung fehlgeschlagen.");
        };
        const trial=state?.trial;
        const undo=async()=>{
          if(!state || !trial) fail("Kein Test aktiv.");
          const old=state;
          await write(trial.previous);
          commit({...old,trial:null,lastWrite:now()});
          log("Bandtest beendet. Vorherige Modemeinstellung wiederhergestellt.");
        };
        if(background){
          if(!state) return;
          if(trial) {
            if(now()>=trial.expires) await undo();
          } else if(state.active) {
            const old=state, active=state.active;
            const recovery=r.rat.toUpperCase()==="WCDMA" && now()-old.lastWrite>=600000;
            if(!same(r.current,active) || recovery) {
              validateChoice(r,active);
              commit({...old,lastWrite:now(),active:null});
              await write(active,recovery);
              commit({...old,lastWrite:now()});
              log("Bandfixierung erneut angewendet und geprüft.");
            }
          }
        } else if(action) {
          if(trial && action.action!=="keep" && action.action!=="undo") fail("Zuerst den laufenden Test beenden.");
          switch(action.action) {
            case "trial": {
              if(!action.choice || action.persistent===undefined) fail("Bandprofil fehlt.");
              validateChoice(r,action.choice);
              const old=state ?? {key:r.key,original:r.current,active:null,revision:"",trial:null,lastWrite:0};
              const test={previous:r.current,choice:action.choice,persistent:action.persistent,expires:now()+180000};
              commit({...old,trial:test,lastWrite:now()});
              try {await write(test.choice);}
              catch {fail("Test nicht bestätigt. Bitte neu einlesen. Nach Ablauf versucht die App die vorherigen Werte wiederherzustellen.");}
              log("Bandtest gestartet. Bestätigung innerhalb von drei Minuten erforderlich.");
              break;
            }
            case "keep":
              if(!state || !trial || now()>=trial.expires) fail("Kein gültiger Test mehr aktiv.");
              if(!same(r.current,trial.choice)) fail("Bänder weichen vom Test ab. Bitte zurücknehmen.");
              commit({...state,active:trial.persistent?trial.choice:null,trial:null,lastWrite:now()});
              log(trial.persistent?"Dauerhafte Bandfixierung bestätigt.":"Bänder einmalig übernommen.");
              break;
            case "undo": await undo();break;
            case "restore":
              if(!state) fail("Keine gesicherte Ausgangseinstellung vorhanden.");
              commit({...state,active:null});
              await write(state.original);
              commit(null);
              log("Ursprüngliche Bandwahl wiederhergestellt und Fixierung beendet.");
              break;
            case "stop":
              if(!state) fail("Keine aktive Fixierung.");
              commit({...state,active:null});
              log("Automatische Bandfixierung beendet. Modemeinstellung bleibt erhalten.");
              break;
            case "check": {
              if(!state?.active) fail("Keine dauerhafte Fixierung aktiv.");
              const old=state, active=state.active;
              validateChoice(r,active);
              if(!same(r.current,active)){
                commit({...old,active:null});
                await write(active);
                commit({...old,lastWrite:now()});
              }
              log("Bandprofil geprüft und bestätigt.");
              break;
            }
          }
        }
        lastError="";
        return {current:r.current,supported:r.supported,original:state?.original,active:state?.active,
          trial:state?.trial,token:revision(),serverTime:now(),matches:state?.active?same(state.active,r.current):null};
      });
    } catch (error) {
      const message=error instanceof Notice ? error.message : "Banddaten nicht verfügbar. Modemverbindung und Firmware prüfen.";
      if((action || background) && lastError!==message) { lastError=message; log(message,true); }
      throw new Notice(message);
    } finally {busy=false;}
  }
  async function tick(){
    if(!state || corrupt || busy) return;
    if(state.trial ? now()<state.trial.expires || now()-lastCheck<15000 : !state.active || now()-lastCheck<120000) return;
    lastCheck=now();
    await run(undefined,true).catch(()=>undefined);
  }
  return {run,tick};
}

export function registerBands(app:FastifyInstance,log:Log,ready:()=>boolean) {
  const manager=bandManager(liveRadio,log);
  app.route({url:"/api/bands",method:["GET","POST"],handler:async(req,reply)=>{
    if(!ready()) return reply.code(409).send({error:"Modem derzeit offline. Verbindung prüfen."});
    if(req.method==="POST" && (!req.body || req.headers["x-u5g-intent"]!=="bands" || !req.headers["content-type"]?.startsWith("application/json")))
      return reply.code(400).send({error:"Explizite Bestätigung erforderlich."});
    try {return await manager.run(req.method==="POST"?req.body:undefined);}
    catch(error){return reply.code(409).send({error:error instanceof Notice?error.message:"Bandprüfung nicht möglich."});}
  }});
  const timer=setInterval(()=>{if(ready()) void manager.tick();},5000);
  timer.unref();
  app.addHook("onClose",async()=>{clearInterval(timer);});
}
