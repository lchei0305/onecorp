import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut,
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  initializeFirestore,
  doc,
  collection,
  query,
  where,
  limit,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

const ALLOWED_OWNER_EMAILS = new Set([
  'alexlamchei@gmail.com',
  'alex35.lch@gmail.com',
]);

function isAllowedEmail(email) {
  return ALLOWED_OWNER_EMAILS.has(String(email || '').trim().toLowerCase());
}

const ALLOWED_KEYS = new Set([
  'tasks',
  'drafts',
  'expenses',
  'watch',
  'duties',
  'fitness',
  'episodes',
  'memory',
  'showPlates',
  'dutyRan',
  'holdings',
  'calendar',
  'commuteAlerts',
  'healthLogs',
  'pushPrefs',
  'agentMemories',
  'paperPortfolio',
  'baziProfile',
  'activityFeed',
]);

const LIST_LIMITS = {
  tasks: 200,
  drafts: 200,
  expenses: 500,
  watch: 100,
  duties: 30,
  episodes: 100,
  holdings: 100,
  calendar: 300,
  commuteAlerts: 20,
  agentMemories: 60,
  activityFeed: 80,
};

const MAP_LIMITS = {
  fitness: 400,
  dutyRan: 500,
  healthLogs: 400,
  pushPrefs: 20,
  paperPortfolio: 40,
  baziProfile: 40,
};

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

let firebaseApp = null;
let auth = null;
let db = null;
let activeUid = null;
const existingCloudKeys = new Set();
const lastSyncedJson = new Map();
const pendingTimers = new Map();

// Google Workspace Gmail read-only scope (strictly in-memory token cache — never stored in localStorage/sessionStorage)
const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];
let cachedGmailAccessToken = null;
let cachedGmailTokenExpMs = 0;

function clearCachedGmailToken() {
  cachedGmailAccessToken = null;
  cachedGmailTokenExpMs = 0;
}

function buildGoogleGmailProvider(loginHintEmail) {
  const provider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }
  const params = { prompt: 'consent' };
  const hint = String(loginHintEmail || '').trim();
  if (hint) params.login_hint = hint;
  provider.setCustomParameters(params);
  return provider;
}

function stripUndefined(val) {
  if (val === undefined) return null;
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefined(item));
  }
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (v !== undefined) {
      out[k] = stripUndefined(v);
    }
  }
  return out;
}

function sanitizeValueForKey(key, raw) {
  if (!ALLOWED_KEYS.has(key)) return null;

  if (key === 'showPlates') {
    return Boolean(raw);
  }

  if (key === 'memory') {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
      avoid: String(src.avoid ?? '').slice(0, 500),
      budget: String(src.budget ?? '').slice(0, 200),
      style: String(src.style ?? '').slice(0, 500),
    };
  }

  if (key in LIST_LIMITS) {
    const arr = Array.isArray(raw) ? raw : [];
    const maxLen = LIST_LIMITS[key];
    return arr
      .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
      .slice(0, maxLen)
      .map((item) => stripUndefined(item));
  }

  if (key in MAP_LIMITS) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const maxKeys = MAP_LIMITS[key];
    const entries = Object.entries(src).slice(0, maxKeys);
    const out = {};
    for (const [k, v] of entries) {
      if (v !== undefined) out[k] = stripUndefined(v);
    }
    return out;
  }

  return null;
}

function handleFirestoreError(error, operationType, path) {
  const user = auth?.currentUser || null;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function formatAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Firebase 尚未開啟 Email/Password 登入：請到 Firebase Console → Authentication → Sign-in method 啟用「電子郵件/密碼」。';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Email 或密碼不正確，請再檢查。';
  }
  if (code === 'auth/email-already-in-use') {
    return '呢個 Email 已經註冊過，可以直接撳「登入」。';
  }
  if (code === 'auth/weak-password') {
    return '密碼至少需要 6 個字元。';
  }
  if (code === 'auth/invalid-email') {
    return 'Email 格式不正確。';
  }
  if (code === 'auth/too-many-requests') {
    return '嘗試次數過多，請稍後再試。';
  }
  return err instanceof Error ? err.message : String(err);
}

window.__onecorpIsVerifiedOwner = () => false;

