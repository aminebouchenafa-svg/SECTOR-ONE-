import { DEFAULT_ROSTER_CODES, DUTY_KIND, type DutyKind, type RosterCode } from '../../core/roster'
import * as gcal from '../../services/gcal'
import { DEFAULT_PL_THRESHOLDS } from '../../core/pl'
import { useEffect, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Badge, Btn, Card, Check, Empty, Field, Notice, Row, Select, Sheet, TextArea, TextInput, confirmAction, fmtDateTime, toast } from '../kit'
import { Icon } from '../icons'
import { navigate, type Route } from '../router'
import { changePassword, create, currentHeader, getData, lock, mutate, newRecoveryCode, remove, update, useStore, wipeDevice, list } from '../../store/store'
import { unlockVault, passwordStrength, WrongSecretError } from '../../store/crypto'
import { buildBackup, backupFileName, mergeBackup, openBackup, parseBackup, replaceWithBackup, shareOrDownload, downloadBlob, type OpenedBackup } from '../../store/backup'
import { RecoveryShow } from '../Lock'
import { SECTIONS } from '../sections'
import { loadDemo, clearDemo } from '../../services/demo'
import { speechSupported } from '../../services/audio'
import { exportCSV } from './Reports'
import { uid } from '../../core/text'
import type { Skin } from '../../store/types'
import { SKIN_DEFS } from '../photos'

const TABS: [string, string, string][] = [['profile', 'Profil', 'person'], ['roster', 'Mon programme (AIMS)', 'calendar'], ['ops', 'Météo et infos Ops', 'cloudSun'], ['appearance', "Studio d'apparence", 'brush'], ['security', 'Sécurité', 'lock'], ['backup', 'Sauvegarde et synchronisation', 'refresh'],
  ['privacy', 'Confidentialité', 'shield'], ['rules', 'Rappels et règles', 'bell'], ['categories', 'Catégories', 'grid'], ['dictionary', 'Dictionnaire métier', 'doc'],
  ['templates', 'Modèles de checklists', 'checklist'], ['sections', 'Menu et modules', 'menu'], ['data', 'Données et export', 'download'], ['install', 'Installer l’application', 'download'], ['about', 'À propos', 'info']]

export function Settings({ route }: { route: Route }) {
  useStore()
  const s = route.query.get('s')
  if (!s) {
    return (
      <div class="page" style={{ maxWidth: '760px' }}>
        <h1 style={{ marginBottom: '14px' }}>Paramètres</h1>
        <BackupReminder />
        <Card><div class="list">{TABS.map(([k, l, i]) => <Row icon={i} title={l} onClick={() => navigate(`/parametres?s=${k}`)} right={<Icon name="chevron" size={16} />} />)}</div></Card>
        <p class="xs muted" style={{ marginTop: '10px', textAlign: 'center' }}>Version {__APP_VERSION__} · les mises à jour s'installent seules à l'ouverture</p>
      </div>
    )
  }
  const title = TABS.find((x) => x[0] === s)?.[1] ?? 'Paramètres'
  return (
    <div class="page" style={{ maxWidth: '860px' }}>
      <div class="page-head"><div class="row"><Btn icon="back" kind="ghost" title="Paramètres" onClick={() => navigate('/parametres')} /><h1>{title}</h1></div></div>
      {s === 'profile' && <Profile />}
      {s === 'ops' && <Ops />}
      {s === 'roster' && <RosterSettings />}
      {s === 'appearance' && <Appearance />}
      {s === 'security' && <Security />}
      {s === 'backup' && <Backup />}
      {s === 'privacy' && <Privacy />}
      {s === 'rules' && <Rules />}
      {s === 'categories' && <Categories />}
      {s === 'dictionary' && <Dictionary />}
      {s === 'templates' && <Templates />}
      {s === 'sections' && <SectionsSettings />}
      {s === 'data' && <DataSettings />}
      {s === 'install' && <Install />}
      {s === 'about' && <About />}
    </div>
  )
}

function BackupReminder() {
  const last = getData().settings.lastBackupAt
  const old = !last || Date.now() - new Date(last).getTime() > 7 * 86_400_000
  if (!old) return null
  return <div style={{ marginBottom: '14px' }}><Notice tone="orange" icon="refresh">{last ? `Dernière sauvegarde : ${fmtDateTime(last)}.` : 'Aucune sauvegarde effectuée.'} Les données vivent dans ce navigateur : exportez une sauvegarde chiffrée régulièrement. <a href="#/parametres?s=backup">Sauvegarder</a></Notice></div>
}

