const RECEIPT_TYPE = 'site-handover-receipt';
const FORMAT_VERSION = 1;
const BUILD_ID = /^[a-f\d]{64}$/;
const RELEASE_VERSION = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;

export function makeSiteReceipt({ site, version, buildId, publishedAt, receivedAt }) {
  if (typeof site !== 'string' || !site.trim()
      || typeof version !== 'string' || !RELEASE_VERSION.test(version)
      || typeof buildId !== 'string' || !BUILD_ID.test(buildId)
      || typeof publishedAt !== 'string' || !Number.isFinite(Date.parse(publishedAt))
      || typeof receivedAt !== 'string' || !Number.isFinite(Date.parse(receivedAt))) {
    throw new Error('站点签收回执缺少可读取的站点、版本、构建或签收时间。');
  }
  return { type: RECEIPT_TYPE, formatVersion: FORMAT_VERSION, site, version, buildId, publishedAt, receivedAt };
}

export function readSiteReceipt(text) {
  let candidate;
  try {
    candidate = JSON.parse(text);
  } catch {
    throw new Error('站点签收回执文件无法读取。');
  }
  if (candidate?.type !== RECEIPT_TYPE || candidate.formatVersion !== FORMAT_VERSION) {
    throw new Error('请选择第 1 版站点签收回执。');
  }
  return makeSiteReceipt(candidate);
}

export function downloadSiteReceipt(receipt) {
  const publicReceipt = makeSiteReceipt(receipt);
  const file = new Blob([JSON.stringify(publicReceipt, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `site-receipt-${publicReceipt.version}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
