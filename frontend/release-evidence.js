const RECEIPTS = 'release-verify-desk:public-receipts';
const RELEASE_ROWS = 'release-verify-desk:entries';

export function readRecords(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function availableReleases() {
  const records = readRecords(RELEASE_ROWS).release ?? [];
  return new Set(records.map(row => row['发布版本']).filter(Boolean));
}

export function readReceipts() {
  return readRecords(RECEIPTS);
}

export function issueReceipt(manifest) {
  const { version, buildId, files } = manifest;
  const receipt = { version, buildId, publishedFiles: files.length, issuedAt: new Date().toISOString() };
  localStorage.setItem(RECEIPTS, JSON.stringify({ ...readReceipts(), [version]: receipt }));
  return receipt;
}

export function downloadReceipt(receipt) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }));
  link.href = url;
  link.download = `release-${receipt.version}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
