import { useEffect, useRef, useState } from 'react'
import { Check, History, RadioTower, RefreshCw, ShieldCheck, SlidersHorizontal, Timer } from 'lucide-react'
import { api, type Status } from './lib'
import './bands.css'

type ListKey = 'lte' | 'sa' | 'nsa'
type Profile = Record<ListKey,number[]> & {mode:string}
type Snapshot = {
  token:string; serverTime:number; current:Profile; original?:Profile; active?:Profile
  matches:boolean|null; supported:{lte:number[]; nr:number[]}
  trial?:{choice:Profile; previous:Profile; expires:number; persistent:boolean}
}
const presets={lte:[1,3,7,8,20,28,32],nr:[1,3,7,8,20,28,78]}
const sort=(ns:number[])=>[...new Set(ns)].sort((a,b)=>a-b)
const labels=(ns:number[],prefix:string)=>ns.map(n=>prefix+n).join(' · ') || 'Keine Bandliste gemeldet'
const mode=(p:Profile)=>p.mode==='lte'?'Nur LTE':p.mode==='5gnr,lte'?'LTE + 5G':p.mode.toUpperCase()||'Keine Vorgabe'
function Summary({p}:{p:Profile}) {
  return <dl className="bf-list">{[['Modus',mode(p)],['LTE',labels(p.lte,'B')],['5G SA',p.mode==='lte'?'Aus':labels(p.sa,'n')],['5G NSA',p.mode==='lte'?'Aus':labels(p.nsa,'n')]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}
function Picker({name,help,selected,caps,options,update,lte=false}:{name:string;help:string;selected:number[];caps:number[];options:number[];update:(ns:number[])=>void;lte?:boolean}) {
  const [custom,setCustom]=useState('')
  const [error,setError]=useState('')
  const prefix=lte?'B':'n'
  const choices=sort([...(caps.length?caps:lte?presets.lte:presets.nr),...options,...selected])
  function add(){
    const tokens=custom.trim().split(/[,\s]+/)
    const pattern=lte?/^b?\d{1,3}$/i:/^n?\d{1,3}$/i
    const bands=tokens.map(t=>Number(t.replace(/^[bn]/i,'')))
    if(!tokens.every(t=>pattern.test(t)) || bands.some(n=>n<1||n>255)) return setError('Gültige Bandnummern von 1 bis 255 eingeben.')
    if(caps.length && bands.some(n=>!caps.includes(n))) return setError('Dieses Band wird vom Modem nicht als unterstützt gemeldet.')
    update(sort([...selected,...bands]));setCustom('');setError('')
  }
  return <section className="bf-picker">
    <div className="bf-row"><strong>{name}</strong><span>{selected.length} ausgewählt</span></div>
    <p>{help}</p>
    <div className="bf-chips" role="group" aria-label={name}>{choices.map(n=>{
      const on=selected.includes(n)
      return <button key={n} aria-pressed={on} disabled={!on && !!caps.length && !caps.includes(n)} onClick={()=>update(on?selected.filter(a=>a!==n):sort([...selected,n]))}>{on && <Check size={13}/>}{prefix}{n}</button>
    })}</div>
    <div className="bf-tools"><button onClick={()=>update(choices.filter(n=>!caps.length||caps.includes(n)))}>Alle angezeigten</button><button onClick={()=>update([])}>Leeren</button>
    <input aria-label={name+' hinzufügen'} placeholder={lte?'z. B. B3, B7':'z. B. n78'} value={custom} onChange={e=>{setCustom(e.target.value);setError('')}} onKeyDown={e=>{if(e.key==='Enter')add()}}/>
    <button disabled={!custom.trim()} onClick={add}>Hinzufügen</button></div>
    {error&&<p role="alert">{error}</p>}
  </section>
}

export function Bands({status}:{status:Status|null}){
  const [data,setData]=useState<Snapshot>()
  const [draft,setDraft]=useState<Profile>()
  const [lteOnly,setLteOnly]=useState(false)
  const [persist,setPersist]=useState(true)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const [remaining,setRemaining]=useState(0)
  const inflight=useRef(false)
  const online=!!status?.connected
  const trial=data?.trial
  const selected:Profile|undefined=draft && {mode:lteOnly?'lte':'5gnr,lte',lte:draft.lte,sa:lteOnly?[]:draft.sa,nsa:lteOnly?[]:draft.nsa}
  const invalid=!selected?.lte.length?'Mindestens ein LTE-Band auswählen.':!lteOnly&&!selected.sa.length&&!selected.nsa.length?'5G-Band auswählen oder „Nur LTE“ aktivieren.':''
  function edit(p:Profile){setDraft(p);setLteOnly(p.mode==='lte')}
  async function load(action?:string){
    if(inflight.current) return
    const prompts:Record<string,string>={
      trial:'Bänder jetzt am Modem ändern? Die Mobilfunkverbindung kann abbrechen. Ohne Bestätigung versucht die App nach drei Minuten, die vorherige Auswahl wiederherzustellen. Dazu müssen App und Modem erreichbar sein.',
      restore:'Die ursprünglich gesicherten Bänder wiederherstellen und die Fixierung beenden? Die Verbindung kann kurz ausfallen.',
      stop:'Automatische Fixierung beenden? Die aktuelle Bandwahl bleibt am Modem bestehen.',
      check:'Gespeichertes Profil bei einer Abweichung erneut setzen? Das kann die Verbindung unterbrechen.',
      undo:'Die Bandwahl vor diesem Test wiederherstellen?'
    }
    if(action&&prompts[action]&&!window.confirm(prompts[action])) return
    inflight.current=true;setBusy(true);setError('');setMessage('')
    try {
      const result=await api<Snapshot>('/api/bands',action?{method:'POST',headers:{'content-type':'application/json','x-u5g-intent':'bands'},
        body:JSON.stringify({action,token:data?.token,confirm:true,...(action==='trial'?{choice:selected,persistent:persist}:{})})}:undefined)
      if(!result.current) throw new Error('Modemantwort fehlt. Bitte die App neu öffnen.')
      setData(result);edit(result.current);setPersist(result.trial?.persistent??true)
      const seconds=result.trial?Math.max(0,Math.ceil((result.trial.expires-result.serverTime)/1000)):0
      setRemaining(seconds)
      if(action) setMessage(({trial:'Test gestartet. Prüfe jetzt die Verbindung.',keep:result.active?'Dauerhafte Fixierung aktiv.':'Bandwahl einmalig übernommen.',undo:'Vorherige Bandwahl wiederhergestellt.',restore:'Ausgangszustand wiederhergestellt.',stop:'Automatische Fixierung beendet.',check:'Profil stimmt mit dem Modem überein.'} as Record<string,string>)[action])
    }catch(e){setError(e instanceof Error?e.message:'Bandprüfung fehlgeschlagen.');if(action)setData(undefined)}
    finally{inflight.current=false;setBusy(false)}
  }
  useEffect(()=>{if(online&&!data) void load()},[online])
  useEffect(()=>{
    if(!trial||!data) return
    const end=Date.now()+trial.expires-data.serverTime
    let next=end>Date.now()?end+6000:Date.now()+20000
    const timer=setInterval(()=>{
      setRemaining(Math.max(0,Math.ceil((end-Date.now())/1000)))
      if(Date.now()>next && online){next=Date.now()+20000;void load()}
    },1000)
    return ()=>clearInterval(timer)
  },[data,online,trial])
  const pick=(key:ListKey,name:string,help:string)=>draft&&data&&<Picker key={key} name={name} help={help} selected={draft[key]} lte={key==='lte'} caps={key==='lte'?data.supported.lte:data.supported.nr} options={[...data.current[key],...(data.original?.[key]||[])]} update={ns=>setDraft({...draft,[key]:ns})}/>
  return <div className="bf">
    <div className="bf-row bf-head"><div><strong><RadioTower size={18}/>{status?.radio?.operator||'Mobilfunk'} · {status?.radio?.band||'—'}</strong>
      <p>Aktives Band · Die Auswahl unten legt fest, welche Bänder das Modem nutzen darf.</p></div>
      <button className="btn" disabled={!online||busy} onClick={()=>void load()}><RefreshCw size={14} className={busy?'spin':''}/>{busy?'Bitte warten…':'Neu einlesen'}</button>
    </div>
    {error&&<div className="bf-banner" role="alert">{error}</div>}
    {message&&<div className="bf-banner" role="status">{message}</div>}
    {!data && !error && <p>{online?'Lese Bandwahl vom U5G Max…':'Warte auf das Modem…'}</p>}
    {data && draft && <div className="bf-grid">
      <div>
        {trial?<section className="card bf-body">
          <h2><Timer size={17}/> {remaining?'Bandtest läuft':'Rückkehr zur vorherigen Auswahl'}</h2>
          <div className="bf-clock">{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')}</div>
          <p>Ohne Bestätigung versucht die App nach Ablauf, die vorherigen Werte wiederherzustellen. Die SSH-Verbindung muss dafür funktionieren.</p>
          <Summary p={trial.choice}/>
          <div className="bf-row"><button className="btn" disabled={busy||!online} onClick={()=>void load('undo')}>Test zurücknehmen</button>
            <button className="btn primary" disabled={!remaining||busy||!online} onClick={()=>void load('keep')}>{trial.persistent?'Dauerhaft fixieren':'Einmalig übernehmen'}</button></div>
        </section>:<section className="card">
          <header><h2><SlidersHorizontal size={16}/> Bandwahl</h2><div className="bf-mode">{['LTE + 5G','Nur LTE'].map((m,i)=><button key={m} aria-pressed={lteOnly===!!i} onClick={()=>setLteOnly(!!i)}>{m}</button>)}</div></header>
          <fieldset disabled={busy||!online} className="bf-body">
            {pick('lte','4G · LTE','Für 5G NSA bleibt ein LTE-Anker erforderlich.')}
            {!lteOnly&&<>
              {pick('nsa','5G · NSA','5G mit LTE-Anker. Für eine einzelne Frequenz nur das gewünschte Band auswählen.')}
              <button className="btn" onClick={()=>setDraft({...draft,sa:[...draft.nsa]})}>NSA-Auswahl für SA übernehmen</button>
              {pick('sa','5G · SA','Eigenständiges 5G ohne LTE-Anker. Die Verfügbarkeit hängt vom Netz ab.')}
            </>}
            <label className="bf-check"><input type="checkbox" checked={persist} onChange={e=>setPersist(e.target.checked)}/> Nach Bestätigung alle zwei Minuten prüfen und bei Abweichung erneut setzen</label>
            <p>{invalid||'Die Datenverbindung kann ausfallen. Bei Fernzugriff einen zweiten Zugang bereithalten.'}</p>
            <div className="bf-row"><button className="btn" onClick={()=>edit(data.current)}>Entwurf verwerfen</button>
            <button className="btn primary" disabled={!!invalid||busy||!online} onClick={()=>void load('trial')}><Timer size={15}/>3 Minuten testen</button></div>
          </fieldset>
        </section>}
      </div>
      <aside>
        <section className="card bf-body">
          <h2><ShieldCheck size={17}/> Am Modem eingestellt</h2>
          <p>Ausgelesen um {new Date(data.serverTime).toLocaleTimeString('de-DE')}. „Neu einlesen“ verwirft den Entwurf.</p>
          <Summary p={data.current}/>
          {(!data.current.mode||!data.current.lte.length)&&<p>Das Modem meldet leere Vorgaben. Die App sichert diese Werte unverändert. Prüfe nach einer Wiederherstellung die Verbindung.</p>}
          <b className="bf-state">{trial?'Testphase':data.active?(data.matches?'Fixiert · stimmt überein':'Abweichung erkannt'):'Keine automatische Fixierung'}</b>
          {data.active&&!trial&&<><h2>Gespeichertes Profil</h2><Summary p={data.active}/><div className="bf-row"><button className="btn" disabled={busy||!online} onClick={()=>void load('check')}>Jetzt prüfen</button><button className="btn" disabled={busy||!online} onClick={()=>void load('stop')}>Fixierung stoppen</button></div></>}
        </section>
        {data.original&&!trial&&<section className="card bf-body"><h2><History size={17}/> Vor dem ersten Test</h2><Summary p={data.original}/><button className="btn" disabled={busy||!online} onClick={()=>void load('restore')}>Ausgangszustand wiederherstellen</button></section>}
        <p>Ein ausgewähltes Band muss am Standort verfügbar sein. Die Anzeige oben zeigt das tatsächlich genutzte Band. Die App bindet das Profil an dieses Modem und diese SIM.</p>
      </aside>
    </div>}
  </div>
}
