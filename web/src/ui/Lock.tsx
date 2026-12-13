import { useState } from 'preact/hooks'
import { Btn, Check, Field, LOGO, Notice, TextInput, confirmAction, toast } from './kit'
import { Icon } from './icons'
import splash from '../assets/ck/splash.jpg'
import { hasVault, setupVault, unlock, changePassword, wipeDevice } from '../store/store'
import { passwordStrength, looksLikeRecoveryCode, WrongSecretError } from '../store/crypto'
import { adoptBackup, openBackup, parseBackup, downloadBlob, type BackupFile } from '../store/backup'

// Écrans de sécurité : création du coffre, déverrouillage, mot de passe oublié, import sur un nouvel appareil.

type Mode = 'welcome' | 'create' | 'recovery-show' | 'unlock' | 'forgot' | 'import'

export function LockScreen({ vaultExists, onDone }: { vaultExists: boolean; onDone: () => void }) {
  const [mode, setMode] = useState<Mode>(vaultExists ? 'unlock' : 'welcome')
  const [recovery, setRecovery] = useState('')

  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '24px 16px', background: innerWidth < 700 ? `url(${splash}) center / cover no-repeat, #080F19` : undefined }}>
      <div class="card" style={{ width: '100%', maxWidth: '460px', padding: '28px', marginTop: innerWidth < 700 ? '42vh' : undefined, background: innerWidth < 700 ? 'rgba(8,15,25,.82)' : undefined }}>
        <div class="col" style={{ alignItems: 'center', gap: '10px', marginBottom: '20px', textAlign: 'center', display: innerWidth < 700 ? 'none' : undefined }}>
          <img src={LOGO} alt="SECTOR ONE" width={84} height={84} style={{ borderRadius: '20px' }} />
          <h1 style={{ letterSpacing: '.08em' }}>SECTOR ONE</h1>
          <span class="muted small">Intelligent Training Management</span>
        </div>
        {mode === 'welcome' && <Welcome onCreate={() => setMode('create')} onImport={() => setMode('import')} />}
        {mode === 'create' && <Create onCreated={(r) => { setRecovery(r); setMode('recovery-show') }} onBack={() => setMode('welcome')} />}
        {mode === 'recovery-show' && <RecoveryShow code={recovery} onContinue={onDone} />}
        {mode === 'unlock' && <Unlock onDone={onDone} onForgot={() => setMode('forgot')} onImport={() => setMode('import')} />}
        {mode === 'forgot' && <Forgot onDone={onDone} onBack={() => setMode('unlock')} />}
        {mode === 'import' && <ImportBackup onDone={onDone} onBack={() => setMode(vaultExists ? 'unlock' : 'welcome')} />}
      </div>
    </div>
  )
}

function Welcome({ onCreate, onImport }: { onCreate: () => void; onImport: () => void }) {
  return (
    <div class="col gap4">
      <p class="small">Vos données restent <strong>uniquement sur cet appareil</strong>, chiffrées par un mot de passe que vous seul connaissez. Rien n'est envoyé sur internet.</p>
      <Btn kind="primary" icon="lock" block onClick={onCreate}>Premier appareil : créer mon coffre</Btn>
      <Btn icon="upload" block onClick={onImport}>J'ai déjà une sauvegarde (autre appareil)</Btn>
    </div>
  )
}