function updateAuthUI(user, note) {
  const verifiedOwner = Boolean(user && user.emailVerified && isAllowedEmail(user.email));
  window.__onecorpUser = user
    ? { uid: user.uid, email: user.email || '', verified: Boolean(user.emailVerified) }
    : null;
  window.__onecorpIsVerifiedOwner = () => verifiedOwner;
  const stateEl = document.querySelector('#authState');
  const badgeEl = document.querySelector('#modeBadge');
  if (badgeEl) {
    badgeEl.textContent = user && user.emailVerified ? '雲端模式' : '本機模式';
  }
  if (stateEl) {
    if (note) {
      stateEl.textContent = note;
    } else if (user && user.emailVerified) {
      stateEl.textContent = `已登入：${user.email || user.uid}，資料同步 Firestore。`;
    } else if (user) {
      stateEl.textContent = `已登入 ${user.email || ''}，但未完成電郵驗證：請去收件箱撳驗證連結，再撳「登入」刷新狀態。`;
    } else {
      stateEl.textContent = '已鎖定只限擁有人帳號登入：未登入時資料存本機，驗證登入後同步 Firestore 並啟用後端服務。';
    }
  }
}

async function testConnection() {
  if (!db) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

async function writeKeyToFirestore(uid, key, value) {
  if (!db || !uid || !ALLOWED_KEYS.has(key)) return;
  const cleanValue = sanitizeValueForKey(key, value);
  const serialized = JSON.stringify(cleanValue);
  if (lastSyncedJson.get(key) === serialized) return;

  const docPath = `users/${uid}/data/${key}`;
  const ref = doc(db, 'users', uid, 'data', key);

  if (existingCloudKeys.has(key)) {
    try {
      await updateDoc(ref, {
        value: cleanValue,
        updatedAt: serverTimestamp(),
      });
      lastSyncedJson.set(key, serialized);
      return;
    } catch (err) {
      if (err?.code !== 'not-found') {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      }
      existingCloudKeys.delete(key);
    }
  }

  try {
    await setDoc(ref, {
      ownerId: uid,
      key,
      value: cleanValue,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    existingCloudKeys.add(key);
    lastSyncedJson.set(key, serialized);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

function scheduleFirestoreSync(key, value) {
  const user = auth?.currentUser;
  const uid = user?.uid;
  if (!uid || !user?.emailVerified || !isAllowedEmail(user?.email) || !ALLOWED_KEYS.has(key)) {
    return Promise.resolve();
  }

  if (pendingTimers.has(key)) {
    clearTimeout(pendingTimers.get(key));
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingTimers.delete(key);
      writeKeyToFirestore(uid, key, value)
        .catch(() => {})
        .finally(resolve);
    }, 300);
    pendingTimers.set(key, timer);
  });
}

async function hydrateUserData(user) {
  const uid = user.uid;
  const colPath = `users/${uid}/data`;
  const q = query(
    collection(db, 'users', uid, 'data'),
    where('ownerId', '==', uid),
    limit(30)
  );

  let snap;
  try {
    snap = await getDocs(q);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
  }

  if (activeUid !== uid) return;

  existingCloudKeys.clear();
  lastSyncedJson.clear();

  const cloudData = {};
  snap.forEach((docSnap) => {
    const id = docSnap.id;
    const data = docSnap.data();
    if (!ALLOWED_KEYS.has(id) || data?.ownerId !== uid) return;
    existingCloudKeys.add(id);
    const clean = sanitizeValueForKey(id, data.value);
    lastSyncedJson.set(id, JSON.stringify(clean));
    cloudData[id] = clean;
  });

  if (Object.keys(cloudData).length > 0) {
    if (typeof window.__onecorpHydrateFromCloud === 'function') {
      window.__onecorpHydrateFromCloud(cloudData);
    }
    return;
  }

  for (const key of ALLOWED_KEYS) {
    try {
      const raw = localStorage.getItem('onecorp:' + key);
      if (raw === null) continue;
      const parsed = JSON.parse(raw);
      await writeKeyToFirestore(uid, key, parsed);
    } catch {
      // Ignore malformed local entries during initial seed
    }
  }
}

const FIREBASE_CFG_CACHE_KEY = 'onecorp:fbcfg:v1';

async function loadFirebaseConfig() {
  const inline = window.__ONECORP_FIREBASE_CONFIG__;
  if (inline && typeof inline === 'object' && inline.projectId && inline.apiKey) {
    try {
      localStorage.setItem(FIREBASE_CFG_CACHE_KEY, JSON.stringify(inline));
    } catch {
      // Ignore storage quota errors
    }
    return inline;
  }

  const endpoints = ['/firebase-applet-config.json', '/api/firebase-config'];
  const delays = [0, 400, 1000];
  let lastStatus = '';

  for (let attempt = 0; attempt < delays.length; attempt++) {
    if (delays[attempt] > 0) {
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!res.ok) {
          lastStatus = `${url} (${res.status})`;
          continue;
        }
        const cfg = await res.json();
        if (cfg && typeof cfg === 'object' && cfg.projectId && cfg.apiKey) {
          try {
            localStorage.setItem(FIREBASE_CFG_CACHE_KEY, JSON.stringify(cfg));
          } catch {
            // Ignore storage quota errors
          }
          return cfg;
        }
      } catch (err) {
        lastStatus = err instanceof Error ? err.message : String(err);
      }
    }
  }

  try {
    const cached = JSON.parse(localStorage.getItem(FIREBASE_CFG_CACHE_KEY) || 'null');
    if (cached && typeof cached === 'object' && cached.projectId && cached.apiKey) {
      return cached;
    }
  } catch {
    // Ignore malformed cache
  }

  throw new Error(`無法載入 Firebase 設定${lastStatus ? `（${lastStatus}）` : ''}`);
}

