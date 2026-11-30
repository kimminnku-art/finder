export const EXPERIMENT_KEY = 'pf.experiments.v1';
export const experimentIds = ['ocrTools','splitImportQueue','photoExportCache','brandLogoPresets','editPresets'];
const eventName = 'pf-experiments-changed';
const defaults = () => Object.fromEntries(experimentIds.map(id => [id,true]));
export function readExperiments(storage) {
  try {
    storage ??= globalThis.localStorage;
    const text = storage?.getItem(EXPERIMENT_KEY);
    if (!text) return defaults();
    const value = JSON.parse(text);
    return Object.fromEntries(experimentIds.map(id => [id,typeof value?.[id] === 'boolean' ? value[id] : false]));
  } catch { return Object.fromEntries(experimentIds.map(id => [id,false])); }
}
export function isExperimentEnabled(id) { return experimentIds.includes(id) && readExperiments()[id] === true; }
export function writeExperiments(patch, storage) {
  storage ??= globalThis.localStorage;
  const next = readExperiments(storage);
  for (const id of experimentIds) if (typeof patch?.[id] === 'boolean') next[id] = patch[id];
  if (!storage) throw Error('설정을 저장할 수 없습니다. 브라우저 저장 공간을 확인하세요.');
  storage.setItem(EXPERIMENT_KEY, JSON.stringify(next));
  globalThis.dispatchEvent?.(new Event(eventName));
  return next;
}
export function subscribeExperiments(callback) {
  const changed = event => { if (event.type === eventName || event.key === EXPERIMENT_KEY || event.key === null) callback(readExperiments()); };
  globalThis.addEventListener?.(eventName, changed);
  globalThis.addEventListener?.('storage', changed);
  return () => { globalThis.removeEventListener?.(eventName, changed); globalThis.removeEventListener?.('storage', changed); };
}
