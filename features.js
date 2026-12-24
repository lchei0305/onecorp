"use strict";
/* OneCorp Maturity Suite:
 * 1. Google Maps Platform (Places API New, Routes API, Dynamic Maps JS + Case A Quota Banner)
 * 2. In-App Calendar (行事曆) + Claire/Nathan integration
 * 3. Phone Notification Center (Web Push + Free Cron Wake setup)
 * 4. Lucas Script & Storyboard Studio + Google Flow Copy
 * 5. iOS Shortcuts Background Intake (Marcus Octopus/Bank SMS/Mail + Coach Ryan Apple Health)
 */
(function () {
  const GMP_QUOTA_URL =
    "https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors";
  const GOOGLE_FLOW_URL = "https://labs.google/fx/tools/flow";

  /* ---- Shared Auth & Helper Utilities ---- */
  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (m) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m])
    );
  }

  async function authHeaders(extra) {
    const h = Object.assign({}, extra || {});
    if (typeof window.__onecorpIdToken === "function") {
      try {
        const tok = await window.__onecorpIdToken();
        if (tok) h.Authorization = "Bearer " + tok;
      } catch {
        // Ignore token retrieval error; backend returns clean 401
      }
    }
    return h;
  }

  async function apiJson(url, opts) {
    const o = Object.assign({ method: "GET" }, opts || {});
    const headers = await authHeaders(
      Object.assign(o.body ? { "Content-Type": "application/json" } : {}, o.headers || {})
    );
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), Number(o.timeoutMs) || 45000) : null;
    let res;
    try {
      res = await fetch(url, {
        method: o.method,
        headers,
        body: o.body ? JSON.stringify(o.body) : undefined,
        signal: ctrl ? ctrl.signal : undefined,
      });
    } catch (e) {
      if (timer) clearTimeout(timer);
      if (e?.name === "AbortError") {
        throw new Error("連線逾時，後端處理較耐或網路不穩，請稍後再試。");
      }
      throw e;
    }
    if (timer) clearTimeout(timer);
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 && data.quotaExceeded) {
      reportMapsQuotaExceeded();
    }
    if (!res.ok) {
      const err = new Error(data.error || "請求失敗（" + res.status + "）");
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function copyText(text, btn, doneLabel) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        // Ignore fallback failure
      }
      ta.remove();
    }
    if (btn) {
      const orig = btn.dataset.origLabel || btn.textContent;
      btn.dataset.origLabel = orig;
      btn.textContent = doneLabel || "已複製 ✓";
      setTimeout(() => {
        if (btn.isConnected) btn.textContent = orig;
      }, 1800);
    }
  }

  /* ---- 1. Google Maps Platform Case A Quota Detection & Sticky Banner ---- */
  let quotaBannerShown = false;
  function reportMapsQuotaExceeded() {
    window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
  }

  function showQuotaBanner() {
    if (quotaBannerShown && document.getElementById("gmpQuotaBanner")) return;
    quotaBannerShown = true;
    const existing = document.getElementById("gmpQuotaBanner");
    if (existing) existing.remove();
    const banner = document.createElement("div");
    banner.id = "gmpQuotaBanner";
    banner.className = "gmp-quota-banner";
    banner.setAttribute("role", "alert");
    banner.innerHTML = `
      <div class="gmp-qb-copy">
        <b>Google Maps API 暫時達到配額上限</b>
        <span>目前示範金鑰已觸及限額；請稍後再試，或參考官方指南切換至你自己的 Google Cloud API Key：</span>
        <a href="${GMP_QUOTA_URL}" target="_blank" rel="noopener noreferrer">查看配額解決指南 →</a>
      </div>
      <button type="button" class="gmp-qb-close" aria-label="關閉配額提示">✕</button>
    `;
    banner.querySelector(".gmp-qb-close").onclick = () => banner.remove();
    document.body.prepend(banner);
  }

  window.addEventListener("gmp-quota-exceeded", showQuotaBanner);
  const prevGmAuthFailure = window.gm_authFailure;
  window.gm_authFailure = function () {
    reportMapsQuotaExceeded();
    if (typeof prevGmAuthFailure === "function") prevGmAuthFailure();
  };
  const origConsoleError = console.error.bind(console);
  console.error = function (...args) {
    try {
      const joined = args.map((a) => String(a || "")).join(" ");
      if (/OverQuotaMapError|QuotaExceededError|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT/i.test(joined)) {
        reportMapsQuotaExceeded();
      }
    } catch {
      // Ignore inspector error
    }
    return origConsoleError(...args);
  };

  /* ---- Dynamic Google Maps JS Loader (Deferred, Single-Load) ---- */
  let mapsLoaderPromise = null;
  async function ensureGoogleMapsLoaded() {
    if (window.google?.maps?.importLibrary) return true;
    if (mapsLoaderPromise) return mapsLoaderPromise;

    mapsLoaderPromise = (async () => {
      const cfg = await apiJson("/api/maps/config");
      if (!cfg?.configured || !cfg?.apiKey) {
        throw new Error("未設定 Google Maps API Key，暫時未能顯示互動地圖。");
      }
      if (!window.google?.maps?.importLibrary) {
        // Official Google Maps JS dynamic library import bootstrap
        ((g) => {
          let h, a, k;
          const p = "The Google Maps JavaScript API";
          const c = "google";
          const l = "importLibrary";
          const q = "__ib__";
          const m = document;
          let b = window;
          b = b[c] || (b[c] = {});
          const d = b.maps || (b.maps = {});
          const r = new Set();
          const e = new URLSearchParams();
          const u = () =>
            h ||
            (h = new Promise((f, n) => {
              a = m.createElement("script");
              e.set("libraries", [...r] + "");
              for (k in g) {
                e.set(
                  k.replace(/[A-Z]/g, (t) => "_" + t[0].toLowerCase()),
                  g[k]
                );
              }
              e.set("callback", c + ".maps." + q);
              a.src = `https://maps.${c}apis.com/maps/api/js?` + e;
              d[q] = f;
              a.onerror = () => (h = n(Error(p + " could not load.")));
              a.nonce = m.querySelector("script[nonce]")?.nonce || "";
              m.head.append(a);
            }));
          if (!d[l]) {
            d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n));
          }
        })({
          key: cfg.apiKey,
          v: "weekly",
          language: "zh-HK",
          region: "HK",
        });
      }
      await window.google.maps.importLibrary("maps");
      return true;
    })().catch((err) => {
      mapsLoaderPromise = null;
      throw err;
    });

    return mapsLoaderPromise;
  }

  /* ---- 2. Google Maps: Claire Restaurant Search (Places API New) ---- */
  const placesState = {
    query: "",
    district: "",
    openNow: false,
    priceLevel: "",
    loading: false,
    error: "",
    results: [],
    fetchedAt: "",
    showMap: false,
    lastFailedKey: "",
  };

  function priceLabel(pl) {
    return (
      {
        PRICE_LEVEL_INEXPENSIVE: "$ 經濟",
        PRICE_LEVEL_MODERATE: "$$ 中價",
        PRICE_LEVEL_EXPENSIVE: "$$$ 偏貴",
        PRICE_LEVEL_VERY_EXPENSIVE: "$$$$ 高檔",
      }[pl] || ""
    );
  }

  function clairePlacesHtml() {
    const districts = ["尖沙咀", "中環", "銅鑼灣", "西營盤", "灣仔", "觀塘", "旺角"];
    const resultsHtml = placesState.results.length
      ? placesState.results
          .map(
            (p, idx) => `
          <div class="card gmp-place-card">
            <div class="gmp-place-head">
              <div>
                <b>${idx + 1}. ${esc(p.name)}</b>
                <div class="gmp-place-badges">
                  ${p.rating !== null ? `<span class="gmp-badge rating">★ ${p.rating.toFixed(1)} (${p.ratingCount})</span>` : ""}
                  ${priceLabel(p.priceLevel) ? `<span class="gmp-badge">${esc(priceLabel(p.priceLevel))}</span>` : ""}
                  ${p.openNow === true ? `<span class="gmp-badge open">營業中</span>` : p.openNow === false ? `<span class="gmp-badge closed">已休息</span>` : ""}
                </div>
              </div>
            </div>
            <small class="gmp-addr">${esc(p.address || "香港")}</small>
            <div class="row gmp-place-actions">
              <button type="button" class="primary" data-place-route="${idx}">Nathan 查路線</button>
              <button type="button" data-place-cal="${idx}">加落行事曆</button>
              ${p.mapsUri ? `<a class="btn" href="${esc(p.mapsUri)}" target="_blank" rel="noopener noreferrer">地圖 →</a>` : ""}
            </div>
          </div>`
          )
          .join("")
      : "";

    return `
      <div class="card gmp-box">
        <div class="gmp-sec-head">
          <h3>Google Maps 即時餐廳搜尋</h3>
          <span class="be-role-tag claire">Claire・實時核實</span>
        </div>
        <p class="hint">直連 Google Places API（真實地址、評分同營業狀態），唔會虛構餐廳${window.__onecorpGetMemory?.()?.avoid ? `；忌口提醒：${esc(window.__onecorpGetMemory().avoid)}` : ""}。</p>
        <input id="gmpPlaceQ" placeholder="想食咩？例：意大利菜、壽喜燒、拉麵、咖啡店" value="${esc(placesState.query)}">
        <div class="chip-row">
          ${districts
            .map(
              (d) =>
                `<button type="button" class="chip ${placesState.district === d ? "on" : ""}" data-gmp-dist="${d}">${d}</button>`
            )
            .join("")}
        </div>
        <div class="row" style="align-items:center;margin-bottom:8px">
          <label class="gmp-toggle-lbl"><input type="checkbox" id="gmpOpenNow" ${placesState.openNow ? "checked" : ""}> 只睇營業中</label>
          <select id="gmpPriceSel" aria-label="價位篩選">
            <option value="">全部價位</option>
            <option value="PRICE_LEVEL_INEXPENSIVE" ${placesState.priceLevel === "PRICE_LEVEL_INEXPENSIVE" ? "selected" : ""}>經濟 ($)</option>
            <option value="PRICE_LEVEL_MODERATE" ${placesState.priceLevel === "PRICE_LEVEL_MODERATE" ? "selected" : ""}>中價 ($$)</option>
            <option value="PRICE_LEVEL_EXPENSIVE" ${placesState.priceLevel === "PRICE_LEVEL_EXPENSIVE" ? "selected" : ""}>偏貴 ($$$)</option>
          </select>
        </div>
        <div class="row">
          <button type="button" class="primary" id="gmpPlaceSearchBtn" ${placesState.loading ? "disabled" : ""}>${placesState.loading ? "搜尋緊真實餐廳…" : "即時搜尋餐廳"}</button>
          ${placesState.results.length ? `<button type="button" id="gmpPlaceMapToggle">${placesState.showMap ? "收起地圖" : "顯示地圖"}</button>` : ""}
        </div>
        ${placesState.error ? `<p class="bad" style="margin-top:8px">${esc(placesState.error)}</p>` : ""}
        ${placesState.fetchedAt ? `<p class="hint" style="margin-top:6px">來源：Google Maps Places API｜更新：${esc(placesState.fetchedAt)}</p>` : ""}
        ${placesState.showMap && placesState.results.length ? `<div id="clairePlacesMap" class="gmp-map-canvas"></div>` : ""}
        <div id="clairePlacesList">${resultsHtml}</div>
      </div>
    `;
  }

  async function renderPlacesMap(container, places) {
    if (!container || !places.length) return;
    try {
      await ensureGoogleMapsLoaded();
      const { Map } = await window.google.maps.importLibrary("maps");
      const { AdvancedMarkerElement } = await window.google.maps.importLibrary("marker");
      const valid = places.filter((p) => p.location);
      const center = valid[0]?.location || { lat: 22.2855, lng: 114.1577 };
      const map = new Map(container, {
        center,
        zoom: 14,
        mapId: "DEMO_MAP_ID",
        gestureHandling: "cooperative",
        mapTypeControl: false,
        streetViewControl: false,
        internalUsageAttributionIds: ["gmp_mcp_codeassist_v1_aistudio"],
      });
      const bounds = new window.google.maps.LatLngBounds();
      valid.forEach((p, idx) => {
        const pin = document.createElement("div");
        pin.className = "gmp-pin-badge";
        pin.textContent = String(idx + 1);
        new AdvancedMarkerElement({
          map,
          position: p.location,
          title: p.name,
          content: pin,
        });
        bounds.extend(p.location);
      });
      if (valid.length > 1) map.fitBounds(bounds, 40);
    } catch (err) {
      container.innerHTML = `<p class="hint" style="padding:14px">${esc(err.message)}</p>`;
    }
  }

  function bindClairePlaces(refresh) {
    const qEl = document.getElementById("gmpPlaceQ");
    const openEl = document.getElementById("gmpOpenNow");
    const priceEl = document.getElementById("gmpPriceSel");
    const btn = document.getElementById("gmpPlaceSearchBtn");
    const mapBtn = document.getElementById("gmpPlaceMapToggle");

    if (qEl) qEl.oninput = () => (placesState.query = qEl.value);
    if (openEl) openEl.onchange = () => (placesState.openNow = openEl.checked);
    if (priceEl) priceEl.onchange = () => (placesState.priceLevel = priceEl.value);

    document.querySelectorAll("[data-gmp-dist]").forEach((b) => {
      b.onclick = () => {
        const d = b.dataset.gmpDist;
        placesState.district = placesState.district === d ? "" : d;
        refresh();
      };
    });

    if (btn) {
      btn.onclick = async () => {
        const query = (qEl?.value || placesState.query || "").trim();
        const reqKey = JSON.stringify({
          query,
          district: placesState.district,
          openNow: placesState.openNow,
          priceLevel: placesState.priceLevel,
        });
        if (!query && !placesState.district) {
          placesState.error = "請輸入想食嘅菜式、餐廳名，或者揀一個香港地區。";
          refresh();
          return;
        }
        if (placesState.loading) return;
        placesState.loading = true;
        placesState.error = "";
        window.__onecorpToast?.("✓ 已發出給 Claire 搜尋餐廳");
        refresh();
        try {
          const data = await apiJson("/api/maps/places", {
            method: "POST",
            body: {
              query,
              district: placesState.district,
              openNow: placesState.openNow,
              priceLevel: placesState.priceLevel,
              restaurantOnly: true,
            },
          });
          placesState.results = Array.isArray(data.places) ? data.places : [];
          placesState.fetchedAt = data.fetchedAt || "";
          placesState.lastFailedKey = "";
          if (!placesState.results.length) {
            placesState.error = "暫時搵唔到符合條件嘅餐廳，試下放寬價位或地區再搵。";
          }
        } catch (err) {
          placesState.lastFailedKey = reqKey;
          placesState.error = err.message || "搜尋餐廳失敗";
        } finally {
          placesState.loading = false;
          refresh();
        }
      };
    }

    if (mapBtn) {
      mapBtn.onclick = () => {
        placesState.showMap = !placesState.showMap;
        refresh();
      };
    }

    document.querySelectorAll("[data-place-route]").forEach((b) => {
      b.onclick = () => {
        const p = placesState.results[Number(b.dataset.placeRoute)];
        if (!p) return;
        routeState.destination = p.name + (p.address ? " " + p.address : "");
        routeState.destLatLng = p.location || null;
        if (typeof window.__onecorpOpenToolTab === "function") {
          window.__onecorpOpenToolTab("trip");
        }
      };
    });

    document.querySelectorAll("[data-place-cal]").forEach((b) => {
      b.onclick = () => {
        const p = placesState.results[Number(b.dataset.placeCal)];
        if (!p) return;
        openCalendarEventSheet({
          title: "食飯：" + p.name,
          location: p.address || p.name,
          date: hkTodayIso(),
          time: "19:30",
          remindBefore: 30,
          notes: p.rating ? `Google 評分 ${p.rating.toFixed(1)}｜未訂位` : "未訂位",
        });
      };
    });

    const mapEl = document.getElementById("clairePlacesMap");
    if (mapEl && placesState.showMap && placesState.results.length) {
      renderPlacesMap(mapEl, placesState.results);
    }
  }

  /* ---- 3. Google Maps: Nathan Real-Time Routes (Routes API v2 + Interactive Map) ---- */
  const routeState = {
    origin: "",
    originLatLng: null,
    destination: "",
    destLatLng: null,
    mode: "TRANSIT",
    loading: false,
    error: "",
    result: null,
    gpsStatus: "",
  };

  function loadBusDefaults() {
    try {
      const saved = JSON.parse(localStorage.getItem("onecorp:busDefaults") || "null");
      if (saved && typeof saved === "object") return saved;
    } catch {
      // Ignore storage errors
    }
    return null;
  }

  function saveBusDefaults(d) {
    try {
      localStorage.setItem(
        "onecorp:busDefaults",
        JSON.stringify({
          offWorkTime: d.offWorkTime || "17:30",
          windowMode: d.windowMode || "after",
          windowBeforeMin: Number(d.windowBeforeMin) || 30,
          walkMinutes: Number(d.walkMinutes) ?? 6,
          notifyGapMin: Number(d.notifyGapMin) || 10,
          days: Array.isArray(d.days) && d.days.length ? d.days : [1, 2, 3, 4, 5],
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  const initBusDef = loadBusDefaults();
  const busUi = {
    formOpen: false,
    scheduleExpanded: false,
    editingId: "",
    editDraft: null,
    routeInput: "",
    companyFilter: "ALL",
    searchingRoute: false,
    directions: [],
    selectedDir: null,
    loadingStops: false,
    stops: [],
    stopFilter: "",
    selectedStopId: "",
    quickEta: null,
    loadingQuickEta: false,
    label: "常搭巴士",
    tripType: initBusDef?.tripType || "morning", // "morning" | "evening" | "custom"
    offWorkTime: initBusDef?.offWorkTime || "07:15",
    windowMode: initBusDef?.windowMode || "after", // "after" | "before" | "around"
    windowBeforeMin: initBusDef?.windowBeforeMin || 30,
    walkMinutes: initBusDef?.walkMinutes ?? 6,
    notifyGapMin: initBusDef?.notifyGapMin || 10,
    days: Array.isArray(initBusDef?.days) && initBusDef.days.length ? initBusDef.days : [1, 2, 3, 4, 5],
    defaultsSeededFromCloud: false,
    error: "",
    status: "",
    liveEtaById: {},
    loadingEtaId: "",
    pushingId: "",
    quickPushing: false,
    pendingAutoSearch: false,
    nearbyLoading: false,
    nearbyData: null,
    nearbyError: "",
    nearbyFilter: "",
    nearbyExpanded: false,
  };

  function getCommuteAlerts() {
    return typeof window.__onecorpGetCommuteAlerts === "function" ? window.__onecorpGetCommuteAlerts() : [];
  }

  function saveCommuteAlerts(nextList) {
    if (typeof window.__onecorpSetCommuteAlerts === "function") {
      window.__onecorpSetCommuteAlerts(nextList);
    }
    syncRemindersToServer().catch(() => {});
  }

  function formatBusDays(days) {
    const arr = Array.isArray(days) ? [...new Set(days.map(Number))].sort() : [1, 2, 3, 4, 5];
    const key = arr.join(",");
    if (key === "1,2,3,4,5") return "逢星期一至五";
    if (key === "0,1,2,3,4,5,6") return "每日";
    if (key === "0,6") return "逢星期六、日";
    const names = ["日", "一", "二", "三", "四", "五", "六"];
    return "逢星期" + arr.map((d) => names[d] || "").join("、");
  }

  function shiftHHMM(hhmm, deltaMins) {
    const m = String(hhmm || "17:30").match(/^(\d{2}):(\d{2})$/);
    if (!m) return "17:30";
    const total = (parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + deltaMins + 1440 * 4) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }

  function inferBusTripType(a) {
    if (a && (a.tripType === "morning" || a.tripType === "evening" || a.tripType === "custom")) {
      return a.tripType;
    }
    const lbl = String(a?.label || "");
    if (/上班|返工|出門|朝早|晨早|返學/.test(lbl)) return "morning";
    if (/放工|收工|下班|返屋企|歸家/.test(lbl)) return "evening";
    const m = String(a?.offWorkTime || "").match(/^(\d{2}):(\d{2})$/);
    if (m) {
      const hh = parseInt(m[1], 10);
      if (hh < 12) return "morning";
      if (hh >= 16) return "evening";
    }
    return "custom";
  }

  function describeBusWindow(offWorkTime, windowMode, windowMin, tripType) {
    const base = /^\d{2}:\d{2}$/.test(String(offWorkTime || "")) ? offWorkTime : "17:30";
    const span = Math.max(10, Math.min(120, Number(windowMin) || 30));
    const mode = windowMode === "after" || windowMode === "around" ? windowMode : "before";
    const tt = tripType === "morning" || tripType === "evening" || tripType === "custom"
      ? tripType
      : inferBusTripType({ offWorkTime: base });
    const labels =
      tt === "morning"
        ? { after: "上班出門時段", before: "上班出門前查", around: "上班出門前後查" }
        : tt === "evening"
          ? { after: "放工後開始查", before: "放工前開始查", around: "放工前後都查" }
          : { after: "定時起查", before: "提早開始查", around: "前後時段查" };
    if (mode === "after") {
      return {
        label: labels.after,
        start: base,
        end: shiftHHMM(base, span),
      };
    }
    if (mode === "around") {
      return {
        label: labels.around,
        start: shiftHHMM(base, -Math.round(span / 2)),
        end: shiftHHMM(base, span),
      };
    }
    return {
      label: labels.before,
      start: shiftHHMM(base, -span),
      end: shiftHHMM(base, 10),
    };
  }

  function renderBusEtaStrip(etaData, walkMinutes) {
    if (!etaData) return "";
    if (etaData.error) {
      return `<div class="bus-eta-strip"><small class="bad">${esc(etaData.error)}</small></div>`;
    }
    const list30 = Array.isArray(etaData.within30) ? etaData.within30 : [];
    const allList = Array.isArray(etaData.arrivals) ? etaData.arrivals : [];
    const displayList = list30.length ? list30 : allList.slice(0, 3);
    const walkMin = Number(walkMinutes) || 0;
    const pills = displayList.length
      ? displayList
          .map((x) => {
            const catchable = x.mins >= walkMin;
            return `<span class="bus-eta-pill ${catchable ? "ok" : "tight"}">${x.mins <= 0 ? "即將到站" : `${x.mins} 分鐘`} <small>${esc(x.hkTime)}</small></span>`;
          })
          .join("")
      : `<span class="hint">${esc(etaData.remark || "暫時未有實時到站班次")}</span>`;

    const best = displayList.find((x) => x.mins >= walkMin);
    let advice = "";
    if (walkMin > 0) {
      if (best) {
        const leaveIn = best.mins - walkMin;
        advice =
          leaveIn <= 2
            ? `行過去 ${walkMin} 分鐘，建議而家出發剛剛好！`
            : `行過去 ${walkMin} 分鐘，約 ${leaveIn} 分鐘後出發趕 ${best.hkTime} 班車`;
      } else if (displayList.length) {
        advice = `最近班次少於 ${walkMin} 分鐘，可能趕唔切。`;
      }
    }
    return `
      <div class="bus-eta-strip">
        <div class="bus-eta-pills">${pills}</div>
        ${advice ? `<small class="bus-advice">${esc(advice)}</small>` : ""}
        <small class="hint">官方實時更新：${esc(etaData.checkedAt || "")}</small>
      </div>`;
  }

  function nathanCommuteBusHtml() {
    const alerts = getCommuteAlerts();
    if (!busUi.defaultsSeededFromCloud && alerts.length) {
      const latest = alerts[0];
      busUi.defaultsSeededFromCloud = true;
      if (!initBusDef) {
        busUi.offWorkTime = latest.offWorkTime || "17:30";
        busUi.windowMode = latest.windowMode || "after";
        busUi.windowBeforeMin = latest.windowBeforeMin || 30;
        busUi.walkMinutes = latest.walkMinutes ?? 6;
        busUi.notifyGapMin = latest.notifyGapMin || 10;
        if (Array.isArray(latest.days) && latest.days.length) busUi.days = [...latest.days];
      }
    }

    const dayLabels = [
      [1, "一"],
      [2, "二"],
      [3, "三"],
      [4, "四"],
      [5, "五"],
      [6, "六"],
      [0, "日"],
    ];

    const filteredStops = busUi.stops.filter((s) => {
      const q = busUi.stopFilter.trim().toLowerCase();
      if (!q) return true;
      return (s.nameTc || "").toLowerCase().includes(q) || (s.nameEn || "").toLowerCase().includes(q);
    });

    const savedHtml = alerts.length
      ? alerts
          .map((a) => {
            const etaData = busUi.liveEtaById[a.id];
            const tripType = inferBusTripType(a);
            const winInfo = describeBusWindow(a.offWorkTime, a.windowMode || "before", a.windowBeforeMin || 30, tripType);
            const coLabel = a.company === "CTB" ? "城巴" : "九巴";
            const etaStripHtml = renderBusEtaStrip(etaData, a.walkMinutes ?? 6);
            const isEditing = busUi.editingId === a.id && busUi.editDraft;
            const ed = isEditing ? busUi.editDraft : null;
            const edPreview = ed ? describeBusWindow(ed.offWorkTime, ed.windowMode, ed.windowBeforeMin, ed.tripType) : null;

            const editBoxHtml = isEditing
              ? `
                <div class="bus-wizard" style="margin-top:10px">
                  <div class="bus-form-grid">
                    <label><small>提醒名稱</small><input id="busEditLabel" value="${esc(ed.label)}"></label>
                    <label><small>基準時間</small><input id="busEditTime" type="time" value="${esc(ed.offWorkTime)}"></label>
                  </div>
                  <div class="bus-form-grid">
                    <label><small>通勤用途</small>
                      <select id="busEditTripType">
                        <option value="morning" ${ed.tripType === "morning" ? "selected" : ""}>上班出門</option>
                        <option value="evening" ${ed.tripType === "evening" ? "selected" : ""}>放工返屋企</option>
                        <option value="custom" ${ed.tripType === "custom" ? "selected" : ""}>自訂出門</option>
                      </select>
                    </label>
                    <label><small>查車時段方向</small>
                      <select id="busEditMode">
                        <option value="after" ${ed.windowMode === "after" ? "selected" : ""}>由基準時間起查</option>
                        <option value="before" ${ed.windowMode === "before" ? "selected" : ""}>基準時間前開始查</option>
                        <option value="around" ${ed.windowMode === "around" ? "selected" : ""}>基準時間前後都查</option>
                      </select>
                    </label>
                  </div>
                  <div class="bus-form-grid">
                    <label><small>查車持續（分鐘）</small><input id="busEditWin" type="number" min="10" max="90" value="${esc(ed.windowBeforeMin)}"></label>
                    <label><small>步行去車站（分鐘）</small><input id="busEditWalk" type="number" min="0" max="45" value="${esc(ed.walkMinutes)}"></label>
                  </div>
                  <label><small>推送頻率</small>
                    <select id="busEditGap">
                      <option value="5" ${Number(ed.notifyGapMin) === 5 ? "selected" : ""}>每 5 分鐘更新一次</option>
                      <option value="10" ${Number(ed.notifyGapMin) === 10 ? "selected" : ""}>每 10 分鐘更新一次</option>
                      <option value="15" ${Number(ed.notifyGapMin) === 15 ? "selected" : ""}>每 15 分鐘更新一次</option>
                      <option value="30" ${Number(ed.notifyGapMin) === 30 ? "selected" : ""}>該日只推 1 次</option>
                    </select>
                  </label>
                  <div class="bus-window-preview" id="busEditPreview">自動推播時段：${edPreview.start} – ${edPreview.end}（${esc(edPreview.label)}｜每 ${Number(ed.notifyGapMin) || 10} 分鐘更新）</div>
                  <div class="bus-days-block">
                    <small>適用日子：</small>
                    <div class="bus-week-grid">
                      ${dayLabels
                        .map(
                          ([dNum, dLbl]) =>
                            `<button type="button" class="bus-day-btn ${ed.days.includes(dNum) ? "on" : ""}" data-bus-edit-day="${dNum}">${dLbl}</button>`
                        )
                        .join("")}
                    </div>
                  </div>
                  <div class="row" style="margin-top:8px">
                    <button type="button" class="primary" id="busEditSaveBtn">儲存修改</button>
                    <button type="button" id="busEditCancelBtn">取消</button>
                  </div>
                </div>`
              : "";

            return `
              <div class="bus-alert-card ${a.enabled === false ? "off" : ""}">
                <div class="bus-alert-head">
                  <div class="bus-alert-title">
                    <span class="bus-co-badge ${a.company === "CTB" ? "ctb" : "kmb"}">${coLabel} ${esc(a.route)}</span>
                    <b>${esc(a.label || "收工巴士")}</b>
                  </div>
                  <label class="bus-switch">
                    <input type="checkbox" data-bus-toggle="${esc(a.id)}" ${a.enabled !== false ? "checked" : ""}>
                    <span>${a.enabled !== false ? "自動推播中" : "只作即查"}</span>
                  </label>
                </div>
                <div class="bus-alert-meta">
                  <div>往 <b>${esc(a.destName || "目的地")}</b>｜上車站：<b>${esc(a.stopName)}</b></div>
                  <small>${esc(a.onlyDate ? `${a.onlyDate}（單日）` : formatBusDays(a.days))}・${esc(winInfo.label)}（${winInfo.start}–${winInfo.end}｜步行 ${a.walkMinutes ?? 6} 分鐘｜每 ${a.notifyGapMin || 10} 分鐘推）</small>
                </div>
                ${etaStripHtml}
                <div class="bus-card-actions" style="margin-top:8px">
                  <button type="button" class="primary" data-bus-eta="${esc(a.id)}" ${busUi.loadingEtaId === a.id ? "disabled" : ""}>${busUi.loadingEtaId === a.id ? "查詢緊…" : "即查下一班"}</button>
                  <button type="button" data-bus-edit="${esc(a.id)}">${isEditing ? "收起修改" : "改時間"}</button>
                  <button type="button" data-bus-push="${esc(a.id)}" ${busUi.pushingId === a.id ? "disabled" : ""}>${busUi.pushingId === a.id ? "推送緊…" : "試推"}</button>
                  <button type="button" data-bus-del="${esc(a.id)}">刪除</button>
                </div>
                ${editBoxHtml}
              </div>`;
          })
          .join("")
      : `<p class="hint">未記住常用巴士。撳下面「即查巴士班次／新增常搭提醒」，揀完站就會即刻顯示下一班車；順手撳「設為常搭路線」，返工或放工就會自動報車，唔洗再 search！</p>`;

    const winPreview = describeBusWindow(busUi.offWorkTime, busUi.windowMode, busUi.windowBeforeMin, busUi.tripType);
    const selectedStopObj = busUi.stops.find((s) => s.stopId === busUi.selectedStopId) || null;

    const formHtml = busUi.formOpen
      ? `
        <div class="bus-wizard">
          <div class="bus-step-lbl">步驟 1：輸入巴士路線（一次性即查，唔會自動記線）</div>
          <div class="bus-search-grid">
            <label><small>巴士路線號碼</small><input id="busRouteIn" placeholder="例：961、268X、101" value="${esc(busUi.routeInput)}"></label>
            <label><small>巴士公司</small>
              <select id="busCoSel" aria-label="巴士公司">
                <option value="ALL" ${busUi.companyFilter === "ALL" ? "selected" : ""}>自動偵測</option>
                <option value="KMB" ${busUi.companyFilter === "KMB" ? "selected" : ""}>九巴／龍運</option>
                <option value="CTB" ${busUi.companyFilter === "CTB" ? "selected" : ""}>城巴</option>
              </select>
            </label>
          </div>
          <button type="button" class="primary" id="busSearchBtn" style="width:100%;margin-top:8px" ${busUi.searchingRoute ? "disabled" : ""}>${busUi.searchingRoute ? "搵緊路線方向…" : "搜尋行車方向"}</button>

          ${
            busUi.directions.length
              ? `
            <div class="bus-step-lbl">步驟 2：揀行車方向</div>
            <div class="bus-dir-list">
              ${busUi.directions
                .map((d, idx) => {
                  const sel =
                    busUi.selectedDir &&
                    busUi.selectedDir.company === d.company &&
                    busUi.selectedDir.direction === d.direction &&
                    busUi.selectedDir.route === d.route;
                  return `
                    <button type="button" class="bus-dir-btn ${sel ? "on" : ""}" data-bus-dir="${idx}">
                      <span class="bus-co-badge ${d.company === "CTB" ? "ctb" : "kmb"}">${esc(d.companyLabel)} ${esc(d.route)}</span>
                      <span>${esc(d.origName)} → <b>${esc(d.destName)}</b></span>
                    </button>`;
                })
                .join("")}
            </div>`
              : ""
          }

          ${busUi.loadingStops ? `<p class="hint">讀取緊沿線巴士站…</p>` : ""}

          ${
            busUi.selectedDir && busUi.stops.length
              ? `
            <div class="bus-step-lbl">步驟 3：揀上車巴士站（一揀即睇實時下一班）</div>
            <input id="busStopFilter" placeholder="輸入站名關鍵字快搵（例：利源東街、中環、觀塘）" value="${esc(busUi.stopFilter)}">
            <select id="busStopSel" aria-label="選擇上車巴士站" style="width:100%;margin-bottom:8px">
              <option value="">— 請揀上車巴士站 —</option>
              ${filteredStops
                .map(
                  (s) =>
                    `<option value="${esc(s.stopId)}" ${busUi.selectedStopId === s.stopId ? "selected" : ""}>${s.seq}. ${esc(s.nameTc)}</option>`
                )
                .join("")}
            </select>

            ${
              selectedStopObj
                ? `
              ${busUi.loadingQuickEta ? `<p class="hint">查詢緊「${esc(selectedStopObj.nameTc)}」實時到站…</p>` : renderBusEtaStrip(busUi.quickEta, busUi.scheduleExpanded ? busUi.walkMinutes : 0)}
              <p class="hint" style="margin:6px 0 4px">今次即查睇完直接收起就得，唔會自動記住路線；想鎖屏睇車亦可只推今次。</p>
              <div class="row" style="margin:6px 0">
                <button type="button" id="busQuickRefreshBtn" ${busUi.loadingQuickEta ? "disabled" : ""}>${busUi.loadingQuickEta ? "查詢緊…" : "刷新實時班次"}</button>
                <button type="button" class="primary" id="busQuickPushBtn" ${busUi.quickPushing ? "disabled" : ""}>${busUi.quickPushing ? "推送緊…" : "今次推播（唔記線）"}</button>
              </div>
              <button type="button" id="busExpandScheduleBtn" style="width:100%;margin:4px 0 6px">${busUi.scheduleExpanded ? "收起常搭推播設定" : "＋ 設為常搭路線並每日推播"}</button>`
                : ""
            }

            ${
              selectedStopObj && busUi.scheduleExpanded
                ? `
            <div class="bus-step-lbl">步驟 4：記住出門時間並自動推播</div>
            <div class="bus-form-grid">
              <label><small>提醒名稱</small><input id="busLabelIn" value="${esc(busUi.label)}" placeholder="例：返工出門／收工返屋企"></label>
              <label><small>基準時間</small><input id="busOffTimeIn" type="time" value="${esc(busUi.offWorkTime)}"></label>
            </div>
            <div class="bus-form-grid">
              <label><small>通勤用途</small>
                <select id="busTripTypeSel">
                  <option value="morning" ${busUi.tripType === "morning" ? "selected" : ""}>上班出門</option>
                  <option value="evening" ${busUi.tripType === "evening" ? "selected" : ""}>放工返屋企</option>
                  <option value="custom" ${busUi.tripType === "custom" ? "selected" : ""}>自訂出門</option>
                </select>
              </label>
              <label><small>查車時段方向</small>
                <select id="busWinModeSel">
                  <option value="after" ${busUi.windowMode === "after" ? "selected" : ""}>由基準時間起查</option>
                  <option value="before" ${busUi.windowMode === "before" ? "selected" : ""}>基準時間前開始查</option>
                  <option value="around" ${busUi.windowMode === "around" ? "selected" : ""}>基準時間前後都查</option>
                </select>
              </label>
            </div>
            <div class="bus-form-grid">
              <label><small>查車持續（分鐘）</small><input id="busWinIn" type="number" min="10" max="90" value="${esc(busUi.windowBeforeMin)}"></label>
              <label><small>步行去車站（分鐘）</small><input id="busWalkIn" type="number" min="0" max="45" value="${esc(busUi.walkMinutes)}"></label>
            </div>
            <label><small>視窗內推送頻率</small>
              <select id="busGapSel">
                <option value="5" ${Number(busUi.notifyGapMin) === 5 ? "selected" : ""}>每 5 分鐘更新一次</option>
                <option value="10" ${Number(busUi.notifyGapMin) === 10 ? "selected" : ""}>每 10 分鐘更新一次（建議）</option>
                <option value="15" ${Number(busUi.notifyGapMin) === 15 ? "selected" : ""}>每 15 分鐘更新一次</option>
                <option value="30" ${Number(busUi.notifyGapMin) === 30 ? "selected" : ""}>該日只推 1 次</option>
              </select>
            </label>
            <div class="bus-window-preview" id="busWinPreview">自動推播時段：${winPreview.start} – ${winPreview.end}（${esc(winPreview.label)}｜每 ${Number(busUi.notifyGapMin) || 10} 分鐘更新）</div>
            <div class="bus-days-block">
              <small>適用日子：</small>
              <div class="bus-preset-grid">
                <button type="button" class="chip ${busUi.days.join(",") === "1,2,3,4,5" ? "on" : ""}" id="busPresetWeekday">星期一至五</button>
                <button type="button" class="chip ${busUi.days.length === 7 ? "on" : ""}" id="busPresetDaily">每日</button>
              </div>
              <div class="bus-week-grid">
                ${dayLabels
                  .map(
                    ([dNum, dLbl]) =>
                      `<button type="button" class="bus-day-btn ${busUi.days.includes(dNum) ? "on" : ""}" data-bus-day="${dNum}">${dLbl}</button>`
                  )
                  .join("")}
              </div>
            </div>
            <div class="row" style="margin-top:10px">
              <button type="button" class="primary" id="busSaveBtn">儲存並記住此路線</button>
              <button type="button" id="busCancelBtn">取消</button>
            </div>`
                : `<button type="button" id="busCancelBtn" style="width:100%;margin-top:6px">收起查車面板</button>`
            }`
              : ""
          }
        </div>`
      : "";

    const nearbyFilterQ = String(busUi.nearbyFilter || "").trim().toLowerCase();
    const nearbyData = busUi.nearbyData && typeof busUi.nearbyData === "object" ? busUi.nearbyData : null;
    const rawNearbyStops = Array.isArray(nearbyData?.stops) ? nearbyData.stops : [];
    const filteredNearbyStops = nearbyFilterQ
      ? rawNearbyStops
          .map((s) => ({
            ...s,
            routes: (Array.isArray(s.routes) ? s.routes : []).filter(
              (r) =>
                String(r.route || "").toLowerCase().includes(nearbyFilterQ) ||
                String(r.destTc || "").toLowerCase().includes(nearbyFilterQ) ||
                String(r.destEn || "").toLowerCase().includes(nearbyFilterQ)
            ),
          }))
          .filter((s) => s.routes.length > 0)
      : rawNearbyStops;

    const nearbyBoxHtml = busUi.nearbyExpanded
      ? `
        <div class="bus-nearby-box" id="busNearbyBox">
          <div class="bus-nearby-head">
            <b>附近巴士即到${nearbyData?.checkedAt ? `（${esc(nearbyData.checkedAt)}）` : ""}</b>
            <div class="bus-nearby-actions">
              <button type="button" id="busNearbyRefreshBtn" ${busUi.nearbyLoading ? "disabled" : ""}>${busUi.nearbyLoading ? "定位中…" : "重新定位"}</button>
              <button type="button" id="busNearbyCloseBtn">收起</button>
            </div>
          </div>
          ${busUi.nearbyLoading && !nearbyData ? `<p class="hint" style="margin:4px 0">正在讀取手機定位及查詢附近九巴／龍運實時到站…</p>` : ""}
          ${busUi.nearbyError ? `<p class="bad" style="margin:4px 0">${esc(busUi.nearbyError)}</p>` : ""}
          ${
            rawNearbyStops.length
              ? `<input id="busNearbyFilter" placeholder="篩選路線號或目的地（例：961、灣仔、屯門）" value="${esc(busUi.nearbyFilter)}" style="margin:4px 0 6px">`
              : ""
          }
          ${
            filteredNearbyStops.length
              ? filteredNearbyStops
                  .map(
                    (s) => `
                  <div class="bus-nearby-stop">
                    <div class="bus-nearby-stop-title">
                      <b>${esc(s.nameTc)}</b>
                      <small>${s.distMeters} 米 · 行約 ${s.walkMinutes} 分鐘</small>
                    </div>
                    ${
                      (Array.isArray(s.routes) ? s.routes : []).length
                        ? s.routes
                            .slice(0, 8)
                            .map((r) => {
                              const pills = (Array.isArray(r.arrivals) ? r.arrivals : [])
                                .slice(0, 3)
                                .map((a) => {
                                  const catchable = a.mins >= s.walkMinutes;
                                  return `<span class="bus-eta-pill ${catchable ? "ok" : "tight"}">${a.mins <= 0 ? "即將到站" : `${a.mins} 分`}</span>`;
                                })
                                .join("");
                              return `
                                <div class="bus-nearby-route">
                                  <div class="bus-nearby-rinfo">
                                    <span class="bus-co-badge kmb">${esc(r.companyLabel || "九巴")} ${esc(r.route)}</span>
                                    <span class="bus-nearby-dest">往 ${esc(r.destTc)}</span>
                                  </div>
                                  <div class="bus-nearby-times">${pills}</div>
                                </div>`;
                            })
                            .join("")
                        : `<small class="hint">${esc(s.fetchFailed ? "呢個站暫時連唔到官方 API" : "未來 60 分鐘暫無實時班次")}</small>`
                    }
                  </div>`
                  )
                  .join("")
              : nearbyData && !busUi.nearbyLoading
                ? `<p class="hint" style="margin:4px 0">${esc(nearbyFilterQ ? `附近車站搵唔到符合「${busUi.nearbyFilter}」嘅即到路線。` : nearbyData.emptyNote || "附近巴士站暫未有實時班次。")}</p>`
                : ""
          }
          ${nearbyData?.expandedRadius ? `<p class="hint" style="margin:6px 0 0">方圓 450 米內無車站，已自動擴大至 ${nearbyData.radiusMeters} 米。</p>` : ""}
          ${nearbyData?.coverageNote ? `<p class="hint" style="margin:6px 0 0">${esc(nearbyData.coverageNote)}</p>` : ""}
        </div>`
      : "";

    return `
      <div class="card bus-card">
        <div class="gmp-sec-head">
          <h3>Nathan 香港巴士實時 ETA</h3>
          <span class="be-role-tag claire">免費官方實時</span>
        </div>
        <p class="hint">出街一撳定位睇附近巴士即到，或直接搜指定路線（唔會自動記線）；常搭路線先儲存並設自動推播。</p>
        ${savedHtml}
        <div class="btn-grid-2" style="margin-top:10px">
          <button type="button" class="primary" id="busNearbyBtn" ${busUi.nearbyLoading ? "disabled" : ""}>${busUi.nearbyLoading ? "定位查詢緊…" : "附近巴士即到"}</button>
          <button type="button" id="busToggleWizardBtn">${busUi.formOpen ? "收起查車面板" : "搜路線／設提醒"}</button>
        </div>
        ${!pushUi.subscribed ? `<button type="button" id="busGoPushBtn" style="width:100%;margin-top:8px">去開手機通知中心提醒</button>` : ""}
        ${busUi.error ? `<p class="bad" style="margin-top:8px">${esc(busUi.error)}</p>` : ""}
        ${busUi.status ? `<p class="ok" style="margin-top:8px">${esc(busUi.status)}</p>` : ""}
        ${nearbyBoxHtml}
        ${formHtml}
      </div>`;
  }

  function bindNathanCommuteBus(refresh) {
    const fetchNearbyBuses = async () => {
      busUi.nearbyExpanded = true;
      busUi.nearbyLoading = true;
      busUi.nearbyError = "";
      refresh();
      if (!navigator?.geolocation?.getCurrentPosition) {
        busUi.nearbyLoading = false;
        busUi.nearbyError = "呢個瀏覽器未支援定位，請直接用「搜路線／設提醒」。";
        refresh();
        return;
      }
      let coords = null;
      try {
        coords = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            (err) => reject(err),
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
          );
        });
      } catch (err) {
        busUi.nearbyLoading = false;
        if (err && err.code === 1) {
          busUi.nearbyError = "定位權限未開啟，請喺 iPhone「設定 → 私隱 → 定位服務」允許取用位置。";
        } else if (err && err.code === 3) {
          busUi.nearbyError = "讀取 GPS 定位超時，請移到室外或再撳一次「重新定位」。";
        } else {
          busUi.nearbyError = "暫時讀取唔到手機定位，請再試或直接搜路線。";
        }
        refresh();
        return;
      }
      try {
        const q = new URLSearchParams({
          lat: String(coords.lat),
          lng: String(coords.lng),
          radius: "450",
        });
        const data = await apiJson(`/api/bus/nearby?${q.toString()}`);
        busUi.nearbyData = data;
      } catch (err) {
        busUi.nearbyError = err?.message || "查詢附近巴士實時班次失敗。";
      } finally {
        busUi.nearbyLoading = false;
        refresh();
      }
    };

    const nearbyBtn = document.getElementById("busNearbyBtn");
    if (nearbyBtn) nearbyBtn.onclick = fetchNearbyBuses;
    const nearbyRefreshBtn = document.getElementById("busNearbyRefreshBtn");
    if (nearbyRefreshBtn) nearbyRefreshBtn.onclick = fetchNearbyBuses;
    const nearbyCloseBtn = document.getElementById("busNearbyCloseBtn");
    if (nearbyCloseBtn) {
      nearbyCloseBtn.onclick = () => {
        busUi.nearbyExpanded = false;
        busUi.nearbyError = "";
        refresh();
      };
    }
    const nearbyFilterEl = document.getElementById("busNearbyFilter");
    if (nearbyFilterEl) {
      nearbyFilterEl.oninput = () => {
        busUi.nearbyFilter = nearbyFilterEl.value;
        const pos = nearbyFilterEl.selectionStart;
        refresh();
        const nextEl = document.getElementById("busNearbyFilter");
        if (nextEl) {
          nextEl.focus();
          if (typeof pos === "number") nextEl.setSelectionRange(pos, pos);
        }
      };
    }

    const fetchQuickStopEta = async () => {
      const dir = busUi.selectedDir;
      const stopObj = busUi.stops.find((s) => s.stopId === busUi.selectedStopId);
      if (!dir || !stopObj) return;
      busUi.loadingQuickEta = true;
      busUi.quickEta = null;
      refresh();
      try {
        const q = new URLSearchParams({
          company: dir.company,
          route: dir.route,
          direction: dir.direction,
          stopId: stopObj.stopId,
          serviceType: dir.serviceType || "1",
          stopSeq: stopObj.seq !== null && stopObj.seq !== undefined ? String(stopObj.seq) : "",
        });
        busUi.quickEta = await apiJson(`/api/bus/eta?${q.toString()}`);
      } catch (err) {
        busUi.quickEta = { error: err.message || "查詢實時班次失敗" };
      } finally {
        busUi.loadingQuickEta = false;
        refresh();
      }
    };

    const toggleBtn = document.getElementById("busToggleWizardBtn");
    if (toggleBtn) {
      toggleBtn.onclick = () => {
        busUi.formOpen = !busUi.formOpen;
        if (!busUi.formOpen) busUi.scheduleExpanded = false;
        busUi.error = "";
        busUi.status = "";
        refresh();
      };
    }

    const goPushBtn = document.getElementById("busGoPushBtn");
    if (goPushBtn) {
      goPushBtn.onclick = () => {
        if (typeof window.__onecorpOpenToolTab === "function") {
          window.__onecorpOpenToolTab("calendar");
        }
      };
    }

    const routeIn = document.getElementById("busRouteIn");
    const coSel = document.getElementById("busCoSel");
    const searchBtn = document.getElementById("busSearchBtn");
    if (routeIn) routeIn.oninput = () => (busUi.routeInput = routeIn.value.toUpperCase());
    if (coSel) coSel.onchange = () => (busUi.companyFilter = coSel.value);

    const doRouteSearch = async () => {
      const route = (routeIn?.value || busUi.routeInput || "").trim().toUpperCase();
      if (!route) {
        busUi.error = "請先輸入香港巴士路線號碼（例：961、268X、101）。";
        refresh();
        return;
      }
      busUi.routeInput = route;
      busUi.searchingRoute = true;
      busUi.error = "";
      busUi.status = "";
      busUi.directions = [];
      busUi.selectedDir = null;
      busUi.stops = [];
      busUi.selectedStopId = "";
      busUi.quickEta = null;
      busUi.scheduleExpanded = false;
      refresh();
      try {
        const data = await apiJson(
          `/api/bus/route-search?route=${encodeURIComponent(route)}&company=${encodeURIComponent(busUi.companyFilter)}`
        );
        busUi.directions = Array.isArray(data.directions) ? data.directions : [];
      } catch (err) {
        busUi.error = err.message || "搜尋巴士路線失敗";
      } finally {
        busUi.searchingRoute = false;
        refresh();
      }
    };

    if (searchBtn) searchBtn.onclick = doRouteSearch;
    if (routeIn) {
      routeIn.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          doRouteSearch();
        }
      };
    }
    if (busUi.pendingAutoSearch && busUi.routeInput) {
      busUi.pendingAutoSearch = false;
      doRouteSearch();
    }

    document.querySelectorAll("[data-bus-dir]").forEach((btn) => {
      btn.onclick = async () => {
        const d = busUi.directions[Number(btn.dataset.busDir)];
        if (!d) return;
        busUi.selectedDir = d;
        busUi.loadingStops = true;
        busUi.stops = [];
        busUi.stopFilter = "";
        busUi.selectedStopId = "";
        busUi.quickEta = null;
        busUi.scheduleExpanded = false;
        busUi.error = "";
        refresh();
        try {
          const data = await apiJson(
            `/api/bus/stops?company=${encodeURIComponent(d.company)}&route=${encodeURIComponent(d.route)}&direction=${encodeURIComponent(d.direction)}&serviceType=${encodeURIComponent(d.serviceType || "1")}`
          );
          busUi.stops = Array.isArray(data.stops) ? data.stops : [];
        } catch (err) {
          busUi.error = err.message || "讀取巴士站失敗";
        } finally {
          busUi.loadingStops = false;
          refresh();
        }
      };
    });

    const stopFilterEl = document.getElementById("busStopFilter");
    if (stopFilterEl) {
      stopFilterEl.oninput = () => {
        busUi.stopFilter = stopFilterEl.value;
        const pos = stopFilterEl.selectionStart;
        refresh();
        const nextEl = document.getElementById("busStopFilter");
        if (nextEl) {
          nextEl.focus();
          if (typeof pos === "number") nextEl.setSelectionRange(pos, pos);
        }
      };
    }

    const stopSelEl = document.getElementById("busStopSel");
    if (stopSelEl) {
      stopSelEl.onchange = () => {
        busUi.selectedStopId = stopSelEl.value;
        busUi.quickEta = null;
        if (busUi.selectedStopId) {
          fetchQuickStopEta();
        } else {
          refresh();
        }
      };
    }

    const quickRefBtn = document.getElementById("busQuickRefreshBtn");
    if (quickRefBtn) quickRefBtn.onclick = () => fetchQuickStopEta();

    const quickPushBtn = document.getElementById("busQuickPushBtn");
    if (quickPushBtn) {
      quickPushBtn.onclick = async () => {
        const dir = busUi.selectedDir;
        const stopObj = busUi.stops.find((s) => s.stopId === busUi.selectedStopId);
        if (!dir || !stopObj) return;
        busUi.quickPushing = true;
        busUi.error = "";
        busUi.status = "";
        refresh();
        try {
          const res = await apiJson("/api/bus/test-push", {
            method: "POST",
            body: {
              label: "今次臨時班次",
              company: dir.company,
              route: dir.route,
              direction: dir.direction,
              serviceType: dir.serviceType || "1",
              destName: dir.destName || "",
              stopId: stopObj.stopId,
              stopSeq: stopObj.seq || null,
              stopName: stopObj.nameTc || stopObj.stopId,
              walkMinutes: 0,
            },
          });
          if (res.eta) busUi.quickEta = res.eta;
          busUi.status = `已推播今次 ${dir.route}（${stopObj.nameTc}）實時班次去通知中心，唔會記住呢條線。`;
        } catch (err) {
          busUi.error = err.message || "今次推播失敗，請先確認已開啟通知中心提醒。";
        } finally {
          busUi.quickPushing = false;
          refresh();
        }
      };
    }

    const expandSchBtn = document.getElementById("busExpandScheduleBtn");
    if (expandSchBtn) {
      expandSchBtn.onclick = () => {
        busUi.scheduleExpanded = !busUi.scheduleExpanded;
        refresh();
      };
    }

    const updateWinPreview = () => {
      const el = document.getElementById("busWinPreview");
      if (!el) return;
      const w = describeBusWindow(busUi.offWorkTime, busUi.windowMode, busUi.windowBeforeMin, busUi.tripType);
      el.textContent = `自動推播時段：${w.start} – ${w.end}（${w.label}｜每 ${Number(busUi.notifyGapMin) || 10} 分鐘更新）`;
    };

    const lblEl = document.getElementById("busLabelIn");
    const offEl = document.getElementById("busOffTimeIn");
    const tripEl = document.getElementById("busTripTypeSel");
    const modeEl = document.getElementById("busWinModeSel");
    const winEl = document.getElementById("busWinIn");
    const walkEl = document.getElementById("busWalkIn");
    const gapEl = document.getElementById("busGapSel");
    if (lblEl) lblEl.oninput = () => (busUi.label = lblEl.value);
    if (offEl) {
      offEl.onchange = () => {
        busUi.offWorkTime = offEl.value || "07:15";
        updateWinPreview();
      };
    }
    if (tripEl) {
      tripEl.onchange = () => {
        busUi.tripType = tripEl.value || "morning";
        updateWinPreview();
      };
    }
    if (modeEl) {
      modeEl.onchange = () => {
        busUi.windowMode = modeEl.value || "after";
        updateWinPreview();
      };
    }
    if (winEl) {
      winEl.oninput = () => {
        busUi.windowBeforeMin = Number(winEl.value) || 30;
        updateWinPreview();
      };
    }
    if (walkEl) walkEl.oninput = () => (busUi.walkMinutes = Number(walkEl.value) || 0);
    if (gapEl) {
      gapEl.onchange = () => {
        busUi.notifyGapMin = Number(gapEl.value) || 10;
        updateWinPreview();
      };
    }

    const preW = document.getElementById("busPresetWeekday");
    const preD = document.getElementById("busPresetDaily");
    if (preW) {
      preW.onclick = () => {
        busUi.days = [1, 2, 3, 4, 5];
        refresh();
      };
    }
    if (preD) {
      preD.onclick = () => {
        busUi.days = [0, 1, 2, 3, 4, 5, 6];
        refresh();
      };
    }
    document.querySelectorAll("[data-bus-day]").forEach((b) => {
      b.onclick = () => {
        const n = Number(b.dataset.busDay);
        const set = new Set(busUi.days);
        if (set.has(n)) {
          if (set.size > 1) set.delete(n);
        } else {
          set.add(n);
        }
        busUi.days = [...set].sort();
        refresh();
      };
    });

    const cancelBtn = document.getElementById("busCancelBtn");
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        busUi.formOpen = false;
        busUi.scheduleExpanded = false;
        busUi.error = "";
        refresh();
      };
    }

    const saveBtn = document.getElementById("busSaveBtn");
    if (saveBtn) {
      saveBtn.onclick = () => {
        const dir = busUi.selectedDir;
        const stopId = stopSelEl?.value || busUi.selectedStopId;
        const stopObj = busUi.stops.find((s) => s.stopId === stopId);
        if (!dir || !stopObj) {
          busUi.error = "請先揀好巴士方向同上車巴士站。";
          refresh();
          return;
        }
        const newAlert = {
          id: `bus-${Date.now()}`,
          enabled: true,
          label: (lblEl?.value || busUi.label || "常搭巴士").trim().slice(0, 50),
          tripType: tripEl?.value || busUi.tripType || inferBusTripType({ offWorkTime: offEl?.value || busUi.offWorkTime }),
          company: dir.company,
          route: dir.route,
          direction: dir.direction,
          serviceType: dir.serviceType || "1",
          destName: dir.destName || "",
          stopId: stopObj.stopId,
          stopSeq: stopObj.seq || null,
          stopName: stopObj.nameTc || stopObj.stopId,
          offWorkTime: offEl?.value || busUi.offWorkTime || "07:15",
          windowMode: modeEl?.value || busUi.windowMode || "after",
          windowBeforeMin: Math.max(10, Math.min(120, Number(winEl?.value ?? busUi.windowBeforeMin) || 30)),
          walkMinutes: Math.max(0, Math.min(45, Number(walkEl?.value ?? busUi.walkMinutes) || 6)),
          notifyGapMin: Math.max(3, Math.min(30, Number(gapEl?.value ?? busUi.notifyGapMin) || 10)),
          days: busUi.days.length ? [...busUi.days] : [1, 2, 3, 4, 5],
        };
        saveBusDefaults(newAlert);
        const list = [newAlert, ...getCommuteAlerts()].slice(0, 20);
        saveCommuteAlerts(list);
        if (typeof window.__onecorpRememberFact === "function") {
          const wDesc = describeBusWindow(newAlert.offWorkTime, newAlert.windowMode, newAlert.windowBeforeMin, newAlert.tripType);
          window.__onecorpRememberFact(
            "通勤",
            `${formatBusDays(newAlert.days)} ${newAlert.offWorkTime}（${wDesc.label}），常喺${newAlert.stopName}搭 ${newAlert.route}（往${newAlert.destName || "目的地"}），步行約 ${newAlert.walkMinutes} 分鐘`,
            "Nathan"
          );
        }
        busUi.formOpen = false;
        busUi.scheduleExpanded = false;
        busUi.error = "";
        busUi.status = `已記住「${newAlert.label}」(${newAlert.route}｜${newAlert.stopName})，以後會按時自動推播，隨時一撳即查！`;
        refresh();
      };
    }

    document.querySelectorAll("[data-bus-edit]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.busEdit;
        if (busUi.editingId === id) {
          busUi.editingId = "";
          busUi.editDraft = null;
        } else {
          const a = getCommuteAlerts().find((x) => x.id === id);
          if (!a) return;
          busUi.editingId = id;
          busUi.editDraft = {
            label: a.label || "常搭巴士",
            tripType: inferBusTripType(a),
            offWorkTime: a.offWorkTime || "17:30",
            windowMode: a.windowMode || "before",
            windowBeforeMin: a.windowBeforeMin || 30,
            walkMinutes: a.walkMinutes ?? 6,
            notifyGapMin: a.notifyGapMin || 10,
            days: Array.isArray(a.days) && a.days.length ? [...a.days] : [1, 2, 3, 4, 5],
          };
        }
        refresh();
      };
    });

    if (busUi.editingId && busUi.editDraft) {
      const ed = busUi.editDraft;
      const updateEdPreview = () => {
        const el = document.getElementById("busEditPreview");
        if (!el) return;
        const w = describeBusWindow(ed.offWorkTime, ed.windowMode, ed.windowBeforeMin, ed.tripType);
        el.textContent = `自動推播時段：${w.start} – ${w.end}（${w.label}｜每 ${Number(ed.notifyGapMin) || 10} 分鐘更新）`;
      };
      const eLbl = document.getElementById("busEditLabel");
      const eTime = document.getElementById("busEditTime");
      const eTrip = document.getElementById("busEditTripType");
      const eMode = document.getElementById("busEditMode");
      const eWin = document.getElementById("busEditWin");
      const eWalk = document.getElementById("busEditWalk");
      const eGap = document.getElementById("busEditGap");
      if (eLbl) eLbl.oninput = () => (ed.label = eLbl.value);
      if (eTime) eTime.onchange = () => { ed.offWorkTime = eTime.value || "17:30"; updateEdPreview(); };
      if (eTrip) eTrip.onchange = () => { ed.tripType = eTrip.value || "morning"; updateEdPreview(); };
      if (eMode) eMode.onchange = () => { ed.windowMode = eMode.value || "after"; updateEdPreview(); };
      if (eWin) eWin.oninput = () => { ed.windowBeforeMin = Number(eWin.value) || 30; updateEdPreview(); };
      if (eWalk) eWalk.oninput = () => (ed.walkMinutes = Number(eWalk.value) || 0);
      if (eGap) eGap.onchange = () => { ed.notifyGapMin = Number(eGap.value) || 10; updateEdPreview(); };

      document.querySelectorAll("[data-bus-edit-day]").forEach((b) => {
        b.onclick = () => {
          const n = Number(b.dataset.busEditDay);
          const set = new Set(ed.days);
          if (set.has(n)) {
            if (set.size > 1) set.delete(n);
          } else {
            set.add(n);
          }
          ed.days = [...set].sort();
          refresh();
        };
      });

      const eCancel = document.getElementById("busEditCancelBtn");
      if (eCancel) {
        eCancel.onclick = () => {
          busUi.editingId = "";
          busUi.editDraft = null;
          refresh();
        };
      }

      const eSave = document.getElementById("busEditSaveBtn");
      if (eSave) {
        eSave.onclick = () => {
          const updatedFields = {
            label: (ed.label || "常搭巴士").trim().slice(0, 50),
            tripType: ed.tripType || inferBusTripType(ed),
            offWorkTime: ed.offWorkTime || "17:30",
            windowMode: ed.windowMode || "after",
            windowBeforeMin: Math.max(10, Math.min(120, Number(ed.windowBeforeMin) || 30)),
            walkMinutes: Math.max(0, Math.min(45, Number(ed.walkMinutes) || 6)),
            notifyGapMin: Math.max(3, Math.min(30, Number(ed.notifyGapMin) || 10)),
            days: ed.days.length ? [...ed.days] : [1, 2, 3, 4, 5],
          };
          saveBusDefaults(updatedFields);
          busUi.tripType = updatedFields.tripType;
          busUi.offWorkTime = updatedFields.offWorkTime;
          busUi.windowMode = updatedFields.windowMode;
          busUi.windowBeforeMin = updatedFields.windowBeforeMin;
          busUi.walkMinutes = updatedFields.walkMinutes;
          busUi.notifyGapMin = updatedFields.notifyGapMin;
          busUi.days = [...updatedFields.days];

          const targetAlert = getCommuteAlerts().find((a) => a.id === busUi.editingId);
          const list = getCommuteAlerts().map((a) =>
            a.id === busUi.editingId ? { ...a, ...updatedFields } : a
          );
          saveCommuteAlerts(list);
          if (targetAlert && typeof window.__onecorpRememberFact === "function") {
            const effTrip = updatedFields.tripType || inferBusTripType({ ...targetAlert, ...updatedFields });
            const wDesc = describeBusWindow(updatedFields.offWorkTime, updatedFields.windowMode, updatedFields.windowBeforeMin, effTrip);
            const tripWord = effTrip === "morning" ? "出門" : effTrip === "evening" ? "放工" : "定時";
            window.__onecorpRememberFact(
              "通勤",
              `${formatBusDays(updatedFields.days)} ${updatedFields.offWorkTime} ${tripWord}（${wDesc.label}），常喺${targetAlert.stopName}搭 ${targetAlert.route}（往${targetAlert.destName || "目的地"}），步行約 ${updatedFields.walkMinutes} 分鐘`,
              "Nathan"
            );
          }
          busUi.editingId = "";
          busUi.editDraft = null;
          busUi.status = "已更新下班時間同推播設定並同步雲端！";
          refresh();
        };
      }
    }

    document.querySelectorAll("[data-bus-toggle]").forEach((chk) => {
      chk.onchange = () => {
        const id = chk.dataset.busToggle;
        const list = getCommuteAlerts().map((a) => (a.id === id ? { ...a, enabled: chk.checked } : a));
        saveCommuteAlerts(list);
        busUi.status = chk.checked ? "已開啟呢條巴士自動推播。" : "已暫停自動推播（仍可隨時一撳即查）。";
        refresh();
      };
    });

    document.querySelectorAll("[data-bus-del]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.busDel;
        if (busUi.editingId === id) {
          busUi.editingId = "";
          busUi.editDraft = null;
        }
        const list = getCommuteAlerts().filter((a) => a.id !== id);
        saveCommuteAlerts(list);
        delete busUi.liveEtaById[id];
        busUi.status = "已刪除該巴士提醒。";
        refresh();
      };
    });

    document.querySelectorAll("[data-bus-eta]").forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.busEta;
        const alert = getCommuteAlerts().find((a) => a.id === id);
        if (!alert || busUi.loadingEtaId) return;
        busUi.loadingEtaId = id;
        busUi.error = "";
        busUi.status = "";
        refresh();
        try {
          const q = new URLSearchParams({
            company: alert.company,
            route: alert.route,
            direction: alert.direction,
            stopId: alert.stopId,
            serviceType: alert.serviceType || "1",
            stopSeq: alert.stopSeq !== null && alert.stopSeq !== undefined ? String(alert.stopSeq) : "",
          });
          const data = await apiJson(`/api/bus/eta?${q.toString()}`);
          busUi.liveEtaById[id] = data;
        } catch (err) {
          busUi.liveEtaById[id] = { error: err.message || "查詢實時到站失敗" };
        } finally {
          busUi.loadingEtaId = "";
          refresh();
        }
      };
    });

    document.querySelectorAll("[data-bus-push]").forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.busPush;
        const alert = getCommuteAlerts().find((a) => a.id === id);
        if (!alert || busUi.pushingId) return;
        busUi.pushingId = id;
        busUi.error = "";
        busUi.status = "";
        refresh();
        try {
          const data = await apiJson("/api/bus/test-push", {
            method: "POST",
            body: alert,
          });
          if (data.eta) busUi.liveEtaById[id] = data.eta;
          busUi.status = `已推送實時巴士提醒去你手機通知中心（${data.preview?.title || alert.route}）！`;
        } catch (err) {
          busUi.error = err.message || "測試推播失敗";
        } finally {
          busUi.pushingId = "";
          refresh();
        }
      };
    });
  }

  function nathanRouteHtml(recentTasks) {
    const r = routeState.result;
    let resHtml = "";
    if (r) {
      const stepsHtml = (r.steps || [])
        .map((s) => {
          if (s.transit) {
            const bg = s.transit.color || "#2dd4bf";
            return `
              <div class="gmp-step transit">
                <span class="gmp-line-pill" style="background:${esc(bg)}">${esc(s.transit.lineName || s.transit.vehicle || "乘車")}</span>
                <div class="gmp-step-body">
                  <b>${esc(s.transit.departureStop)} → ${esc(s.transit.arrivalStop)}</b>
                  <small>${s.transit.stopCount ? `${s.transit.stopCount} 個站｜` : ""}${esc(s.durationText)}${s.transit.headsign ? `｜往 ${esc(s.transit.headsign)}` : ""}</small>
                </div>
              </div>`;
          }
          return `
            <div class="gmp-step">
              <span class="gmp-step-dot"></span>
              <div class="gmp-step-body">
                <span>${esc(s.instruction || (s.mode === "WALK" ? "步行前往下一站" : "繼續前行"))}</span>
                <small>${[s.distanceText, s.durationText].filter(Boolean).join("・")}</small>
              </div>
            </div>`;
        })
        .join("");

      resHtml = `
        <div class="gmp-route-res">
          <div class="gmp-route-summary">
            <div><small>預計需時</small><b>${esc(r.durationText)}</b></div>
            <div><small>總距離</small><b>${esc(r.distanceText || "—")}</b></div>
            <div><small>交通方式</small><b>${r.travelMode === "TRANSIT" ? "公共交通" : r.travelMode === "DRIVE" ? "駕車" : "步行"}</b></div>
          </div>
          ${r.walkBetaNotice ? `<div class="attention-box" style="margin:8px 0"><b>步行路線測試提示（Beta）</b><br><small>步行路線仍屬測試階段，部分行人路、天橋或通道資訊可能未完全覆蓋，請留意現場指示。</small></div>` : ""}
          <div id="nathanRouteMap" class="gmp-map-canvas"></div>
          <div class="gmp-steps">${stepsHtml || '<p class="hint">已計算路線，請參閱地圖。</p>'}</div>
          <div class="btn-grid-2" style="margin-top:10px">
            <button type="button" class="primary" id="routeToCalBtn">加入行事曆</button>
            <button type="button" id="routeToTaskBtn">寫行程報告</button>
          </div>
          <p class="hint" style="margin-top:6px">來源：Google Maps Routes API｜更新：${esc(r.fetchedAt || "")}</p>
        </div>`;
    }

    return `
      ${nathanCommuteBusHtml()}
      <details class="conv" style="margin-top:10px" ${routeState.route ? "open" : ""}>
        <summary>實時路線規劃與行程記錄（Google Routes）</summary>
        <div class="card" style="margin-top:8px">
          <div class="gmp-sec-head">
            <h3>Nathan 實時路線與行程</h3>
            <span class="be-role-tag evelyn">Google Routes</span>
          </div>
          <p class="hint">實時計算香港地鐵、巴士、駕車或步行路線；訂車訂位會先停低等你批准。</p>
          <div class="row" style="align-items:flex-end">
            <label style="flex:2"><small>出發地</small><input id="tripFrom" placeholder="例：尖沙咀海港城／銅鑼灣站" value="${esc(routeState.origin)}"></label>
            <button type="button" id="tripGpsBtn" style="flex:0 0 auto;margin-bottom:10px">目前位置</button>
          </div>
          ${routeState.gpsStatus ? `<p class="hint" style="margin-top:-4px">${esc(routeState.gpsStatus)}</p>` : ""}
          <label><small>目的地</small><input id="tripTo" placeholder="例：西營盤 Pica Pica／中環 IFC" value="${esc(routeState.destination)}"></label>
          <div class="person-tabs" style="margin:8px 0 12px">
            ${[
              ["TRANSIT", "公共交通"],
              ["DRIVE", "駕車"],
              ["WALK", "步行"],
            ]
              .map(
                ([m, lbl]) =>
                  `<button type="button" data-route-mode="${m}" class="${routeState.mode === m ? "on" : ""}">${lbl}</button>`
              )
              .join("")}
          </div>
          <button type="button" class="primary" id="tripComputeBtn" style="width:100%" ${routeState.loading ? "disabled" : ""}>${routeState.loading ? "計算緊實時路線…" : "查實時路線（Google Maps）"}</button>
          ${routeState.error ? `<p class="bad" style="margin-top:8px">${esc(routeState.error)}</p>` : ""}
          ${resHtml}
          <h4 style="margin-top:16px">最近行程工作</h4>
          ${
            (recentTasks || [])
              .map(
                (t) =>
                  `<p>${esc(t.text)}<br><small>${esc(t.status)}｜${new Date(t.at).toLocaleString("zh-HK")}</small></p>`
              )
              .join("") || '<p class="hint">未有行程工作。</p>'
          }
        </div>
      </details>
    `;
  }

  async function renderRouteMap(container, route) {
    if (!container || !route) return;
    try {
      await ensureGoogleMapsLoaded();
      const { Map } = await window.google.maps.importLibrary("maps");
      const { AdvancedMarkerElement } = await window.google.maps.importLibrary("marker");
      const { encoding } = await window.google.maps.importLibrary("geometry");

      const center = route.startLocation || route.endLocation || { lat: 22.3027, lng: 114.1772 };
      const map = new Map(container, {
        center,
        zoom: 13,
        mapId: "DEMO_MAP_ID",
        gestureHandling: "cooperative",
        mapTypeControl: false,
        streetViewControl: false,
        internalUsageAttributionIds: ["gmp_mcp_codeassist_v1_aistudio"],
      });

      const bounds = new window.google.maps.LatLngBounds();
      if (route.encodedPolyline && encoding?.decodePath) {
        const path = encoding.decodePath(route.encodedPolyline);
        new window.google.maps.Polyline({
          path,
          geodesic: true,
          strokeColor: "#2dd4bf",
          strokeOpacity: 0.95,
          strokeWeight: 5,
          map,
        });
        path.forEach((pt) => bounds.extend(pt));
      }

      if (route.startLocation) {
        const sPin = document.createElement("div");
        sPin.className = "gmp-pin-badge start";
        sPin.textContent = "起";
        new AdvancedMarkerElement({ map, position: route.startLocation, title: "出發地", content: sPin });
        bounds.extend(route.startLocation);
      }
      if (route.endLocation) {
        const ePin = document.createElement("div");
        ePin.className = "gmp-pin-badge end";
        ePin.textContent = "終";
        new AdvancedMarkerElement({ map, position: route.endLocation, title: "目的地", content: ePin });
        bounds.extend(route.endLocation);
      }
      if (!bounds.isEmpty()) map.fitBounds(bounds, 40);
    } catch (err) {
      container.innerHTML = `<p class="hint" style="padding:14px">${esc(err.message)}</p>`;
    }
  }

  function bindNathanRoute(refresh, createNathanTask) {
    bindNathanCommuteBus(refresh);
    const fromEl = document.getElementById("tripFrom");
    const toEl = document.getElementById("tripTo");
    const gpsBtn = document.getElementById("tripGpsBtn");
    const goBtn = document.getElementById("tripComputeBtn");

    if (fromEl) {
      fromEl.oninput = () => {
        routeState.origin = fromEl.value;
        routeState.originLatLng = null;
      };
    }
    if (toEl) {
      toEl.oninput = () => {
        routeState.destination = toEl.value;
        routeState.destLatLng = null;
      };
    }

    document.querySelectorAll("[data-route-mode]").forEach((b) => {
      b.onclick = () => {
        routeState.mode = b.dataset.routeMode;
        refresh();
      };
    });

    if (gpsBtn) {
      gpsBtn.onclick = () => {
        if (!navigator.geolocation) {
          routeState.gpsStatus = "呢部瀏覽器唔支援定位，請手動輸入出發地。";
          refresh();
          return;
        }
        routeState.gpsStatus = "讀取緊目前位置…";
        refresh();
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            routeState.originLatLng = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            };
            routeState.origin = "目前位置（GPS）";
            routeState.gpsStatus = `已取得定位（${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}）`;
            refresh();
          },
          () => {
            routeState.gpsStatus = "未能取得定位權限，請手動輸入出發地。";
            refresh();
          },
          { enableHighAccuracy: false, timeout: 8000 }
        );
      };
    }

    if (goBtn) {
      goBtn.onclick = async () => {
        const origin = (fromEl?.value || routeState.origin || "").trim();
        const destination = (toEl?.value || routeState.destination || "").trim();
        if (!origin || !destination) {
          routeState.error = "請填寫出發地同目的地（或撳「目前位置」）。";
          refresh();
          return;
        }
        if (routeState.loading) return;
        routeState.loading = true;
        routeState.error = "";
        window.__onecorpToast?.("✓ 已發出給 Nathan 計算路線");
        refresh();
        try {
          const data = await apiJson("/api/maps/routes", {
            method: "POST",
            body: {
              origin: routeState.originLatLng ? "" : origin,
              originLatLng: routeState.originLatLng,
              destination: routeState.destLatLng ? "" : destination,
              destLatLng: routeState.destLatLng,
              mode: routeState.mode,
            },
          });
          routeState.result = data;
        } catch (err) {
          routeState.error = err.message || "計算路線失敗";
        } finally {
          routeState.loading = false;
          refresh();
        }
      };
    }

    const toCalBtn = document.getElementById("routeToCalBtn");
    if (toCalBtn && routeState.result) {
      toCalBtn.onclick = () => {
        openCalendarEventSheet({
          title: "出發去 " + (routeState.destination || "目的地"),
          location: routeState.destination || "",
          date: hkTodayIso(),
          time: "19:00",
          remindBefore: 30,
          notes: `由 ${routeState.origin || "出發地"} 出發｜預計 ${routeState.result.durationText}（${routeState.result.distanceText}）`,
        });
      };
    }

    const toTaskBtn = document.getElementById("routeToTaskBtn");
    if (toTaskBtn && typeof createNathanTask === "function") {
      toTaskBtn.onclick = () => {
        const r = routeState.result;
        const summary = r
          ? `安排行程：${routeState.origin} → ${routeState.destination}（${r.travelMode}，Google 實時預計 ${r.durationText}／${r.distanceText}）`
          : `安排行程：${routeState.origin} → ${routeState.destination}`;
        createNathanTask(summary);
      };
    }

    const mapEl = document.getElementById("nathanRouteMap");
    if (mapEl && routeState.result) {
      renderRouteMap(mapEl, routeState.result);
    }
  }

  /* ---- 4. In-App Calendar (行事曆) + Reminder Push Sync ---- */
  function hkTodayIso() {
    const hk = new Date(Date.now() + 8 * 3600 * 1000);
    return hk.toISOString().slice(0, 10);
  }

  const calUi = {
    year: new Date(Date.now() + 8 * 3600 * 1000).getUTCFullYear(),
    month: new Date(Date.now() + 8 * 3600 * 1000).getUTCMonth(), // 0-11
    selectedDate: hkTodayIso(),
  };

  function getCalendarEvents() {
    return typeof window.__onecorpGetCalendar === "function" ? window.__onecorpGetCalendar() : [];
  }
  function saveCalendarEvents(nextList) {
    if (typeof window.__onecorpSetCalendar === "function") {
      window.__onecorpSetCalendar(nextList);
    }
    syncRemindersToServer().catch(() => {});
  }

  function getMorningBriefingPrefs() {
    const prefs = typeof window.__onecorpGetPushPrefs === "function" ? window.__onecorpGetPushPrefs() : null;
    const mb = prefs && typeof prefs.morningBriefing === "object" ? prefs.morningBriefing : null;
    return {
      enabled: mb ? mb.enabled !== false : true,
      time: mb && /^\d{2}:\d{2}$/.test(String(mb.time || "")) ? String(mb.time) : "08:00",
    };
  }

  function saveMorningBriefingPrefs(nextMb) {
    const prev = typeof window.__onecorpGetPushPrefs === "function" ? (window.__onecorpGetPushPrefs() || {}) : {};
    const merged = {
      ...prev,
      morningBriefing: {
        enabled: nextMb.enabled !== false,
        time: /^\d{2}:\d{2}$/.test(String(nextMb.time || "")) ? String(nextMb.time) : "08:00",
      },
      updatedAt: new Date().toISOString(),
    };
    if (typeof window.__onecorpSavePushPrefs === "function") {
      window.__onecorpSavePushPrefs(merged);
    }
    return merged.morningBriefing;
  }

  async function syncRemindersToServer(opts) {
    if (typeof window.__onecorpIsVerifiedOwner !== "function" || !window.__onecorpIsVerifiedOwner()) return;
    const calendar = getCalendarEvents();
    const duties = typeof window.__onecorpGetDuties === "function" ? window.__onecorpGetDuties() : [];
    const commuteAlerts = getCommuteAlerts();
    const watchSymbols = typeof window.__onecorpGetWatchSymbols === "function" ? window.__onecorpGetWatchSymbols() : [];
    const paperPortfolio = typeof window.__onecorpGetPaperPortfolio === "function" ? window.__onecorpGetPaperPortfolio() : null;
    const morningBriefing = getMorningBriefingPrefs();
    const budgetStats = typeof window.__onecorpGetBudgetStats === "function" ? window.__onecorpGetBudgetStats() : null;
    const priceAlerts = typeof window.__onecorpGetPriceAlerts === "function" ? window.__onecorpGetPriceAlerts() : [];
    const rawBazi = typeof window.__onecorpGetBaziProfile === "function" ? window.__onecorpGetBaziProfile() : null;
    const baziProfile = rawBazi && typeof rawBazi === "object"
      ? {
          birthDate: String(rawBazi.birthDate || ""),
          birthHour: rawBazi.birthHour === null || rawBazi.birthHour === undefined ? "" : String(rawBazi.birthHour),
          gender: rawBazi.gender === "女" ? "女" : "男",
          question: String(rawBazi.question || "").slice(0, 200),
          lastDailyDate: String(rawBazi.lastDailyDate || "").slice(0, 10),
        }
      : null;
    const rawAgentSnap = typeof window.__onecorpGetAgentSnapshot === "function" ? window.__onecorpGetAgentSnapshot() : null;
    const agentSnapshot = rawAgentSnap
      ? {
          draftsCount: rawAgentSnap.draftsCount || 0,
          healthSummary: rawAgentSnap.healthSummary || "",
          healthMeta: rawAgentSnap.healthMeta || {},
          baziSummary: rawAgentSnap.baziSummary || "",
          pendingTasks: Array.isArray(rawAgentSnap.pendingTasks) ? rawAgentSnap.pendingTasks : [],
          agentMemories: Array.isArray(rawAgentSnap.agentMemories) ? rawAgentSnap.agentMemories : [],
        }
      : null;
    const resp = await apiJson("/api/push/sync-reminders", {
      method: "POST",
      body: {
        calendar,
        duties,
        commuteAlerts,
        watchSymbols,
        paperPortfolio,
        morningBriefing,
        budgetStats,
        priceAlerts,
        ...(baziProfile && baziProfile.birthDate ? { baziProfile } : {}),
        ...(agentSnapshot ? { agentSnapshot } : {}),
        forceResetPaper: Boolean(opts && opts.forceResetPaper),
      },
    });
    if (resp && Array.isArray(resp.commuteAlerts) && typeof window.__onecorpSetCommuteAlerts === "function") {
      const before = JSON.stringify(getCommuteAlerts());
      if (JSON.stringify(resp.commuteAlerts) !== before) {
        window.__onecorpSetCommuteAlerts(resp.commuteAlerts);
        if (typeof window.__onecorpRenderAll === "function") window.__onecorpRenderAll();
      }
    }
    if (resp && resp.serverPaperNewer && resp.paperPortfolio && typeof window.__onecorpMergePendingPaper === "function") {
      if (window.__onecorpMergePendingPaper(resp.paperPortfolio) && typeof window.__onecorpRenderAll === "function") {
        window.__onecorpRenderAll();
      }
    }
  }

  function openCalendarEventSheet(initial) {
    const ev = initial || {
      id: null,
      title: "",
      date: calUi.selectedDate || hkTodayIso(),
      time: "10:00",
      location: "",
      remindBefore: 15,
      notes: "",
    };
    const isEdit = Boolean(ev.id);
    if (typeof window.__onecorpOpenSheet !== "function") return;

    window.__onecorpOpenSheet(`
      <h2 class="task-title">${isEdit ? "編輯行程" : "新增行程"}</h2>
      <p class="hint">行程會同步雲端 Firestore；如已開啟手機通知中心同免費背景喚醒，到鐘前會直接彈提醒。</p>
      <label><small>行程標題 *</small><input id="calTitle" placeholder="例：牙醫覆診／同朋友食飯" value="${esc(ev.title || "")}"></label>
      <div class="row">
        <label><small>日期 *</small><input id="calDate" type="date" value="${esc(ev.date || hkTodayIso())}"></label>
        <label><small>時間 *</small><input id="calTime" type="time" value="${esc(ev.time || "10:00")}"></label>
      </div>
      <label><small>地點（選填・可交 Nathan 查路線）</small><input id="calLoc" placeholder="例：中環 IFC／尖沙咀" value="${esc(ev.location || "")}"></label>
      <label><small>手機通知提醒</small>
        <select id="calRemind">
          ${[
            [0, "準時提醒"],
            [15, "提前 15 分鐘"],
            [30, "提前 30 分鐘"],
            [60, "提前 1 小時"],
            [-1, "唔需要提醒"],
          ]
            .map(
              ([v, lbl]) =>
                `<option value="${v}" ${Number(ev.remindBefore ?? 15) === v ? "selected" : ""}>${lbl}</option>`
            )
            .join("")}
        </select>
      </label>
      <label><small>備註</small><textarea id="calNotes" rows="2" placeholder="選填">${esc(ev.notes || "")}</textarea></label>
      <p id="calErr" class="bad"></p>
      <button type="button" class="primary" id="calSaveBtn" style="width:100%">${isEdit ? "儲存更改" : "加入行事曆"}</button>
      ${isEdit ? `<button type="button" class="danger" id="calDelBtn" style="width:100%;margin-top:8px">刪除行程</button>` : ""}
    `);

    const saveBtn = document.getElementById("calSaveBtn");
    if (saveBtn) {
      saveBtn.onclick = () => {
        const title = document.getElementById("calTitle").value.trim();
        const date = document.getElementById("calDate").value.trim();
        const time = document.getElementById("calTime").value.trim() || "09:00";
        const location = document.getElementById("calLoc").value.trim();
        const remindBefore = Number(document.getElementById("calRemind").value);
        const notes = document.getElementById("calNotes").value.trim();
        const err = document.getElementById("calErr");
        if (!title) {
          err.textContent = "請填寫行程標題。";
          return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          err.textContent = "請選擇有效日期。";
          return;
        }
        const list = [...getCalendarEvents()];
        if (isEdit) {
          const idx = list.findIndex((x) => String(x.id) === String(ev.id));
          if (idx >= 0) {
            list[idx] = { ...list[idx], title, date, time, location, remindBefore, notes };
          }
        } else {
          list.push({
            id: "ev_" + Date.now(),
            title,
            date,
            time,
            location,
            remindBefore,
            notes,
          });
        }
        list.sort((a, b) => (a.date + " " + a.time).localeCompare(b.date + " " + b.time));
        calUi.selectedDate = date;
        calUi.year = Number(date.slice(0, 4));
        calUi.month = Number(date.slice(5, 7)) - 1;
        saveCalendarEvents(list);
        document.getElementById("sheet")?.classList.add("hidden");
        if (typeof window.__onecorpRenderAll === "function") window.__onecorpRenderAll();
      };
    }

    const delBtn = document.getElementById("calDelBtn");
    if (delBtn && isEdit) {
      delBtn.onclick = () => {
        const next = getCalendarEvents().filter((x) => String(x.id) !== String(ev.id));
        saveCalendarEvents(next);
        document.getElementById("sheet")?.classList.add("hidden");
        if (typeof window.__onecorpRenderAll === "function") window.__onecorpRenderAll();
      };
    }
  }

  function calendarHtml() {
    const events = getCalendarEvents();
    const today = hkTodayIso();
    const y = calUi.year;
    const m = calUi.month;
    const firstDow = new Date(Date.UTC(y, m, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const eventDates = new Set(events.map((e) => e.date));

    let cells = "";
    for (let i = 0; i < firstDow; i++) cells += `<div class="cal-cell empty"></div>`;
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const isSel = iso === calUi.selectedDate;
      const isToday = iso === today;
      const hasEv = eventDates.has(iso);
      cells += `<button type="button" class="cal-cell ${isSel ? "sel" : ""} ${isToday ? "today" : ""}" data-cal-day="${iso}">
        <span>${d}</span>${hasEv ? '<i class="cal-dot"></i>' : ""}
      </button>`;
    }

    const dayEvents = events.filter((e) => e.date === calUi.selectedDate);
    const upcoming = events.filter((e) => e.date >= today).slice(0, 5);

    const renderEvCard = (e) => `
      <div class="cal-ev-card">
        <div class="cal-ev-top">
          <b>${esc(e.time)}・${esc(e.title)}</b>
          <span class="cal-ev-rem">${e.remindBefore < 0 ? "無提醒" : e.remindBefore === 0 ? "準時提醒" : `早 ${e.remindBefore} 分鐘`}</span>
        </div>
        ${e.location ? `<small class="gmp-addr">地點：${esc(e.location)}</small>` : ""}
        ${e.notes ? `<small style="display:block;margin-top:2px">${esc(e.notes)}</small>` : ""}
        <div class="row" style="margin-top:8px">
          ${e.location ? `<button type="button" class="primary" data-cal-route="${esc(e.id)}">Nathan 查路線</button>` : ""}
          <button type="button" data-cal-edit="${esc(e.id)}">編輯</button>
        </div>
      </div>`;

    return `
      <div class="card">
        <div class="gmp-sec-head">
          <h3>OneCorp 行事曆</h3>
          <button type="button" class="primary" id="calAddBtn" style="min-height:36px;padding:6px 12px">＋ 新增行程</button>
        </div>
        <div class="cal-nav">
          <button type="button" id="calPrevM">‹</button>
          <b>${y} 年 ${m + 1} 月</b>
          <button type="button" id="calTodayBtn">今日</button>
          <button type="button" id="calNextM">›</button>
        </div>
        <div class="cal-dow"><span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span></div>
        <div class="cal-grid">${cells}</div>

        <h4 style="margin-top:14px">${esc(calUi.selectedDate)} 行程（${dayEvents.length}）</h4>
        ${dayEvents.length ? dayEvents.map(renderEvCard).join("") : `<p class="hint">呢日暫時未有行程，撳右上「＋ 新增行程」記錄。</p>`}

        <h4 style="margin-top:14px">即將到來（全部 ${upcoming.length} 項）</h4>
        ${
          upcoming.length
            ? upcoming
                .map(
                  (e) =>
                    `<div class="kv"><span>${esc(e.date)} ${esc(e.time)}</span><b>${esc(e.title)}</b></div>`
                )
                .join("")
            : `<p class="hint">未來未有已排行程。</p>`
        }
      </div>
    `;
  }

  function bindCalendar(refresh) {
    document.getElementById("calAddBtn")?.addEventListener("click", () => openCalendarEventSheet(null));
    document.getElementById("calPrevM")?.addEventListener("click", () => {
      calUi.month--;
      if (calUi.month < 0) {
        calUi.month = 11;
        calUi.year--;
      }
      refresh();
    });
    document.getElementById("calNextM")?.addEventListener("click", () => {
      calUi.month++;
      if (calUi.month > 11) {
        calUi.month = 0;
        calUi.year++;
      }
      refresh();
    });
    document.getElementById("calTodayBtn")?.addEventListener("click", () => {
      const t = hkTodayIso();
      calUi.selectedDate = t;
      calUi.year = Number(t.slice(0, 4));
      calUi.month = Number(t.slice(5, 7)) - 1;
      refresh();
    });
    document.querySelectorAll("[data-cal-day]").forEach((b) => {
      b.onclick = () => {
        calUi.selectedDate = b.dataset.calDay;
        refresh();
      };
    });
    document.querySelectorAll("[data-cal-edit]").forEach((b) => {
      b.onclick = () => {
        const ev = getCalendarEvents().find((x) => String(x.id) === b.dataset.calEdit);
        if (ev) openCalendarEventSheet(ev);
      };
    });
    document.querySelectorAll("[data-cal-route]").forEach((b) => {
      b.onclick = () => {
        const ev = getCalendarEvents().find((x) => String(x.id) === b.dataset.calRoute);
        if (!ev) return;
        routeState.destination = ev.location;
        routeState.destLatLng = null;
        if (typeof window.__onecorpOpenToolTab === "function") window.__onecorpOpenToolTab("trip");
      };
    });
  }

  /* ---- 5. Phone Notification Center (Web Push) + Free Cron Wake ---- */
  const pushUi = {
    status: "",
    subscribed: false,
    tokens: null,
    loadingTokens: false,
  };

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    const out = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) out[i] = rawData.charCodeAt(i);
    return out;
  }

  function pushAndCronCardHtml() {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const perm = typeof Notification !== "undefined" ? Notification.permission : "unsupported";
    const cronUrl = pushUi.tokens?.cronToken
      ? `${location.origin}/api/cron/run?token=${pushUi.tokens.cronToken}`
      : "";

    const mb = getMorningBriefingPrefs();

    return `
      <div class="card">
        <div class="gmp-sec-head">
          <h3>手機通知中心推送</h3>
          <span class="be-role-tag ${perm === "granted" && pushUi.subscribed ? "evelyn" : "marcus"}">${perm === "granted" && pushUi.subscribed ? "已開啟" : "未開啟"}</span>
        </div>
        <p class="hint">行事曆提醒、每日晨早簡報、Marcus 捷徑草稿同每日工作提醒，直接彈喺 iPhone 通知中心。</p>
        ${
          isIOS && !isStandalone
            ? `<div class="attention-box" style="margin:6px 0 10px"><b>iPhone 必做一步</b><br><small>Apple 規定必須先喺 Safari 撳底部「分享」→「加入主畫面」，再用主畫面 OneCorp 圖示打開，先可以開啟通知中心推送。</small></div>`
            : ""
        }
        ${!supported ? `<p class="warn">目前瀏覽器環境未支援 Web Push（iPhone 請用主畫面 PWA 模式打開）。</p>` : ""}
        <div class="row">
          <button type="button" class="primary" id="pushEnableBtn">開啟通知中心提醒</button>
          <button type="button" id="pushTestBtn">測試彈出通知</button>
        </div>
        ${pushUi.status ? `<p class="hint" id="pushStatusMsg" style="margin-top:8px">${esc(pushUi.status)}</p>` : `<p class="hint" id="pushStatusMsg" style="margin-top:6px"></p>`}
        ${(() => {
          const st = pushUi.serverStatus;
          if (!st) return "";
          const extText = st.externalCronActive
            ? `外部喚醒正常（上次 ${new Date(st.lastExternalCronAt).toLocaleTimeString("zh-HK", { hour: "2-digit", minute: "2-digit", hour12: false })}）✓`
            : "未偵測到 cron-job.org 喚醒（手機鎖屏過夜時雲端可能休眠，建議設定下方免費連結）";
          return `<div class="hint" style="margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.10);line-height:1.55">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:2px">
              <b>實時推送診斷</b>
              <button type="button" id="pushRefreshStatusBtn" class="mini-btn" style="min-height:24px;padding:2px 8px;font-size:11.5px">↻ 更新狀態</button>
            </div>
            已配對 ${st.subscriptionsCount || 0} 部裝置｜啟用巴士提醒 ${st.commuteAlertsCount || 0} 條｜行程 ${st.eventsCount || 0} 項｜伺服器每分鐘自動檢查中<br>
            <span>${esc(extText)}</span>
          </div>`;
        })()}

        <div class="mb-box" style="margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08)">
          <div class="gmp-sec-head" style="margin-bottom:6px">
            <h4 style="margin:0;font-size:14.5px;display:inline-flex;align-items:center;gap:6px"><svg class="ui-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>每日老闆晨早簡報</h4>
            <button type="button" class="chip ${mb.enabled ? "on" : ""}" id="mbToggleBtn" style="min-height:32px;padding:4px 12px;font-size:12.5px">${mb.enabled ? "已開啟" : "已暫停"}</button>
          </div>
          <p class="hint" style="margin:0 0 8px">每日指定時間由 Claire 綜合今日行程、Master Vance 流日運勢、Evelyn 模擬倉回報同 Marcus 本月開支，一封過推俾你。</p>
          <div class="row" style="align-items:center;gap:8px">
            <label style="flex:0 0 auto;display:flex;align-items:center;gap:6px;margin:0"><small style="white-space:nowrap">推送時間</small><input type="time" id="mbTimeInput" value="${esc(mb.time)}" style="width:auto;min-height:40px;padding:6px 10px;margin:0"></label>
            <button type="button" class="primary" id="mbTestPushBtn" style="flex:1">立即試推晨早簡報</button>
          </div>
          ${pushUi.mbStatus ? `<p class="hint" style="margin:8px 0 0;color:#5eead4">${esc(pushUi.mbStatus)}</p>` : ""}
        </div>

        <details class="conv" style="margin-top:12px">
          <summary>免費背景定時喚醒設定（cron-job.org・免 Firebase Blaze）</summary>
          <p class="hint">免費網站（如 cron-job.org）每 5 分鐘自動 ping 下面連結，喚醒伺服器檢查你嘅行事曆同晨早簡報並彈手機通知，完全免費！</p>
          ${
            cronUrl
              ? `<p><code id="cronWakeUrl" style="word-break:break-all;color:#5eead4;font-size:12px">${esc(cronUrl)}</code></p>
                 <div class="row">
                   <button type="button" class="primary" id="copyCronBtn">複製喚醒 URL</button>
                   <button type="button" id="rotateTokenBtn">重設 Token</button>
                 </div>`
              : `<button type="button" id="loadCronTokenBtn" style="width:100%">載入個人專屬喚醒連結（需登入）</button>`
          }
          <ol class="hint" style="padding-left:20px;margin-top:8px">
            <li>免費註冊 <b>cron-job.org</b>（或 UptimeRobot）</li>
            <li>建立新 Cronjob → URL 貼上面條專屬喚醒連結</li>
            <li>排程揀「每 5 分鐘」→ 儲存即完成，全年免費自動推提醒！</li>
          </ol>
        </details>
      </div>
    `;
  }

  async function loadOwnerTokens(refresh) {
    if (pushUi.loadingTokens) return;
    pushUi.loadingTokens = true;
    try {
      pushUi.tokens = await apiJson("/api/shortcut/token");
    } catch (err) {
      pushUi.status = err.message;
    } finally {
      pushUi.loadingTokens = false;
      if (refresh) refresh();
    }
  }

  function bindPushAndCronCard(refresh) {
    const enableBtn = document.getElementById("pushEnableBtn");
    const testBtn = document.getElementById("pushTestBtn");
    const loadBtn = document.getElementById("loadCronTokenBtn");
    const copyCronBtn = document.getElementById("copyCronBtn");
    const rotBtn = document.getElementById("rotateTokenBtn");

    const fetchServerPushStatus = (force) => {
      if (pushUi.loadingServerStatus) return;
      if (!force && pushUi.serverStatusAt && Date.now() - pushUi.serverStatusAt <= 20000) return;
      pushUi.loadingServerStatus = true;
      apiJson("/api/push/status")
        .then((st) => {
          pushUi.serverStatus = st;
          pushUi.serverStatusAt = Date.now();
          if (typeof refresh === "function") refresh();
        })
        .catch(() => {})
        .finally(() => {
          pushUi.loadingServerStatus = false;
        });
    };
    fetchServerPushStatus(false);
    const refreshStBtn = document.getElementById("pushRefreshStatusBtn");
    if (refreshStBtn) {
      refreshStBtn.onclick = () => {
        refreshStBtn.disabled = true;
        refreshStBtn.textContent = "檢查緊…";
        fetchServerPushStatus(true);
      };
    }

    if (enableBtn) {
      enableBtn.onclick = async () => {
        if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
          pushUi.status = "請先將 OneCorp 加入主畫面，再喺主畫面圖示打開以啟用推送。";
          refresh();
          return;
        }
        try {
          pushUi.status = "設定緊手機通知中心…";
          refresh();
          const perm = await Notification.requestPermission();
          if (perm !== "granted") {
            pushUi.status = "未獲通知權限，請喺手機「設定 → 通知 → OneCorp」開啟允許通知。";
            refresh();
            return;
          }
          const reg = await navigator.serviceWorker.ready;
          await reg.update().catch(() => {});
          const { publicKey } = await apiJson("/api/push/vapid-public-key");
          const existingSub = await reg.pushManager.getSubscription();
          if (existingSub) {
            await existingSub.unsubscribe().catch(() => {});
          }
          const sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
          });
          await apiJson("/api/push/subscribe", {
            method: "POST",
            body: { subscription: sub.toJSON() },
          });
          await syncRemindersToServer();
          pushUi.subscribed = true;
          pushUi.serverStatusAt = 0;
          pushUi.status = "已成功連接手機通知中心！你可以撳「測試彈出通知」試下。";
          if (typeof window.__onecorpSavePushPrefs === "function") {
            const prevPrefs = typeof window.__onecorpGetPushPrefs === "function" ? (window.__onecorpGetPushPrefs() || {}) : {};
            window.__onecorpSavePushPrefs({ ...prevPrefs, enabled: true, updatedAt: new Date().toISOString() });
          }
        } catch (err) {
          pushUi.status = "開啟通知失敗：" + err.message;
        }
        refresh();
      };
    }

    if (testBtn) {
      testBtn.onclick = async () => {
        try {
          pushUi.status = "發送緊測試通知…";
          refresh();
          const res = await apiJson("/api/push/test", { method: "POST" });
          pushUi.status = `測試通知已送達（${res.sent || 1} 部裝置）！如果 App 開住未見橫幅，可下拉通知中心或返主畫面再撳試下。`;
        } catch (err) {
          pushUi.status = err.message;
        }
        refresh();
      };
    }

    const mbToggleBtn = document.getElementById("mbToggleBtn");
    const mbTimeInput = document.getElementById("mbTimeInput");
    const mbTestPushBtn = document.getElementById("mbTestPushBtn");
    if (mbToggleBtn) {
      mbToggleBtn.onclick = async () => {
        const cur = getMorningBriefingPrefs();
        const saved = saveMorningBriefingPrefs({ ...cur, enabled: !cur.enabled });
        pushUi.mbStatus = saved.enabled ? `已開啟每日 ${saved.time} 晨早簡報自動推送。` : "已暫停每日晨早簡報推送。";
        syncRemindersToServer().catch(() => {});
        refresh();
      };
    }
    if (mbTimeInput) {
      mbTimeInput.onchange = async () => {
        const cur = getMorningBriefingPrefs();
        const val = /^\d{2}:\d{2}$/.test(mbTimeInput.value) ? mbTimeInput.value : "08:00";
        saveMorningBriefingPrefs({ ...cur, time: val });
        pushUi.mbStatus = `已更新晨早簡報時間為每日 ${val}（香港時間）。`;
        syncRemindersToServer().catch(() => {});
        refresh();
      };
    }
    if (mbTestPushBtn) {
      mbTestPushBtn.onclick = async () => {
        try {
          pushUi.mbStatus = "Claire 整合緊今日晨早簡報並推送…";
          refresh();
          await syncRemindersToServer().catch(() => {});
          const calendar = getCalendarEvents();
          const paperPortfolio = typeof window.__onecorpGetPaperPortfolio === "function" ? window.__onecorpGetPaperPortfolio() : null;
          const budgetStats = typeof window.__onecorpGetBudgetStats === "function" ? window.__onecorpGetBudgetStats() : null;
          const res = await apiJson("/api/morning-briefing/push", {
            method: "POST",
            body: { calendar, paperPortfolio, budgetStats },
          });
          const bodyPreview = res?.briefing?.body || "";
          if (res?.push?.sent > 0) {
            pushUi.mbStatus = `已送達手機（${res.push.sent} 部裝置）：${bodyPreview}`;
          } else {
            pushUi.mbStatus = `簡報已整理（未開啟手機訂閱，請先撳上面「開啟通知中心提醒」）：${bodyPreview}`;
          }
        } catch (err) {
          pushUi.mbStatus = "試推失敗：" + err.message;
        }
        refresh();
      };
    }

    if (loadBtn) loadBtn.onclick = () => loadOwnerTokens(refresh);
    if (copyCronBtn) {
      copyCronBtn.onclick = () => {
        const url = document.getElementById("cronWakeUrl")?.textContent || "";
        if (url) copyText(url, copyCronBtn);
      };
    }
    if (rotBtn) {
      rotBtn.onclick = async () => {
        try {
          pushUi.tokens = await apiJson("/api/shortcut/token/rotate", { method: "POST" });
          pushUi.status = "已重新產生個人專屬 Token（記得更新捷徑同 Cron 連結）。";
        } catch (err) {
          pushUi.status = err.message;
        }
        refresh();
      };
    }
  }

  /* ---- 6. Lucas Script & Storyboard Studio + Google Flow Copy ---- */
  const lucasUi = {
    idea: "",
    style: "電影感港產寫實",
    shots: 4,
    loading: false,
    error: "",
  };

  function lucasStudioHtml(episodes) {
    const styles = ["電影感港產寫實", "日系暖調治癒", "霓虹賽博夜戲", "極速商業短片", "幽默生活日常"];
    const epsHtml = (episodes || [])
      .map((ep, ei) => {
        if (!Array.isArray(ep.sceneList)) {
          return `<div class="card"><p><b>${esc(ep.title)}</b><br><small>${esc(ep.scenes || "")}</small></p></div>`;
        }
        const scenesHtml = ep.sceneList
          .map(
            (s, si) => `
          <div class="lucas-shot">
            <div class="lucas-shot-head">
              <b>鏡 ${s.shot}｜${esc(s.camera)}</b>
              <span>${esc(s.duration)}</span>
            </div>
            <p class="lucas-zh"><b>畫面：</b>${esc(s.visualZh)}</p>
            <p class="lucas-zh"><b>對白／旁白：</b>${esc(s.dialogueZh)}</p>
            <div class="lucas-prompt-box">${esc(s.flowPrompt)}</div>
            <div class="btn-grid-2" style="margin-top:8px">
              <button type="button" data-copy-shot="${ei}:${si}">複製 Prompt</button>
              <a class="btn gmp-flow-btn" data-flow-shot="${ei}:${si}" href="${GOOGLE_FLOW_URL}" target="_blank" rel="noopener noreferrer">去 Google Flow →</a>
            </div>
          </div>`
          )
          .join("");
        return `
          <div class="card lucas-ep-card">
            <div class="gmp-sec-head">
              <h3>${esc(ep.title)}</h3>
              <span class="be-role-tag claire">${esc(ep.totalDuration || "")}</span>
            </div>
            <p class="hint" style="margin-top:0">${esc(ep.logline || "")}（風格：${esc(ep.style || "")}）</p>
            ${scenesHtml}
            <div class="btn-grid-2" style="margin-top:10px">
              <button type="button" class="primary" data-copy-ep="${ei}">複製全套分鏡</button>
              <a class="btn gmp-flow-btn" data-flow-ep="${ei}" href="${GOOGLE_FLOW_URL}" target="_blank" rel="noopener noreferrer">去 Google Flow →</a>
            </div>
          </div>`;
      })
      .join("");

    return `
      <div class="card">
        <div class="gmp-sec-head">
          <h3>Lucas 劇本與分鏡工作室</h3>
          <span class="be-role-tag marcus">Google Flow 專用</span>
        </div>
        <p class="hint">Lucas 專責幫你寫劇本同拆好每個分鏡 Prompt，唔會喺度燒額度生成影片；撳下面掣即可一鍵複製並直接去 Google Flow 生成！</p>
        <textarea id="dramaIdea" rows="3" placeholder="俾個短劇意念 Lucas（例：深夜香港茶餐廳，兩位舊朋友重遇嘅 30 秒反轉短劇）">${esc(lucasUi.idea)}</textarea>
        <div class="row">
          <label><small>視覺風格</small>
            <select id="dramaStyle">${styles.map((s) => `<option ${s === lucasUi.style ? "selected" : ""}>${s}</option>`).join("")}</select>
          </label>
          <label><small>分鏡數目</small>
            <select id="dramaShots">${[4, 6].map((n) => `<option value="${n}" ${n === lucasUi.shots ? "selected" : ""}>${n} 個分鏡</option>`).join("")}</select>
          </label>
        </div>
        <button type="button" class="primary" id="dramaBtn" style="width:100%" ${lucasUi.loading ? "disabled" : ""}>${lucasUi.loading ? "Lucas 寫緊劇本＋分鏡…" : "生成劇本＋Google Flow 分鏡"}</button>
        ${lucasUi.error ? `<p class="bad" style="margin-top:8px">${esc(lucasUi.error)}</p>` : ""}
      </div>
      <div id="episodeList">${epsHtml || '<p class="hint">暫未有分鏡，輸入意念交俾 Lucas 開工！</p>'}</div>
    `;
  }

  function bindLucasStudio(episodes, saveEpisodes, refresh) {
    const ideaEl = document.getElementById("dramaIdea");
    const styleEl = document.getElementById("dramaStyle");
    const shotsEl = document.getElementById("dramaShots");
    const btn = document.getElementById("dramaBtn");

    if (ideaEl) ideaEl.oninput = () => (lucasUi.idea = ideaEl.value);
    if (styleEl) styleEl.onchange = () => (lucasUi.style = styleEl.value);
    if (shotsEl) shotsEl.onchange = () => (lucasUi.shots = Number(shotsEl.value) || 4);

    if (btn) {
      btn.onclick = async () => {
        const idea = (ideaEl?.value || lucasUi.idea || "").trim();
        if (!idea) {
          lucasUi.error = "請先寫低短劇意念俾 Lucas。";
          refresh();
          return;
        }
        if (lucasUi.loading) return;
        lucasUi.loading = true;
        lucasUi.error = "";
        window.__onecorpToast?.("✓ 已發出給 Lucas 寫劇本同分鏡");
        refresh();
        try {
          const data = await apiJson("/api/lucas/storyboard", {
            method: "POST",
            body: { idea, style: lucasUi.style, shots: lucasUi.shots },
          });
          episodes.unshift({
            id: Date.now(),
            title: data.title,
            logline: data.logline,
            style: data.style,
            totalDuration: data.totalDuration,
            scenes: data.scenes.map((s) => `鏡${s.shot}：${s.visualZh}`).join(" → "),
            sceneList: data.scenes,
          });
          lucasUi.idea = "";
          saveEpisodes(episodes);
        } catch (err) {
          lucasUi.error = err.message || "生成失敗";
        } finally {
          lucasUi.loading = false;
          refresh();
        }
      };
    }

    const buildEpPrompt = (ep) =>
      (ep.sceneList || [])
        .map((s) => `[Shot ${s.shot} | ${s.duration} | ${s.camera}]\n${s.flowPrompt}`)
        .join("\n\n");

    document.querySelectorAll("[data-copy-shot]").forEach((b) => {
      b.onclick = () => {
        const [ei, si] = b.dataset.copyShot.split(":").map(Number);
        const s = episodes[ei]?.sceneList?.[si];
        if (s) copyText(s.flowPrompt, b, "已複製 Prompt ✓");
      };
    });
    document.querySelectorAll("[data-flow-shot]").forEach((a) => {
      a.onclick = () => {
        const [ei, si] = a.dataset.flowShot.split(":").map(Number);
        const s = episodes[ei]?.sceneList?.[si];
        if (s) copyText(s.flowPrompt, a, "已複製・開啟 Flow →");
      };
    });
    document.querySelectorAll("[data-copy-ep]").forEach((b) => {
      b.onclick = () => {
        const ep = episodes[Number(b.dataset.copyEp)];
        if (ep) copyText(buildEpPrompt(ep), b, "已複製全套 ✓");
      };
    });
    document.querySelectorAll("[data-flow-ep]").forEach((a) => {
      a.onclick = () => {
        const ep = episodes[Number(a.dataset.flowEp)];
        if (ep) copyText(buildEpPrompt(ep), a, "已複製・開啟 Flow →");
      };
    });
  }

  /* ---- 7. Marcus iOS Shortcuts Guide & Background Sync + Ryan Apple Health ---- */
  let scGuideTab = "octopus";

  function marcusShortcutsGuideHtml() {
    const token = pushUi.tokens?.shortcutToken || "";
    const endpoint = `${location.origin}/api/shortcut/intake`;
    const fullEndpoint = token ? `${endpoint}?token=${encodeURIComponent(token)}` : endpoint;

    let stepsHtml = "";
    if (scGuideTab === "octopus") {
      stepsHtml = `
        <p class="hint" style="margin:6px 0"><b>方式 A：用 iPhone Apple Wallet 嘟八達通（100% 全自動背景）</b></p>
        <ol>
          <li>開 iPhone「捷徑」App → 底部「自動化」→「＋」→ 建立<b>交易（Transaction）</b>自動化 → 揀八達通卡 → 開啟<b>「立即執行」</b></li>
          <li>加入動作<b>「取得 URL 內容」</b>→ 貼上上面<b>完整 URL（已含 Token）</b>，方式揀 <b>POST</b>，要求內文揀 <b>JSON</b></li>
          <li>加欄位：<code>amount</code>（揀變數「數量／金額」）、<code>merchant</code>（揀變數「商戶」）、<code>source</code>（打 <code>八達通</code>）。月票零元同增值會自動略過！</li>
        </ol>
        <p class="hint" style="margin:8px 0 4px"><b>方式 B：用實體卡／八達通 App 通知（iOS 系統限制說明）</b></p>
        <p class="hint" style="margin:0 0 6px">Apple iOS <b>唔允許</b>任何捷徑自動讀取第三方 App 通知，所以實體卡嘅八達通 App 通知冇法全自動攔截。替代方案：喺 iPhone「設定 → 輔助使用 → 觸控 → 背面輕點 → 點兩下」綁定一條截圖捷徑（<b>拍攝截圖 → Base64 編碼 → 取得 URL 內容 POST JSON</b> 傳 <code>imageBase64</code> 同 <code>source</code>=<code>八達通截圖</code>），或者直接喺 Marcus 頁揀截圖 AI 識別。</p>`;
    } else if (scGuideTab === "sms") {
      stepsHtml = `
        <ol>
          <li>開 iPhone「捷徑」App → 底部「自動化」→「＋」→ 觸發揀<b>「訊息（Message）」</b></li>
          <li>「訊息包含」填 <code>AlipayHK</code>（PayMe 或銀行可另加一條自動化，填 <code>PayMe</code>／<code>轉數快</code>）→ 開啟<b>「立即執行」</b></li>
          <li>加入動作<b>「取得 URL 內容」</b>→ 直接貼上上面<b>完整 URL（已含 Token）</b> → 方式揀 <b>POST</b></li>
          <li>要求內文揀 <b>JSON</b> → Key 填 <code>text</code>，Value 揀變數<b>「捷徑輸入」</b></li>
          <li>支援 AlipayHK「成功支付／元／港元」、PayMe、轉數快及香港銀行短訊，自動過濾驗證碼短訊並防重複！</li>
        </ol>`;
    } else {
      stepsHtml = `
        <p class="hint" style="margin:6px 0"><b>方式 A：Gmail 免費雲端自動同步（最穩推薦，唔靠 iPhone 郵件 App）</b></p>
        <p class="hint" style="margin:0 0 4px">iPhone 原生「郵件」App 對 Gmail 冇即時 Push（只支援手動或定時擷取），所以用 Google 官方免費 Apps Script 每 5 分鐘喺雲端掃一次 Gmail 最穩：鎖機、熄機都照常跑，自動捉 HSBC、PayMe、ZA Bank、恒生、中銀，並按每封信獨立 ID 去重，同標題連收兩封都唔會漏。</p>
        <button type="button" class="primary" id="copyGmailGasBtn" style="width:100%;margin:6px 0">複製 Gmail 自動同步腳本（Apps Script）</button>
        <ol>
          <li>開 <code>script.google.com</code> → 按「新專案」→ 刪走原本內容，貼上啱啱複製嘅腳本並按儲存</li>
          <li>揀函式 <code>syncOneCorpBankEmails</code> 先按一次「執行」，完成 Google 授權</li>
          <li>左邊撳「觸發條件（鬧鐘圖示）」→「新增觸發條件」→ 選 <code>syncOneCorpBankEmails</code>、時間驅動、每 5 分鐘 → 搞掂！</li>
        </ol>
        <p class="hint" style="margin:8px 0 4px"><b>方式 B：iPhone 原生「郵件」自動化</b></p>
        <p class="hint" style="margin:0 0 6px">喺 iPhone「設定 → App → 郵件 → 郵件帳户 → 擷取新資料」將 Gmail 設做「擷取 → 每 15 分鐘」；捷徑條件淨留銀行「寄件人」，中間加「<b>從 內容 取得文字</b>」，最底 POST JSON 填 Key <code>text</code> = 變數「<b>文字</b>」。</p>`;
    }

    return `
      <div class="guide settings-guide-block">
        <p class="hint" style="margin-top:0">真正背景靜默運作，唔會彈出瀏覽器；每筆消費都會先入 Marcus 草稿，等你確認先入帳。</p>
        ${
          token
            ? `<p><small>完整捷徑 URL（已含 Token，直接貼入捷徑即可）：</small><br><code id="scIntakeUrl">${esc(fullEndpoint)}</code></p>
               <div class="btn-grid-2" style="margin-bottom:8px">
                 <button type="button" class="primary" id="copyScUrlBtn">複製完整 URL</button>
                 <button type="button" id="copyScTokBtn">淨複製 Token</button>
               </div>`
            : `<p><small>POST 連結：</small><br><code id="scIntakeUrl">${esc(endpoint)}</code></p>
               <button type="button" class="primary" id="loadScTokBtn" style="width:100%;margin-bottom:8px">顯示並複製完整 URL（需登入）</button>`
        }
        <button type="button" id="testScIntakeBtn" style="width:100%;margin-bottom:4px">實測背景記帳通道（唔寫入正式草稿）</button>
        <p class="hint" id="scTestStatus" style="margin:4px 0 8px"></p>
        <div class="chip-row">
          <button type="button" class="chip ${scGuideTab === "octopus" ? "on" : ""}" data-sc-tab="octopus">八達通／Apple Pay</button>
          <button type="button" class="chip ${scGuideTab === "sms" ? "on" : ""}" data-sc-tab="sms">AlipayHK SMS／銀行</button>
          <button type="button" class="chip ${scGuideTab === "mail" ? "on" : ""}" data-sc-tab="mail">PayMe／銀行郵件</button>
        </div>
        ${stepsHtml}
      </div>
    `;
  }

  function bindPullPendingButton(btnId) {
    const btn = document.getElementById(btnId || "pullPendingBtn");
    if (!btn) return;
    btn.onclick = async () => {
      const orig = btn.dataset.origLabel || btn.textContent;
      btn.dataset.origLabel = orig;
      btn.textContent = "同步緊…";
      btn.disabled = true;
      const count = await pullServerPending(true);
      btn.disabled = false;
      btn.textContent = count > 0 ? `已同步 ${count} 筆 ✓` : "暫無新草稿";
      setTimeout(() => {
        if (btn.isConnected) btn.textContent = orig;
      }, 2000);
    };
  }

  function bindMarcusShortcuts(refresh) {
    document.getElementById("loadScTokBtn")?.addEventListener("click", () => loadOwnerTokens(refresh));
    document.getElementById("copyScUrlBtn")?.addEventListener("click", (e) => {
      const tok = pushUi.tokens?.shortcutToken || "";
      const fullUrl = tok
        ? `${location.origin}/api/shortcut/intake?token=${encodeURIComponent(tok)}`
        : `${location.origin}/api/shortcut/intake`;
      copyText(fullUrl, e.currentTarget, "已複製 URL ✓");
    });
    document.getElementById("copyScTokBtn")?.addEventListener("click", (e) => {
      if (pushUi.tokens?.shortcutToken) copyText(pushUi.tokens.shortcutToken, e.currentTarget);
    });
    const gasBtn = document.getElementById("copyGmailGasBtn");
    if (gasBtn) {
      gasBtn.onclick = async () => {
        const origLabel = gasBtn.textContent;
        if (!pushUi.tokens?.shortcutToken) {
          try {
            pushUi.tokens = await apiJson("/api/shortcut/token");
          } catch {
            // Fall back to placeholder if user is not signed in
          }
        }
        const tok = pushUi.tokens?.shortcutToken || "";
        const fullEndpoint = tok
          ? `${location.origin}/api/shortcut/intake?token=${encodeURIComponent(tok)}`
          : "請貼上你的完整URL";
        const script = [
          `var ONECORP_URL = ${JSON.stringify(fullEndpoint)};`,
          "",
          "function syncOneCorpBankEmails() {",
          "  var props = PropertiesService.getUserProperties();",
          "  var seen = [];",
          "  try { seen = JSON.parse(props.getProperty('seenIds') || '[]'); } catch (e) { seen = []; }",
          "  var seenMap = {};",
          "  for (var k = 0; k < seen.length; k++) seenMap[seen[k]] = true;",
          "  var query = 'newer_than:2d (from:hsbc@notification.hsbc.com.hk OR from:no-reply@secure-app.payme.hsbc.com.hk OR from:payme.hsbc.com.hk OR from:za.group OR from:zabank.hk OR from:hangseng.com OR from:bochk.com OR subject:\"轉數快\" OR subject:\"FPS\" OR subject:\"過數\" OR subject:\"Fund transfer\")';",
          "  var threads = GmailApp.search(query, 0, 20);",
          "  var cutoffMs = Date.now() - 48 * 60 * 60 * 1000;",
          "  var added = false;",
          "  for (var i = 0; i < threads.length; i++) {",
          "    var msgs = threads[i].getMessages();",
          "    for (var j = 0; j < msgs.length; j++) {",
          "      var m = msgs[j];",
          "      var id = m.getId();",
          "      if (seenMap[id]) continue;",
          "      if (m.getDate().getTime() < cutoffMs) continue;",
          "      var payload = {",
          "        text: (m.getSubject() || '') + '\\n' + (m.getPlainBody() || '').slice(0, 3500),",
          "        source: 'Gmail 自動同步',",
          "      };",
          "      var res = UrlFetchApp.fetch(ONECORP_URL, {",
          "        method: 'post',",
          "        contentType: 'application/json',",
          "        payload: JSON.stringify(payload),",
          "        muteHttpExceptions: true,",
          "      });",
          "      var code = res.getResponseCode();",
          "      if (code >= 200 && code < 300) {",
          "        seen.push(id);",
          "        seenMap[id] = true;",
          "        added = true;",
          "      }",
          "    }",
          "  }",
          "  if (added) {",
          "    props.setProperty('seenIds', JSON.stringify(seen.slice(-200)));",
          "  }",
          "}",
        ].join("\n");
        copyText(script, gasBtn, "已複製 Gmail 同步腳本 ✓");
        setTimeout(() => {
          if (gasBtn.isConnected && gasBtn.textContent === "已複製 Gmail 同步腳本 ✓") {
            gasBtn.textContent = origLabel;
          }
        }, 2500);
      };
    }
    const testBtn = document.getElementById("testScIntakeBtn");
    if (testBtn) {
      testBtn.onclick = async () => {
        const st = document.getElementById("scTestStatus");
        testBtn.disabled = true;
        if (st) st.textContent = "正在測試 /api/shortcut/intake 通道與解析器…";
        try {
          if (!pushUi.tokens?.shortcutToken) {
            pushUi.tokens = await apiJson("/api/shortcut/token");
          }
          const tok = pushUi.tokens?.shortcutToken || "";
          const res = await fetch(`/api/shortcut/intake?token=${encodeURIComponent(tok)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dryRun: true,
              text: "[AlipayHK] 您已於 7-Eleven 成功支付 HK$32.50。",
              source: "通道測試",
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
          const p = data.parsed || {};
          const cloudTxt = data.firestoreQueueReady ? "已接通" : "本機模式";
          if (st) st.textContent = `通道正常（已核實 Token）｜解析測試：${p.merchant || "—"} HK$${Number(p.amount || 0).toFixed(2)}（未寫入正式草稿）｜Firestore 雲端佇列：${cloudTxt}`;
        } catch (err) {
          if (st) st.textContent = `通道測試失敗：${err?.message || "請確認已登入雲端帳號後再試。"}`;
        } finally {
          if (testBtn.isConnected) testBtn.disabled = false;
        }
      };
    }
    bindPullPendingButton("pullPendingBtn");
    document.querySelectorAll("[data-sc-tab]").forEach((b) => {
      b.onclick = () => {
        scGuideTab = b.dataset.scTab;
        refresh();
      };
    });
  }

  async function ocrReceiptFile(file) {
    const b64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("讀取圖片失敗"));
      reader.readAsDataURL(file);
    });
    if (!pushUi.tokens?.shortcutToken) {
      pushUi.tokens = await apiJson("/api/shortcut/token");
    }
    const res = await fetch("/api/shortcut/intake", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-OneCorp-Token": pushUi.tokens.shortcutToken,
      },
      body: JSON.stringify({
        imageBase64: b64,
        mimeType: file.type || "image/jpeg",
        source: "截圖 AI 識別",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "截圖識別失敗");
    await pullServerPending(true);
    return data;
  }

  /* ---- Ryan Apple Health UI (daily view + backdating/editing any date) ---- */
  let hlUi = { selectedDate: "", openEditor: false };
  function hkDateShift(daysAgo) {
    return new Date(Date.now() + 8 * 3600 * 1000 - daysAgo * 86400000).toISOString().slice(0, 10);
  }

  function ryanHealthHtml(healthLogs, fitnessMap, today) {
    const h = (healthLogs && healthLogs[today]) || {};
    const done = Boolean(fitnessMap && fitnessMap[today]);
    const editDate = /^\d{4}-\d{2}-\d{2}$/.test(hlUi.selectedDate) ? hlUi.selectedDate : today;
    const eh = (healthLogs && healthLogs[editDate]) || {};
    const eDone = Boolean(fitnessMap && fitnessMap[editDate]);
    const hasEditData = Boolean(
      (healthLogs && healthLogs[editDate]) || (fitnessMap && fitnessMap[editDate])
    );
    const recentDates = Array.from(
      new Set([
        ...Object.keys(healthLogs || {}),
        ...Object.keys(fitnessMap || {}).filter((k) => fitnessMap[k]),
      ])
    )
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
      .reverse()
      .slice(0, 14);
    const d0 = today;
    const d1 = hkDateShift(1);
    const d2 = hkDateShift(2);

    return `
      <div class="card">
        <div class="gmp-sec-head">
          <h3>Coach Ryan 健身健康</h3>
          <button type="button" id="pullHealthBtn" class="compact-btn">同步健康</button>
        </div>
        <div class="stat-row" style="margin:8px 0 12px">
          <div class="stat"><b>${h.steps !== null && h.steps !== undefined ? Number(h.steps).toLocaleString() : "—"}</b><span>今日步數</span></div>
          <div class="stat"><b>${h.activeKcal !== null && h.activeKcal !== undefined ? h.activeKcal : "—"}</b><span>活動千卡</span></div>
          <div class="stat"><b>${h.weightKg !== null && h.weightKg !== undefined ? h.weightKg + " kg" : "—"}</b><span>體重</span></div>
        </div>
        ${h.sleepHours || h.workoutMinutes ? `<div class="kv"><span>睡眠／運動</span><b>${h.sleepHours ? h.sleepHours + " 小時" : "—"}｜${h.workoutMinutes ? h.workoutMinutes + " 分鐘" : "—"}</b></div>` : ""}
        <p style="margin-top:10px">今日建議：快走 20 分鐘＋深蹲 3 組。夜晚 20:00 習慣 check。</p>
        <button type="button" class="${done ? "approve" : "primary"}" id="fitBtn2" style="width:100%">${done ? "今日已打卡 ✓" : "完成今日打卡"}</button>
        <p class="hint">累計打卡：${Object.keys(fitnessMap || {}).filter((k) => fitnessMap[k]).length} 日${h.syncedAt ? `｜最近同步：${esc(h.syncedAt)}` : ""}。</p>

        <details class="conv" id="hlEditDetails" style="margin-top:8px" ${hlUi.openEditor ? "open" : ""}>
          <summary>補記／修改任何日子健康數據（目前：${esc(editDate === today ? "今日 " + editDate : editDate)}）</summary>
          <div class="chip-row" style="margin-top:8px">
            <button type="button" class="chip ${editDate === d0 ? "on" : ""}" data-hl-preset="${esc(d0)}">今日</button>
            <button type="button" class="chip ${editDate === d1 ? "on" : ""}" data-hl-preset="${esc(d1)}">尋日</button>
            <button type="button" class="chip ${editDate === d2 ? "on" : ""}" data-hl-preset="${esc(d2)}">前日</button>
          </div>
          <label><small>揀選日期（支援補記／改任何過去日子）</small><input id="hlDate" type="date" value="${esc(editDate)}"></label>
          <div class="be-sim-grid" style="margin-top:6px">
            <label><small>步數</small><input id="hlSteps" type="number" inputmode="numeric" placeholder="例：8500" value="${esc(eh.steps ?? "")}"></label>
            <label><small>活動卡路里 (kcal)</small><input id="hlKcal" type="number" inputmode="decimal" placeholder="例：420" value="${esc(eh.activeKcal ?? "")}"></label>
            <label><small>體重 (kg)</small><input id="hlWeight" type="number" step="0.1" inputmode="decimal" placeholder="例：70.5" value="${esc(eh.weightKg ?? "")}"></label>
            <label><small>睡眠 (小時)</small><input id="hlSleep" type="number" step="0.1" inputmode="decimal" placeholder="例：7.5" value="${esc(eh.sleepHours ?? "")}"></label>
          </div>
          <div class="form-grid-2" style="margin:6px 0 8px">
            <label style="margin:0"><small>運動分鐘</small><input id="hlWorkMin" type="number" inputmode="numeric" placeholder="例：30" value="${esc(eh.workoutMinutes ?? "")}"></label>
            <label style="margin:0"><small>當日運動打卡</small>
              <select id="hlDone">
                <option value="1" ${eDone ? "selected" : ""}>已打卡 ✓</option>
                <option value="0" ${!eDone ? "selected" : ""}>未打卡</option>
              </select>
            </label>
          </div>
          <div class="btn-grid-2">
            <button type="button" class="primary" id="hlSaveBtn" ${hasEditData ? "" : 'style="grid-column:1/-1"'}>儲存 ${esc(editDate)} 數據</button>
            ${hasEditData ? `<button type="button" class="danger-ghost" id="hlDelBtn">刪除當日紀錄</button>` : ""}
          </div>
        </details>

        ${
          recentDates.length
            ? `<details class="conv" style="margin-top:12px">
                <summary>最近 14 日健康記錄（${recentDates.length} 日・撳開檢視或修改）</summary>
                <div style="margin-top:6px">` +
              recentDates
                .map((d) => {
                  const x = (healthLogs && healthLogs[d]) || {};
                  const dk = Boolean(fitnessMap && fitnessMap[d]);
                  const parts = [];
                  if (x.steps !== null && x.steps !== undefined) parts.push(Number(x.steps).toLocaleString() + " 步");
                  if (x.activeKcal !== null && x.activeKcal !== undefined) parts.push(`${x.activeKcal} kcal`);
                  if (x.weightKg !== null && x.weightKg !== undefined) parts.push(`${x.weightKg}kg`);
                  if (x.sleepHours !== null && x.sleepHours !== undefined) parts.push(`瞓 ${x.sleepHours}h`);
                  if (dk) parts.push("已打卡 ✓");
                  return `<div class="ledger-row">
                    <div class="ledger-info">
                      <div class="ledger-line"><b>${esc(d)}</b>${d === today ? ' <span class="ledger-tag">今日</span>' : ""}</div>
                      <small class="ledger-sub">${esc(parts.join("・") || "未有數值")}</small>
                    </div>
                    <div class="ledger-actions">
                      <button type="button" class="mini-btn" data-hl-edit="${esc(d)}">改</button>
                    </div>
                  </div>`;
                })
                .join("") +
              `</div></details>`
            : ""
        }
      </div>
    `;
  }

  function ryanHealthGuideHtml() {
    const token = pushUi.tokens?.shortcutToken || "";
    const endpoint = `${location.origin}/api/health/sync`;
    return `
      <div class="guide settings-guide-block">
        <p class="hint" style="margin-top:0">透過 iPhone 內置「捷徑」每日定時讀取 Apple Health 並靜默上傳俾 Coach Ryan，完全免費。</p>
        ${
          token
            ? `<p><small>完整健康同步 URL（已含 Token，一鍵複製貼入捷徑）：</small><br><code>${esc(`${endpoint}?token=${encodeURIComponent(token)}`)}</code></p>
               <div class="btn-grid-2" style="margin-bottom:8px">
                 <button type="button" class="primary" id="copyHlUrlBtn">複製完整 URL</button>
                 <button type="button" id="copyHlTokBtn">淨複製 Token</button>
               </div>`
            : `<p><small>健康同步 POST 連結：</small><br><code>${esc(endpoint)}</code></p>
               <button type="button" id="loadHlTokBtn" style="width:100%;margin-bottom:8px">顯示並複製完整 URL（需登入）</button>`
        }
        <ol>
          <li>開「捷徑」→「自動化」→「＋」→ 揀<b>「特定時間」</b>（例如每晚 20:00）→ 開啟「自動化」</li>
          <li>加入動作<b>「尋找健康樣本（Find Health Samples）」</b>，分別搵今日「步數」、「活動能量」、「體重」</li>
          <li>加入<b>「取得 URL 內容」</b>→ 貼上上面<b>完整 URL（已含 Token）</b> → 方式 <b>POST</b></li>
          <li>JSON 內文填 <code>steps</code>、<code>activeKcal</code>、<code>weightKg</code>、<code>sleepHours</code> → 每日自動同步俾 Ryan！</li>
        </ol>
      </div>
    `;
  }

  function bindRyanHealthGuide(refresh) {
    document.getElementById("loadHlTokBtn")?.addEventListener("click", () => loadOwnerTokens(refresh));
    document.getElementById("copyHlUrlBtn")?.addEventListener("click", (e) => {
      const tok = pushUi.tokens?.shortcutToken || "";
      const fullUrl = tok
        ? `${location.origin}/api/health/sync?token=${encodeURIComponent(tok)}`
        : `${location.origin}/api/health/sync`;
      copyText(fullUrl, e.currentTarget, "已複製 URL ✓");
    });
    document.getElementById("copyHlTokBtn")?.addEventListener("click", (e) => {
      if (pushUi.tokens?.shortcutToken) copyText(pushUi.tokens.shortcutToken, e.currentTarget);
    });
  }

  function bindRyanHealth(healthLogs, saveHealthLogs, toggleTodayFitness, today, refresh, setFitnessDate) {
    bindPullPendingButton("pullHealthBtn");
    document.getElementById("fitBtn2")?.addEventListener("click", () => {
      toggleTodayFitness();
      refresh();
    });
    document.getElementById("hlEditDetails")?.addEventListener("toggle", (e) => {
      hlUi.openEditor = Boolean(e.currentTarget.open);
    });
    document.querySelectorAll("[data-hl-preset]").forEach((b) => {
      b.onclick = () => {
        hlUi.selectedDate = b.dataset.hlPreset || today;
        hlUi.openEditor = true;
        refresh();
      };
    });
    document.getElementById("hlDate")?.addEventListener("change", (e) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
        hlUi.selectedDate = e.target.value;
        hlUi.openEditor = true;
        refresh();
      }
    });
    document.querySelectorAll("[data-hl-edit]").forEach((b) => {
      b.onclick = () => {
        hlUi.selectedDate = b.dataset.hlEdit || today;
        hlUi.openEditor = true;
        refresh();
        document.getElementById("hlEditDetails")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
    });
    document.getElementById("hlSaveBtn")?.addEventListener("click", () => {
      const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(document.getElementById("hlDate")?.value || "")
        ? document.getElementById("hlDate").value
        : (hlUi.selectedDate || today);
      const readNum = (id) => {
        const v = document.getElementById(id)?.value;
        if (v === "" || v === undefined || v === null) return null;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? n : null;
      };
      healthLogs[targetDate] = {
        date: targetDate,
        steps: readNum("hlSteps"),
        activeKcal: readNum("hlKcal"),
        weightKg: readNum("hlWeight"),
        sleepHours: readNum("hlSleep"),
        workoutMinutes: readNum("hlWorkMin"),
        syncedAt: new Date().toLocaleString("zh-HK"),
      };
      saveHealthLogs(healthLogs);
      if (typeof setFitnessDate === "function") {
        setFitnessDate(targetDate, document.getElementById("hlDone")?.value === "1");
      }
      hlUi.selectedDate = targetDate;
      hlUi.openEditor = false;
      refresh();
    });
    document.getElementById("hlDelBtn")?.addEventListener("click", (e) => {
      const btn = e.currentTarget;
      const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(document.getElementById("hlDate")?.value || "")
        ? document.getElementById("hlDate").value
        : (hlUi.selectedDate || today);
      if (btn.dataset.armed !== "1") {
        btn.dataset.armed = "1";
        btn.textContent = "再撳確認刪除";
        return;
      }
      delete healthLogs[targetDate];
      saveHealthLogs(healthLogs);
      if (typeof setFitnessDate === "function") setFitnessDate(targetDate, false);
      hlUi.openEditor = false;
      refresh();
    });
  }

  /* ---- Background Pending Queue Pull (runs on owner login / manual tap) ---- */
  async function pullServerPending(forceRefresh) {
    if (typeof window.__onecorpIsVerifiedOwner !== "function" || !window.__onecorpIsVerifiedOwner()) return 0;
    try {
      const data = await apiJson("/api/shortcut/pending");
      const newDrafts = Array.isArray(data.drafts) ? data.drafts : [];
      const newHealth = data.health && typeof data.health === "object" ? data.health : {};
      const healthDates = Object.keys(newHealth);
      const serverPaper = data.paperPortfolio && typeof data.paperPortfolio === "object" ? data.paperPortfolio : null;
      const serverDailyBazi = data.lastDailyBazi && typeof data.lastDailyBazi === "object" ? data.lastDailyBazi : null;
      const newAutoTasks = Array.isArray(data.autonomousTasks) ? data.autonomousTasks : [];
      const newActivity = Array.isArray(data.activityFeed) ? data.activityFeed : [];
      const recentActivity = Array.isArray(data.recentActivity) ? data.recentActivity : [];
      const mergedActivities = newActivity.length || recentActivity.length ? [...newActivity, ...recentActivity] : [];
      let mergedCount = 0;

      if (newDrafts.length && typeof window.__onecorpMergePendingDrafts === "function") {
        mergedCount += window.__onecorpMergePendingDrafts(newDrafts);
      }
      if (healthDates.length && typeof window.__onecorpMergePendingHealth === "function") {
        window.__onecorpMergePendingHealth(newHealth);
        mergedCount += healthDates.length;
      }
      if (serverPaper && typeof window.__onecorpMergePendingPaper === "function") {
        if (window.__onecorpMergePendingPaper(serverPaper)) mergedCount += 1;
      }
      if (serverDailyBazi && typeof window.__onecorpMergeDailyBazi === "function") {
        if (window.__onecorpMergeDailyBazi(serverDailyBazi)) mergedCount += 1;
      }
      if ((newAutoTasks.length || mergedActivities.length) && typeof window.__onecorpMergeAutonomous === "function") {
        mergedCount += window.__onecorpMergeAutonomous(newAutoTasks, mergedActivities);
      }

      if (newDrafts.length || healthDates.length || serverPaper || serverDailyBazi || newAutoTasks.length || newActivity.length) {
        await apiJson("/api/shortcut/ack", {
          method: "POST",
          body: {
            draftIds: newDrafts.map((d) => d.id),
            healthDates,
            ackPaper: Boolean(serverPaper),
            ...(serverDailyBazi?.targetDate ? { ackDailyBaziDate: serverDailyBazi.targetDate } : {}),
            taskIds: newAutoTasks.map((t) => t.id),
            activityIds: newActivity.map((a) => a.id),
          },
        });
      }

      if ((forceRefresh || mergedCount > 0) && typeof window.__onecorpRenderAll === "function") {
        window.__onecorpRenderAll();
      }
      return mergedCount;
    } catch {
      return 0;
    }
  }

  let lastResumeSyncAt = 0;
  async function healServerPushAndReminders(forcePull) {
    if (typeof window.__onecorpIsVerifiedOwner !== "function" || !window.__onecorpIsVerifiedOwner()) return;
    lastResumeSyncAt = Date.now();
    try {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.ready : null;
      if (reg && reg.pushManager) {
        const sub = await reg.pushManager.getSubscription();
        pushUi.subscribed = Boolean(sub);
        if (sub) {
          await apiJson("/api/push/subscribe", {
            method: "POST",
            body: { subscription: sub.toJSON() },
          }).catch(() => {});
        }
      }
    } catch {
      // Ignore SW check error
    }
    await pullServerPending(Boolean(forcePull));
    await syncRemindersToServer().catch(() => {});
    if (typeof window.__onecorpAutoRefreshVanceToday === "function") {
      window.__onecorpAutoRefreshVanceToday().catch(() => {});
    }
    if (typeof window.__onecorpSyncEvelynLive === "function") {
      window.__onecorpSyncEvelynLive().catch(() => {});
    }
  }

  window.addEventListener("onecorp-auth-ready", async () => {
    loadOwnerTokens(null).catch(() => {});
    await healServerPushAndReminders(true);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - lastResumeSyncAt < 3 * 60 * 1000) return;
    healServerPushAndReminders(true).catch(() => {});
  });

  function openQuickBusLookup(route, stopKeyword) {
    const cleanRoute = String(route || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 8);
    busUi.formOpen = true;
    busUi.scheduleExpanded = false;
    busUi.companyFilter = "ALL";
    busUi.routeInput = cleanRoute;
    busUi.stopFilter = String(stopKeyword || "").trim().slice(0, 30);
    busUi.directions = [];
    busUi.selectedDir = null;
    busUi.stops = [];
    busUi.selectedStopId = "";
    busUi.quickEta = null;
    busUi.error = "";
    busUi.status = cleanRoute
      ? `已交由 Nathan 幫你一次性即查 ${cleanRoute} 實時班次（唔會自動記線）。`
      : "已打開 Nathan 即查巴士班次面板（唔會自動記線）。";
    busUi.pendingAutoSearch = Boolean(cleanRoute);
    if (typeof window.__onecorpOpenToolTab === "function") {
      window.__onecorpOpenToolTab("trip");
    }
  }

  async function enablePushAndSend(payload) {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      return { ok: false, message: "請先將 OneCorp 加入手機主畫面（Safari 分享 → 加入主畫面），再由主畫面圖示打開就可以啟用推送。" };
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        return { ok: false, message: "未獲通知權限，請喺手機「設定 → 通知 → OneCorp」開啟允許通知。" };
      }
      const reg = await navigator.serviceWorker.ready;
      await reg.update().catch(() => {});
      const { publicKey } = await apiJson("/api/push/vapid-public-key");
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      await apiJson("/api/push/subscribe", {
        method: "POST",
        body: { subscription: sub.toJSON() },
      });
      await syncRemindersToServer().catch(() => {});
      pushUi.subscribed = true;
      pushUi.serverStatusAt = 0;
      if (typeof window.__onecorpSavePushPrefs === "function") {
        const prevPrefs = typeof window.__onecorpGetPushPrefs === "function" ? (window.__onecorpGetPushPrefs() || {}) : {};
        window.__onecorpSavePushPrefs({ ...prevPrefs, enabled: true, updatedAt: new Date().toISOString() });
      }
      if (payload && (payload.title || payload.body)) {
        const sendRes = await apiJson("/api/push/send", {
          method: "POST",
          body: {
            title: payload.title || "OneCorp 同事提醒",
            body: payload.body || "同事推送咗最新提醒俾你！",
            url: payload.url || "/",
            delayMinutes: Number(payload.delayMinutes) || 0,
          },
        });
        if (sendRes.scheduled) {
          return { ok: true, message: `已開啟手機通知並預約喺 ${sendRes.mins} 分鐘後（約 ${sendRes.hkDueStr}）推送 ✓` };
        }
        return { ok: true, message: `已開啟手機通知並即刻送達（${sendRes.sent || 1} 部裝置）✓` };
      }
      return { ok: true, message: "已成功連接手機通知中心 ✓" };
    } catch (err) {
      return { ok: false, message: "開啟或推送失敗：" + (err?.message || "請稍後再試") };
    }
  }

  /* ---- Public Export ---- */
  window.OneCorpFeatures = {
    clairePlacesHtml,
    bindClairePlaces,
    nathanRouteHtml,
    bindNathanRoute,
    openQuickBusLookup,
    calendarHtml,
    bindCalendar,
    openCalendarEventSheet,
    pushAndCronCardHtml,
    bindPushAndCronCard,
    enablePushAndSend,
    lucasStudioHtml,
    bindLucasStudio,
    marcusShortcutsGuideHtml,
    bindMarcusShortcuts,
    bindPullPendingButton,
    ocrReceiptFile,
    ryanHealthHtml,
    ryanHealthGuideHtml,
    bindRyanHealthGuide,
    bindRyanHealth,
    syncRemindersToServer,
    pullServerPending,
    reportMapsQuotaExceeded,
    hkTodayIso,
  };
})();