function Create({ onCreated, onBack }: { onCreated: (recovery: string) => void; onBack: () => void }) {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [busy, setBusy] = useState(false), [show, setShow] = useState(false)
  const st = passwordStrength(pw)
  const ok = pw.length >= 8 && pw === pw2
  const submit = async (e: Event) => {
    e.preventDefault()
    if (!ok) return
    setBusy(true)
    try { onCreated(await setupVault(pw)) } catch (err) { toast((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <form class="col gap3" onSubmit={submit}>
      <h2>Choisissez votre mot de passe</h2>
      <Field label="Mot de passe (8 caractères minimum)"><TextInput type={show ? 'text' : 'password'} value={pw} onInput={setPw} autoFocus autocomplete="new-password" /></Field>
      {pw && <span class={`small tone-${['red', 'orange', 'blue', 'green'][st.score]}`} style={{ color: 'var(--tone)' }}>Force : {st.label}</span>}
      <Field label="Confirmez le mot de passe"><TextInput type={show ? 'text' : 'password'} value={pw2} onInput={setPw2} autocomplete="new-password" /></Field>
      {pw2 && pw !== pw2 && <span class="small" style={{ color: 'var(--red)' }}>✕ Les deux mots de passe sont différents.</span>}
      <Check checked={show} onChange={setShow} label="Afficher le mot de passe" />
      <Notice tone="orange" icon="key">À l'étape suivante, une <strong>clé de secours</strong> vous sera donnée : elle permet de récupérer vos données si vous oubliez ce mot de passe.</Notice>
      <div class="row between"><Btn kind="ghost" onClick={onBack}>Retour</Btn><Btn kind="primary" type="submit" disabled={!ok || busy}>{busy ? 'Création…' : 'Créer le coffre'}</Btn></div>
    </form>
  )
}

export function RecoveryShow({ code, onContinue, title = 'Votre clé de secours' }: { code: string; onContinue: () => void; title?: string }) {
  const [saved, setSaved] = useState(false)
  const text = `SECTOR ONE — Clé de secours\n\n${code}\n\nCette clé permet de déverrouiller vos données si vous oubliez votre mot de passe.\nConservez-la séparément de vos appareils (papier dans un endroit sûr, gestionnaire de mots de passe).\nNe la partagez avec personne.\nCréée le ${new Date().toLocaleDateString('fr-FR')}.\n`
  return (
    <div class="col gap3">
      <h2>{title}</h2>
      <p class="small">Si vous oubliez votre mot de passe, cette clé est le <strong>seul moyen</strong> de récupérer vos données. Personne d'autre ne peut la retrouver, pas même le développeur.</p>
      <div class="card flat" style={{ textAlign: 'center', fontFamily: 'var(--mono)', fontSize: '1.15rem', letterSpacing: '.06em', padding: '18px 10px', wordBreak: 'break-all', userSelect: 'all' }} aria-label={`Clé de secours : ${code.split('').join(' ')}`}>{code}</div>
      <div class="row wrap">
        <Btn icon="copy" sm onClick={async () => { try { await navigator.clipboard.writeText(code); toast('Clé copiée') } catch { toast('Copie impossible : notez-la à la main.') } }}>Copier</Btn>
        <Btn icon="download" sm onClick={() => downloadBlob(new Blob([text], { type: 'text/plain' }), 'SectorOne-cle-de-secours.txt')}>Fichier texte</Btn>
        <Btn icon="print" sm onClick={() => { const w = window.open('', '_blank'); if (w) { w.document.write(`<pre style="font:16px/1.6 monospace;padding:32px">${text}</pre>`); w.document.close(); w.print() } }}>Imprimer</Btn>
      </div>
      <Notice tone="orange" icon="alert">Rangez-la <strong>ailleurs</strong> que sur cet appareil (sur papier, par exemple). Si vous perdez à la fois le mot de passe et la clé de secours, les données sont irrécupérables.</Notice>
      <Check checked={saved} onChange={setSaved} label="J'ai noté ma clé de secours en lieu sûr" />
      <Btn kind="primary" block disabled={!saved} onClick={onContinue}>Continuer</Btn>
    </div>
  )
}

function Unlock({ onDone, onForgot, onImport }: { onDone: () => void; onForgot: () => void; onImport: () => void }) {
  const [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e: Event) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await unlock(pw); onDone() } catch (x) { setErr(x instanceof WrongSecretError ? 'Mot de passe incorrect.' : (x as Error).message) } finally { setBusy(false) }
  }
  return (
    <form class="col gap3" onSubmit={submit}>
      <Field label="Mot de passe"><TextInput type="password" value={pw} onInput={setPw} autoFocus autocomplete="current-password" /></Field>
      {err && <span class="small" style={{ color: 'var(--red)' }} role="alert">✕ {err}</span>}
      <Btn kind="primary" type="submit" icon="lock" block disabled={!pw || busy}>{busy ? 'Déverrouillage…' : 'Déverrouiller'}</Btn>
      <div class="row between wrap">
        <Btn kind="ghost" sm onClick={onForgot}>Mot de passe oublié ?</Btn>
        <Btn kind="ghost" sm onClick={onImport}>Importer une sauvegarde</Btn>
      </div>
      <WipeLink />
    </form>
  )
}

function Forgot({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [code, setCode] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e: Event) => {
    e.preventDefault()
    if (pw.length < 8 || pw !== pw2) return
    setBusy(true); setErr('')
    try {
      const via = await unlock(code)
      if (via !== 'recovery') throw new Error('Saisissez la clé de secours (24 caractères).')
      await changePassword(pw)
      toast('Nouveau mot de passe enregistré')
      onDone()
    } catch (x) { setErr(x instanceof WrongSecretError ? 'Clé de secours incorrecte.' : (x as Error).message) } finally { setBusy(false) }
  }
  return (
    <form class="col gap3" onSubmit={submit}>
      <h2>Mot de passe oublié</h2>
      <p class="small muted">Saisissez votre clé de secours (24 caractères, avec ou sans tirets), puis choisissez un nouveau mot de passe.</p>
      <Field label="Clé de secours"><TextInput value={code} onInput={setCode} placeholder="ABCD-EFGH-…" autoFocus autocomplete="off" /></Field>
      {code && !looksLikeRecoveryCode(code) && <span class="small muted">La clé contient 24 caractères.</span>}
      <Field label="Nouveau mot de passe"><TextInput type="password" value={pw} onInput={setPw} autocomplete="new-password" /></Field>
      <Field label="Confirmez"><TextInput type="password" value={pw2} onInput={setPw2} autocomplete="new-password" /></Field>
      {err && <span class="small" style={{ color: 'var(--red)' }} role="alert">✕ {err}</span>}
      <div class="row between"><Btn kind="ghost" onClick={onBack}>Retour</Btn><Btn kind="primary" type="submit" disabled={busy || !looksLikeRecoveryCode(code) || pw.length < 8 || pw !== pw2}>{busy ? 'Vérification…' : 'Valider'}</Btn></div>
    </form>
  )
}

function ImportBackup({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [file, setFile] = useState<BackupFile | null>(null), [name, setName] = useState(''), [secret, setSecret] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const pick = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (!f) return
    setErr('')
    try { setFile(parseBackup(await f.text())); setName(f.name) } catch (x) { setErr((x as Error).message) }
  }
  const submit = async (e: Event) => {
    e.preventDefault()
    if (!file) return
    setBusy(true); setErr('')
    try {
      if (await hasVault() && !confirmAction('Un coffre existe déjà sur cet appareil. Le remplacer par celui de la sauvegarde ? Les données actuelles de cet appareil seront remplacées.')) { setBusy(false); return }
      const o = await openBackup(file, secret)
      await adoptBackup(o)
      toast('Sauvegarde importée')
      onDone()
    } catch (x) { setErr(x instanceof WrongSecretError ? 'Mot de passe ou clé de secours incorrect pour ce fichier.' : (x as Error).message) } finally { setBusy(false) }
  }
  return (
    <form class="col gap3" onSubmit={submit}>
      <h2>Importer une sauvegarde</h2>
      <p class="small muted">Choisissez le fichier <span class="mono">.sectorone</span> exporté depuis votre autre appareil, puis saisissez son mot de passe (ou sa clé de secours). Le même mot de passe servira ensuite sur cet appareil.</p>
      <label class="btn"><Icon name="upload" />{name || 'Choisir le fichier'}<input type="file" class="sr-only" onChange={pick} /></label>
      {file && <span class="small muted">Sauvegarde du {new Date(file.createdAt).toLocaleString('fr-FR')}</span>}
      <Field label="Mot de passe ou clé de secours"><TextInput type="password" value={secret} onInput={setSecret} autocomplete="off" /></Field>
      {err && <span class="small" style={{ color: 'var(--red)' }} role="alert">✕ {err}</span>}
      <div class="row between"><Btn kind="ghost" onClick={onBack}>Retour</Btn><Btn kind="primary" type="submit" disabled={!file || !secret || busy}>{busy ? 'Ouverture…' : 'Importer'}</Btn></div>
    </form>
  )
}

function WipeLink() {
  return (
    <button type="button" class="btn ghost sm" style={{ color: 'var(--text2)', alignSelf: 'center' }} onClick={async () => {
      if (!confirmAction("Effacer TOUTES les données SECTOR ONE de cet appareil ? Cette action est irréversible. Sans sauvegarde, tout sera perdu.")) return
      if (!confirmAction('Confirmez-vous l’effacement définitif ?')) return
      await wipeDevice()
      location.reload()
    }}>Effacer cet appareil…</button>
  )
}