function RosterSettings() {
  useStore()
  const st = getData().settings
  const g = st.gcal ?? { enabled: false, clientId: '', calendarId: '', calendarName: '' }
  const [cals, setCals] = useState<{ id: string; summary: string }[] | null>(null)
  const [err, setErr] = useState('')
  const setG = (p: Partial<typeof g>) => mutate((d) => { d.settings.gcal = { ...g, ...p } })
  const codes = st.rosterCodes ?? DEFAULT_ROSTER_CODES
  const setCodes = (c: RosterCode[]) => mutate((d) => { d.settings.rosterCodes = c })
  const loadCals = async () => {
    setErr('')
    try { if (!gcal.hasToken()) await gcal.connect(g.clientId); setCals(await gcal.listCalendars()) } catch (e) { setErr((e as Error).message) }
  }
  const enable = (v: boolean) => {
    if (v && !confirmAction("Activer la lecture de Google Agenda ?\n\nL'application lira (sans jamais rien modifier) les événements de l'agenda que vous choisirez, directement depuis cet appareil vers Google. Seuls les événements créés par l'app eCrew sont utilisés ; vos événements personnels sont ignorés. La connexion est désactivable ici à tout moment.")) return
    if (!v) gcal.disconnect()
    setG({ enabled: v })
  }
  return (
    <div class="col gap4">
      <Card title="Google Agenda (alimenté par eCrew)" icon="calendar">
        <Check checked={g.enabled} onChange={enable} label="Lire mon programme dans Google Agenda (lecture seule)" />
        {g.enabled && <div class="col gap3" style={{ marginTop: '10px' }}>
          <Field label="Identifiant client OAuth Google (se termine par .apps.googleusercontent.com)"><TextInput value={g.clientId} onInput={(v) => setG({ clientId: v.trim() })} placeholder="1234…-abc.apps.googleusercontent.com" /></Field>
          <div class="row wrap"><Btn icon="refresh" disabled={!g.clientId} onClick={loadCals}>{gcal.hasToken() ? 'Choisir l’agenda' : 'Se connecter à Google et choisir l’agenda'}</Btn>{g.calendarName && <Badge tone="green" icon="✓">Agenda : {g.calendarName}</Badge>}</div>
          {err && <Notice tone="red" icon="alert">{err}</Notice>}
          {cals && <div class="row wrap" style={{ gap: '6px' }}>{cals.map((c) => <button class={`chip ${c.id === g.calendarId ? 'on' : ''}`} style={{ '--c': '#3B9CFF' } as JSX.CSSProperties} onClick={() => setG({ calendarId: c.id, calendarName: c.summary })}>{c.summary}</button>)}</div>}
          <p class="xs muted">Droits demandés : liste des agendas et lecture des événements, rien d'autre. Le jeton Google (valable environ une heure) reste en mémoire : il n'est jamais enregistré sur l'appareil ni dans la sauvegarde. Après une heure, ou à chaque nouvelle ouverture de l'application, un toucher sur « Actualiser » suffit (Google ne redemande pas le mot de passe tant que vous restez connecté à Google dans Safari).</p>
          <details><summary class="small" style={{ fontWeight: 700 }}>Créer l'identifiant client Google (une seule fois, ~10 min)</summary>
            <ol class="small" style={{ paddingLeft: '18px', lineHeight: 1.6 }}>
              <li>Ouvrez console.cloud.google.com avec votre compte Google, puis créez un projet (ex. « Sector One »).</li>
              <li>« API et services » → « Bibliothèque » → <b>Google Calendar API</b> → Activer.</li>
              <li>« Écran de consentement OAuth » : type <b>Externe</b>, nom de l'application, votre e-mail ; ajoutez les champs d'application <i>calendar.calendarlist.readonly</i> et <i>calendar.events.readonly</i> ; dans « Utilisateurs test », ajoutez <b>votre propre adresse Gmail</b>. Laissez l'application en mode « Test ».</li>
              <li>« Identifiants » → « Créer des identifiants » → <b>ID client OAuth</b> → type <b>Application Web</b>. Dans « Origines JavaScript autorisées », ajoutez <b>https://aminebouchenafa-svg.github.io</b> (sans rien après).</li>
              <li>Copiez l'« ID client » et collez-le ci-dessus. Aucune clé secrète n'est nécessaire.</li>
              <li>À la première connexion, Google affiche « Application non validée » : c'est normal pour une application personnelle en test → « Continuer ».</li>
            </ol>
          </details>
        </div>}
      </Card>
      <Card title="Table des codes du programme" icon="list">
        <p class="small muted" style={{ marginBottom: '8px' }}>Un code absent de cette table est affiché « À classer » : jamais deviné. L'heure de présence du simulateur est aussi relue dans la section « Descriptions » du PDF eCrew.</p>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Code</th><th>Libellé</th><th>Type</th><th>Présentation (UTC)</th><th></th></tr></thead>
          <tbody>{codes.map((c, i) => (
            <tr>
              <td><input class="input" style={{ width: '80px' }} value={c.code} onChange={(e) => setCodes(codes.map((x, j) => (j === i ? { ...x, code: (e.target as HTMLInputElement).value.trim() } : x)))} /></td>
              <td><input class="input" value={c.label} onChange={(e) => setCodes(codes.map((x, j) => (j === i ? { ...x, label: (e.target as HTMLInputElement).value } : x)))} /></td>
              <td><select class="input" value={c.kind} onChange={(e) => setCodes(codes.map((x, j) => (j === i ? { ...x, kind: (e.target as HTMLSelectElement).value as DutyKind } : x)))}>{(Object.keys(DUTY_KIND) as DutyKind[]).map((k) => <option value={k}>{DUTY_KIND[k].label}</option>)}</select></td>
              <td><input class="input" style={{ width: '80px' }} placeholder="—" value={c.report ?? ''} onChange={(e) => setCodes(codes.map((x, j) => (j === i ? { ...x, report: /^\d{2}:\d{2}$/.test((e.target as HTMLInputElement).value) ? (e.target as HTMLInputElement).value : null } : x)))} /></td>
              <td><Btn kind="ghost" icon="trash" title="Supprimer ce code" onClick={() => setCodes(codes.filter((_, j) => j !== i))} /></td>
            </tr>
          ))}</tbody>
        </table></div>
        <div class="row" style={{ marginTop: '8px' }}><Btn icon="plus" kind="ghost" onClick={() => setCodes([...codes, { code: '', label: '', kind: 'UNKNOWN' }])}>Ajouter un code</Btn><Btn kind="ghost" onClick={() => { if (confirmAction('Revenir à la table des codes par défaut ?')) setCodes(DEFAULT_ROSTER_CODES) }}>Table par défaut</Btn></div>
      </Card>
    </div>
  )
}

