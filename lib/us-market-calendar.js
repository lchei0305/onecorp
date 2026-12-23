'use strict';

/**
 * US Equity 23/5 Market Calendar (America/New_York / ET, EST/EDT DST-aware)
 * Effective Dec 6, 2026 (Nasdaq & NYSE Arca 23/5 schedule):
 * - Overnight: 21:00-04:00 ET (Sun-Thu nights preceding a trading day)
 * - Pre-Market: 04:00-09:30 ET (trading days)
 * - Regular: 09:30-16:00 ET (13:00 ET on early-close days)
 * - After-Hours: 16:00-20:00 ET (17:00 ET on early-close days)
 * - Maintenance Pause: 20:00-21:00 ET (no new entries)
 * - Holidays & Holiday Eves (before closed day): no overnight session
 * Dynamically overlays Finnhub /stock/market-holiday?exchange=US when synced.
 */

const US_HOLIDAYS = {
  // 2025
  '2025-01-01': "New Year's Day",
  '2025-01-09': 'National Day of Mourning',
  '2025-01-20': 'Martin Luther King Jr. Day',
  '2025-02-17': 'Presidents Day',
  '2025-04-18': 'Good Friday',
  '2025-05-26': 'Memorial Day',
  '2025-06-19': 'Juneteenth',
  '2025-07-04': 'Independence Day',
  '2025-09-01': 'Labor Day',
  '2025-11-27': 'Thanksgiving Day',
  '2025-12-25': 'Christmas Day',
  // 2026
  '2026-01-01': "New Year's Day",
  '2026-01-19': 'Martin Luther King Jr. Day',
  '2026-02-16': 'Presidents Day',
  '2026-04-03': 'Good Friday',
  '2026-05-25': 'Memorial Day',
  '2026-06-19': 'Juneteenth',
  '2026-07-03': 'Independence Day (Observed)',
  '2026-09-07': 'Labor Day',
  '2026-11-26': 'Thanksgiving Day',
  '2026-12-25': 'Christmas Day',
  // 2027
  '2027-01-01': "New Year's Day",
  '2027-01-18': 'Martin Luther King Jr. Day',
  '2027-02-15': 'Presidents Day',
  '2027-03-26': 'Good Friday',
  '2027-05-31': 'Memorial Day',
  '2027-06-18': 'Juneteenth (Observed)',
  '2027-07-05': 'Independence Day (Observed)',
  '2027-09-06': 'Labor Day',
  '2027-11-25': 'Thanksgiving Day',
  '2027-12-24': 'Christmas Day (Observed)',
  // 2028
  '2028-01-17': 'Martin Luther King Jr. Day',
  '2028-02-21': 'Presidents Day',
  '2028-04-14': 'Good Friday',
  '2028-05-29': 'Memorial Day',
  '2028-06-19': 'Juneteenth',
  '2028-07-04': 'Independence Day',
  '2028-09-04': 'Labor Day',
  '2028-11-23': 'Thanksgiving Day',
  '2028-12-25': 'Christmas Day',
  // 2029
  '2029-01-01': "New Year's Day",
  '2029-01-15': 'Martin Luther King Jr. Day',
  '2029-02-19': 'Presidents Day',
  '2029-03-30': 'Good Friday',
  '2029-05-28': 'Memorial Day',
  '2029-06-19': 'Juneteenth',
  '2029-07-04': 'Independence Day',
  '2029-09-03': 'Labor Day',
  '2029-11-22': 'Thanksgiving Day',
  '2029-12-25': 'Christmas Day',
};

