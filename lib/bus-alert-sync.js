'use strict';
/* Bus alert stop-change sync.
   Root cause of Lam's screenshot: busAlertUpdate had no stop field, so the
   model could only rename `label` to 「961往屯門｜利源東街」 while the stored
   stopName/stopId stayed 文華里 — card title said one stop, ETA meta another.
   These helpers make label, stopName and stopId move together, and detect
   an already-inconsistent record so it can be repaired against official data. */

// Label form: 「961往屯門｜利源東街」 / 「放工・961 往屯門｜利源東街」
function stopFromLabel(label) {
  const m = String(label || '').match(/[｜|]\s*([^\s｜|，。,.]{2,20})\s*$/);
  return m ? m[1].trim() : '';
}

// Requested new stop from spec / label / boss text. '' = no stop change asked.
function requestedStopKeyword(spec, latestText, target) {
  const fromSpec = String(spec?.stopKeyword || spec?.stopName || '').trim();
  if (fromSpec) return fromSpec;
  const fromLabel = stopFromLabel(spec?.label);
  if (fromLabel && fromLabel !== String(target?.stopName || '').trim()) return fromLabel;
  const t = String(latestText || '');
  const m =
    t.match(/(?:上車站|車站|站點|改站|轉站)[^，。,.]{0,6}?(?:改做|改為|改返|轉做|換做|改|用|去|喺|係|:|：)\s*([^\s，。,.？?！!]{2,12})/) ||
    t.match(/(?:改做|改為|改返|轉做|換做|改去|改)\s*([^\s，。,.？?！!]{2,12}?)(?:上車|站)/) ||
    // Bare natural phrasings Lam actually uses: 「改做文華里」「改文華里」
    // 「唔好利源東街，改文華里」— previously all missed, so no stop change
    // executed while the model still claimed it was done.
    t.match(/(?:改做|改為|改返|轉做|換做|改去)\s*([^\s，。,.？?！!]{2,12})/) ||
    t.match(/(?:^|[，。,.\s])改\s*([^\s，。,.？?！!]{2,12})/);
  if (m && m[1] && !/時間|班次|提醒|^\d|分鐘|點鐘|放工|返工/.test(m[1])) return m[1].replace(/站$/, '');
  // Existing inconsistent record (label stop != stored stop): repair to label stop.
  const existing = stopFromLabel(target?.label);
  if (existing && existing !== String(target?.stopName || '').trim()) return existing;
  return '';
}

// Apply an officially resolved stop to an alert: every field moves together.
function applyResolvedStop(alert, resolved) {
  const next = { ...alert };
  const oldStop = String(alert.stopName || '');
  next.company = resolved.company || next.company;
  next.route = resolved.route || next.route;
  next.direction = resolved.direction || next.direction;
  next.serviceType = resolved.serviceType || next.serviceType || '1';
  next.origName = resolved.origName || next.origName || '';
  next.destName = resolved.destName || next.destName || '';
  next.stopId = resolved.stopId;
  next.stopSeq = resolved.stopSeq ?? null;
  next.stopName = resolved.stopName;
  if (Number.isFinite(Number(resolved.walkMinutes)) && Number(resolved.walkMinutes) > 0 && !alert.walkMinutes) {
    next.walkMinutes = Number(resolved.walkMinutes);
  }
  // Label must name the same stop as stopName (card title vs ETA meta).
  let label = String(next.label || '').trim();
  if (label && oldStop && label.includes(oldStop)) label = label.split(oldStop).join(resolved.stopName);
  else if (label && stopFromLabel(label) && stopFromLabel(label) !== resolved.stopName) {
    label = label.replace(/[｜|]\s*[^\s｜|，。,.]{2,20}\s*$/, `｜${resolved.stopName}`);
  } else if (label && !label.includes(resolved.stopName)) {
    label = `${label}｜${resolved.stopName}`;
  }
  next.label = (label || `${next.route}往${next.destName || ''}｜${resolved.stopName}`).slice(0, 50);
  return next;
}

function isStopConsistent(alert) {
  const fromLabel = stopFromLabel(alert?.label);
  return !fromLabel || fromLabel === String(alert?.stopName || '').trim();
}

module.exports = { stopFromLabel, requestedStopKeyword, applyResolvedStop, isStopConsistent };