function Ops() {
  const s = getData().settings
  return (
    <Card>
      <div class="col gap3">
        <Field label="Aérodrome de la carte « Météo & Ops » (code OACI)"><TextInput value={s.opsAirport} onInput={(v) => mutate((d) => { d.settings.opsAirport = v.toUpperCase().slice(0, 4) })} /></Field>
        <Check checked={!!s.metarOnline} onChange={(v) => mutate((d) => { d.settings.metarOnline = v })} label="METAR en direct dans la carte Météo (connexion à aviationweather.gov)" />
        <p class="xs muted">Quand cette option est activée, l'application récupère le METAR public de cet aérodrome à l'ouverture puis toutes les 10 minutes. Seul le code OACI est envoyé ; aucune donnée professionnelle. Le dernier METAR reçu est conservé (chiffré) pour l'affichage hors connexion, avec son heure. Touchez la carte pour l'actualiser. Le dessin (soleil, nuages, pluie, orage…) est déduit du METAR par l'application : référez-vous toujours au METAR brut affiché.</p>
        <Field label="Mes infos Ops (une par ligne : NOTAM, consignes…)"><TextArea value={(s.opsNotes ?? []).join('\n')} onInput={(v) => mutate((d) => { d.settings.opsNotes = v.split('\n').map((x) => x.trim()).filter(Boolean) })} rows={5} /></Field>
        <p class="xs muted">Ces lignes sont saisies par vous et s'affichent dans la carte « Infos Ops ». L'application n'invente aucune information opérationnelle.</p>
      </div>
    </Card>
  )
}

function Profile() {
  const p = getData().profile
  const set = (x: Partial<typeof p>) => mutate((d) => { Object.assign(d.profile, x) })
  return (
    <Card>
      <div class="form">
        <Field label="Nom affiché"><TextInput value={p.fullName} onInput={(v) => set({ fullName: v })} placeholder="Ex. Captain X" /></Field>
        <Field label="Fonction"><TextInput value={p.jobTitle} onInput={(v) => set({ jobTitle: v })} /></Field>
        <Field label="Secteur"><TextInput value={p.sector} onInput={(v) => set({ sector: v })} /></Field>
        <Field label="Type avion"><TextInput value={p.aircraft} onInput={(v) => set({ aircraft: v })} /></Field>
        <Field label="En-tête des rapports imprimés" full><TextInput value={p.headerLine} onInput={(v) => set({ headerLine: v })} placeholder="Nom — Fonction — Secteur" /></Field>
      </div>
      <p class="xs muted" style={{ marginTop: '10px' }}>Ces informations restent chiffrées sur vos appareils. Le logo de la compagnie n'est jamais ajouté automatiquement.</p>
    </Card>
  )
}

function Appearance() {
  const s = getData().settings
  const set = (x: Partial<typeof s>) => mutate((d) => { Object.assign(d.settings, x) })
  return (
    <div class="col gap4">
      <p class="small muted">Chaque skin reprend une de vos maquettes : couleurs, mode jour ou nuit, et photo de fond. Touchez un skin pour l'appliquer tout de suite à toute l'application.</p>
      <div class="grid">
        {SKIN_DEFS.map((k) => (
          <button class="card clickable" style={{ textAlign: 'left', padding: '10px', outline: s.skin === k.id ? '3px solid #F97316' : undefined }} onClick={() => set({ skin: k.id as Skin })} aria-pressed={s.skin === k.id}>
            <div style={{ height: '120px', borderRadius: '12px', backgroundImage: `url(${k.bg})`, backgroundSize: 'cover', backgroundPosition: 'top right', marginBottom: '10px', border: '1px solid var(--border)' }} />
            <div class="row between"><strong>{k.name}</strong>{s.skin === k.id ? <Badge tone="green" icon="✓">Actif</Badge> : <Badge tone="grey">{k.mode === 'dark' ? 'Nuit' : 'Jour'}</Badge>}</div>
            <p class="small muted">{k.desc}</p>
          </button>
        ))}
      </div>
      <Card>
        <div class="col gap3">
          <Check checked={s.effects} onChange={(v) => set({ effects: v })} label="Textures et halos lumineux (désactivez pour économiser la batterie)" />
          <Btn sm icon="refresh" onClick={() => { set({ skin: 'neon', effects: true }); try { for (const k of Object.keys(localStorage)) if (k.startsWith('so-dash-')) localStorage.removeItem(k) } catch { /* ignore */ } toast('Apparence par défaut restaurée') }}>Restaurer l'apparence par défaut</Btn>
          <p class="xs muted">Le skin ne modifie aucune donnée. Chaque appareil garde son propre skin. Le tableau de bord mémorise une disposition par skin.</p>
        </div>
      </Card>
    </div>
  )
}