async function bootFirebase() {
  const cfg = await loadFirebaseConfig();
  if (!cfg?.projectId || !cfg?.apiKey) {
    throw new Error('Firebase 設定未完成');
  }

  firebaseApp = getApps().length ? getApp() : initializeApp(cfg);
  auth = getAuth(firebaseApp);
  const firestoreSettings = {
    experimentalForceLongPolling: true,
    useFetchStreams: false,
  };
  try {
    db = cfg.firestoreDatabaseId
      ? initializeFirestore(firebaseApp, firestoreSettings, cfg.firestoreDatabaseId)
      : initializeFirestore(firebaseApp, firestoreSettings);
  } catch {
    db = cfg.firestoreDatabaseId
      ? getFirestore(firebaseApp, cfg.firestoreDatabaseId)
      : getFirestore(firebaseApp);
  }

  testConnection();

  window.__onecorpIdToken = async (forceRefresh = false) => {
    if (!auth) return '';
    if (!auth.currentUser && typeof auth.authStateReady === 'function') {
      await Promise.race([
        auth.authStateReady().catch(() => {}),
        new Promise((r) => setTimeout(r, 3500)),
      ]);
    }
    if (!auth.currentUser) return '';
    return auth.currentUser.getIdToken(Boolean(forceRefresh));
  };

  window.__onecorpFirestoreSync = (key, value) => scheduleFirestoreSync(key, value);
  window.__onecorpFlushFirestoreSync = async (key, value) => {
    const user = auth?.currentUser;
    const uid = user?.uid;
    if (!uid || !user?.emailVerified || !isAllowedEmail(user?.email) || !ALLOWED_KEYS.has(key)) {
      return { ok: false, skipped: true, error: '未登入雲端或鍵名無效' };
    }
    if (pendingTimers.has(key)) {
      clearTimeout(pendingTimers.get(key));
      pendingTimers.delete(key);
    }
    try {
      await writeKeyToFirestore(uid, key, value);
      return { ok: true, key };
    } catch (err) {
      return { ok: false, key, error: err instanceof Error ? err.message : String(err) };
    }
  };

  async function activateVerifiedUser(user) {
    if (!user || !user.emailVerified || !isAllowedEmail(user.email)) return;
    if (activeUid === user.uid && window.__onecorpIsVerifiedOwner()) return;
    activeUid = user.uid;
    updateAuthUI(user, `已登入：${user.email || user.uid}，同步緊 Firestore…`);
    try {
      await hydrateUserData(user);
      if (activeUid === user.uid) {
        updateAuthUI(user, `已登入：${user.email || user.uid}，資料已同步 Firestore。`);
        window.dispatchEvent(new CustomEvent('onecorp-auth-ready', { detail: { uid: user.uid, email: user.email } }));
      }
    } catch (err) {
      if (activeUid === user.uid) {
        const msg = err instanceof Error ? err.message : String(err);
        const quotaHit = msg.includes('Quota exceeded') || msg.includes('resource-exhausted');
        updateAuthUI(
          user,
          quotaHit
            ? 'Firestore 今日免費額度已滿，明日（太平洋時間午夜）會重置。'
            : `已登入（${user.email || user.uid}），但 Firestore 同步失敗，請稍後再試。`
        );
      }
    }
  }

  window.__onecorpGmailToken = () => {
    if (!cachedGmailAccessToken || Date.now() >= cachedGmailTokenExpMs) {
      clearCachedGmailToken();
      return '';
    }
    return cachedGmailAccessToken;
  };
  window.__onecorpGmailConnected = () => Boolean(window.__onecorpGmailToken());
  window.__onecorpDisconnectGmail = () => {
    clearCachedGmailToken();
    window.dispatchEvent(new CustomEvent('onecorp-gmail-changed', { detail: { connected: false } }));
  };
  window.__onecorpConnectGmail = async () => {
    const curUser = auth?.currentUser || null;
    const provider = buildGoogleGmailProvider(curUser?.email || 'alexlamchei@gmail.com');
    let result = null;
    try {
      const hasGoogleProvider = Boolean(
        curUser && Array.isArray(curUser.providerData) && curUser.providerData.some((p) => p.providerId === 'google.com')
      );
      if (curUser && hasGoogleProvider) {
        try {
          result = await reauthenticateWithPopup(curUser, provider);
        } catch (reErr) {
          if (reErr?.code === 'auth/popup-closed-by-user' || reErr?.code === 'auth/cancelled-popup-request') {
            throw reErr;
          }
          result = await signInWithPopup(auth, provider);
        }
      } else {
        result = await signInWithPopup(auth, provider);
      }
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked') {
        throw new Error('瀏覽器攔截咗 Google 登入彈窗，請允許彈出視窗再試一次。');
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new Error('已取消 Google 授權視窗。');
      }
      throw new Error(formatAuthError(err));
    }

    const signedUser = result?.user || auth?.currentUser;
    if (!signedUser || !isAllowedEmail(signedUser.email)) {
      clearCachedGmailToken();
      await signOut(auth).catch(() => {});
      throw new Error('此網站只限授權擁有人帳號（alexlamchei@gmail.com）連接 Gmail。');
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || '';
    if (!accessToken) {
      throw new Error('未能取得 Gmail 存取權杖，請再試一次並勾選唯讀檢視 Gmail 權限。');
    }

    cachedGmailAccessToken = accessToken;
    cachedGmailTokenExpMs = Date.now() + 50 * 60 * 1000;
    await activateVerifiedUser(signedUser);
    window.dispatchEvent(new CustomEvent('onecorp-gmail-changed', { detail: { connected: true, email: signedUser.email || '' } }));
    return {
      connected: true,
      email: signedUser.email || '',
    };
  };

  window.__onecorpAuth = async (kind, email, password) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (kind === 'logout') {
      clearCachedGmailToken();
      window.dispatchEvent(new CustomEvent('onecorp-gmail-changed', { detail: { connected: false } }));
      await signOut(auth);
      return { signedIn: false };
    }

    if (!cleanEmail || !cleanPassword) {
      throw new Error('請輸入 Email 同密碼。');
    }

    if (!isAllowedEmail(cleanEmail)) {
      throw new Error('此網站只限授權擁有人帳號使用（不開放其他 Email 註冊或登入）。');
    }

    try {
      if (kind === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, cleanPassword);
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Ignore if throttled
        }
        return {
          signedIn: true,
          email: cred.user.email || cleanEmail,
          needsVerify: !cred.user.emailVerified,
        };
      }
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
      await cred.user.reload();
      await cred.user.getIdToken(true);
      if (!cred.user.emailVerified) {
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Ignore rate limit if already sent recently
        }
      } else {
        await activateVerifiedUser(cred.user);
      }
      return {
        signedIn: true,
        email: cred.user.email || cleanEmail,
        needsVerify: !cred.user.emailVerified,
      };
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  };

  onAuthStateChanged(auth, async (user) => {
    for (const timer of pendingTimers.values()) clearTimeout(timer);
    pendingTimers.clear();

    if (!user) {
      activeUid = null;
      clearCachedGmailToken();
      existingCloudKeys.clear();
      lastSyncedJson.clear();
      updateAuthUI(null);
      window.dispatchEvent(new CustomEvent('onecorp-gmail-changed', { detail: { connected: false } }));
      return;
    }

    if (!isAllowedEmail(user.email)) {
      activeUid = null;
      existingCloudKeys.clear();
      lastSyncedJson.clear();
      await signOut(auth).catch(() => {});
      updateAuthUI(null, '此網站只限授權擁有人帳號使用，已自動登出未授權帳號。');
      return;
    }

    if (!user.emailVerified) {
      try {
        await user.reload();
        if (user.emailVerified) {
          await user.getIdToken(true);
        }
      } catch {
        // Ignore transient network errors during reload
      }
    }

    if (!user.emailVerified) {
      activeUid = null;
      existingCloudKeys.clear();
      lastSyncedJson.clear();
      updateAuthUI(
        user,
        `驗證電郵已寄到 ${user.email}，請去收件箱撳驗證連結，完成後再撳「登入」即可啟用雲端同步同後端 API。`
      );
      return;
    }

    await activateVerifiedUser(user);
  });
}

bootFirebase().catch((err) => {
  console.error('OneCorp Firebase init failed:', err);
});
