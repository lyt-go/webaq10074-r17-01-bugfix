const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const TYPE = 'site-shuttle-continuation';

function isSite(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 80 && value.trim() === value;
}

export function makeContinuation(record, destination) {
  if (!isSite(destination) || destination === record.site) throw new Error('请输入另一个接续站点。');
  return {
    type: TYPE,
    formatVersion: 1,
    id: crypto.randomUUID(),
    originalId: record.id,
    source: record.site,
    destination,
    topic: record.guide.topic,
    firstRideCompletedAt: record.settledAt,
  };
}

export function readContinuation(text, topics) {
  const { type, formatVersion, id, originalId, source, destination, topic, firstRideCompletedAt } = JSON.parse(text) ?? {};
  if (type !== TYPE || formatVersion !== 1 || !ID.test(id ?? '') || !ID.test(originalId ?? '') || id === originalId
      || !isSite(source) || !isSite(destination) || source === destination || !Object.hasOwn(topics, topic)
      || typeof firstRideCompletedAt !== 'string' || !Number.isFinite(Date.parse(firstRideCompletedAt))) {
    throw new Error('请选择原站在第一程兑现后下载的接续凭据。');
  }
  return { type, formatVersion, id, originalId, source, destination, topic, firstRideCompletedAt };
}