function Security() {
  const s = getData().settings
  const [cur, setCur] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [busy, setBusy] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const st = passwordStrength(pw)
  const change = async () => {
    setBusy(true)
    try {
      await unlockVault(currentHeader()!, cur)
      await changePassword(pw)
      setCur(''); setPw(''); setPw2('')
      toast('Mot de passe modifié. Pensez à refaire une sauvegarde : les anciennes sauvegardes gardent l’ancien mot de passe.')
    } catch (e) { toast(e instanceof WrongSecretError ? 'Mot de passe actuel (ou clé de secours) incorrect.' : (e as Error).message) } finally { setBusy(false) }
  }
  if (code) return <Card><RecoveryShow code={code} title="Nouvelle clé de secours" onContinue={() => setCode(null)} /></Card>
  return (
    <div class="col gap4">
      <Card title="Changer le mot de passe" icon="key">
        <div class="form">
          <Field label="Mot de passe actuel (ou clé de secours)"><TextInput type="password" value={cur} onInput={setCur} autocomplete="current-password" /></Field>
          <Field label="Nouveau mot de passe"><TextInput type="password" value={pw} onInput={setPw} autocomplete="new-password" /></Field>
          <Field label="Confirmez"><TextInput type="password" value={pw2} onInput={setPw2} autocomplete="new-password" /></Field>
        </div>
        {pw && <p class="small" style={{ marginTop: '6px' }}>Force : {st.label}</p>}
        <div style={{ marginTop: '10px' }}><Btn kind="primary" disabled={busy || !cur || pw.length < 8 || pw !== pw2} onClick={change}>Changer le mot de passe</Btn></div>
      </Card>
      <Card title="Clé de secours" icon="key">
        <p class="small">Perdue ou compromise ? Générez-en une nouvelle : l'ancienne cessera de fonctionner <strong>sur cet appareil</strong>. Les sauvegardes déjà exportées restent ouvrables avec l'ancienne clé : refaites une sauvegarde ensuite.</p>
        <div style={{ marginTop: '10px' }}><Btn onClick={async () => { if (confirmAction('Générer une nouvelle clé de secours ? L’ancienne ne fonctionnera plus sur cet appareil.')) setCode(await newRecoveryCode()) }}>Générer une nouvelle clé de secours</Btn></div>
      </Card>
      <Card title="Verrouillage automatique" icon="lock">
        <Field label="Verrouiller après une inactivité de"><Select value={String(s.autoLockMinutes)} options={[['2', '2 minutes'], ['5', '5 minutes'], ['10', '10 minutes'], ['30', '30 minutes'], ['60', '1 heure'], ['0', 'Jamais (déconseillé)']]} onChange={(v) => mutate((d) => { d.settings.autoLockMinutes = Number(v ?? 10) })} /></Field>
        <div style={{ marginTop: '10px' }}><Btn icon="lock" onClick={() => { void lock().then(() => location.reload()) }}>Verrouiller maintenant</Btn></div>
      </Card>
      <Notice icon="shield">Chiffrement AES-256 (WebCrypto) ; clé dérivée du mot de passe par PBKDF2. Ni le mot de passe ni la clé de secours ne sont stockés. Face ID / Touch ID ne sont pas accessibles à une web-app : le mot de passe les remplace.</Notice>
    </div>
  )
}

