const REVIEW_TYPE = 'release-maintenance-review';
const STORE = 'release-verify-desk:maintenance:';
const REVIEW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][\da-z.-]+)?$/i;
const BUILD = /^[0-9a-f]{64}$/;

export function createReview(manifest, script, line, column, position) {
  return readReview(JSON.stringify({
    type: REVIEW_TYPE, formatVersion: 1, id: crypto.randomUUID(), version: manifest.version,
    buildId: manifest.buildId, script, generated: { line, column }, original: position,
  }));
}

export function readReview(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('无法读取维护复查单。');
  }
  if (value?.type !== REVIEW_TYPE || value.formatVersion !== 1
      || typeof value.id !== 'string' || !REVIEW_ID.test(value.id)
      || typeof value.version !== 'string' || !VERSION.test(value.version)
      || typeof value.buildId !== 'string' || !BUILD.test(value.buildId)
      || typeof value.script !== 'string' || !value.script.endsWith('.js')
      || !validCoordinate(value.generated) || !validCoordinate(value.original)
      || typeof value.original.source !== 'string' || !value.original.source.trim()) {
    throw new Error('请选择含构建、脚本及定位行列的第 1 版维护复查单。');
  }
  const { id, version, buildId, script, generated, original } = value;
  return {
    type: REVIEW_TYPE, formatVersion: 1, id, version, buildId, script,
    generated: { line: generated.line, column: generated.column },
    original: { source: original.source, line: original.line, column: original.column },
  };
}

function validCoordinate(position) {
  return Number.isSafeInteger(position?.line) && position.line > 0
    && Number.isSafeInteger(position.column) && position.column >= 0;
}

export function downloadReview(review) {
  const file = new Blob([JSON.stringify(review, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `maintenance-${review.id}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function findAcceptedReview(id) {
  if (!REVIEW_ID.test(id)) return undefined;
  const value = localStorage.getItem(STORE + id);
  return value ? JSON.parse(value) : undefined;
}

export function acceptReview(review) {
  const previous = findAcceptedReview(review.id);
  if (previous) {
    if (JSON.stringify(previous.review) !== JSON.stringify(review)) {
      throw new Error('编号已受理，请核对原维护复查单。');
    }
    return previous;
  }
  const record = { review, acceptedAt: new Date().toISOString() };
  localStorage.setItem(STORE + review.id, JSON.stringify(record));
  return record;
}
