const VERSION = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;
const BUILD_ID = /^[a-f\d]{64}$/;
const ID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export const RETIREMENT_REQUIRED = '上一班尚未登记本站核销回执，不能发出下一班交接单。';

export function retirementReceipt(closing, station) {
  const { id: dispatchId, closedAt, version, buildId, publishedAt } = closing;
  const { site, receivedAt, activatedAt } = station;
  return { type: 'release-dispatch-retirement', formatVersion: 1, dispatchId, site, version, buildId, publishedAt,
    receivedAt, activatedAt, closedAt, retiredAt: new Date().toISOString() };
}

export function parseRetirement(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('无法读取本站核销回执。');
  }
  const { type, formatVersion, dispatchId, site, version, buildId, publishedAt, receivedAt, activatedAt,
    closedAt, retiredAt } = value ?? {};
  const times = [publishedAt, receivedAt, activatedAt, closedAt, retiredAt];
  if (type !== 'release-dispatch-retirement' || formatVersion !== 1
      || typeof dispatchId !== 'string' || !ID.test(dispatchId)
      || typeof site !== 'string' || !site || site !== site.trim() || site.length > 80
      || typeof version !== 'string' || !VERSION.test(version)
      || typeof buildId !== 'string' || !BUILD_ID.test(buildId)
      || times.some(time => typeof time !== 'string' || !Number.isFinite(Date.parse(time)))) {
    throw new Error('请选择有效的第 1 版本站核销回执。');
  }
  return { type, formatVersion, dispatchId, site, version, buildId, publishedAt, receivedAt, activatedAt, closedAt, retiredAt };
}
