import {useEffect, useState} from 'react'
import {Radar} from 'lucide-react'
import {api} from './lib'

type Draft = {
  method:'controller'|'gateway'; controller:string; key:string; cert:string; site:string;
  standalone:boolean; mac:string; fingerprint:string; interval:number
}
type State = Partial<Draft> & {
  enabled:boolean; invalid:boolean; keySet:boolean; address?:string;
  device?:{mac:string;fingerprint:string;host:string}
}
const initial:Draft={method:'gateway',controller:'',key:'',cert:'',site:'',standalone:false,mac:'',fingerprint:'',interval:60}
export function Discovery({viewer}:{viewer:boolean}){
  const [state,setState]=useState<State>()
  const [draft,setDraft]=useState(initial)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [note,setNote]=useState('')
  function load(s:State){
    setState(s)
    setDraft({method:s.method??initial.method,controller:s.controller??'',cert:s.cert??'',site:s.site??'',key:'',
      standalone:s.standalone??false,mac:s.mac??s.device?.mac??'',fingerprint:s.fingerprint??s.device?.fingerprint??'',interval:s.interval??60})
  }
  useEffect(()=>{
    let live=true
    void api<State>('/api/discovery').then(s=>{if(live)load(s)}).catch(e=>{if(live)setError(e.message)})
    return ()=>{live=false}
  },[])
  const edit=(change:Partial<Draft>)=>{setDraft(s=>({...s,...change}));setError('');setNote('')}
  async function submit(action:'test'|'enable'|'disable'|'neighbor'){
    if(action==='disable'&&!confirm('Automatik beenden und gespeicherten API-Key löschen? Die bisherige manuelle Verbindung wird wieder verwendet.'))return
    if(action==='enable'&&!confirm('Ermittelte IP per SSH mit dem angegebenen Fingerabdruck prüfen und bei Erfolg dauerhaft verwenden?'))return
    setBusy(true);setError('');setNote('')
    try{
      const data=await api<State>('/api/discovery',{method:'POST',headers:{'content-type':'application/json','x-u5g-intent':'discovery'},body:JSON.stringify({action,profile:draft})})
      if(action==='neighbor'){
        edit({mac:data.mac,fingerprint:data.fingerprint})
        setNote('Gateway-MAC übernommen · '+data.address+' · noch nicht gespeichert')
      }
      else if(action==='test')setNote('Gefunden · '+data.address+' · noch nicht gespeichert')
      else{load(data);setNote(action==='enable'?'SSH geprüft · Automatik gespeichert · '+data.address:'Manuelle Verbindung aktiv')}
    }catch(e){setError(e instanceof Error?e.message:'Erkennung fehlgeschlagen')}
    finally{setBusy(false)}
  }
  const controller=draft.method==='controller'
  const field=(key:'controller'|'key'|'cert'|'site'|'mac'|'fingerprint',label:string,hint='')=>
    <label>{label}<input className="input" type={key==='key'?'password':'text'} autoComplete={key==='key'?'new-password':'off'}
      value={draft[key]} placeholder={hint} onChange={e=>edit({[key]:e.target.value})}/></label>
  return <section className="card settings-panel">
    <header><div><Radar size={18}/><h2>Automatische Modem-IP</h2></div></header>
    <p className="panel-note">{!state?'Lade Konfiguration …':state.invalid?'Gespeicherte Erkennung ungültig. Bitte neu konfigurieren.':state.enabled?
      'Aktiv · '+(state.method==='gateway'?'Gateway':'UniFi API')+' · '+(state.address||'Suche läuft')+' · '+state.interval+' s':
      'Manuell · Die Automatik verwendet die Geräte-MAC und prüft vor der Anmeldung den SSH-Schlüssel.'}</p>
    {state&&<details open={state.enabled||state.invalid||undefined}>
      <summary style={{cursor:'pointer',paddingBlock:8}}>IP-Erkennung einrichten</summary>
      <fieldset disabled={busy||viewer} style={{padding:0,border:0,minWidth:0}}>
        <div className="form-grid">
          <label>Quelle<select className="input" value={draft.method} onChange={e=>edit({method:e.target.value as Draft['method']})}>
            <option value="gateway">Gateway · lokale Nachbartabelle</option><option value="controller">UniFi Network · API</option>
          </select></label>
          <label>Intervall in Sekunden<input type="number" className="input" min={15} max={900} value={draft.interval||''} onChange={e=>edit({interval:Number(e.target.value)})}/></label>
          {field('mac','Modem-MAC','aa:bb:cc:dd:ee:ff')}
          {field('fingerprint','SSH-Fingerabdruck des Modems','SHA256:…')}
          {controller&&<>
            {field('controller','Controller (HTTPS)','https://unifi.lan')}
            {field('key','UniFi API-Key',state.keySet?'Leer lassen zum Beibehalten':'Nur Leserechte erforderlich')}
            {field('site','Standortname oder ID','Leer für alle Standorte')}
            <label>Controller-Typ<select className="input" value={draft.standalone?'network':'os'} onChange={e=>edit({standalone:e.target.value==='network'})}>
              <option value="os">UniFi OS / UniFi OS Server</option><option value="network">Network Server ohne UniFi OS</option>
            </select></label>
            {field('cert','TLS-Zertifikat · SHA256','Optional für eigene Zertifikate')}
          </>}
        </div>
        <p className="panel-note">{controller?'Lokale API mit HTTPS. Bei einem eigenen Zertifikat den unabhängig geprüften SHA256-Wert eintragen.':'Liest über das vorhandene SSH-Gateway ausschließlich die bestehende IPv4-Nachbartabelle. Bei fehlender Zuordnung die UniFi-API wählen.'}</p>
        <p className="panel-note">Vorgaben aus der aktuellen Verbindung vor dem Aktivieren überprüfen. SSH-Einstellungen unten zuerst separat speichern.</p>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          {!controller&&state.device&&<button type="button" className="btn" onClick={()=>submit('neighbor')}>MAC vom Gateway lesen</button>}
          <button type="button" className="btn" onClick={()=>submit('test')}>IP ermitteln</button>
          <button type="button" className="btn primary" onClick={()=>submit('enable')}>Prüfen und aktivieren</button>
          {(state.enabled||state.invalid)&&<button type="button" className="btn" onClick={()=>submit('disable')}>Automatik deaktivieren</button>}
        </div>
      </fieldset>
    </details>}
    {busy&&<p role="status">Prüfung läuft …</p>}
    {error&&<p role="alert" style={{overflowWrap:'anywhere'}}>{error}</p>}
    {note&&<p role="status">{note}</p>}
  </section>
}