function Backup() {
  const s = getData().settings
  const [audio, setAudio] = useState(true)
  const [busy, setBusy] = useState(false)
  const [opened, setOpened] = useState<OpenedBackup | null>(null)
  const [file, setFile] = useState<ReturnType<typeof parseBackup> | null>(null)
  const [secret, setSecret] = useState('')
  const [persisted, setPersisted] = useState<boolean | null>(null)
  useEffect(() => { void navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null)) }, [])
  const exp = async () => {
    setBusy(true)
    try { await shareOrDownload(await buildBackup(audio), backupFileName()); toast('Sauvegarde chiffrée créée') } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }
  const pick = async (e: Event) => { const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return; try { setFile(parseBackup(await f.text())); setOpened(null) } catch (x) { toast((x as Error).message) } }
  const openIt = async () => { setBusy(true); try { setOpened(await openBackup(file!, secret)) } catch (x) { toast(x instanceof WrongSecretError ? 'Mot de passe ou clé de secours incorrect pour ce fichier.' : (x as Error).message) } finally { setBusy(false) } }
  return (
    <div class="col gap4">
      <Card title="Exporter une sauvegarde" icon="upload">
        <p class="small">Crée un fichier <span class="mono">.sectorone</span> <strong>chiffré</strong> avec votre mot de passe (il s'ouvre aussi avec votre clé de secours). Enregistrez-le dans Fichiers, OneDrive, sur une clé USB ou envoyez-le-vous : sans le mot de passe, il est illisible.</p>
        <Check checked={audio} onChange={setAudio} label="Inclure les fichiers audio et pièces jointes" />
        <div class="row wrap" style={{ marginTop: '8px' }}><Btn kind="primary" icon="upload" disabled={busy} onClick={exp}>{busy ? 'Préparation…' : 'Exporter maintenant'}</Btn><span class="small muted">Dernière sauvegarde : {s.lastBackupAt ? fmtDateTime(s.lastBackupAt) : 'jamais'}</span></div>
      </Card>
      <Card title="Importer / synchroniser depuis un autre appareil" icon="download">
        <p class="small">Choisissez la sauvegarde exportée depuis votre iPhone, iPad ou PC. Vous pourrez <strong>fusionner</strong> (recommandé : rien n'est perdu, la version la plus récente de chaque élément l'emporte) ou <strong>remplacer</strong>.</p>
        <label class="btn" style={{ marginTop: '8px' }}><Icon name="download" />{file ? `Sauvegarde du ${new Date(file.createdAt).toLocaleString('fr-FR')}` : 'Choisir le fichier'}<input type="file" class="sr-only" onChange={pick} /></label>
        {file && !opened && <div class="row" style={{ marginTop: '10px' }}><div class="grow"><TextInput type="password" value={secret} onInput={setSecret} placeholder="Mot de passe ou clé de secours de ce fichier" /></div><Btn kind="primary" disabled={!secret || busy} onClick={openIt}>Ouvrir</Btn></div>}
        {opened && (
          <div class="col" style={{ marginTop: '10px' }}>
            <p class="small">Contenu : {Object.entries(opened.counts).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ') || 'vide'}.</p>
            <div class="row wrap">
              <Btn kind="primary" icon="refresh" onClick={async () => { setBusy(true); try { const r = await mergeBackup(opened); toast(`Fusion : ${r.added} ajouté(s), ${r.updated} mis à jour`); setOpened(null); setFile(null); setSecret('') } catch (e) { toast((e as Error).message) } finally { setBusy(false) } }}>Fusionner avec cet appareil</Btn>
              <Btn kind="danger" onClick={async () => { if (!confirmAction('Remplacer TOUTES les données de cet appareil par celles du fichier ? (Les réglages d’apparence sont conservés.)')) return; setBusy(true); try { await replaceWithBackup(opened); toast('Données remplacées'); setOpened(null); setFile(null) } finally { setBusy(false) } }}>Remplacer</Btn>
            </div>
          </div>
        )}
      </Card>
      <Notice icon="info">Stockage {persisted ? 'protégé contre l’effacement automatique par le navigateur' : 'non garanti par le navigateur'} . Sur iPhone/iPad, ajoutez l'application à l'écran d'accueil et exportez une sauvegarde au moins une fois par semaine.</Notice>
    </div>
  )
}

function Privacy() {
  const s = getData().settings
  return (
    <div class="col gap4">
      <Card title="Transcription automatique de la voix" icon="mic">
        <p class="small">La reconnaissance vocale du navigateur (Safari, Chrome, Edge) <strong>envoie l'audio</strong> aux serveurs d'Apple, Google ou Microsoft pendant l'enregistrement. Elle est désactivée par défaut. Sans elle, l'audio reste sur l'appareil et vous saisissez le texte (ou utilisez la dictée du clavier).</p>
        {speechSupported() ? (
          <div style={{ marginTop: '10px' }}><Check checked={s.speechConsent} onChange={(v) => {
            if (v && !confirmAction("J'accepte que l'audio de mes mémos soit transmis au service de reconnaissance vocale de mon navigateur (Apple, Google ou Microsoft) pendant l'enregistrement. Mes données enregistrées restent chiffrées sur l'appareil.")) return
            mutate((d) => { d.settings.speechConsent = v })
          }} label="Activer la transcription automatique (consentement explicite)" /></div>
        ) : <p class="small muted" style={{ marginTop: '8px' }}>Ce navigateur ne propose pas de reconnaissance vocale.</p>}
        <Field label="Langue de dictée"><Select value={s.speechLang} options={[['fr-FR', 'Français (France)'], ['fr-DZ', 'Français (Algérie)'], ['en-US', 'Anglais']]} onChange={(v) => mutate((d) => { d.settings.speechLang = v ?? 'fr-FR' })} /></Field>
      </Card>
      <Card title="Intelligence artificielle externe" icon="sparkles">
        <p class="small">Aucune IA externe n'est connectée : l'analyse est <strong>locale, par règles</strong>, sans envoi de données. Un branchement futur (Claude, OpenAI…) nécessiterait votre accord explicite, une clé API à vos frais et une pseudonymisation des noms et matricules.</p>
        <Badge tone="green" icon="✓">Aucune donnée transmise</Badge>
      </Card>
      <Card title="Ce qui quitte l'appareil" icon="shield">
        <ul class="small" style={{ margin: 0, paddingLeft: '18px' }}>
          <li>Rien, par défaut.</li>
          <li>L'audio, uniquement si la transcription automatique est activée ci-dessus.</li>
          <li>Les fichiers que vous exportez vous-même (sauvegarde chiffrée, CSV, .ics, impressions).</li>
        </ul>
      </Card>
    </div>
  )
}

function Rules() {
  const s = getData().settings
  const r = s.lcRule
  const setR = (x: Partial<typeof r>) => mutate((d) => { Object.assign(d.settings.lcRule, x) })
  return (
    <div class="col gap4">
      <Card title="Rappels" icon="bell">
        <div class="form">
          <Field label="Heure par défaut d'un rappel (date sans heure)"><Select value={String(s.defaultReminderHour)} options={Array.from({ length: 17 }, (_, i) => [String(i + 5), `${i + 5} h`] as [string, string])} onChange={(v) => mutate((d) => { d.settings.defaultReminderHour = Number(v ?? 8) })} /></Field>
          <Field label="Heure du Morning Briefing"><Select value={String(s.briefingHour)} options={Array.from({ length: 8 }, (_, i) => [String(i + 5), `${i + 5} h`] as [string, string])} onChange={(v) => mutate((d) => { d.settings.briefingHour = Number(v ?? 7) })} /></Field>
        </div>
      </Card>
      <Card title="Vols d'évaluation" icon="checklist">
        <Field label="Nombre de vols requis par défaut (selon le programme applicable)"><TextInput type="number" min={1} max={20} value={s.evaluationFlightsTotal} onInput={(v) => mutate((d) => { d.settings.evaluationFlightsTotal = Math.max(1, Number(v) || 5) })} /></Field>
      </Card>
      <Card title="Instruction PL" icon="shield">
        <p class="small muted" style={{ marginBottom: '8px' }}>Fin des leçons PL lorsque l'un des deux seuils est atteint (critères indiqués par vous).</p>
        <div class="form">
          <Field label="Nombre de leçons PL"><TextInput type="number" min={1} max={100} value={(s.plThresholds ?? DEFAULT_PL_THRESHOLDS).lessons} onInput={(v) => mutate((d) => { d.settings.plThresholds = { ...(d.settings.plThresholds ?? DEFAULT_PL_THRESHOLDS), lessons: Math.max(1, Number(v) || 25) } })} /></Field>
          <Field label="Nombre d'heures PL"><TextInput type="number" min={1} max={500} value={(s.plThresholds ?? DEFAULT_PL_THRESHOLDS).hours} onInput={(v) => mutate((d) => { d.settings.plThresholds = { ...(d.settings.plThresholds ?? DEFAULT_PL_THRESHOLDS), hours: Math.max(1, Number(v) || 100) } })} /></Field>
          <Field label="Vols d'évaluation après check-nav et vol local"><TextInput type="number" min={1} max={20} value={(s.plThresholds ?? DEFAULT_PL_THRESHOLDS).evalFlights} onInput={(v) => mutate((d) => { d.settings.plThresholds = { ...(d.settings.plThresholds ?? DEFAULT_PL_THRESHOLDS), evalFlights: Math.max(1, Number(v) || 5) } })} /></Field>
        </div>
      </Card>
      <Card title="Échéance des Line Checks" icon="seal">
        <p class="small">Règle proposée d'après la lecture de votre document. <strong>À vérifier vous-même</strong> dans la version officielle en vigueur avant de l'activer.</p>
        <div class="form" style={{ marginTop: '10px' }}>
          <Field label="Validité (mois, à compter de la fin du mois du contrôle)"><TextInput type="number" value={r.validityMonths} onInput={(v) => setR({ validityMonths: Number(v) || 12, validatedByUser: false })} /></Field>
          <Field label="Fenêtre de renouvellement (derniers mois)"><TextInput type="number" value={r.renewalWindowMonths} onInput={(v) => setR({ renewalWindowMonths: Number(v) || 3, validatedByUser: false })} /></Field>
          <Field label="Source" full><TextInput value={r.source} onInput={(v) => setR({ source: v, validatedByUser: false })} /></Field>
        </div>
        <div style={{ marginTop: '8px' }}><Check checked={r.validatedByUser} onChange={(v) => { if (v && !confirmAction('Confirmez-vous avoir vérifié cette règle dans le document officiel en vigueur ?')) return; setR({ validatedByUser: v }) }} label="J'ai vérifié cette règle : activer le calcul des échéances" /></div>
      </Card>
    </div>
  )
}

function Categories() {
  const cats = getData().categories
  const [name, setName] = useState('')
  const [merge, setMerge] = useState<string | null>(null)
  const move = (i: number, dir: -1 | 1) => mutate((d) => { const a = d.categories; const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]] })
  return (
    <div class="col gap4">
      <Card>
        <div class="list">{cats.map((c, i) => (
          <div class="li" style={{ cursor: 'default', opacity: c.active === false ? 0.5 : 1 }}>
            <input type="color" value={c.color} aria-label={`Couleur de ${c.name}`} onInput={(e) => mutate((d) => { d.categories[i].color = (e.target as HTMLInputElement).value })} style={{ width: '34px', height: '30px', border: 0, background: 'none' }} />
            <input class="input grow" value={c.name} aria-label="Nom de la catégorie" onChange={(e) => mutate((d) => { d.categories[i].name = (e.target as HTMLInputElement).value })} />
            <Btn sm kind="ghost" title="Monter" onClick={() => move(i, -1)}>↑</Btn><Btn sm kind="ghost" title="Descendre" onClick={() => move(i, 1)}>↓</Btn>
            {c.code !== 'INFORMATIONS' && <Btn sm kind="ghost" onClick={() => mutate((d) => { d.categories[i].active = c.active === false })}>{c.active === false ? 'Activer' : 'Désactiver'}</Btn>}
            {c.code !== 'INFORMATIONS' && <Btn sm kind="ghost" title="Fusionner dans une autre catégorie" onClick={() => setMerge(c.code)}>Fusionner…</Btn>}
          </div>
        ))}</div>
        <form class="row" style={{ marginTop: '10px' }} onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; mutate((d) => { d.categories.push({ code: `PERSO_${uid().slice(0, 8).toUpperCase()}`, name: name.trim(), color: '#0EA5E9', icon: 'folder', subcategories: [], keywords: { [name.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')]: 3 }, active: true }) }); setName('') }}>
          <div class="grow"><TextInput value={name} onInput={setName} placeholder="Nouvelle catégorie" /></div><Btn icon="plus" type="submit">Ajouter</Btn>
        </form>
      </Card>
      <p class="xs muted">Les sous-catégories et mots-clés servent à l'analyse locale. Désactiver une catégorie ne supprime aucun dossier.</p>
      {merge && <MergeCat from={merge} onClose={() => setMerge(null)} />}
    </div>
  )
}

function MergeCat({ from, onClose }: { from: string; onClose: () => void }) {
  const cats = getData().categories
  const [to, setTo] = useState<string | null>(null)
  const n = list('cases').filter((c) => c.category === from).length
  return (
    <Sheet title="Fusionner une catégorie" onClose={onClose}>
      <p class="small">Les {n} dossier(s) de « {cats.find((c) => c.code === from)?.name} » seront déplacés dans la catégorie choisie, puis l'ancienne sera désactivée.</p>
      <Field label="Catégorie de destination"><Select value={to} options={cats.filter((c) => c.code !== from).map((c) => [c.code, c.name] as [string, string])} onChange={setTo} allowEmpty="— Choisir —" /></Field>
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: '14px' }}><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" disabled={!to} onClick={() => {
        if (!confirmAction('Confirmer la fusion ?')) return
        mutate((d) => { for (const c of d.cases) if (c.category === from) { c.category = to!; c.updatedAt = new Date().toISOString() } for (const t of d.tasks) if (t.category === from) t.category = to; const f = d.categories.find((c) => c.code === from); if (f) f.active = false }, { entityType: 'categories', action: 'Fusion', detail: `Catégorie fusionnée (${n} dossiers)` })
        onClose()
      }}>Fusionner</Btn></div>
    </Sheet>
  )
}

function Dictionary() {
  const items = list('dictionary').sort((a, b) => a.term.localeCompare(b.term))
  const [term, setTerm] = useState(''), [kind, setKind] = useState<'ABBR' | 'PERSON' | 'SERVICE' | 'EXPRESSION'>('ABBR'), [variants, setVariants] = useState('')
  const KIND: Record<string, string> = { ABBR: 'Abréviation', PERSON: 'Nom de personne', SERVICE: 'Service', EXPRESSION: 'Expression' }
  return (
    <div class="col gap4">
      <Card title="Ajouter" icon="plus">
        <form class="form" onSubmit={(e) => { e.preventDefault(); if (!term.trim()) return; create('dictionary', { term: term.trim(), kind, variants: variants.split(',').map((x) => x.trim()).filter(Boolean), note: '' }); setTerm(''); setVariants('') }}>
          <Field label="Terme"><TextInput value={term} onInput={setTerm} /></Field>
          <Field label="Type"><Select value={kind} options={Object.entries(KIND) as [typeof kind, string][]} onChange={(v) => setKind(v ?? 'ABBR')} /></Field>
          <Field label="Variantes / orthographes (virgules)" full><TextInput value={variants} onInput={setVariants} /></Field>
          <div><Btn kind="primary" type="submit" disabled={!term.trim()}>Ajouter</Btn></div>
        </form>
        <p class="xs muted" style={{ marginTop: '8px' }}>Les noms de personnes aident l'analyse locale à reconnaître les pilotes cités sans grade. La terminologie interne est conservée telle quelle, sans définition inventée.</p>
      </Card>
      <Card>{items.length ? <div class="list">{items.map((x) => <Row title={x.term} subtitle={<><Badge tone="grey">{KIND[x.kind]}</Badge>{x.variants.length > 0 && <span>{x.variants.join(', ')}</span>}</>} right={<Btn sm kind="ghost" icon="trash" title="Supprimer" onClick={() => remove('dictionary', x.id)} />} />)}</div> : <Empty title="Dictionnaire vide" />}</Card>
    </div>
  )
}

function Templates() {
  const s = getData().settings
  const tpls = list('templates')
  const [name, setName] = useState('')
  return (
    <div class="col gap4">
      <Card title="Checklist d'organisation des cours au sol" icon="cap">
        <TextArea value={s.groundChecklistTemplate.join('\n')} onInput={(v) => mutate((d) => { d.settings.groundChecklistTemplate = v.split('\n').map((x) => x.trim()).filter(Boolean) })} rows={6} />
        <p class="xs muted">Un élément par ligne. Aide à l'organisation, pas une exigence réglementaire.</p>
      </Card>
      {tpls.map((t) => (
        <Card title={t.name} icon="checklist" actions={<Btn sm kind="ghost" icon="trash" title="Supprimer" onClick={() => { if (confirmAction('Supprimer ce modèle ?')) remove('templates', t.id) }} />}>
          <TextArea value={t.items.join('\n')} onInput={(v) => update('templates', t.id, { items: v.split('\n').map((x) => x.trim()).filter(Boolean) })} rows={4} />
        </Card>
      ))}
      <form class="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { create('templates', { name: name.trim(), items: [] }); setName('') } }}><div class="grow"><TextInput value={name} onInput={setName} placeholder="Nom du nouveau modèle de checklist" /></div><Btn icon="plus" type="submit">Créer</Btn></form>
    </div>
  )
}

function SectionsSettings() {
  const hidden = new Set(getData().settings.hiddenSections)
  return (
    <Card>
      <p class="small muted" style={{ marginBottom: '8px' }}>Masquez les modules que vous n'utilisez pas (iPad / PC : menu latéral ; iPhone : « Tous les modules »).</p>
      {SECTIONS.filter((s) => !['dashboard', 'settings'].includes(s.id)).map((s) => <Check checked={!hidden.has(s.id)} onChange={(v) => mutate((d) => { d.settings.hiddenSections = v ? d.settings.hiddenSections.filter((x) => x !== s.id) : [...d.settings.hiddenSections, s.id] })} label={s.label} />)}
    </Card>
  )
}

function DataSettings() {
  const hasDemo = Object.values(getData()).some((v) => Array.isArray(v) && (v as { isDemo?: boolean }[]).some((x) => x.isDemo))
  return (
    <div class="col gap4">
      <Card title="Données de démonstration" icon="sparkles">
        <p class="small">Charge des exemples <strong>fictifs</strong> (badge DÉMO) pour découvrir tous les modules. Ils se suppriment en un geste.</p>
        <div class="row" style={{ marginTop: '10px' }}><Btn onClick={() => { loadDemo(); toast('Données de démonstration chargées'); navigate('/') }}>Charger la démo</Btn>{hasDemo && <Btn kind="danger" onClick={() => { if (confirmAction('Supprimer toutes les données marquées DÉMO ?')) { clearDemo(); toast('Démo supprimée') } }}>Supprimer la démo</Btn>}</div>
      </Card>
      <Card title="Exports" icon="download">
        <div class="row wrap"><Btn icon="download" onClick={() => exportCSV('tasks')}>Tâches (CSV)</Btn><Btn icon="download" onClick={() => exportCSV('cases')}>Dossiers (CSV)</Btn>
          <Btn icon="download" onClick={() => { if (confirmAction('Ce fichier JSON ne sera PAS chiffré : toute personne qui l’obtient pourra le lire. Continuer ?')) downloadBlob(new Blob([JSON.stringify(getData(), null, 2)], { type: 'application/json' }), 'sectorone-donnees-NON-CHIFFREES.json') }}>Tout en JSON (non chiffré)</Btn></div>
        <p class="xs muted" style={{ marginTop: '8px' }}>Les CSV s'ouvrent dans Excel ou Numbers. Pour un PDF, utilisez « Imprimer » dans Rapports ou dans un dossier.</p>
      </Card>
      <Card title="Effacer cet appareil" icon="trash">
        <p class="small">Supprime définitivement toutes les données SECTOR ONE de ce navigateur. Les sauvegardes exportées ne sont pas concernées.</p>
        <div style={{ marginTop: '10px' }}><Btn kind="danger solid" onClick={async () => { if (!confirmAction('Effacer TOUTES les données de cet appareil ? Action irréversible.')) return; if (!confirmAction('Dernière confirmation : effacer définitivement ?')) return; await wipeDevice(); location.reload() }}>Effacer toutes les données</Btn></div>
      </Card>
    </div>
  )
}

function Install() {
  const steps = (title: string, icon: string, items: string[]) => <Card title={title} icon={icon}><ol class="small" style={{ margin: 0, paddingLeft: '18px', lineHeight: 1.8 }}>{items.map((i) => <li>{i}</li>)}</ol></Card>
  return (
    <div class="col gap4">
      {steps('iPhone et iPad (Safari)', 'plane', ['Ouvrez le lien de SECTOR ONE dans Safari.', 'Touchez le bouton Partager (carré avec une flèche).', 'Choisissez « Sur l’écran d’accueil », puis « Ajouter ».', 'Ouvrez SECTOR ONE depuis son icône : il s’affiche en plein écran, comme une application.'])}
      {steps('PC Windows (Edge ou Chrome)', 'grid', ['Ouvrez le lien dans Edge ou Chrome.', 'Dans la barre d’adresse, cliquez sur l’icône « Installer » (ou menu ⋯ → Applications → Installer).', 'SECTOR ONE apparaît dans le menu Démarrer, avec sa propre fenêtre.'])}
      {steps('Passer d’un appareil à l’autre', 'refresh', ['Sur l’appareil A : Paramètres → Sauvegarde → Exporter.', 'Transférez le fichier .sectorone (AirDrop, OneDrive, mail à vous-même, clé USB).', 'Sur l’appareil B : premier lancement → « J’ai déjà une sauvegarde », ou Paramètres → Sauvegarde → Fusionner.'])}
      <Notice icon="info">Les mises à jour arrivent automatiquement à l'ouverture (avec une connexion). Vos données ne sont jamais touchées par une mise à jour. L'application fonctionne ensuite hors connexion.</Notice>
    </div>
  )
}

function About() {
  return (
    <Card>
      <div class="col gap3">
        <div><strong>SECTOR ONE</strong> — Intelligent Training Management · version {__APP_VERSION__}</div>
        <p class="small">Outil personnel d'organisation et d'aide à la gestion. Il ne remplace pas les systèmes officiels de programmation, de qualification, de contrôle ou de conformité réglementaire de la compagnie.</p>
        <p class="small muted">Analyse locale par règles (sans IA). Données chiffrées sur l'appareil. Aucune donnée réelle n'est incluse dans le code de l'application.</p>
        <p class="small muted">Capture. Organize. Track. Remember.</p>
      </div>
    </Card>
  )
}

export type { JSX }