const US_EARLY_CLOSES = {
  // 2025
  '2025-07-03': { name: 'Day Before Independence Day', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  '2025-11-28': { name: 'Black Friday', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  '2025-12-24': { name: 'Christmas Eve', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  // 2026
  '2026-11-27': { name: 'Black Friday', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  '2026-12-24': { name: 'Christmas Eve', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  // 2027
  '2027-07-02': { name: 'Day Before Independence Day (Early Close)', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  '2027-11-26': { name: 'Black Friday', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  // 2028
  '2028-07-03': { name: 'Day Before Independence Day', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  '2028-11-24': { name: 'Black Friday', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  // 2029
  '2029-07-03': { name: 'Day Before Independence Day', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  '2029-11-23': { name: 'Black Friday', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
  '2029-12-24': { name: 'Christmas Eve', regEndMin: 13 * 60, afterEndMin: 17 * 60 },
};

const dynamicHolidays = new Map();
const dynamicEarlyCloses = new Map();

const WD_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function getEtParts(nowMs = Date.now()) {
  const dt = new Date(nowMs);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    hour12: false,
  }).formatToParts(dt);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  const etWeekday = WD_MAP[get('weekday')] ?? 0;
  const hh = parseInt(get('hour'), 10) % 24;
  const mm = parseInt(get('minute'), 10) || 0;
  const etDate = `${get('year')}-${get('month')}-${get('day')}`;
  const tzName = get('timeZoneName') || 'ET';
  const etTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${tzName}`;
  return {
    etDate,
    etWeekday,
    hh,
    mm,
    etMins: hh * 60 + mm,
    tzName,
    etTime,
  };
}

function addIsoDays(isoDate, delta) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(isoDate || '');
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(delta || 0)));
  return d.toISOString().slice(0, 10);
}

function getIsoWeekday(isoDate) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 0;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
}

function isWeekendIso(isoDate) {
  const wd = getIsoWeekday(isoDate);
  return wd === 0 || wd === 6;
}

function getUsHolidayName(isoDate) {
  if (dynamicHolidays.has(isoDate)) return dynamicHolidays.get(isoDate);
  return US_HOLIDAYS[isoDate] || '';
}

function isUsHoliday(isoDate) {
  return Boolean(getUsHolidayName(isoDate));
}

function getUsEarlyCloseInfo(isoDate) {
  if (dynamicEarlyCloses.has(isoDate)) return dynamicEarlyCloses.get(isoDate);
  return US_EARLY_CLOSES[isoDate] || null;
}

function isUsEarlyClose(isoDate) {
  return Boolean(getUsEarlyCloseInfo(isoDate));
}

function isUsTradingDay(isoDate) {
  return !isWeekendIso(isoDate) && !isUsHoliday(isoDate);
}

function nextUsTradingDate(isoDate) {
  let cursor = addIsoDays(isoDate, 1);
  for (let i = 0; i < 10; i++) {
    if (isUsTradingDay(cursor)) return cursor;
    cursor = addIsoDays(cursor, 1);
  }
  return cursor;
}

function mergeFinnhubHolidays(items) {
  if (!Array.isArray(items)) return 0;
  let merged = 0;
  for (const item of items) {
    const date = String(item?.atDate || item?.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const eventName = String(item?.eventName || 'US Market Holiday').trim();
    const hours = String(item?.tradingHour || '').trim();
    if (!hours) {
      dynamicHolidays.set(date, eventName);
      dynamicEarlyCloses.delete(date);
      merged++;
    } else {
      const m = hours.match(/(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})/);
      if (m) {
        const regEndMin = parseInt(m[3], 10) * 60 + parseInt(m[4], 10);
        if (regEndMin > 0 && regEndMin < 16 * 60) {
          dynamicEarlyCloses.set(date, {
            name: eventName,
            regEndMin,
            afterEndMin: Math.min(20 * 60, regEndMin + 4 * 60),
          });
          dynamicHolidays.delete(date);
          merged++;
        }
      }
    }
  }
  return merged;
}

function clearDynamicHolidays() {
  dynamicHolidays.clear();
  dynamicEarlyCloses.clear();
}

function getUsMarketSession(nowMs = Date.now()) {
  const { etDate, etWeekday, etMins, tzName, etTime } = getEtParts(nowMs);
  const holidayName = getUsHolidayName(etDate);
  const earlyClose = getUsEarlyCloseInfo(etDate);
  const isEarlyClose = Boolean(earlyClose && !holidayName);
  const nextDate = addIsoDays(etDate, 1);
  const nextIsTradingDay = isUsTradingDay(nextDate);

  const mk = (overrides) => ({
    usDate: etDate,
    tradingDate: etDate,
    etTime,
    etWeekday,
    etMins,
    tzName,
    isTradeable: false,
    isPause: false,
    isEarlyClose,
    holidayName: holidayName || '',
    nextScanHint: '',
    ...overrides,
  });

  // Saturday: fully closed
  if (etWeekday === 6) {
    return mk({
      session: 'WEEKEND',
      label: '週末休市',
      tradingDate: nextUsTradingDate(etDate),
      nextScanHint: isUsTradingDay(addIsoDays(etDate, 2)) ? '星期日 21:00 ET 夜盤重開' : `下次開市 ${nextUsTradingDate(etDate)}`,
    });
  }

  // Sunday: closed until 21:00 ET overnight (only if Monday is a trading day)
  if (etWeekday === 0) {
    if (etMins >= 21 * 60) {
      if (nextIsTradingDay) {
        return mk({
          session: 'OVERNIGHT',
          label: '夜盤',
          tradingDate: nextDate,
          isTradeable: true,
          nextScanHint: '每 5 分鐘巡檢持倉，每 15 分鐘掃描異動',
        });
      }
      return mk({
        session: 'HOLIDAY_EVE',
        label: '假期前休市（無夜盤）',
        tradingDate: nextUsTradingDate(etDate),
        holidayName: getUsHolidayName(nextDate) || 'Holiday Eve',
        nextScanHint: `假期後 ${nextUsTradingDate(etDate)} 重開`,
      });
    }
    return mk({
      session: 'WEEKEND',
      label: '週末休市',
      tradingDate: nextUsTradingDate(etDate),
      nextScanHint: nextIsTradingDay ? '今晚 21:00 ET 夜盤開市' : '明日美股假期休市',
    });
  }

  // Full weekday market holiday
  if (holidayName) {
    if (etMins >= 21 * 60 && etWeekday <= 4) {
      if (nextIsTradingDay) {
        return mk({
          session: 'OVERNIGHT',
          label: '夜盤',
          tradingDate: nextDate,
          isTradeable: true,
          holidayName: '',
          nextScanHint: '每 5 分鐘巡檢持倉，每 15 分鐘掃描異動',
        });
      }
      return mk({
        session: 'HOLIDAY_EVE',
        label: '假期前休市（無夜盤）',
        tradingDate: nextUsTradingDate(etDate),
        holidayName: getUsHolidayName(nextDate) || holidayName,
        nextScanHint: `下次開市 ${nextUsTradingDate(etDate)}`,
      });
    }
    return mk({
      session: 'HOLIDAY',
      label: `美股休市（${holidayName}）`,
      tradingDate: nextUsTradingDate(etDate),
      nextScanHint: nextIsTradingDay && etWeekday <= 4 ? '今晚 21:00 ET 夜盤開市' : `下次開市 ${nextUsTradingDate(etDate)}`,
    });
  }

  // Normal or early-close weekday (Mon-Fri)
  const regEndMin = isEarlyClose ? earlyClose.regEndMin : 16 * 60;
  const afterEndMin = isEarlyClose ? earlyClose.afterEndMin : 20 * 60;

  if (etMins < 4 * 60) {
    return mk({
      session: 'OVERNIGHT',
      label: '夜盤',
      tradingDate: etDate,
      isTradeable: true,
      nextScanHint: '04:00 ET 轉入盤前；每 5 分鐘查持倉，每 15 分鐘深掃',
    });
  }
  if (etMins < 9 * 60 + 30) {
    return mk({
      session: 'PRE',
      label: '盤前',
      tradingDate: etDate,
      isTradeable: true,
      nextScanHint: '09:30 ET 開正盤；每 5 分鐘查持倉，每 15 分鐘深掃',
    });
  }
  if (etMins < regEndMin) {
    return mk({
      session: 'REGULAR',
      label: isEarlyClose ? '正常盤（早收市）' : '正常盤',
      tradingDate: etDate,
      isTradeable: true,
      nextScanHint: isEarlyClose
        ? `今日 ${String(Math.floor(regEndMin / 60)).padStart(2, '0')}:00 ET 早收市；每 5 分鐘掃描`
        : '每 5 分鐘全市場篩選掃描＋風控',
    });
  }
  if (etMins < afterEndMin) {
    return mk({
      session: 'AFTER',
      label: isEarlyClose ? '盤後（早收市）' : '盤後',
      tradingDate: etDate,
      isTradeable: true,
      nextScanHint: isEarlyClose
        ? `今日 ${String(Math.floor(afterEndMin / 60)).padStart(2, '0')}:00 ET 結束盤後`
        : '20:00 ET 暫停維護；每 5 分鐘查持倉，每 15 分鐘深掃',
    });
  }
  if (etMins < 21 * 60) {
    return mk({
      session: 'PAUSE',
      label: '維護暫停（20:00–21:00 ET）',
      tradingDate: etDate,
      isTradeable: false,
      isPause: true,
      nextScanHint: etWeekday <= 4 && nextIsTradingDay ? '21:00 ET 轉入夜盤' : '週末／假期前無夜盤',
    });
  }

  // 21:00-23:59 ET on Mon-Fri
  if (etWeekday <= 4 && nextIsTradingDay) {
    return mk({
      session: 'OVERNIGHT',
      label: '夜盤',
      tradingDate: nextDate, // Overnight belongs to next US trading date (single daily CB across midnight)
      isTradeable: true,
      nextScanHint: '每 5 分鐘查持倉，每 15 分鐘掃描異動',
    });
  }
  if (etWeekday === 5) {
    return mk({
      session: 'WEEKEND',
      label: '週末休市',
      tradingDate: nextUsTradingDate(etDate),
      nextScanHint: '星期日 21:00 ET 夜盤重開',
    });
  }
  return mk({
    session: 'HOLIDAY_EVE',
    label: '假期前休市（無夜盤）',
    tradingDate: nextUsTradingDate(etDate),
    holidayName: getUsHolidayName(nextDate) || 'Holiday Eve',
    nextScanHint: `下次開市 ${nextUsTradingDate(etDate)}`,
  });
}

module.exports = {
  US_HOLIDAYS,
  US_EARLY_CLOSES,
  getEtParts,
  addIsoDays,
  isWeekendIso,
  getUsHolidayName,
  isUsHoliday,
  getUsEarlyCloseInfo,
  isUsEarlyClose,
  isUsTradingDay,
  nextUsTradingDate,
  mergeFinnhubHolidays,
  clearDynamicHolidays,
  getUsMarketSession,
};
