import { useRef, useState, useSyncExternalStore } from 'react'
import { restorePayload, validatePayload } from '../../data/backup'
import { getDatabase } from '../../data/db'
import { useLiveQuery } from '../../data/useLiveQuery'
import { createVault, folderPicker, lockVault, openVault, sessionKey, subscribeVault, unlocked, VaultError, vaultStatus, writeExternal } from '../../data/vault'
import { useConfirm } from '../../ui/useConfirm'

export function PersonalVault() {
  const password = useRef<HTMLInputElement>(null)
  const repeat = useRef<HTMLInputElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [openedAt] = useState(Date.now)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [dialog, confirm] = useConfirm()
  const status = useSyncExternalStore(subscribeVault, vaultStatus)
  const picker = folderPicker(window)
  const copies = useLiveQuery(() => getDatabase().recovery.orderBy('at').reverse().toArray(), [])
  const last = useLiveQuery(async () => (await getDatabase().settings.get('lastExternalAt'))?.value as string | undefined, [])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try {
      await task()
    } catch (e) {
      setMessage(e instanceof VaultError ? e.message : e instanceof DOMException && e.name === 'AbortError'
        ? 'Cancelled.' : 'Couldn’t complete the operation. Check storage and permissions. Failed restores leave your data unchanged.')
    } finally {
      setBusy(false)
    }
  }

  function takeKey(creating: boolean) {
    const value = password.current!.value
    const matches = value === repeat.current!.value
    password.current!.value = repeat.current!.value = ''
    if (creating && (!matches || value.length < 12)) throw new VaultError('Use at least 12 characters and enter the same password twice.')
    return sessionKey(value)
  }

  async function restore(payload: string) {
    const { data, drafts } = validatePayload(payload)
    if (!await confirm({
      title: 'Replace your data?',
      body: <p>This replaces your journal, preferences, saved items, routines, schedule and unfinished meal with {data.journalEntries.length} entries and {drafts.length} drafts from this copy. Finish pending edits and close other tabs first. A local copy replaces the previous pre-restore snapshot.</p>,
      action: 'Replace and restore', danger: true,
    })) return
    lockVault()
    await restorePayload(payload)
    setMessage('Restored. Your previous data is in local recovery.')
  }

  return <section className="card form" aria-labelledby="vault-title">
    <h2 className="card__title" id="vault-title">Personal Vault</h2>
    <p className="note">Your data stays on this device until you export it. Encryption covers .prosper files only. The live journal and local recovery copies stay unencrypted and disappear if browser storage is cleared.</p>
    <p className="note">Keep a copy on another device to protect against loss. Passwords cannot be recovered.</p>
    <label className="field">Vault password
      <input type="password" autoComplete="off" ref={password} placeholder="12+ characters for a new backup" />
    </label>
    <label className="field">Confirm for new backups
      <input type="password" autoComplete="off" ref={repeat} />
    </label>
    <div className="row">
      <button className="btn" disabled={busy} onClick={() => run(async () => {
        const blob = await createVault(await takeKey(true))
        const link = document.createElement('a')
        link.href = URL.createObjectURL(blob)
        link.download = 'prosper-' + Date.now() + '.prosper'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 60000)
        setMessage('Download requested. Check that the file was saved.')
      })}>Create encrypted backup</button>
      <button className="btn btn--secondary" disabled={busy} onClick={() => file.current?.click()}>Restore from vault</button>
      <input hidden ref={file} type="file" accept=".prosper" aria-label="Vault file" onChange={e => {
        const selected = e.target.files?.[0]
        e.target.value = ''
        if (selected) void run(async () => restore(await openVault(selected, await takeKey(false))))
      }} />
    </div>
    {picker ? <>
      <p className="note">Choose a local or synced folder for a new encrypted file now and every hour while open. Manage older files in that folder. Reauthorize after closing.</p>
      {unlocked() ? <button className="btn btn--secondary" onClick={lockVault}>Lock backups</button> :
        <button disabled={busy} className="btn btn--secondary" onClick={() => run(async () => {
          const [key, folder] = await Promise.all([takeKey(true), picker({ mode: 'readwrite' })])
          await writeExternal({ key, folder })
        })}>Choose folder &amp; unlock backups</button>}
    </> : <p className="note">Automatic folder backups are unavailable here. Use encrypted downloads.</p>}
    <p role="status" className="note">{status} · Last completed folder backup {last ? new Date(last).toLocaleString() : '—'}
      {(!last || openedAt - Date.parse(last) > 7 * 86400000) && ' · Keep a recent copy elsewhere.'} {message}</p>
    <details><summary>Local recovery ({copies?.length ?? '…'})</summary>
      <p className="note">Up to three daily copies and one before restore. Deleted entries may remain in these copies. Select a copy to review.</p>
      {copies?.map(copy => <button className="btn btn--ghost" disabled={busy} key={copy.slot} onClick={() => run(() => restore(copy.payload))}>
        {copy.slot === 'before' ? 'Before restore' : 'Daily'} · {new Date(copy.at).toLocaleString()}
      </button>)}
      {!!copies?.length && <button className="btn btn--ghost" disabled={busy} onClick={() => run(async () => {
        if (await confirm({ title: 'Delete local recovery copies?', body: <p>This removes all local snapshots. Your journal and exported files stay intact. Daily snapshots will resume automatically.</p>, action: 'Delete copies', danger: true })) {
          await getDatabase().recovery.clear()
          setMessage('Local copies deleted.')
        }
      })}>Delete local copies</button>}
    </details>
    {dialog}
  </section>
}
