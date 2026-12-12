import {
  arrive, confirmationEffective, confirmationVoucher, readConfirmation, readInvitation,
} from './reader-arrival-store.js';
import {
  approvedEntriesFor, entryAvailability, entryUrl, readerEntryPath, syncServerRetirements,
} from './reader-entry-store.js';
import { downloadJSON } from './json-download.js';
import { renderBulletin } from './bulletin.js';
import { mountArrivalPanel } from './reader-arrival-panel.js';

export function createReaderArrival() {
  let mounted;
  try {
    mounted = mountArrivalPanel();
  } catch {
    mounted = undefined;
  }
  if (!mounted) return { refresh() {}, async recheck() {}, invitation() {}, entry() {} };
  const {
    panel, details, instructions, issue, status, download, lookups, lookup, admission: admissionStatus, recheck: RECHECK,
  } = mounted;
  let invitation;
  let displayed;
  let voucher;
  let entry;
  let availability;
  let working = false;

  if (location.hash.length > 1) {
    try {
      invitation = readInvitation(location.hash.slice(1));
    } catch {
      panel.hidden = false;
      status.textContent = '这份邀请缺少有效的到访资料。';
    }
  }
  if (invitation) {
    panel.hidden = false;
    details.textContent = `${invitation.site} · 正式简报 ${invitation.version}`;
    const input = new URLSearchParams(location.hash.slice(1));
    renderBulletin(instructions, input.get('directions') ?? '');
    entry = readerEntryPath(invitation);
    availability = entryAvailability(entry);
    if (availability.active) showResume();
    else if (!resumeVoucher()) status.textContent = RECHECK;
  }

  const paused = () => Boolean(invitation) && !availability?.active;

  function resumeVoucher() {
    if (voucher) return voucher;
    const prior = readConfirmation(invitation);
    if (!prior) return undefined;
    // A confirmation made before its entry was deactivated stays valid, even
    // though the entry itself can no longer issue new ones.
    if (!confirmationEffective(prior)) return undefined;
    // Download the receipt through the same voucher shape the reader would
    // have received when the confirmation was first made.
    voucher = confirmationVoucher(prior);
    download.disabled = false;
    showAdmission(prior);
    return prior;
  }

  function showResume() {
    const prior = resumeVoucher();
    if (!prior) return undefined;
    status.textContent = `本次到访已于 ${prior.confirmedAt} 正式确认。可重下原凭据并交本站柜台。`;
    return prior;
  }

  function shownMatches() {
    return Boolean(invitation && displayed && displayed.version === invitation.version
      && displayed.buildId === invitation.buildId && displayed.publishedAt === invitation.publishedAt);
  }

  async function refreshAvailability() {
    if (!invitation) return availability;
    await syncServerRetirements({ force: true });
    // The serving entry is fixed when the page is opened. Looking it up again
    // must not silently move an already-open old page onto a new entrance.
    availability = entryAvailability(entry);
    showResume();
    return availability;
  }

  function showAdmission(prior) {
    if (!admissionStatus) return;
    const admitted = prior.admitted ?? { kind: 'approved' };
    admissionStatus.textContent = admitted.kind === 'recheck'
      ? `本次确认取自 ${prior.entry}，该入口已替换；柜台会按原邀请复核后决定是否核销。`
      : `本次确认已于 ${prior.confirmedAt} 在原核准入口 ${prior.entry} 生效。`;
    admissionStatus.dataset.admission = admitted.kind;
  }

  function approvedLinks() {
    if (!lookups) return;
    const paths = approvedEntriesFor(invitation);
    lookups.replaceChildren(...paths.map(path => {
      const link = document.createElement('a');
      link.href = entryUrl(invitation, path, '').href;
      link.textContent = `在北岭新核准入口 ${path} 查询本次办理`;
      link.dataset.entry = path;
      return link;
    }));
  }

  function applyState() {
    if (!invitation) return;
    if (availability?.active) showResume();
    if (paused() && !voucher) {
      status.textContent = RECHECK;
      approvedLinks();
    }
    download.disabled = !voucher;
    issue.disabled = working || paused() || Boolean(voucher) || !shownMatches();
    if (!voucher && !paused() && !working) {
      status.textContent = shownMatches() ? '' : '当前简报与到访邀请不符。';
    }
  }

  issue.addEventListener('click', async () => {
    if (working || voucher || !invitation) return;
    working = true;
    applyState();
    try {
      await refreshAvailability();
      if (paused() || voucher) return;
      voucher = await arrive(invitation, displayed, entry);
      showAdmission(voucher);
      status.textContent = `已确认到访 ${voucher.site}。请将凭据交本站柜台。`;
      download.disabled = false;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      working = false;
      applyState();
    }
  });

  download.addEventListener('click', () => {
    if (voucher) downloadJSON(voucher, `reader-arrival-${voucher.id}.json`);
  });

  lookup?.addEventListener('click', async () => {
    if (working || !invitation) return;
    working = true;
    applyState();
    try {
      await refreshAvailability();
      const prior = showResume();
      if (prior) {
        status.textContent = `本次到访已于 ${prior.confirmedAt} 正式确认。可重下原凭据并交本站柜台核销。`;
      } else if (readConfirmation(invitation)) {
        status.textContent = entryAvailability(entry).active
          ? '本机留有这次邀请的草稿确认，但尚未取得正式资格。可在本页完成首次正式确认。'
          : '本机留有这次邀请的草稿确认，但原入口已停用、尚未取得正式资格。请使用北岭新核准的入口办理。';
      } else {
        status.textContent = entryAvailability(entry).active
          ? '本机没有这次邀请的正式确认。可在本页按规定完成首次确认。'
          : '本机没有这次邀请的正式确认，原入口又已停用。请使用北岭新核准的入口重新办理。';
      }
    } finally {
      working = false;
      applyState();
      if (voucher) status.textContent = `本次到访已于 ${voucher.confirmedAt} 正式确认。可重下原凭据并交本站柜台核销。`;
    }
  });

  // Keep an already-open page honest without a reload: if the entry is retired
  // while this window stays open, the confirmation button is withdrawn.
  const watcher = setInterval(() => {
    // Poll only while the page is still usable: once it is paused or the reader
    // already holds a receipt there is nothing new to learn from the ledger.
    if (!invitation || working || voucher || paused()) return;
    void refreshAvailability().then(() => {
      if (voucher) download.disabled = false;
      applyState();
    });
  }, 3000);
  window.addEventListener('pagehide', () => clearInterval(watcher));

  return {
    refresh(notice) {
      displayed = notice;
      applyState();
    },
    async recheck() {
      if (!invitation) return;
      await refreshAvailability();
      applyState();
    },
    invitation() {
      return invitation;
    },
    entry() {
      return entry;
    },
  };
}
