import { fetchJson } from './http.js';

export function wireSyncControls({
  genBtn,
  copyBtn,
  codeEl,
  codeRowEl,
  genMsgEl,
  linkInput,
  linkBtn,
  backupBtn,
  backupInput,
  linkMsgEl,
  emptyLinkMsg = '',
  beforeGenerate = null,
  onGenerated = null,
  onLinked = null,
  onRestored = null,
  isBusy = null,
  setBusy = null,
}) {
  let localBusy = false;
  const busy = () => (isBusy ? isBusy() : localBusy);
  const markBusy = (v) => {
    localBusy = v;
    if (setBusy) setBusy(v);
  };
  const setGenMsg = (msg) => {
    if (!genMsgEl) return;
    genMsgEl.textContent = msg;
    if (genMsgEl !== linkMsgEl) genMsgEl.hidden = !msg;
  };

  if (genBtn) {
    genBtn.addEventListener('click', async () => {
      if (busy()) return;
      markBusy(true);
      genBtn.disabled = true;
      setGenMsg('');
      try {
        if (beforeGenerate) await beforeGenerate();
        const { res, data } = await fetchJson('/api/profile/sync-code', { method: 'POST' });
        if (!res.ok) throw new Error(data.error || 'failed');
        codeEl.textContent = data.sync_code;
        codeRowEl.hidden = false;
        setGenMsg('Save this code — enter it on another device to sync your cats, house & stats.');
        if (onGenerated) await onGenerated(data);
      } catch (err) {
        setGenMsg(err.message);
      } finally {
        markBusy(false);
        genBtn.disabled = false;
      }
    });
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(codeEl.textContent);
        copyBtn.textContent = 'copied!';
        setTimeout(() => { copyBtn.textContent = 'copy'; }, 1400);
      } catch { /* ignore */ }
    });
  }

  if (linkBtn && linkInput) {
    linkBtn.addEventListener('click', async () => {
      if (busy()) return;
      const code = linkInput.value.trim().toUpperCase();
      if (!code) {
        if (emptyLinkMsg && linkMsgEl) {
          linkMsgEl.textContent = emptyLinkMsg;
          linkInput.focus();
        }
        return;
      }
      markBusy(true);
      linkBtn.disabled = true;
      if (linkMsgEl) linkMsgEl.textContent = '';
      try {
        const { res, data } = await fetchJson('/api/profile/link', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sync_code: code }),
        });
        if (!res.ok) throw new Error(data.error || 'invalid sync code');
        linkInput.value = '';
        if (onLinked) await onLinked(data);
      } catch (err) {
        if (linkMsgEl) linkMsgEl.textContent = err.message;
      } finally {
        markBusy(false);
        linkBtn.disabled = false;
      }
    });
    linkInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') linkBtn.click();
    });
  }

  if (backupBtn && backupInput) {
    backupBtn.addEventListener('click', () => {
      backupInput.value = '';
      backupInput.click();
    });
    backupInput.addEventListener('change', async () => {
      const file = backupInput.files?.[0];
      backupInput.value = '';
      if (!file || busy()) return;
      if (linkMsgEl) linkMsgEl.textContent = '';
      if (file.size > 540 * 1024) {
        if (linkMsgEl) linkMsgEl.textContent = 'Backup file is too large.';
        return;
      }
      markBusy(true);
      try {
        const text = await file.text();
        const { res, data } = await fetchJson('/api/profile/backup/restore', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: text,
        });
        if (!res.ok) throw new Error(data.error || 'could not restore backup');
        if (onRestored) await onRestored(data);
      } catch (err) {
        if (linkMsgEl) linkMsgEl.textContent = err.message;
      } finally {
        markBusy(false);
      }
    });
  }
}
