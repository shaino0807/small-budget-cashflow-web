const storageKey = "cashflow-map-web-state";
const viewSessionKey = "cashflow-map-active-view";
const workspaceSectionSessionKey = "cashflow-map-workspace-section";
const memberNavSessionKey = "cashflow-map-member-nav";
const monthEditorSessionKey = "cashflow-map-selected-month";
const reportAccessSessionKey = "cashflow-map-report-access";
const inputVersion = "cashflow-input-v2";
const reportVersion = "cashflow-report-v2";
const apiBase = String(window.CASHFLOW_API_BASE || "").replace(/\/$/, "");
const consultationIgUrl = String(window.CONSULTATION_IG_URL || "https://www.instagram.com/chendino080077/");
const consultationLineUrl = String(window.CONSULTATION_LINE_URL || "");
const fullReportPriceTwd = 1500;
const consultationDepositTwd = Math.max(1, Math.round(Number(window.CONSULTATION_DEPOSIT_TWD || 200)));
const consultationFeeTwd = Math.max(1, Math.round(Number(window.CONSULTATION_FEE_TWD || 1500)));
const disclaimer = "本 App 僅供教育與財務規劃參考，不構成任何投資建議、買賣建議或保證報酬。所有投資皆有風險，使用者應自行判斷並承擔投資結果。";
let paymentRuntime = { provider: "linepay", configured: false, environment: "sandbox" };
const monthLabels = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
const monthFields = ["monthlyIncome", "fixedExpense", "insuranceExpense", "loanExpense", "monthlyInvestment"];
const simulationYearOptions = [10, 15, 20, 25, 30];
const availableViews = ["landingView", "dashboardView", "inputView", "freeReportView", "upgradeView", "paidReportView", "simulationView", "calendarView", "databaseView", "adminView"];
const memberNavItems = ["overview", "ledger", "budget", "invest", "report"];
const industryNames = {
  "01": "水泥工業",
  "02": "食品工業",
  "03": "塑膠工業",
  "04": "紡織纖維",
  "05": "電機機械",
  "06": "電器電纜",
  "07": "化學生技醫療",
  "08": "玻璃陶瓷",
  "09": "造紙工業",
  "10": "鋼鐵工業",
  "11": "橡膠工業",
  "12": "汽車工業",
  "14": "建材營造業",
  "15": "航運業",
  "16": "觀光餐旅",
  "17": "金融保險業",
  "18": "貿易百貨業",
  "20": "其他業",
  "21": "化學工業",
  "22": "生技醫療業",
  "23": "油電燃氣業",
  "24": "半導體業",
  "25": "電腦及週邊設備業",
  "26": "光電業",
  "27": "通信網路業",
  "28": "電子零組件業",
  "29": "電子通路業",
  "30": "資訊服務業",
  "31": "其他電子業",
  "32": "文化創意業",
  "33": "農業科技業",
  "34": "電子商務業",
  "35": "綠能環保",
  "36": "數位雲端",
  "37": "運動休閒",
  "38": "居家生活",
  "91": "存託憑證"
};

const defaultState = {
  profile: {
    monthlyIncome: 0,
    fixedExpense: 0,
    insuranceExpense: 0,
    loanExpense: 0,
    cashSavings: 0,
    monthlyInvestment: 0,
    age: 35,
    retirementMonthlyNeed: 30000
  },
  holdings: [],
  monthlyCashflows: {},
  simulationYears: 10,
  paidUnlocked: false,
  consultingUnlocked: false,
  anonymousId: crypto.randomUUID(),
  consent: {
    accepted: false,
    acceptedAt: null,
    contactChannel: "none",
    contactValue: ""
  },
  inputCompletion: {
    profile: {},
    stockAnswers: []
  },
  reportMeta: null,
  payment: {
    lastOrderId: null,
    lastProductType: null,
    lastStatus: null,
    statusToken: null,
    message: ""
  },
  leadProfile: {
    checkType: "cashflow",
    capacity: "5000to10000",
    debtInsurancePressure: "none",
    concern: "saving",
    stockMonthlyBudget: 0,
    stockReason: "price",
    stockDrop: "unsure",
    stockCount: "0",
    stockHorizon: "1year"
  }
};

const sampleState = {
  profile: {
    monthlyIncome: 62000,
    fixedExpense: 28500,
    insuranceExpense: 4200,
    loanExpense: 6500,
    cashSavings: 210000,
    monthlyInvestment: 12000,
    age: 34,
    retirementMonthlyNeed: 36000
  },
  holdings: [
    { ticker: "0056", name: "高股息 ETF", type: "高股息", amount: 180000, lots: [{ price: 36, amount: 100000 }, { price: 38, amount: 80000 }], dividendYield: 6.1, expenseRatio: 0.43, sector: "金融" },
    { ticker: "00878", name: "ESG 高股息", type: "高股息", amount: 160000, lots: [{ price: 21, amount: 90000 }, { price: 23, amount: 70000 }], dividendYield: 5.7, expenseRatio: 0.38, sector: "電子" },
    { ticker: "006208", name: "台股市值型", type: "市值型", amount: 90000, lots: [{ price: 115, amount: 90000 }], dividendYield: 2.3, expenseRatio: 0.15, sector: "半導體" }
  ],
  monthlyCashflows: {},
  simulationYears: 10,
  paidUnlocked: false,
  consultingUnlocked: false,
  anonymousId: crypto.randomUUID(),
  consent: {
    accepted: true,
    acceptedAt: new Date().toISOString(),
    contactChannel: "none",
    contactValue: ""
  },
  inputCompletion: {
    profile: { monthlyIncome: true, fixedExpense: true, cashSavings: true },
    stockAnswers: ["stockReason", "stockDrop", "stockCount", "stockHorizon"]
  },
  reportMeta: null,
  payment: {
    lastOrderId: null,
    lastProductType: null,
    lastStatus: null,
    statusToken: null,
    message: ""
  },
  leadProfile: {
    checkType: "cashflow",
    capacity: "5000to10000",
    debtInsurancePressure: "some",
    concern: "allocation",
    stockMonthlyBudget: 8000,
    stockReason: "learn",
    stockDrop: "hold",
    stockCount: "1to3",
    stockHorizon: "3years"
  }
};

let state = loadState();
let activeView = availableViews.includes(sessionStorage.getItem(viewSessionKey)) ? sessionStorage.getItem(viewSessionKey) : "landingView";
// Preserve the report destination while login/onboarding temporarily shows home.
const lineReportIntentKey = "cashflow.lineReportIntent";
if (new URLSearchParams(location.search).get("from") === "line-menu" && new URLSearchParams(location.search).get("view") === "paidReportView") sessionStorage.setItem(lineReportIntentKey, "paidReportView");
let activeWorkspaceSection = sessionStorage.getItem(workspaceSectionSessionKey) || "householdCashflowSection";
let activeMemberNav = memberNavItems.includes(sessionStorage.getItem(memberNavSessionKey)) ? sessionStorage.getItem(memberNavSessionKey) : "overview";
let upgradeReturnLocation = { view: "freeReportView", section: activeWorkspaceSection };
let premiumData=null, premiumSignature='', premiumTimer=null, premiumEpoch=0, premiumBusy=false;
let memberAccess={role:'member',fullReport:false,status:'free'};
let accessRequest=null, accessUnavailable=false, navigationSequence=0;
let premiumError='', premiumFailedSignature='';
const premiumViews=['paidReportView','simulationView','calendarView'];
function clearPremium() {
  const details=q('#journalDetails');if(details){details.hidden=true;details.innerHTML='';}
  premiumEpoch++;premiumData=null;premiumSignature='';
  premiumError='';premiumFailedSignature='';
  portfolioRuntime?.controller?.abort();
  if(typeof portfolioRuntime!=='undefined')portfolioRuntime={...portfolioRuntime,data:{},signature:null,status:'idle'};
}
async function refreshMemberAccess() {
  if(!authState.authenticated){memberAccess={role:'member',fullReport:false,status:'free'};applyEntitlements([]);return false;}
  if(accessRequest)return accessRequest;
  accessRequest=(async()=>{
    try {
      const result=await apiRequest('/api/users/me/access');
      memberAccess=result.access;accessUnavailable=false;
      if(!memberAccess.fullReport)clearPremium();
      q('#memberAccessNotice').hidden=true;
      q("#memberIdentity").textContent="會員編號："+authState.user.id+"；"+(memberAccess.role==='admin'?'管理員':memberAccess.fullReport?'完整功能已開通，持續有效至撤銷':'免費會員');
      applyEntitlements(memberAccess.fullReport?['full_report']:[]);
      refreshMemberAuthUi();refreshReports();
      return true;
    }catch(error){
      clearPremium();accessUnavailable=true;
      // A transport failure is not evidence that membership was revoked.
      if(error.status===401||error.status===403){
        memberAccess={role:'member',fullReport:false,status:'free'};
        applyEntitlements([]);
        if(error.status===401){authState.authenticated=false;authState.user=null;}
      }
      q('#memberAccessNotice').hidden=false;
      q('#memberAccessNotice span').textContent=error.status===401?'登入已逾時，請重新使用 LINE 登入。':'暫時無法確認會員權限，請重試。';
      refreshMemberAuthUi();refreshReports();
      return false;
    }finally{accessRequest=null;}
  })();
  return accessRequest;
}
function premiumInput() {
  const summary = state.reportMeta?.lineSummary;
  return {profile:state.profile, holdings:state.holdings.filter(h=>h.ticker), simulationYears:state.simulationYears,
    cashflowMonth:summary?.month, monthlySummaries:summary?.monthlySummaries};
}
function schedulePremium() {
  clearTimeout(premiumTimer);
  if(!authState.authenticated||!memberAccess.fullReport||accessUnavailable)return;
  const input=premiumInput();
  const signature=JSON.stringify(input);if(premiumSignature===signature||premiumFailedSignature===signature||premiumBusy)return;
  premiumData=null;premiumError='';
  premiumTimer=setTimeout(async()=>{const epoch=premiumEpoch;premiumBusy=true;
    try{const result=await apiRequest('/api/reports/full',{method:'POST',body:signature});
      if(epoch===premiumEpoch&&memberAccess.fullReport&&signature===JSON.stringify(premiumInput())){premiumData=result.report;premiumSignature=signature;refreshReports();}
    }catch(error){if(epoch===premiumEpoch){
      clearPremium();premiumFailedSignature=signature;
      if(error.status===401||error.status===403){
        memberAccess.fullReport=false;applyEntitlements([]);
        await refreshMemberAccess();
      }else{
        premiumError='完整報告暫時無法載入，請重試。你的開通狀態未變更。';
      }
      refreshReports();
    }}
    finally{premiumBusy=false;if(memberAccess.fullReport&&!premiumData&&premiumFailedSignature!==signature)schedulePremium();}
  },350);
}
async function retryPremium() {
  if(await refreshMemberAccess()){clearPremium();refreshReports();}
}
let authState = {
  configured: false,
  checked: false,
  authenticated: false,
  liffId: null,
  user: null,
  sessionExpiresAt: null
};
let etfDatabase = null;
let snapshotNotice = "";
const etfData = window.CashflowEtfData;
let portfolioRuntime = {generation:0,status:'idle',signature:null,data:{},completed:0,total:0,elapsedMs:0};
let catalogPromise = null;
function ensurePortfolioCatalog() { if(etfDatabase)return Promise.resolve(); return catalogPromise ||= loadEtfDatabase().finally(()=>{catalogPromise=null;}); }
let priceChartTickers = [];
let priceChartMonths = 1;
let priceSelectionInitialized = false;
const etfRequestStates = new Map();
const etfRequestQueue = new Map();
let etfQueueRunning = false;

function queueEtfData(ticker, months = 1, force = false) {
  if (!findEtf(ticker)) return;
  const previous = etfRequestStates.get(ticker);
  if (!force && previous?.months >= months && ["loading", "loaded", "failed"].includes(previous.status)) return;
  etfRequestQueue.set(ticker, Math.max(months, etfRequestQueue.get(ticker) || 0));
  if (!etfQueueRunning) void processEtfQueue();
}

async function processEtfQueue() {
  etfQueueRunning = true;
  try {
    while (etfRequestQueue.size) {
      const [ticker, months] = etfRequestQueue.entries().next().value;
      etfRequestQueue.delete(ticker);
      etfRequestStates.set(ticker, { status: "loading", months });
      renderHoldings(); renderDatabaseView();
      try {
        const {response} = await fetchSavedMarket(`/api/market/etf?ticker=${encodeURIComponent(ticker)}&months=${months}`, `./data/etfs/${encodeURIComponent(ticker)}.json`);
        const payload = await response.json();
        if (!response.ok || !payload.ok || payload.data?.ticker !== ticker) throw new Error(payload.error || "官方資料查詢失敗");
        const data = payload.data;
        const batchId = etfDatabase.metadata?.dataBatch?.batchId;
        if (data.batchId && batchId && data.batchId !== batchId) throw new Error("資料批次已更新，請重新整理以取得一致版本");
        for (const name of ["priceSeries", "holdings", "navSeries"]) {
          etfDatabase[name] ||= { items: [] };
          etfDatabase[name].items = [...(etfDatabase[name].items || []).filter((row) => row.ticker !== ticker), ...(data[name] || [])];
        }
        etfDatabase.distributions = [...(etfDatabase.distributions || []).filter((row) => row.ticker !== ticker), ...(data.distributions || [])];
        etfDatabase.distributionHistory ||= {};
        if (data.distributionHistory) etfDatabase.distributionHistory[ticker] = data.distributionHistory;
        etfDatabase.holdingsCoverage ||= {};
        if (data.holdingsCoverage) etfDatabase.holdingsCoverage[ticker] = data.holdingsCoverage;
        etfRequestStates.set(ticker, { status: "loaded", months, attempts: data.sourceAttempts || [] });
        etfDataQuality = validateEtfDatabase(etfDatabase);
        enrichHoldingsFromDatabase();
      } catch (error) { etfRequestStates.set(ticker, { status: "failed", months, error: error.message }); }
      renderHoldings(); refreshReports();
    }
  } finally { etfQueueRunning = false; }
}

function heldEtfTickers() { return etfData.heldTickers(etfDatabase, state.holdings); }

function yieldText(holding) {
  if (holding.yieldSource !== "official_ttm") return findEtf(holding.ticker) ? "配息資料待補" : "殖利率待確認";
  const savedDate = `保存資料截至 ${holding.yieldAsOf || "日期待確認"}`;
  if (holding.yieldStatus === "non_distributing") return `${savedDate} · 官方確認不配息 · 0%`;
  return `${savedDate} · 近12個月配息殖利率 ${pct(holding.dividendYield, 2)}${holding.yieldStatus === "short_history" ? "（上市未滿一年）" : ""} · 收盤日 ${holding.yieldPriceDate || "—"}`;
}

function yieldCoverageNote(holdings = state.holdings) {
  const missing = holdings.filter((holding) => isEtfHolding(holding) && holdingAmount(holding) > 0 && holding.dividendYield === null);
  return missing.length ? `配息估算未完成：${missing.map((holding) => holding.ticker || "未選標的").join("、")} 缺少完整配息或價格資料；下列金額只計已知部分。` : "依近12個月實際配息試算，未來配息金額尚未確定。";
}
let etfDataQuality = {
  status: "loading",
  errors: [],
  warnings: ["ETF 官方資料庫尚未載入"],
  counts: { etfs: 0, distributions: 0, holdings: 0, stocks: 0, priceSeries: 0, navSeries: 0 }
};
let latestReport = null;
let mobileToastTimer = 0;
let mobileToastBaseStatus = "";

const profileFields = [
  "monthlyIncome",
  "fixedExpense",
  "insuranceExpense",
  "loanExpense",
  "cashSavings",
  "monthlyInvestment",
  "age",
  "retirementMonthlyNeed"
];

const money = new Intl.NumberFormat("zh-TW", {
  style: "currency",
  currency: "TWD",
  maximumFractionDigits: 0
});

const number = new Intl.NumberFormat("zh-TW", {
  maximumFractionDigits: 0
});

latestReport = buildReport();

function loadState() {
  const saved = localStorage.getItem(storageKey);
  if (!saved) return normalizeState(structuredClone(defaultState));
  try {
    const next = normalizeState({ ...structuredClone(defaultState), ...JSON.parse(saved) });
    const access = JSON.parse(sessionStorage.getItem(reportAccessSessionKey) || "null");
    if (next.reportMeta?.reportId && access?.reportId === next.reportMeta.reportId && access.accessCode) {
      next.reportMeta.accessCode = access.accessCode;
    }
    return next;
  } catch {
    return normalizeState(structuredClone(defaultState));
  }
}

function normalizeState(next) {
  next.profile = { ...structuredClone(defaultState.profile), ...(next.profile || {}) };
  next.holdings = Array.isArray(next.holdings) ? next.holdings.map(normalizeHolding) : structuredClone(defaultState.holdings);
  next.monthlyCashflows = normalizeMonthlyCashflows(next.monthlyCashflows, next.profile);
  next.simulationYears = simulationYearOptions.includes(Number(next.simulationYears)) ? Number(next.simulationYears) : 10;
  next.anonymousId = String(next.anonymousId || crypto.randomUUID());
  next.consent = { ...structuredClone(defaultState.consent), ...(next.consent || {}) };
  next.inputCompletion = {
    profile: { ...(next.inputCompletion?.profile || {}) },
    stockAnswers: Array.isArray(next.inputCompletion?.stockAnswers) ? next.inputCompletion.stockAnswers : []
  };
  next.reportMeta = next.reportMeta || null;
  next.payment = { ...structuredClone(defaultState.payment), ...(next.payment || {}) };
  next.paidUnlocked = Array.isArray(next.reportMeta?.entitlements) && next.reportMeta.entitlements.includes("full_report");
  next.consultingUnlocked = Array.isArray(next.reportMeta?.entitlements) && next.reportMeta.entitlements.includes("consultation_deposit");
  next.leadProfile = { ...structuredClone(defaultState.leadProfile), ...(next.leadProfile || {}) };
  return next;
}

function normalizeHolding(holding) {
  const amount = Number(holding.amount || 0);
  const lots = Array.isArray(holding.lots) && holding.lots.length
    ? holding.lots.map((lot) => ({
      ...lot,
      price: Number(lot.price || 0),
      amount: Number(lot.amount || 0),
      source: lot.source === "line" ? "line" : undefined
    }))
    : [{ price: Number(holding.buyPrice || 0), amount }];
  return {
    ...holding,
    ticker: String(holding.ticker || "").trim(),
    amount,
    lots,
    dividendYield: holding.dividendYield === null || holding.dividendYield === undefined || holding.dividendYield === "" ? null : Number(holding.dividendYield)
  };
}

function normalizeMonthlyCashflows(saved, profile) {
  const rows = {};
  for (let month = 1; month <= 12; month++) {
    const source = saved?.[month] || saved?.[String(month)] || {};
    rows[month] = {};
    monthFields.forEach((field) => {
      rows[month][field] = source[field] === "" || source[field] === undefined || source[field] === null
        ? ""
        : Number(source[field]);
    });
  }
  return rows;
}

function persist() {
  const safeState = structuredClone(state);
  safeState.consent.contactValue = "";
  if (safeState.reportMeta) {
    if (safeState.reportMeta.reportId && safeState.reportMeta.accessCode) {
      sessionStorage.setItem(reportAccessSessionKey, JSON.stringify({
        reportId: safeState.reportMeta.reportId,
        accessCode: safeState.reportMeta.accessCode
      }));
    }
    safeState.reportMeta.accessCode = null;
    delete safeState.reportMeta.lineBinding;
  }
  localStorage.setItem(storageKey, JSON.stringify(safeState));
}

function backendAvailable() {
  return Boolean(apiBase) || !location.hostname.endsWith("github.io");
}

function apiUrl(pathname) {
  return `${apiBase}${pathname}`;
}

async function fetchSavedMarket(pathname, staticPath) {
  const api = backendAvailable() ? apiUrl(pathname) : null;
  const crossOrigin = api && new URL(api, location.href).origin !== location.origin;
  const sources = !api ? [staticPath] : crossOrigin ? [staticPath, api] : [api, staticPath];
  for (const [index, source] of sources.entries()) {
    const response = await fetch(source, {cache:"no-cache",credentials:"omit",signal:AbortSignal.timeout(source === api ? 5000 : 10000)}).catch(()=>null);
    if (response?.ok) return {response, fallback:index>0};
  }
  throw new Error("保存資料暫時無法讀取，請稍後重試");
}

async function apiRequest(pathname, options = {}) {
  const { headers = {}, ...rest } = options;
  const response = await fetch(apiUrl(pathname), {
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...headers },
    ...rest
  });
  const payload = await response.json().catch(() => ({ ok: false, error: `HTTP ${response.status}` }));
  if (!response.ok || payload.ok === false) {
    const error=new Error(payload.error || `HTTP ${response.status}`);
    error.status=response.status;
    throw error;
  }
  return payload;
}

function loadLiffSdk() {
  if (window.liff) return Promise.resolve(window.liff);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-line-liff="true"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(window.liff), { once: true });
      existing.addEventListener("error", () => reject(new Error("LINE LIFF 載入失敗")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://static.line-scdn.net/liff/edge/2/sdk.js";
    script.dataset.lineLiff = "true";
    script.onload = () => resolve(window.liff);
    script.onerror = () => reject(new Error("LINE LIFF 載入失敗"));
    document.head.appendChild(script);
  });
}

function applyMemberReport(report) {
  if (!report?.payload?.input) return;
  const payload = report.payload;
  const restoredProfile = payload.input.profile || {};
  state.profile = { ...state.profile, ...restoredProfile };
  state.inputCompletion.profile = {
    ...state.inputCompletion.profile,
    ...(payload.input.inputCompletion?.profile || {})
  };
  ["monthlyIncome", "fixedExpense", "cashSavings"].forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(restoredProfile, field)) state.inputCompletion.profile[field] = true;
  });
  state.holdings = (payload.input.holdings || []).map(normalizeHolding);
  state.monthlyCashflows = normalizeMonthlyCashflows(payload.input.monthlyCashflows, state.profile);
  state.leadProfile = { ...state.leadProfile, ...payload.input.leadProfile };
  state.reportMeta = {
    generatedAt: report.createdAt,
    inputVersion: report.inputVersion,
    reportVersion: report.reportVersion,
    storageStatus: "saved",
    reportId: report.id,
    accessCode: null,
    expiresAt: report.expiresAt,
    entitlements: report.entitlements || []
  };
  applyEntitlements(report.entitlements || []);
}

function applyMemberBootstrap(bootstrap) {
  const draft = hasUnsyncedFinancialDraft() ? financialSettingsSnapshot() : null;
  if (bootstrap.report) applyMemberReport(bootstrap.report);
  if (draft) Object.assign(state, draft);
  if (bootstrap.cashflow) {
    if (!state.reportMeta) state.reportMeta = {};
    state.reportMeta.lineSummary = bootstrap.cashflow;
    state.reportMeta.lineBinding = { status: "linked", linkedAt: bootstrap.cashflow.linkedAt };
    applyLineSummaryToState(bootstrap.cashflow);
  }
  updateProfileInputs();
  syncQuizInputs();

  enrichHoldingsFromDatabase();
  renderHoldings();
  persist();
  refreshReports();
}

function refreshMemberAuthUi() {
  q('#legacyClaimPanel').hidden=!authState.authenticated;
  const loginRequired = !authState.authenticated;
  const onboardingRequired = authState.configured && authState.authenticated && !authState.user?.onboardingCompleted;
  q('#memberNavigation').hidden=loginRequired||onboardingRequired;
  q("#memberAuthGate").hidden = !loginRequired;
  q("#lineLoginBtn").hidden = !loginRequired;
  q("#memberLineLoginBtn").hidden = !loginRequired;
  q("#logoutBtn").hidden = !authState.authenticated;
  q("#quickCheckPanel").hidden = loginRequired;
  q("#sampleBtn").hidden = loginRequired;
  q("#saveBtn").hidden = loginRequired;
  q("#saveFinancialDataBtn").hidden = loginRequired;
  document.querySelectorAll(".app-tabs .tab").forEach((tab) => {
    if (tab.dataset.view === "landingView") return;
    if (tab.classList.contains('admin-tab')) {tab.hidden=loginRequired||memberAccess.role!=='admin';return;}
    tab.hidden = loginRequired || onboardingRequired;
  });
  document.body.dataset.memberAuth = !authState.configured
    ? "legacy"
    : authState.authenticated
      ? authState.user?.onboardingCompleted ? "ready" : "onboarding"
      : "required";
  if (authState.authenticated) q("#headerStatus").textContent = authState.user?.onboardingCompleted ? "會員現金流帳本" : "首次現金流健檢";
}

async function authenticateWithLiff() {
  if (!authState.liffId || authState.authenticated) return false;
  try {
    const liff = await loadLiffSdk();
    await liff.init({ liffId: authState.liffId });
    if (!liff.isLoggedIn()) return false;
    const idToken = liff.getIDToken();
    if (!idToken) return false;
    const result = await apiRequest("/api/auth/line/liff", {
      method: "POST",
      body: JSON.stringify({ idToken })
    });
    authState.authenticated = true;
    authState.user = result.user;
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

async function initializeMemberAuth() {
  if (!backendAvailable()) {
    authState.checked = true;
    refreshMemberAuthUi();
    return;
  }
  try {
    const session = await apiRequest("/api/auth/session");
    authState = {
      configured: Boolean(session.configured),
      checked: true,
      authenticated: Boolean(session.authenticated),
      liffId: session.liffId || null,
      user: session.user || null,
      sessionExpiresAt: session.sessionExpiresAt || null
    };
    if (authState.configured && !authState.authenticated) {
      await authenticateWithLiff();
    }
    if (authState.authenticated) {
      const bootstrap = await apiRequest("/api/users/me/bootstrap");
      authState.user = bootstrap.user;
      memberAccess=bootstrap.user.access;
      applyMemberBootstrap(bootstrap);
      const requested = new URLSearchParams(location.search).get("view");
      activeView = sessionStorage.getItem(lineReportIntentKey) === "paidReportView" ? "paidReportView"
        : availableViews.includes(requested) ? requested : activeView;
      if (authState.user.onboardingCompleted && activeView === "landingView") activeView = "dashboardView";
      if (!authState.user.onboardingCompleted) activeView = "landingView";
    } else if (authState.configured) {
      activeView = "landingView";
    }
  } catch (error) {
    console.error(error);
    authState.checked = true;
  }
  refreshMemberAuthUi();
}

function beginLineLogin() {
  if (!authState.configured) return showToast("LINE Login 尚未完成設定");
  const returnTo = sessionStorage.getItem(lineReportIntentKey) === "paidReportView" ? "paidReportView"
    : authState.user?.onboardingCompleted ? activeView : "landingView";
  location.assign(apiUrl(`/api/auth/line/start?returnTo=${encodeURIComponent(returnTo)}`));
}

function clearMemberBrowserState() {
  sessionStorage.removeItem(lineReportIntentKey);
  localStorage.removeItem(storageKey);
  sessionStorage.removeItem(reportAccessSessionKey);
  sessionStorage.removeItem(viewSessionKey);
  sessionStorage.removeItem(workspaceSectionSessionKey);
  sessionStorage.removeItem(memberNavSessionKey);
  sessionStorage.removeItem(monthEditorSessionKey);
}

async function logoutMember(allDevices = false) {
  try {
    await apiRequest(allDevices ? "/api/auth/logout-all" : "/api/auth/logout", { method: "POST", body: "{}" });
  } finally {
    clearMemberBrowserState();
    location.assign(sitePublicBaseUrlForBrowser());
  }
}

function sitePublicBaseUrlForBrowser() {
  return `${location.origin}${location.pathname.replace(/\/[^/]*$/, "/")}`;
}

async function deleteMemberAccount() {
  if (!confirm("確定刪除會員帳號、健檢報告、LINE 記帳與 ETF 資料？此動作無法復原。")) return;
  await apiRequest("/api/users/me/account", {
    method: "DELETE",
    headers: { "X-Confirm-Delete": "DELETE MY ACCOUNT" }
  });
  clearMemberBrowserState();
  location.assign(sitePublicBaseUrlForBrowser());
}

function hasEntitlement(entitlement) {
  return Array.isArray(state.reportMeta?.entitlements) && state.reportMeta.entitlements.includes(entitlement);
}

function applyEntitlements(entitlements = []) {
  const unique = Array.from(new Set(entitlements.filter(Boolean).filter(e=>e!=='full_report')));
  if(authState.authenticated && memberAccess.fullReport)unique.push('full_report');
  if (!state.reportMeta) state.reportMeta = {};
  state.reportMeta.entitlements = unique;
  state.paidUnlocked = unique.includes("full_report");
  state.consultingUnlocked = unique.includes("consultation_deposit");
}

async function startCheckout(productType) {
  if (!backendAvailable()) {
    showToast("付款需要後端服務，請使用正式網站或本地 server。");
    return;
  }
  if (!state.reportMeta?.reportId || (!authState.authenticated && !state.reportMeta?.accessCode)) {
    showToast("請先產生或重新讀回報告，再進行付款。");
    goTo("freeReportView");
    return;
  }
  if (!paymentRuntime.configured) {
    showToast("LINE Pay 商店審核中，付款功能尚未開放。");
    return;
  }
  try {
    const result = await apiRequest("/api/payments/checkout", {
      method: "POST",
      body: JSON.stringify({
        reportId: state.reportMeta.reportId,
        accessCode: state.reportMeta.accessCode || null,
        productType
      })
    });
    state.payment = {
      lastOrderId: result.order.id,
      lastProductType: productType,
      lastStatus: result.order.status,
      statusToken: result.order.statusToken,
      provider: "linepay",
      message: "已建立付款訂單，正在前往 LINE Pay。"
    };
    persist();
    const inLineClient = Boolean(window.liff?.isInClient?.());
    const paymentUrl = inLineClient
      ? result.checkout?.paymentUrl?.app || result.checkout?.paymentUrl?.web
      : result.checkout?.paymentUrl?.web || result.checkout?.paymentUrl?.app;
    if (!paymentUrl) throw new Error("LINE Pay 未提供付款網址");
    location.assign(paymentUrl);
  } catch (error) {
    state.payment = { ...state.payment, lastProductType: productType, lastStatus: "failed", message: error.message };
    refreshReports();
    showToast(error.message);
  }
}

async function checkPaymentStatus(orderId = state.payment?.lastOrderId) {
  if (!orderId || !state.reportMeta?.reportId) return null;
  const headers = {};
  if (state.reportMeta?.accessCode) headers["X-Report-Access-Code"] = state.reportMeta.accessCode;
  if (state.payment?.statusToken) headers["X-Payment-Status-Token"] = state.payment.statusToken;
  if (!authState.authenticated && !headers["X-Report-Access-Code"] && !headers["X-Payment-Status-Token"]) return null;
  const result = await apiRequest(`/api/payments/${encodeURIComponent(orderId)}/status?reportId=${encodeURIComponent(state.reportMeta.reportId)}`, { headers });
  state.payment = {
    lastOrderId: result.order.id,
    lastProductType: result.order.productType,
    lastStatus: result.order.status,
    statusToken: state.payment?.statusToken || null,
    provider: result.order.provider,
    message: result.order.status === "paid"
      ? "LINE Pay 付款成功，完整權限已更新。"
      : result.order.status === "refunded"
        ? "LINE Pay 已退款，相關付費權限已更新。"
        : result.order.status === "cancelled"
          ? "LINE Pay 付款已取消。"
          : result.providerCheckError || result.order.failureReason || "LINE Pay 付款尚未完成。"
  };
  applyEntitlements(result.order.entitlements);
  persist();
  refreshReports();
  return result.order;
}

async function handlePaymentReturn() {
  const params = new URLSearchParams(location.search);
  const status = params.get("payment");
  const orderId = params.get("orderId");
  if (!status) return;
  state.payment = {
    lastOrderId: orderId || state.payment.lastOrderId,
    lastProductType: state.payment.lastProductType,
    lastStatus: status,
    statusToken: state.payment.statusToken,
    provider: "linepay",
    message: status === "success"
      ? "LINE Pay 已返回，正在向後端確認入帳。"
      : status === "cancelled"
        ? "LINE Pay 付款已取消。"
        : status === "pending"
          ? "LINE Pay 狀態仍在確認中，請稍後重新確認。"
          : "LINE Pay 付款未完成或付款失敗。"
  };
  if (orderId) {
    try {
      const order = await checkPaymentStatus(orderId);
      if (order?.status === "paid" && order.productType === "full_report") goTo("paidReportView");
      if (order?.status === "paid" && order.productType === "consultation_deposit") goTo("upgradeView");
      showToast(order?.status === "paid" ? "LINE Pay 付款成功，已更新權限。" : "尚未收到 LINE Pay 付款確認。");
    } catch (error) {
      showToast(`付款狀態確認失敗：${error.message}`);
    }
  } else {
    refreshReports();
  }
  params.delete("payment");
  params.delete("orderId");
  params.delete("reportId");
  const clean = `${location.pathname}${params.toString() ? `?${params.toString()}` : ""}${location.hash}`;
  history.replaceState(null, "", clean);
}

async function loadPaymentReadiness() {
  if (!backendAvailable()) return paymentRuntime;
  try {
    const health = await apiRequest("/api/health");
    paymentRuntime = {
      provider: health.payment?.provider || "linepay",
      configured: health.payment?.configured === true,
      environment: health.payment?.environment || "sandbox"
    };
  } catch {
    paymentRuntime = { provider: "linepay", configured: false, environment: "sandbox" };
  }
  return paymentRuntime;
}

function trackEvent(eventType, metadata = {}) {
  if (!backendAvailable()) return;
  apiRequest("/api/events", {
    method: "POST",
    body: JSON.stringify({
      anonymousId: state.anonymousId,
      reportId: state.reportMeta?.reportId || null,
      eventType,
      metadata
    })
  }).catch(() => {});
}

async function loadEtfDatabase() {
  try {
    const {response, fallback} = await fetchSavedMarket("/api/market/catalog", "./data/etf-catalog.json");
    if (fallback) {
      snapshotNotice = "已改用另一份可取得的保存資料，日期與批次另列。";
    } else {
      snapshotNotice = response?.headers.get("X-Market-Sync") === "preserved_previous"
        ? "最新批次暫時無法驗證，已保留前次通過驗證的快照。"
        : "顯示保存資料；各欄位的官方資料日與核對狀態另列，更新由後台處理。";
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    etfDatabase = await response.json();
    etfDataQuality = validateEtfDatabase(etfDatabase);
    enrichHoldingsFromDatabase();
    q("#etfSearchOptions").innerHTML = etfDatabase.etfs.map((etf) => `<option value="${escapeHtml(etf.ticker + " " + etf.shortName)}"></option>`).join("");
    etfRequestStates.clear();
  } catch (error) {
    etfDatabase = null;
    state.holdings = state.holdings.map((holding) => isEtfHolding(holding) ? { ...holding, dividendYield: null, yieldSource: "pending_official" } : holding);
    etfDataQuality = {
      status: "failed",
      errors: [`ETF 資料庫載入失敗：${error.message}`],
      warnings: ["官方主檔目前無法載入；ETF 配息估算暫停，請稍後重試。"],
      counts: { etfs: 0, distributions: 0, holdings: 0, stocks: 0, priceSeries: 0, navSeries: 0 }
    };
  }
}

function validateEtfDatabase(db) {
  const errors = [];
  const warnings = [];
  const now = new Date();
  const tickers = new Set();

  if (!Array.isArray(db?.etfs) || db.etfs.length === 0) {
    errors.push("ETF 主檔不可為空");
  }

  if (!db?.classificationRules) {
    warnings.push("ETF 顯示分類規則尚未載入");
  } else if (!["derived_from_official_twse_fields", "derived_from_official_exchange_fields"].includes(db.classificationRules.source)) {
    warnings.push("ETF 顯示分類規則來源需重新確認");
  }

  for (const etf of db?.etfs || []) {
    if (!etf.ticker) errors.push("ETF 缺 ticker");
    if (tickers.has(etf.ticker)) errors.push(`ETF ticker 重複：${etf.ticker}`);
    tickers.add(etf.ticker);
    if (!etf.shortName || !etf.fundName) errors.push(`${etf.ticker} 缺名稱`);
    if (!etf.issuer) errors.push(`${etf.ticker} 缺發行公司`);
    if (!etf.sourceUrl) errors.push(`${etf.ticker} 缺來源 URL`);
    if (!etf.displayClassification?.primary) warnings.push(`${etf.ticker} 缺顯示分類`);

    const date = new Date(`${etf.performance?.date || ""}T00:00:00+08:00`);
    if (Number.isNaN(date.getTime())) {
      if (etf.performance?.sourceDateStatus !== "official_endpoint_does_not_provide_date") {
        warnings.push(`${etf.ticker} 缺績效資料日期與來源日期狀態`);
      }
    } else {
      const ageDays = Math.round((now - date) / 86400000);
      if (ageDays > 3) warnings.push(`${etf.ticker} 績效資料日期 ${etf.performance.date} 距今 ${ageDays} 天，需確認是否最新`);
    }
    if (etf.qualityFlags?.includes("holdings_missing")) warnings.push(`${etf.ticker} 成分股權重尚未接上官方資料`);
    if (etf.qualityFlags?.includes("holdings_partial")) warnings.push(`${etf.ticker} 官方公布資產已載入，完整性與資產勾稽仍待核對`);
    if (etf.qualityFlags?.includes("price_series_missing")) warnings.push(`${etf.ticker} 價格折線尚未接上官方資料`);
    if (etf.qualityFlags?.includes("nav_series_missing")) warnings.push(`${etf.ticker} NAV/折溢價尚未接上官方資料`);
  }

  for (const row of db?.distributions || []) {
    if (!tickers.has(row.ticker)) errors.push(`配息資料 ticker 不在主檔：${row.ticker}`);
    if (!row.payDate) errors.push(`${row.ticker} 配息資料缺發放日`);
    if (Number(row.amountPerUnit) < 0) errors.push(`${row.ticker} 配息金額不可小於 0`);
  }

  if (db?.stocks && !Array.isArray(db.stocks.items)) {
    errors.push("股票主檔必須是陣列");
  }
  for (const stock of db?.stocks?.items || []) {
    if (!stock.ticker) errors.push("股票主檔缺 ticker");
    if (!stock.name && !stock.shortName) warnings.push(`${stock.ticker} 缺股票名稱`);
    if (stock.qualityFlags?.includes("derived_from_etf_holdings")) warnings.push(`${stock.ticker} 股票主檔由 ETF 成分推導，尚未接上官方主檔`);
  }

  return {
    status: errors.length ? "failed" : warnings.length ? "passed_with_warnings" : "passed",
    errors,
    warnings,
    counts: {
      etfs: db?.etfs?.length || 0,
      distributions: db?.distributions?.length || 0,
      holdings: db?.holdings?.items?.length || 0,
      stocks: db?.stocks?.items?.length || 0,
      priceSeries: db?.priceSeries?.items?.length || 0,
      navSeries: db?.navSeries?.items?.length || 0,
      ...(db?.datasetCounts || {})
    }
  };
}

function findEtf(ticker) {
  return etfDatabase?.etfs?.find((item) => item.ticker === String(ticker || "").trim());
}

function findStock(ticker) {
  return etfDatabase?.stocks?.items?.find((item) => item.ticker === String(ticker || "").trim());
}

function enrichHoldingsFromDatabase() {
  state.holdings = state.holdings.map((holding) => {
    const etf = findEtf(holding.ticker);
    const stock = findStock(holding.ticker);
    if (!etf && !stock) return holding;
    if (stock && !etf) {
      return {
        ...holding,
        name: stock.shortName || stock.name,
        type: "個股",
        sector: industryDisplayName(stock.industry || holding.sector),
        dataSource: stock.source || "stock_master",
        dataDate: stock.latestPrice?.date || holding.dataDate
      };
    }
    const officialYield = etfData.trailingYield(etfDatabase, etf.ticker);
    return {
      ...holding,
      name: etf.shortName,
      type: etfDisplayType(etf, holding.type === "個股" ? "ETF" : holding.type),
      sector: etf.themes?.[0] || etf.displayClassification?.primary || etf.assetTypes?.[0] || holding.sector,
      legacyDividendYield: holding.legacyDividendYield ?? (holding.yieldSource !== "official_ttm" ? holding.dividendYield : null),
      dividendYield: officialYield.value,
      yieldStatus: officialYield.status,
      yieldSource: officialYield.value === null ? "pending_official" : "official_ttm",
      yieldPriceDate: officialYield.priceDate,
      yieldAsOf: officialYield.to,
      dataSource: "official_snapshot",
      dataDate: etf.performance?.date
    };
  });
}

function q(selector) {
  return document.querySelector(selector);
}

function clearToast() {
  q(".toast")?.remove();
  const headerStatus = q("#headerStatus");
  if (headerStatus?.classList.contains("is-notification")) {
    headerStatus.textContent = mobileToastBaseStatus || "個人現金流管理";
    headerStatus.classList.remove("is-notification");
    headerStatus.removeAttribute("title");
  }
  if (mobileToastTimer) window.clearTimeout(mobileToastTimer);
  mobileToastTimer = 0;
}

function showToast(message) {
  const headerStatus = q("#headerStatus");
  if (window.matchMedia("(max-width: 640px)").matches && headerStatus) {
    if (!headerStatus.classList.contains("is-notification")) mobileToastBaseStatus = headerStatus.textContent;
    if (mobileToastTimer) window.clearTimeout(mobileToastTimer);
    headerStatus.textContent = message;
    headerStatus.title = message;
    headerStatus.classList.add("is-notification");
    mobileToastTimer = window.setTimeout(clearToast, 2400);
    return;
  }
  clearToast();
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  toast.textContent = message;
  document.body.append(toast);
  window.setTimeout(() => toast.remove(), 2400);
}

function formatMoney(value) {
  return money.format(Math.round(value || 0));
}

function formatTwd(value) {
  return `NT$${number.format(Math.round(value || 0))}`;
}

function pct(value, digits = 1) {
  return `${Number(value || 0).toFixed(digits)}%`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function monthlyTotalExpense(profile) {
  return Number(profile.fixedExpense) + Number(profile.insuranceExpense) + Number(profile.loanExpense);
}

function investableCashflow(profile) {
  return Number(profile.monthlyIncome) - monthlyTotalExpense(profile) - Number(profile.monthlyInvestment);
}

function holdingAmount(holding) {
  if (Array.isArray(holding.lots) && holding.lots.length) {
    return holding.lots.reduce((sum, lot) => sum + Number(lot.amount || 0), 0);
  }
  return Number(holding.amount || 0);
}

function totalInvested(holdings) {
  return holdings.reduce((sum, item) => sum + holdingAmount(item), 0);
}

function annualDividend(holdings) {
  return holdings.reduce((sum, item) => sum + holdingAmount(item) * Number(item.dividendYield || 0) / 100, 0);
}

function latestMarketPrice(ticker) {
  const key = String(ticker || "").trim();
  const price = etfData.latestClose(etfDatabase, key);
  if (price) return Number(price.close);

  const stock = findStock(key);
  const close = etfData.numberOrNull(stock?.latestPrice?.close);
  return close > 0 ? close : null;
}

function estimatedDividendYield(ticker, fallback = 0) {
  if (findEtf(ticker)) return etfData.trailingYield(etfDatabase, ticker).value;
  return Number(fallback || 0);
}

function etfDisplayType(etf, fallback = "ETF") {
  const display = etf?.displayClassification?.primary;
  if (display && display !== "ETF" && display !== "未分類") {
    return display === "股票型" ? "股票型ETF" : display;
  }
  const assetTypes = etf?.assetTypes || [];
  const rewardTypes = etf?.rewardTypes || [];
  const themes = etf?.themes || [];
  if (rewardTypes.includes("槓桿型")) return "槓桿型";
  if (rewardTypes.includes("反向型")) return "反向型";
  if (assetTypes.includes("債券型")) return "債券";
  if (assetTypes.includes("貨幣型")) return "貨幣";
  if (assetTypes.includes("REITs")) return "REITs";
  if (assetTypes.includes("期貨型原物料")) return "原物料";
  if (assetTypes.includes("多資產")) return "多資產";
  if (themes.includes("高股息")) return "高股息";
  if (themes.includes("大型權值") || themes.includes("全市場指數")) return "市值型";
  if (assetTypes.includes("股票型")) return "股票型ETF";
  return fallback || etf?.category || "ETF";
}

function classificationTags(etf) {
  const display = etf?.displayClassification;
  const tags = [];
  if (display?.primary && display.primary !== "ETF") tags.push(display.primary);
  if (display?.market && display.market !== "未分類") tags.push(display.market);
  if (display?.strategy && display.strategy !== "未分類") tags.push(display.strategy);
  return tags.length ? tags : ["未分類"];
}

function tagListHtml(tags) {
  const cleanTags = tags.filter(Boolean);
  const items = cleanTags.length ? cleanTags : ["未分類"];
  return `<div class="tag-list">${items.map((tag) => `<span class="mini-tag">${tag}</span>`).join("")}</div>`;
}

function industryDisplayName(value) {
  const key = String(value || "").trim();
  if (!key) return "未分類";
  return industryNames[key.padStart(2, "0")] || key;
}

function stockThemeGroup(value) {
  const name = industryDisplayName(value);
  if (["半導體業"].includes(name)) return "半導體業";
  if (["電子零組件業", "電腦及週邊設備業", "光電業", "通信網路業", "電子通路業", "資訊服務業", "其他電子業", "數位雲端"].includes(name)) return "電子科技業";
  if (["金融保險業"].includes(name)) return "金融股";
  if (["生技醫療業", "化學生技醫療"].includes(name)) return "醫療與生技";
  if (["鋼鐵工業", "塑膠工業", "化學工業", "航運業", "汽車工業", "橡膠工業", "玻璃陶瓷", "造紙工業"].includes(name)) return "景氣循環股";
  if (["建材營造業", "水泥工業", "電器電纜"].includes(name)) return "基礎建設與營建";
  if (["食品工業", "貿易百貨業", "觀光餐旅", "居家生活", "運動休閒"].includes(name)) return "民生消費";
  if (["油電燃氣業", "綠能環保"].includes(name)) return "能源與公用事業";
  if (name === "存託憑證") return "海外與存託憑證";
  return name === "未分類" ? "未分類" : name;
}

function mergeDuplicateHoldings() {
  const byTicker = new Map();
  const merged = [];
  let changed = false;
  state.holdings.forEach((holding) => {
    const ticker = String(holding.ticker || "").trim();
    if (!ticker) {
      merged.push(holding);
      return;
    }
    const key = ticker.toUpperCase();
    const amount = holdingAmount(holding);
    if (!byTicker.has(key)) {
      const normalized = { ...holding, ticker, amount };
      byTicker.set(key, normalized);
      merged.push(normalized);
      return;
    }
    changed = true;
    const current = byTicker.get(key);
    const currentAmount = holdingAmount(current);
    const total = currentAmount + amount;
    current.lots = [...(current.lots || []), ...(holding.lots || [])];
    current.amount = total;
    current.dividendYield = total
      ? Number(((Number(current.dividendYield || 0) * currentAmount + Number(holding.dividendYield || 0) * amount) / total).toFixed(2))
      : Number(current.dividendYield || holding.dividendYield || 0);
    current.name = current.name || holding.name;
    current.type = current.type || holding.type;
    current.sector = current.sector || holding.sector;
  });
  if (changed) state.holdings = merged;
  return changed;
}

function holdingUnits(holding) {
  const lots = Array.isArray(holding.lots) ? holding.lots : [];
  const lotUnits = lots.reduce((sum, lot) => {
    const price = Number(lot.price || 0);
    return price > 0 ? sum + Number(lot.amount || 0) / price : sum;
  }, 0);
  if (lotUnits > 0) return lotUnits;
  const price = latestMarketPrice(holding.ticker);
  return price > 0 ? holdingAmount(holding) / price : 0;
}

function calculateBreakdown(profile, holdings) {
  const expense = monthlyTotalExpense(profile);
  const income = Number(profile.monthlyIncome) || 1;
  const monthlySurplus = income - expense;
  const savingRate = monthlySurplus / income;
  const emergencyMonths = expense > 0 ? Number(profile.cashSavings) / expense : 0;
  const typeCount = new Set(holdings.map((item) => item.type).filter(Boolean)).size;
  const highDividendRatio = highDividendDependency(holdings);
  const investRate = Number(profile.monthlyInvestment) / income;
  const retirementYears = Math.max(1, 65 - Number(profile.age || 35));

  return {
    saving: clamp(savingRate * 220, 0, 100),
    emergency: clamp(emergencyMonths / 6 * 100, 0, 100),
    diversification: clamp(typeCount * 24 + (100 - highDividendRatio) * 0.35, 0, 100),
    stability: clamp(100 - Math.max(0, expense / income - 0.68) * 180, 0, 100),
    retirement: clamp(investRate * 260 + retirementYears * 1.1, 0, 100)
  };
}

function scoreFromBreakdown(breakdown) {
  return Math.round(
    breakdown.saving * 0.24 +
    breakdown.emergency * 0.22 +
    breakdown.diversification * 0.2 +
    breakdown.stability * 0.18 +
    breakdown.retirement * 0.16
  );
}

function highDividendDependency(holdings) {
  const total = totalInvested(holdings);
  if (!total) return 0;
  const highDividend = holdings
    .filter((item) => item.type === "高股息")
    .reduce((sum, item) => sum + holdingAmount(item), 0);
  return highDividend / total * 100;
}

function buildStockExposure(holdings) { return demandStockExposure(holdings); }

function overlapReport(holdings) {
  const total = totalInvested(holdings);
  const byType = groupAmount(holdings, "type");
  const stockExposure = buildStockExposure(holdings);
  const bySector = Object.keys(stockExposure.bySector).length ? stockExposure.bySector : groupAmount(holdings, "sector");
  const topType = topShare(byType, total);
  const topSector = topShare(bySector, total);
  const topStock = {
    name: stockExposure.topStock.name,
    ticker: stockExposure.topStock.ticker,
    amount: stockExposure.topStock.amount,
    share: stockExposure.topStock.share
  };
  const repeatedPenalty = Math.min(18, stockExposure.repeatedStocks.length * 4);
  const coveragePenalty = Math.max(0, 100 - stockExposure.coverageRate) * 0.18;
  const score = stockExposure.status === "complete" ? clamp(Math.max(topStock.share, topSector.share, topType.share) + repeatedPenalty + coveragePenalty, 0, 100) : null;
  return {
    score,
    topType,
    topSector,
    topStock,
    stockExposure,
    message: score === null ? "資料尚未完整核對，僅呈現已知股票曝險；無法判定完整重疊風險。" : score >= 70
      ? "底層股票或產業集中度偏高，可能同時透過 ETF 與直接股票買到相同曝險。"
      : "目前底層股票分散度尚可，但仍需補齊 ETF 成分股資料並定期檢查。"
  };
}

function groupAmount(items, key) {
  return items.reduce((acc, item) => {
    const name = item[key] || "未分類";
    acc[name] = (acc[name] || 0) + holdingAmount(item);
    return acc;
  }, {});
}

function topShare(grouped, total) {
  const [name = "無", amount = 0] = Object.entries(grouped).sort((a, b) => b[1] - a[1])[0] || [];
  return { name, amount, share: total ? amount / total * 100 : 0 };
}

function groupEntries(grouped, total) {
  return Object.entries(grouped)
    .map(([name, amount]) => ({ name, amount, share: total ? amount / total * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

function groupExposureRows(rows, total) {
  const grouped = rows.reduce((acc, row) => {
    const name = row.sector || "未分類";
    if (!acc[name]) acc[name] = { name, amount: 0, share: 0, industries: new Set(), stocks: [] };
    acc[name].amount += row.amount;
    acc[name].industries.add(row.industry || industryDisplayName(row.sector));
    acc[name].stocks.push(row);
    return acc;
  }, {});
  return Object.values(grouped)
    .map((row) => ({
      ...row,
      share: total ? row.amount / total * 100 : 0,
      industries: [...row.industries].filter(Boolean).slice(0, 4).join("、"),
      examples: row.stocks
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 3)
        .map((stock) => `${stock.ticker} ${stock.name}`)
        .join("、")
    }))
    .sort((a, b) => b.amount - a.amount);
}

function dividendStress() { return premiumData?.stress || {monthlyDividend:null,cut30:null,cut50:null,status:'尚未開通或等待計算'}; }

function retirementGap(profile, simulation) {
  const last = simulation[simulation.length - 1];
  const needed = Number(profile.retirementMonthlyNeed || 0) * 12 * 25;
  return {
    needed,
    projected: last.asset,
    gap: Math.max(0, needed - last.asset)
  };
}

function buildSimulation() { return premiumData?.simulation || [{year:1,asset:0,contributed:0,yearlyDividend:0,gapDirection:"待計算"}]; }

function dividendEventsForMonth(holdings, year, monthNumber) {
  return (etfDatabase?.distributions || [])
    .filter((row) => {
      const date = new Date(`${row.payDate}T00:00:00+08:00`);
      return date.getFullYear() === year && date.getMonth() + 1 === monthNumber;
    })
    .map((row) => {
      const holding = holdings.find((item) => item.ticker === row.ticker);
      if (!holding) return null;
      const units = holdingUnits(holding);
      const amount = units * Number(row.amountPerUnit || 0);
      return {
        ticker: row.ticker,
        payDate: row.payDate,
        amountPerUnit: Number(row.amountPerUnit || 0),
        amount
      };
    })
    .filter(Boolean);
}

function buildCalendar() { return premiumData?.calendar || []; }

function buildRisks(profile, holdings, breakdown) {
  const risks = [];
  const expense = monthlyTotalExpense(profile);
  const income = Number(profile.monthlyIncome) || 0;
  const emergencyMonths = expense ? Number(profile.cashSavings) / expense : 0;
  const highRatio = highDividendDependency(holdings);
  const overlap = overlapReport(holdings);
  const stress = dividendStress(profile, holdings);
  const total = totalInvested(holdings);
  const largestHolding = total
    ? holdings.map((item) => ({ ...item, share: holdingAmount(item) / total * 100 })).sort((a, b) => b.share - a.share)[0]
    : null;
  const expenseRatio = income ? expense / income * 100 : 0;
  const investmentRatio = income ? Number(profile.monthlyInvestment || 0) / income * 100 : 0;
  const loanRatio = income ? Number(profile.loanExpense || 0) / income * 100 : 0;
  const insuranceRatio = income ? Number(profile.insuranceExpense || 0) / income * 100 : 0;

  if (investableCashflow(profile) < 0) {
    risks.push({ level: "high", title: "每月現金流為負", body: "收入扣除固定支出、貸款、保險與投資後已低於 0。" });
  }
  if (expenseRatio > 70) {
    risks.push({ level: expenseRatio > 85 ? "high" : "medium", title: "生活支出占比偏高", body: `目前記錄的生活支出約占收入 ${pct(expenseRatio)}，可先查看支出明細。` });
  }
  if (emergencyMonths < 6) {
    risks.push({ level: emergencyMonths < 3 ? "high" : "medium", title: "緊急預備金不足", body: `目前約 ${emergencyMonths.toFixed(1)} 個月，低於 6 個月安全線。` });
  }
  if (loanRatio > 25) {
    risks.push({ level: loanRatio > 35 ? "high" : "medium", title: "貸款支出占比偏高", body: `貸款支出約占收入 ${pct(loanRatio)}，利率或收入變動時現金流較脆弱。` });
  }
  if (insuranceRatio > 15) {
    risks.push({ level: "medium", title: "保險支出占比偏高", body: `保險支出約占收入 ${pct(insuranceRatio)}，需確認保障內容是否與人生階段相符。` });
  }
  if (investmentRatio > 35 && emergencyMonths < 6) {
    risks.push({ level: "medium", title: "投資額壓縮安全墊", body: `每月投資約占收入 ${pct(investmentRatio)}，但預備金尚未達 6 個月。` });
  }
  if (highRatio > 55) {
    risks.push({ level: "medium", title: "高股息依賴偏高", body: `高股息 ETF 占比約 ${pct(highRatio)}，配息下修時現金流容易受影響。` });
  }
  if (largestHolding?.share > 40) {
    risks.push({ level: "medium", title: "單一標的集中度偏高", body: `${largestHolding.ticker || largestHolding.name} 約占投資部位 ${pct(largestHolding.share)}，單檔波動會直接影響整體資產。` });
  }
  if (holdings.filter((item) => holdingAmount(item) > 0).length < 3 && total > 0) {
    risks.push({ level: "medium", title: "持股分散度不足", body: "目前有效持股少於 3 檔，較容易受單一 ETF 或股票表現影響。" });
  }
  if (overlap.score > 65) {
    risks.push({ level: "medium", title: "底層股票曝險重疊", body: `${overlap.topStock.name} 或 ${overlap.topSector.name} 集中度偏高，可能同時來自 ETF 與直接股票。` });
  }
  if (overlap.stockExposure.coverageRate < 80 && total > 0) {
    risks.push({ level: "medium", title: "ETF 成分股資料缺口", body: `目前穿透覆蓋率約 ${pct(overlap.stockExposure.coverageRate)}，部分 ETF 尚無官方可解析成分股。` });
  }
  if (stress.cut50 < 0) {
    risks.push({ level: "medium", title: "配息下修壓力", body: "若配息下修 50%，含配息後的每月現金流可能轉為負數。" });
  }
  if (breakdown.retirement < 55) {
    risks.push({ level: "medium", title: "退休準備不足", body: "目前投入速度與退休月花費目標之間仍有落差。" });
  }
  if (emergencyMonths > 12 && investmentRatio < 10) {
    risks.push({ level: "low", title: "現金閒置偏高", body: "預備金已超過 12 個月，但每月投資占比偏低，可評估是否分批提高長期配置。" });
  }
  if (risks.length === 0) {
    risks.push({ level: "low", title: "主要風險暫時可控", body: "目前現金流與配置沒有明顯紅燈，仍建議每季重算一次。" });
  }
  const order = { high: 0, medium: 1, low: 2 };
  return risks.sort((a, b) => order[a.level] - order[b.level]).slice(0, 3);
}

function allocationRecommendations() { return premiumData?.allocations || []; }

function personalizedActions() { return premiumData?.actions || []; }

function capacityAmount(capacity) {
  if (capacity === "under5000") return 4000;
  if (capacity === "over10000") return 12000;
  return 8000;
}

function capacityLabel(capacity) {
  if (capacity === "under5000") return "5,000 以下";
  if (capacity === "over10000") return "10,000 以上";
  return "5,000 到 10,000";
}

function concernLabel(concern) {
  return {
    saving: "存不到錢",
    allocation: "錢不知道怎麼分",
    investing: "錢不知道怎麼分",
    risk: "怕亂投資",
    loss: "怕亂投資",
    family: "家用壓力"
  }[concern] || "存不到錢";
}

function pressureLabel(pressure) {
  return {
    none: "沒有明顯貸款 / 保險壓力",
    some: "有一點貸款 / 保險壓力",
    heavy: "貸款 / 保險壓力大"
  }[pressure] || "沒有明顯貸款 / 保險壓力";
}

function monthlyPlanBudget(report) {
  const profile = report.profile;
  const freeCash = Math.max(0, Number(profile.monthlyIncome || 0) - monthlyTotalExpense(profile));
  const picked = Number(profile.monthlyInvestment || 0) || capacityAmount(state.leadProfile?.capacity);
  if (freeCash > 0) return Math.max(1000, Math.min(picked, freeCash));
  return Math.max(0, picked);
}

function beginnerPrescription(report) {
  const profile = report.profile;
  const expenses = monthlyTotalExpense(profile);
  const freeBeforeInvestment = Number(profile.monthlyIncome || 0) - expenses;
  const budget = monthlyPlanBudget(report);
  const reserveTarget = expenses * 6;
  const reserveGap = Math.max(0, reserveTarget - Number(profile.cashSavings || 0));
  const emergencyWeak = reserveGap > expenses;
  const invest = emergencyWeak ? Math.round(budget * 0.25 / 500) * 500 : Math.round(budget * 0.6 / 500) * 500;
  const safety = Math.max(0, budget - invest);
  const avoidBuffer = Math.max(0, budget - invest);
  const concern = concernLabel(state.leadProfile?.concern);
  const firstAction = emergencyWeak
    ? `先把安全水位補到 ${formatMoney(reserveTarget)}。你目前還差 ${formatMoney(reserveGap)}，本月先保留 ${formatMoney(safety)}，投資不要超過 ${formatMoney(invest)}。`
    : `安全水位已接近可用，先把每月 ${formatMoney(budget)} 拆成 ${formatMoney(safety)} 備用金與 ${formatMoney(invest)} 低波動投入。`;
  const allocation = budget > 0
    ? `以每月 ${formatMoney(budget)} 來看，建議 ${formatMoney(safety)} 放現金安全水位，${formatMoney(invest)} 做低波動 ETF 定期投入。`
    : `目前每月剩餘現金流約 ${formatMoney(freeBeforeInvestment)}，先不要新增投資金額，第一步是把支出壓到收入以下。`;
  const avoid = budget > 0
    ? `不適合把 ${formatMoney(budget)} 全部押在單一高股息 ETF，也不適合用生活費追求配息。至少保留 ${formatMoney(avoidBuffer)} 給現金與家用緩衝。`
    : `不適合在現金流為負時硬買 ETF。先把每月支出至少降 ${formatMoney(Math.abs(Math.min(0, freeBeforeInvestment)) + 1000)}，再談投資。`;
  return {
    budget,
    safety,
    invest,
    reserveTarget,
    reserveGap,
    concern,
    firstAction,
    allocation,
    avoid
  };
}

function stockBudgetTier(value) {
  const amount = Number(value || 0);
  if (amount < 3000) return "未滿 3,000 級";
  if (amount < 5000) return "3,000 級";
  if (amount < 10000) return "5,000 級";
  if (amount < 15000) return "10,000 級";
  if (amount < 20000) return "15,000 級";
  return "20,000 以上級";
}

function directStockHoldings() {
  return state.holdings.filter((item) => item.type === "個股" && holdingAmount(item) > 0);
}

function stockSafetyReport(report) {
  const profile = report.profile;
  const lead = state.leadProfile;
  const statedBudget = Math.max(0, Number(lead.stockMonthlyBudget || 0));
  const expenses = monthlyTotalExpense(profile);
  const hasCashflowData = Number(profile.monthlyIncome || 0) > 0 || expenses > 0;
  const available = hasCashflowData ? Math.max(0, investableCashflow(profile)) : statedBudget;
  const reserveMonths = expenses > 0 ? Number(profile.cashSavings || 0) / expenses : 0;
  const total = totalInvested(report.holdings);
  const stocks = directStockHoldings();
  const declaredStockCount = {
    "0": 0,
    "1to3": 2,
    "4to6": 5,
    "7plus": 7
  }[lead.stockCount] ?? stocks.length;
  const stockCount = stocks.length || declaredStockCount;
  const largestStock = stocks.length
    ? Math.max(...stocks.map((item) => holdingAmount(item)))
    : 0;
  const largestStockRatio = total > 0 ? largestStock / total * 100 : 0;
  const budgetBase = Math.min(statedBudget || available, available || statedBudget);
  const monthlyStockMax = Math.max(0, Math.floor((budgetBase * (reserveMonths < 3 ? 0.25 : reserveMonths < 6 ? 0.35 : 0.4)) / 500) * 500);
  const assetBase = Math.max(Number(profile.cashSavings || 0) + total, statedBudget * 6);
  const singleStockMax = Math.max(0, Math.floor((assetBase * 0.1) / 1000) * 1000);
  let level = "green";
  if (hasCashflowData && (available <= 0 || Number(profile.loanExpense || 0) > Number(profile.monthlyIncome || 0) * 0.35)) level = "black";
  else if (reserveMonths < 3 || lead.stockHorizon === "3months") level = "red";
  else if (
    reserveMonths < 6 ||
    lead.stockDrop === "sell" ||
    lead.stockDrop === "unsure" ||
    lead.stockReason === "friend" ||
    stockCount > 0 && stockCount <= 3 ||
    largestStockRatio > 20 ||
    statedBudget > available * 0.4
  ) level = "yellow";
  const copy = {
    green: { label: "綠燈", title: "可以開始，但先小額" },
    yellow: { label: "黃燈", title: "可以學，但不要買太多" },
    red: { label: "紅燈", title: "先不要買股票，先補現金流" },
    black: { label: "黑燈", title: "貸款或生活費壓力太高，不適合操作個股" }
  }[level];
  const avoid = level === "black" || level === "red"
    ? "目前不適合買個股、融資、借錢投資或用生活費進場。"
    : "目前不適合追高、融資、聽明牌或一次買滿。";
  return {
    level,
    ...copy,
    statedBudget,
    budgetTier: stockBudgetTier(statedBudget),
    available,
    reserveMonths,
    monthlyStockMax,
    singleStockMax,
    largestStockRatio,
    stockCount,
    avoid
  };
}

function buildReport() {
  const snapshot = dashboardSnapshot();
  const profile = authState.authenticated && authState.user?.onboardingCompleted
    ? {...state.profile, monthlyIncome:snapshot.actual.income,
      fixedExpense:snapshot.actual.expense, insuranceExpense:0,loanExpense:0, monthlyInvestment:snapshot.actual.investment}
    : state.profile;
  const holdings = state.holdings;
  const breakdown = calculateBreakdown(profile, holdings);
  const score = scoreFromBreakdown(breakdown);
  const simulation = buildSimulation(profile, holdings);
  const gap = retirementGap(profile, simulation);
  const overlap = overlapReport(holdings);
  const stress = dividendStress(profile, holdings);
  const highDividendRatio = highDividendDependency(holdings);
  const risks = buildRisks(profile, holdings, breakdown);
  const calendar = buildCalendar(profile, holdings);
  const report = {
    profile,
    holdings,
    breakdown,
    score,
    status: score >= 78 ? "穩健" : score >= 60 ? "可改善" : "需要整理",
    simulation,
    gap,
    overlap,
    stress,
    highDividendRatio,
    risks,
    calendar
  };
  report.allocations = allocationRecommendations(report);
  report.actions = personalizedActions(report);
  report.prescription = beginnerPrescription(report);
  report.stockSafety = stockSafetyReport(report);
  return report;
}

function syncInputs() {
  profileFields.forEach((field) => {
    if (!q(`#${field}`)) return;
    q(`#${field}`).value = state.profile[field];
    q(`#${field}`).addEventListener("input", (event) => {
      const nextValue = Number(event.target.value || 0);
      state.profile[field] = nextValue;
      state.inputCompletion.profile[field] = true;

      refreshReports();
      refreshVisibleDetailedValidation();
    });
  });
  q("#simulationYears").value = state.simulationYears;
  syncQuizInputs();

  renderHoldings();
}

function renderHoldings() {
  const root = q("#holdingEditor");
  const focused = root.contains(document.activeElement) ? document.activeElement : null;
  const focusRow = focused?.closest(".holding-row");
  const focusIndex = focusRow ? [...root.children].indexOf(focusRow) : -1;
  const focusField = focused?.dataset.field || (focused?.hasAttribute("data-holding-amount") ? "holdingAmount" : null);
  const selection = focused?.selectionStart;
  root.innerHTML = "";
  state.holdings.forEach((holding, index) => {
    const officialEtf = findEtf(holding.ticker);
    const officialStock = findStock(holding.ticker);
    const amount = holdingAmount(holding);
    const resolvedName = officialEtf?.shortName || officialStock?.shortName || holding.name || "等待輸入代號";
    const resolvedType = officialStock && !officialEtf ? "個股" : holding.type || "ETF";
    const hasOfficialData = Boolean(officialEtf || officialStock);
    const hasOfficialYield = Boolean(officialEtf && holding.yieldSource === "official_ttm" && holding.dividendYield !== null);
    const hasLineLots = (holding.lots || []).some((lot) => lot.source === "line");
    const lookupFailed = String(holding.ticker || "").length >= 4 && !hasOfficialData;
    const request = etfRequestStates.get(holding.ticker);
    const yieldDetail = officialEtf ? request?.status === "loading" && !hasOfficialYield ? "正在取得官方配息與價格…" : yieldText(holding) : "個股殖利率可於進階編輯填寫";
    const row = document.createElement("div");
    row.className = "holding-row";
    row.innerHTML = `
      <div class="holding-primary">
        <label>代號或中文名稱<input data-field="ticker" value="${escapeHtml(holding.ticker)}" list="etfSearchOptions" autocomplete="off" placeholder="0050 或元大台灣50" /></label>
        <label>投入金額<input data-holding-amount type="number" min="0" step="1000" value="${amount || ""}" ${hasLineLots ? "readonly" : ""} placeholder="例如 10000" /></label>
        <div class="holding-identity ${lookupFailed ? "is-warning" : ""}">
          <span>${hasOfficialData ? "系統已帶入" : lookupFailed ? "找不到官方資料" : "等待查詢"}</span>
          <strong>${escapeHtml(resolvedName)}</strong>
          <small>${escapeHtml(resolvedType)} · ${escapeHtml(yieldDetail)}</small>
        </div>
        <button class="icon-button" data-remove="${index}" type="button" title="刪除部位" aria-label="刪除部位">×</button>
      </div>
      ${hasLineLots ? `<small class="holding-line-note">此金額由 LINE 同步，請從 LINE 對話更新。</small>` : ""}
      <details class="holding-advanced" ${lookupFailed ? "open" : ""}>
        <summary>進階編輯</summary>
        <div class="holding-advanced-fields">
          <label>名稱<input data-field="name" value="${escapeHtml(resolvedName === "等待輸入代號" ? "" : resolvedName)}" ${hasOfficialData ? "readonly" : ""} /></label>
          <label>類型
            <select data-field="type" ${hasOfficialData ? "disabled" : ""}>
              ${["ETF", "市值型", "股票型ETF", "高股息", "個股", "債券", "貨幣", "REITs", "原物料", "多資產", "槓桿型", "反向型", "海外", "主題"].map((type) => `<option ${resolvedType === type ? "selected" : ""}>${type}</option>`).join("")}
            </select>
          </label>
          <label>${officialEtf ? "近12個月配息殖利率（%）" : "殖利率（%）"}<input data-field="dividendYield" type="number" min="0" step="0.01" value="${holding.dividendYield ?? ""}" ${officialEtf ? "readonly" : ""} placeholder="${officialEtf ? "等待官方資料" : ""}" /></label>
        </div>
        <div class="lot-editor">
          <div class="lot-title">
            <strong>分批買入</strong>
            <button class="secondary-button mini-button" data-add-lot="${index}" type="button">新增一筆</button>
          </div>
          ${(holding.lots || []).map((lot, lotIndex) => `
            <div class="lot-row ${lot.source === "line" ? "is-line-synced" : ""}" data-lot="${lotIndex}">
              <label>買入點位${lot.source === "line" ? `<span class="mini-tag">LINE 同步</span>` : ""}<input data-lot-field="price" type="number" min="0" step="0.01" value="${lot.price}" ${lot.source === "line" ? "readonly" : ""} /></label>
              <label>投入金額<input data-lot-field="amount" type="number" min="0" step="1000" value="${lot.amount}" ${lot.source === "line" ? "readonly" : ""} /></label>
              <button class="icon-button" data-remove-lot="${lotIndex}" type="button" title="${lot.source === "line" ? "LINE 同步部位需從 LINE 記帳更新" : "刪除買入項目"}" aria-label="${lot.source === "line" ? "LINE 同步部位" : "刪除買入項目"}" ${lot.source === "line" ? "disabled" : ""}>×</button>
            </div>
          `).join("")}
        </div>
        ${officialEtf
          ? `<small class="data-note">${escapeHtml(officialEtf.issuer)} · 基本資料出表日 ${officialEtf.profileSourceDate || "官方未提供"} · ${escapeHtml(yieldDetail)}${hasOfficialYield ? ` · 收盤價日期 ${holding.yieldPriceDate} · 配息統計截至 ${holding.yieldAsOf}` : ""}</small>`
          : officialStock
            ? `<small class="data-note">${officialStock.market} · ${industryDisplayName(officialStock.industry)} · ${officialStock.latestPrice?.date || "官方端點未提供交易日"}</small>`
            : `<small class="data-note warning">請輸入代號或從搜尋建議選擇 ETF；名稱有多筆結果時請選出正確代號。</small>`}
        ${officialEtf && (!hasOfficialYield || request?.status === "failed") ? `<button class="secondary-button mini-button" data-retry-etf="${escapeHtml(holding.ticker)}" type="button">重試官方資料</button>` : ""}
      </details>
    `;
    root.append(row);
  });

  root.querySelectorAll("[data-holding-amount]").forEach((input) => {
    input.addEventListener("input", (event) => {
      const row = event.target.closest(".holding-row");
      const index = [...root.querySelectorAll(":scope > .holding-row")].indexOf(row);
      if (index < 0 || !state.holdings[index]) return;
      setManualHoldingAmount(state.holdings[index], Number(event.target.value || 0));
      refreshReports();
    });
  });

  root.querySelectorAll("input, select").forEach((input) => {
    input.addEventListener("input", (event) => {
      const row = event.target.closest(".holding-row");
      const index = [...root.querySelectorAll(":scope > .holding-row")].indexOf(row);
      if (index < 0 || !state.holdings[index]) return;
      const field = event.target.dataset.field;
      if (!field) return;
      const numeric = ["amount", "dividendYield", "expenseRatio"].includes(field);
      state.holdings[index][field] = numeric ? Number(event.target.value || 0) : String(event.target.value).trim();
      if (field === "ticker" && (findEtf(event.target.value) || findStock(event.target.value))) {
        state.holdings[index].ticker = String(event.target.value).trim();
        enrichHoldingsFromDatabase();
        if (mergeDuplicateHoldings()) showToast("已合併相同代號的持股");
        renderHoldings();
      }
      if (field === "type") state.holdings[index].sector = defaultSector(event.target.value);
      refreshReports();
    });
  });

  root.querySelectorAll('[data-field="ticker"]').forEach((input) => {
    input.addEventListener("change", (event) => {
      const row = event.target.closest(".holding-row");
      const index = [...root.querySelectorAll(":scope > .holding-row")].indexOf(row);
      if (index < 0 || !state.holdings[index]) return;
      const selected = etfData.resolveEtf(etfDatabase, event.target.value);
      state.holdings[index].ticker = selected?.ticker || String(event.target.value).trim().toUpperCase();
      if (!selected && !findStock(state.holdings[index].ticker)) {
        state.holdings[index].dividendYield = null;
        state.holdings[index].yieldSource = "pending_official";
        showToast("請選擇明確的 ETF 代號；中文名稱有多筆結果時不會自動猜選。");
      }
      enrichHoldingsFromDatabase();
      if (mergeDuplicateHoldings()) showToast("已合併相同代號的持股");
      renderHoldings();
      refreshReports();
    });
  });

  root.querySelectorAll("[data-retry-etf]").forEach((button) => button.addEventListener("click", () => queueEtfData(button.dataset.retryEtf, 1, true)));

  if (focusIndex >= 0 && focusField) {
    const selector = focusField === "holdingAmount" ? "[data-holding-amount]" : `[data-field="${focusField}"]`;
    const restored = root.children[focusIndex]?.querySelector(selector);
    restored?.focus({ preventScroll: true });
    if (restored?.type === "text" && selection !== null) restored.setSelectionRange(selection, selection);
  }

  root.querySelectorAll("[data-lot-field]").forEach((input) => {
    input.addEventListener("input", (event) => {
      const row = event.target.closest(".holding-row");
      const index = [...root.querySelectorAll(":scope > .holding-row")].indexOf(row);
      if (index < 0 || !state.holdings[index]) return;
      const lotIndex = Number(event.target.closest(".lot-row").dataset.lot);
      const field = event.target.dataset.lotField;
      state.holdings[index].lots[lotIndex][field] = Number(event.target.value || 0);
      state.holdings[index].amount = holdingAmount(state.holdings[index]);
      const totalInput = row.querySelector("[data-total-amount]");
      if (totalInput) totalInput.value = formatMoney(state.holdings[index].amount);
      refreshReports();
    });
  });

  root.querySelectorAll("[data-add-lot]").forEach((button) => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.addLot);
      state.holdings[index].lots = [...(state.holdings[index].lots || []), { price: latestMarketPrice(state.holdings[index].ticker) || 0, amount: 0 }];
      renderHoldings();
      refreshReports();
    });
  });

  root.querySelectorAll("[data-remove-lot]").forEach((button) => {
    button.addEventListener("click", () => {
      const row = button.closest(".holding-row");
      const index = [...root.querySelectorAll(":scope > .holding-row")].indexOf(row);
      if (index < 0 || !state.holdings[index]) return;
      state.holdings[index].lots.splice(Number(button.dataset.removeLot), 1);
      if (!state.holdings[index].lots.length) state.holdings[index].lots.push({ price: 0, amount: 0 });
      state.holdings[index].amount = holdingAmount(state.holdings[index]);
      renderHoldings();
      refreshReports();
    });
  });

  root.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      state.holdings.splice(Number(button.dataset.remove), 1);
      renderHoldings();
      refreshReports();
    });
  });
}

function defaultSector(type) {
  return {
    "市值型": "半導體",
    "ETF": "未分類ETF",
    "股票型ETF": "股票型",
    "高股息": "金融",
    "個股": "未分類",
    "債券": "固定收益",
    "貨幣": "貨幣市場",
    "REITs": "不動產",
    "原物料": "原物料",
    "多資產": "多資產",
    "槓桿型": "槓桿型",
    "反向型": "反向型",
    "海外": "全球",
    "主題": "科技"
  }[type] || "未分類";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function refreshReports() {
  schedulePremium();
  invalidatePortfolioIfChanged();
  renderPortfolioAnalysis();
  latestReport = buildReport();
  renderHeader();
  renderQuickResult();
  renderDashboard();
  renderDatabaseView();
  renderFreeReport();
  renderUpgrade();
  renderPaidReport();
  planning.display();
  renderSimulation();
  renderCalendar();
}

function renderHeader() {
  q("#headerStatus").textContent = authState.authenticated
    ? authState.user?.onboardingCompleted ? "會員現金流帳本" : "首次現金流健檢"
    : state.paidUnlocked ? "完整報告已解鎖" : "個人現金流管理";
  document.querySelectorAll(".paid-tab").forEach((tab) => tab.classList.toggle("is-locked", !state.paidUnlocked));
}

function setManualHoldingAmount(holding, nextAmount) {
  if (!holding || (holding.lots || []).some((lot) => lot.source === "line")) return;
  const target = Math.max(0, Number(nextAmount || 0));
  const lots = Array.isArray(holding.lots) && holding.lots.length
    ? holding.lots
    : [{ price: latestMarketPrice(holding.ticker) || 0, amount: 0 }];
  const current = lots.reduce((sum, lot) => sum + Number(lot.amount || 0), 0);
  let allocated = 0;
  lots.forEach((lot, index) => {
    const amount = index === lots.length - 1
      ? target - allocated
      : current > 0
        ? Math.round(target * Number(lot.amount || 0) / current)
        : index === 0 ? target : 0;
    lot.amount = Math.max(0, amount);
    allocated += lot.amount;
  });
  holding.lots = lots;
  holding.amount = target;
}

function dashboardSnapshot() {
  const summary = state.reportMeta?.lineSummary;
  const monthKey = summary?.month || new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Taipei', year:'numeric', month:'2-digit'}).format(new Date());
  const actual = {...summary, income:Number(summary?.income || 0), expense:Number(summary?.expense || 0),
    investment:Number(summary?.investment || 0), investmentIncome:Number(summary?.investmentIncome || 0),
    entries:summary?.entries || summary?.recentEntries || [], counts:summary?.counts || {}};
  actual.remaining = actual.income + actual.investmentIncome - actual.expense - actual.investment;
  const count = Object.values(actual.counts).reduce((sum, n) => sum + Number(n || 0), 0);
  return {monthKey, monthLabel:monthKey.replace('-', ' 年 ') + ' 月', actual,
    usesLineSummary:Boolean(summary?.linked), hasActualEntries:count > 0, actualEntryCount:count,
    hasActualIncome:Number(actual.counts.income || 0) > 0,
    hasActualInflow:Number(actual.counts.income || 0) + Number(actual.counts.investment_income || 0) > 0,
    recentEntries:actual.entries};
}

function dashboardReminders(snapshot) {
  if (!snapshot.hasActualEntries) return [{level:'normal', text:'記下第一筆收支，開始累積本月摘要。'}];
  if (!snapshot.hasActualInflow) return [{level:'normal', text:'補上收入，查看本月結餘。'}];
  if (snapshot.actual.remaining < 0) return [{level:'urgent', text:`依目前記錄，流出超過流入 ${formatMoney(Math.abs(snapshot.actual.remaining))}。可先查看支出明細。`}];
  return [{level:'done', text:`依目前記錄，本月留下 ${formatMoney(snapshot.actual.remaining)}。`}];
}

function cashflowCompositionHtml(values, label = "本月現金流分配") {
  const data = cashflowComposition(values);
  if (!data.base) return '<p class="panel-note cashflow-no-data">尚無金額可顯示；記錄收入與支出後，就能看見分配。</p>';
  const equation = data.shortfall > 0
    ? `流入 ${formatMoney(data.income)} ＋ 缺口 ${formatMoney(data.shortfall)} ＝ 支出與投資 ${formatMoney(data.outflow)}`
    : `流入 ${formatMoney(data.income)} ＝ 支出與投資 ${formatMoney(data.outflow)} ＋ 剩餘 ${formatMoney(data.remaining)}`;
  return `<figure class="cashflow-composition" data-cashflow-base="${data.base}">
    <figcaption>${escapeHtml(label)} · ${equation}</figcaption>
    <div class="cashflow-track" role="img" aria-label="${escapeHtml(equation)}">
      ${data.segments.map((item) => `<span class="cashflow-segment ${item.key}" style="width:${item.percent.toFixed(4)}%" aria-hidden="true"></span>`).join("")}
    </div>
    <div class="cashflow-legend">${data.segments.map((item) => `<span>${item.label}<strong>${formatMoney(item.amount)}</strong>（${item.percent.toFixed(1)}%）</span>`).join("")}</div>
    ${data.shortfall > 0 ? `<p class="cashflow-shortfall">目前記錄的支出與投資超過流入 ${formatMoney(data.shortfall)}；長條顯示流出構成，尚未記錄的收入不會自動補入。</p>` : ""}
  </figure>`;
}

// Monthly journal. Keep the receipt in memory. Review state lives on each saved entry.
let ledgerReceipt = null, ledgerBusy = false;
function journalToday() {
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei"}).format(new Date());
}
function journalKey(s) { return JSON.stringify([financialOwner(),s.monthKey]); }
function journalCategory(type,note) {
  const rules = type==='income' ? [[/薪水|薪資|月薪|本薪/,'本薪'],[/獎金|年終/,'獎金'],[/兼職|接案|外快/,'額外收入']] :
    [[/房租|租金/,'房租'],[/早餐|午餐|晚餐|餐費|便當|咖啡|飲料|宵夜|伙食/,'伙食'],
     [/捷運|公車|交通|加油|停車|高鐵|火車|計程車|uber/i,'交通'],[/電話費|電費|水費|網路費|訂閱/,'生活帳單'],
     [/看病|看醫生|醫療|藥/,'醫療'],[/電影|遊戲|旅遊/,'娛樂'],[/保費|保險/,'保險'],[/學費|課程/,'教育'],[/家用|孝親/,'家庭']];
  return rules.find(([rule])=>rule.test(note))?.[1] || canonicalLedgerCategory(type,'');
}
const ledgerTransfer = /轉帳|轉賬|匯款|繳(?:交)?(?:信用卡|卡費)|信用卡.*(?:繳款|還款|帳單)|卡費/;
const transferHint = '自己的帳戶互轉、已記過的刷卡消費都不用再記。若是新消費，請改填實際用途和金額。';
function journalParse(raw, date) {
  const text = raw.trim();
  if (ledgerTransfer.test(text)) return {error:transferHint};
  const hit = text.match(/^(今天|昨天|前天)?\s*([\p{L} ]{1,40}?)\s*(?:NT\$|\$)?\s*([1-9]\d{0,9}|[1-9]\d{0,2}(?:,\d{3}){1,3})\s*元?$/iu);
  if (!hit) return {error:'請輸入一筆用途和整數金額，例如「早餐 65」。其他記法可用下方表單。'};
  const [,when,topic,digits] = hit, amount=Number(digits.replaceAll(',','')), note=topic.trim();
  if(!note || /[零一二三四五六七八九十百千萬]月|[零一二三四五六七八九十百千萬]日/.test(note) || amount>1e9 || /昨天|今天|前天|明天|上週|上月|星期|禮拜|上個月|週[一二三四五六日]/.test(note)) return {error:'請改用表單確認日期和金額。'};
  const investment=/^(?:投入投資|投資|投資買入)$/.test(note), dividend=/^(?:配息|股息|投資流入)$/.test(note);
  const income=/薪水|薪資|月薪|本薪|收入|獎金|年終|兼職|接案|外快/.test(note);
  const expense=journalCategory('expense',note)!=='其他支出'||/^支出/.test(note);
  if(!investment&&!dividend&&(income===expense || /退款|退費|借款|還款|投資|股息|配息|股票|賣出|買入|折扣|未收|未付/.test(note)))
    return {error:'無法確認收支類型。請用下方表單選擇類型、日期和金額。'};
  const type=investment?'investment':dividend?'investment_income':income?'income':'expense';
  const day=when ? new Date(Date.parse(journalToday()+'T12:00:00Z')-({今天:0,昨天:1,前天:2}[when]*86400000)).toISOString().slice(0,10) : date;
  return {type,amount,note,category:investment?'投資買入':dividend?(note==='投資流入'?'投資流入':'投資配息'):journalCategory(type,note),date:day};
}
// One month at a time. The brief overview and the paged list have separate lifetimes.
const monthKinds={expense:'支出',income:'收入',investment:'投資',investment_income:'投資流入'};
function monthProgress(checked,total) {
  const pct=checked&&checked*100<total?'&lt;1':total?Math.floor(checked*100/total):0;
  return `<div class="ml-progress ${total&&checked===total?'ml-complete':''}">
    <div><span>${total&&checked===total?'✓ 全月已核對':'已核對'} <b>${checked}</b> / ${total} 筆</span><strong>${pct}%</strong></div>
    <progress aria-label="整月核對進度" value="${checked}" max="${total||1}"></progress>
  </div>`;
}
function journalSteps(s) {
  return `<section class="journal-steps" aria-label="整月核對">
    ${monthProgress(s.actual.checkedCount||0,s.actualEntryCount)}
    <button type="button" class="ml-open" data-month-open>查看全部明細 <span aria-hidden="true">→</span></button>
  </section>`;
}
function monthOptions(values,selected) {
  return Object.entries(values).map(([value,label])=>`<option value="${escapeHtml(value)}" ${selected===value?'selected':''}>${escapeHtml(label)}</option>`).join('');
}
function monthRows(page) {
  const groups=new Map();
  for(const item of page.entries){
    if(!groups.has(item.day))groups.set(item.day,[]);
    groups.get(item.day).push(item);
  }
  const weekdays='日一二三四五六';
  return Array.from(groups,([day,entries])=>{
    const d=page.dates[day],date=new Date(day+'T12:00:00+08:00');
    const caption=`${Number(day.slice(5,7))} 月 ${Number(day.slice(8))} 日 · 週${weekdays[date.getUTCDay()]}`;
    const totals=[['流入',d.income+d.investment_income],['支出',d.expense],['投資',d.investment]].filter(([,n])=>n>0)
      .map(([label,n])=>label+' '+formatMoney(n)).join('　');
    return `<section class="ml-day"><header><h3>${caption}</h3><span>整日 ${d.count} 筆</span></header>
      <p>${totals}</p>
      <ul>${entries.map(item=>{
        const category=canonicalLedgerCategory(item.type,item.category);
        const caption=item.note||item.ticker||category;
        const chars=Array.from(caption);
        const subject=chars.length>22
          ? `<details class="ml-note"><summary><strong>${escapeHtml(chars.slice(0,16).join(''))}…</strong></summary><div>${escapeHtml(caption)}</div></details>`
          : `<strong>${escapeHtml(caption)}</strong>`;
        const extra=[monthKinds[item.type],category!==caption?category:'',item.ticker&&item.ticker!==caption?item.ticker:''].filter(Boolean).join(' · ');
        const safe=escapeHtml(item.id),label=escapeHtml(day+' '+caption+' '+formatMoney(item.amount));
        return `<li class="ml-item ${item.checked?'is-checked':''}" data-row="${safe}">
          <label class="ml-tick"><input type="checkbox" data-mark="${safe}" aria-label="核對 ${label}" ${item.checked?'checked':''}><span aria-hidden="true">✓</span></label>
          <div class="ml-desc">${subject}<small>${escapeHtml(extra)}${item.checked?' · 已核對':''}</small></div>
          <div class="ml-money"><strong class="${['income','investment_income'].includes(item.type)?'ml-positive':''}">${lineEntrySignedAmount(item)}</strong>
          <button type="button" data-modify="${safe}" aria-label="修改 ${label}">修改</button></div>
        </li>`;
      }).join('')}</ul></section>`;
  }).join('');
}

function openMonthLedger(trigger) {
  if(ledgerBusy||document.querySelector('#monthLedger'))return;
  const {monthKey:month}=dashboardSnapshot(),owner=financialOwner();
  if(!owner)return;
  const dlg=document.createElement('dialog');
  dlg.id='monthLedger';dlg.className='ml-dialog';dlg.setAttribute('aria-labelledby','mlTitle');
  dlg.innerHTML=`<div class="ml-shell">
    <header class="ml-top"><div><small>${escapeHtml(month.replace('-',' 年 '))} 月</small><h2 id="mlTitle">整月明細</h2></div>
      <button type="button" id="mlClose" aria-label="關閉整月明細" autofocus>關閉</button></header>
    <div class="ml-controls">
      <div id="mlProgress"></div>
      <div class="ml-find"><label class="ml-search">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input id="mlQuery" type="search" aria-label="搜尋用途、備註或金額" placeholder="搜尋用途、備註或金額" maxlength="120" autocomplete="off"></label>
        <button type="button" id="mlPending" aria-pressed="false">待核對</button></div>
      <div class="ml-filter"><select id="mlKind" aria-label="收支類型">${monthOptions({'':'全部收支',...monthKinds},'')}</select>
        <select id="mlCategory" aria-label="分類"><option value="">全部分類</option></select>
        <select id="mlOrder" aria-label="日期排序"><option value="new">最新優先</option><option value="old">最早優先</option></select>
      </div>
    </div>
    <div class="ml-feedback"><span id="mlStatus" role="status" aria-live="polite"></span><button type="button" id="mlReset" hidden>清除篩選</button>
      <button type="button" id="mlRetry" hidden>重新讀取</button></div>
    <div id="mlList" tabindex="0" role="region" aria-label="當月帳目"></div>
    <footer class="ml-pages"><button id="mlPrev" type="button">上一頁</button>
      <select id="mlPage" aria-label="跳至指定頁"></select><button id="mlNext" type="button">下一頁</button>
    </footer>
    <div class="ml-editor" hidden></div></div>`;
  document.body.append(dlg);
  const find=sel=>dlg.querySelector(sel);
  const status=find('#mlStatus'),list=find('#mlList'),retry=find('#mlRetry'),editor=find('.ml-editor');
  const query=find('#mlQuery'),kind=find('#mlKind'),cat=find('#mlCategory'),order=find('#mlOrder'),pending=find('#mlPending');
  const clear=find('#mlReset'),pages=find('#mlPage'),prev=find('#mlPrev'),next=find('#mlNext');
  let generation=0, data=null, busy=false, timer, refreshNeeded=false, lastTarget=null, loading=false;
  const current=()=>dlg.isConnected&&owner===financialOwner()&&month===dashboardSnapshot().monthKey;
  const filtered=()=>!!(query.value.trim()||kind.value||cat.value||pending.getAttribute('aria-pressed')==='true');
  const get=id=>data?.entries.find(e=>e.id===id);
  function disableWhileSaving(value){
    busy=value;
    dlg.querySelectorAll('button,select,input').forEach(el=>el.disabled=value);
    if(!value&&data)paging();
  }
  function paging(){
    const count=Math.max(1,Math.ceil(data.matched/data.limit)),index=Math.floor(data.offset/data.limit);
    prev.disabled=!index;next.disabled=index+1>=count;
    pages.innerHTML=Array.from({length:count},(_,i)=>`<option value="${i}" ${i===index?'selected':''}>第 ${i+1} / ${count} 頁</option>`).join('');
    pages.disabled=count===1;
  }
  function resetEdit(){
    editor.hidden=true;editor.replaceChildren();dlg.classList.remove('ml-editing');
    find('#mlTitle').textContent='整月明細';find('#mlClose').textContent='關閉';
    find('#mlClose').setAttribute('aria-label','關閉整月明細');
  }
  function returnFocus(){
    const target=lastTarget&&Array.from(list.querySelectorAll('[data-modify]')).find(el=>el.dataset.modify===lastTarget);
    (target||list).focus({preventScroll:true});
  }
  function cancelEdit(){
    if(busy)return;
    if(editor.dataset.dirty==='yes'&&!window.confirm('放棄尚未儲存的修改？'))return;
    resetEdit();returnFocus();
  }
  async function load(offset=0,options={}){
    clearTimeout(timer);
    const seq=++generation;
    const y=options.keep?list.scrollTop:0;
    const args={month,search:query.value.trim(),type:kind.value,category:cat.value,unchecked:pending.getAttribute('aria-pressed')==='true',
      oldest:order.value==='old',offset,limit:40,revision:options.paging?data?.revision:undefined};
    loading=true;list.setAttribute('aria-busy','true');list.inert=true;retry.hidden=true;
    status.textContent='讀取中…';prev.disabled=true;next.disabled=true;pages.disabled=true;
    try{
      const response=await apiRequest('/api/ledger/month',{method:'POST',body:JSON.stringify(args)});
      if(seq!==generation||!current())return;
      data=response.page;
      if(data.month!==month)throw Error('月份不符，請重新讀取。');
      const categories=new Set([...data.categories,cat.value].filter(Boolean));
      const chosen=cat.value;
      cat.innerHTML='<option value="">全部分類</option>'+Array.from(categories,v=>`<option>${escapeHtml(v)}</option>`).join('');
      cat.value=chosen;
      const summary=state.reportMeta.lineSummary;
      if(summary&&summary.month===month){
        if((summary.checkedCount||0)!==data.checked||dashboardSnapshot().actualEntryCount!==data.total)refreshNeeded=true;
        summary.checkedCount=data.checked;
      }
      find('#mlProgress').innerHTML=monthProgress(data.checked,data.total);
      const allDone=data.checked===data.total&&data.total>0;
      const noRows=!data.total?'這個月還沒有紀錄。':allDone&&args.unchecked?'這個月的帳目都核對好了。':'沒有符合的紀錄，試著調整篩選條件。';
      list.innerHTML=monthRows(data)||`<p class="ml-empty">${noRows}</p>`;
      list.inert=false;list.scrollTop=y;
      clear.hidden=!filtered();
      status.textContent=(options.message?options.message+'　':'')+(filtered()?'符合 ':'共 ')+data.matched+' 筆';
      paging();
      if(options.focus)list.focus({preventScroll:true});
      if(options.restore){
        const controls=[...list.querySelectorAll('[data-mark]')];
        const el=controls.find(b=>b.dataset.mark===options.restore)||controls[Math.min(controls.length-1,options.index)]||list;
        el.focus({preventScroll:true});
      }
    }catch(err){
      if(seq!==generation||!current())return;
      list.replaceChildren();list.inert=false;data=null;
      retry.hidden=false;clear.hidden=!filtered();status.textContent=(options.message?options.message+'　':'')+(err.status===409?err.message:'明細讀取失敗，請重試。');
    }finally{
      if(seq===generation){loading=false;list.removeAttribute('aria-busy')}
    }
  }
  function filtersChanged(){
    if(busy)return;
    load();
  }
  query.oninput=()=>{
    clearTimeout(timer);++generation;loading=true;list.inert=true;
    prev.disabled=true;next.disabled=true;pages.disabled=true;
    timer=setTimeout(filtersChanged,220);
  };
  query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();filtersChanged()}};
  kind.onchange=cat.onchange=order.onchange=filtersChanged;
  pending.onclick=()=>{pending.setAttribute('aria-pressed',String(pending.getAttribute('aria-pressed')!=='true'));filtersChanged()};
  clear.onclick=()=>{query.value=kind.value=cat.value='';pending.setAttribute('aria-pressed','false');load();query.focus()};
  retry.onclick=()=>load(data?.offset||0,{focus:true});
  pages.onchange=()=>load(Number(pages.value)*data.limit,{paging:true,focus:true});
  next.onclick=()=>load(data.offset+data.limit,{paging:true,focus:true});
  prev.onclick=()=>load(data.offset-data.limit,{paging:true,focus:true});
  function leave(){
    if(busy)return;
    if(!editor.hidden){cancelEdit();return}
    dlg.close();
  }
  find('#mlClose').onclick=leave;
  dlg.oncancel=e=>{e.preventDefault();leave()};
  dlg.onclose=()=>{
    ++generation;clearTimeout(timer);dlg.remove();
    if(owner!==financialOwner())return;
    const restoreFocus=()=>{
      if(document.activeElement!==document.body)return;
      const el=trigger?.isConnected?trigger:Array.from(document.querySelectorAll('[data-month-open]')).find(b=>b.getClientRects().length);
      el?.focus({preventScroll:true});
    };
    restoreFocus();
    if(refreshNeeded)refreshLineSummary({silent:true,month}).then(ok=>{
      if(owner!==financialOwner())return;
      if(!ok)showToast('明細已異動，請更新總覽。');
      restoreFocus();
    });
  };


  dlg.invalidate=()=>{if(!current()){refreshNeeded=false;dlg.close()}};
  async function save(item,action,patch,options){
    if(busy||loading||!current())return;
    const path='/api/ledger/'+encodeURIComponent(item.id);
    const version=item.updatedAt;
    const alert=editor.hidden?status:find('#mlWarning');
    alert.textContent='儲存中…';
    retry.hidden=true;
    disableWhileSaving(true);
    try{
      if(action==='delete')await apiRequest(path+'?version='+encodeURIComponent(version),{method:'DELETE'});
      else if(action==='mark')await apiRequest(path+'/checked',{method:'PATCH',body:JSON.stringify({checked:!item.checked,version})});
      else await apiRequest(path,{method:'PATCH',body:JSON.stringify({patch,version})});
    }catch(error){
      if(!current())return;
      disableWhileSaving(false);
      const stale=[404,409].includes(error.status);
      refreshNeeded=true;
      alert.textContent=stale?'這筆紀錄已變更，請重新讀取。':'未能確認儲存結果，請先重新讀取。';
      retry.hidden=false;
      if(!editor.hidden)find('#mlReload').hidden=false;
      return;
    }
    if(!current())return;
    refreshNeeded=true;
    disableWhileSaving(false);
    resetEdit();
    await load(data.offset,{keep:true,...options});
  }
  list.addEventListener('change',e=>{
    const box=e.target.closest('[data-mark]');
    const item=box&&get(box.dataset.mark);
    if(!item)return;
    box.checked=item.checked;
    const index=Array.from(list.querySelectorAll('[data-mark]')).indexOf(box);
    save(item,'mark',null,{restore:item.id,index,message:item.checked?'已取消核對':'已核對 1 筆'});
  });
  list.onclick=e=>{
    const btn=e.target.closest('[data-modify]');
    const item=btn&&get(btn.dataset.modify);
    if(!item||busy||loading)return;
    lastTarget=item.id;
    dlg.classList.add('ml-editing');
    find('#mlTitle').textContent='修改紀錄';
    find('#mlClose').textContent='取消';
    find('#mlClose').setAttribute('aria-label','取消修改');
    editor.hidden=false;editor.dataset.dirty='';
    editor.innerHTML=`<form id="mlForm">
      <div class="ml-pair"><label>類型<select name="type">${monthOptions(monthKinds,item.type)}</select></label>
        <label>分類<select name="category"></select></label></div>
      <label>金額（元）<input name="amount" type="number" inputmode="numeric" required min="1" max="1000000000" step="1" value="${item.amount}"></label>
      <label>日期<input name="date" type="date" required min="1000-01-01" max="9999-12-31" value="${item.day}"></label>
      <label>用途或備註<input name="note" maxlength="300" value="${escapeHtml(item.note||'')}"></label>
      ${item.ticker?`<small>標的 ${escapeHtml(item.ticker)}，變更類型會移除標的。</small>`:''}
      ${item.checked?'<small>修改後，請重新核對這一筆。</small>':''}
      <span role="alert" id="mlWarning"></span>
      <button type="button" id="mlReload" hidden>放棄修改並重新讀取</button>
      <div class="ml-actions"><button type="button" id="mlDelete">刪除這筆</button><button type="submit">儲存修改</button></div>
    </form>`;
    const form=find('#mlForm'),field=name=>form.elements.namedItem(name);
    const setCategories=()=>{
      const type=field('type').value,selected=type===item.type?canonicalLedgerCategory(type,item.category):'';
      const labels=[...new Set([...(ledgerCategoryOptions[type]||[]),selected].filter(Boolean))];
      field('category').innerHTML=monthOptions(Object.fromEntries(labels.map(v=>[v,v])),selected);
      field('category').parentElement.hidden=!ledgerCategoryOptions[type];
    };
    setCategories();
    field('type').onchange=setCategories;
    form.oninput=()=>{editor.dataset.dirty='yes'};
    form.onsubmit=event=>{
      event.preventDefault();
      const type=field('type').value, day=field('date').value;
      const patch={type,amount:Number(field('amount').value),note:field('note').value.trim(),
        category:ledgerCategoryOptions[type]?field('category').value:type===item.type?item.category:null};
      if(day!==item.day)patch.occurredAt=day+'T12:00:00+08:00';
      if(type!==item.type)patch.ticker=null;
      const target=day.slice(0,7);
      save(item,'edit',patch,{focus:true,message:target!==month?'已移至 '+target:'已更新紀錄'});
    };
    find('#mlReload').onclick=()=>{resetEdit();load(0,{focus:true})};
    find('#mlDelete').onclick=()=>{
      if(window.confirm(`確定刪除 ${item.day}「${item.note||item.ticker||item.category||monthKinds[item.type]}」${formatMoney(item.amount)}？刪除後無法復原。`))
        save(item,'delete',null,{focus:true,message:'已刪除 1 筆'});
    };
    editor.scrollTop=0;
    field('type').focus({preventScroll:true});
  };
  dlg.showModal();
  load();
}
document.addEventListener('click',event=>{
  const trigger=event.target.closest('[data-month-open]');
  if(trigger)openMonthLedger(trigger);
});


function ledgerReceiptHtml(s) {
  const receipt=ledgerReceipt;
  if(!receipt || receipt.key!==journalKey(s)) return '';
  const current=s.recentEntries.find(e=>e.id===receipt.id);
  const canUndo=current && current.amount===receipt.amount && current.updatedAt===receipt.updatedAt;
  return `<div class="journal-receipt" role="status"><span>${escapeHtml(receipt.message)}</span>
    ${canUndo?'<button type="button" data-undo-entry>撤銷新增</button>':''}
    ${receipt.retry?'<button type="button" data-retry-ledger>更新帳本</button>':''}</div>`;
}
function renderDashboard() {
  q('#monthLedger')?.invalidate?.();
  const root=q('#dashboardContent');
  if(!root) return;
  const s=dashboardSnapshot(), today=journalToday(), day=today.startsWith(s.monthKey)?today:s.monthKey+'-01';
  const old=q('#quickLedgerForm');
  const same=root.dataset.renderedMonth===s.monthKey && root.dataset.ledgerOwner===String(financialOwner());
  const draft=old&&same ? Object.fromEntries(new FormData(old)) : null;
  const edit=draft&&old.dataset.entryId;
  const manual=!!(draft&&old.querySelector('details').open);
  const categoriesOpen=same&&root.querySelector('.journal-categories')?.open;
  const active=old?.contains(document.activeElement)?document.activeElement:null;
  const focusedName=active?.name, selection=active?.selectionStart;
  root.dataset.renderedMonth=s.monthKey;
  root.dataset.ledgerOwner=String(financialOwner());
  q('#dashboardTitle').textContent=s.monthKey===today.slice(0,7)?'本月總覽':'收支總覽';
  root.innerHTML=`
    <div class="journal-main">
      ${reportCashflowSummaryHtml(true)}
      <section id="dashboardRecentEntries" aria-labelledby="dashboardRecentTitle">
        <h3 id="dashboardRecentTitle">記一筆</h3>
        <form id="quickLedgerForm" novalidate>
          <div class="journal-fast">
            <label for="ledgerSentence">輸入用途和金額</label>
            <div><input id="ledgerSentence" name="sentence" maxlength="100" enterkeyhint="send" placeholder="例如：早餐 65" aria-describedby="ledgerPreview" autocomplete="off">
            <button type="submit" class="primary-button">記下</button></div>
            <small id="ledgerPreview" aria-live="polite"></small>
          </div>
          <details class="journal-manual">
            <summary>逐欄填寫或補登</summary>
            <div class="journal-fields">
              <label>類型<select name="type"><option value="expense">生活支出</option><option value="income">收入</option><option value="investment">投入投資</option><option value="investment_income">投資流入</option></select></label>
              <label>金額<input name="amount" type="number" min="1" max="1000000000" step="1" required inputmode="numeric" placeholder="0"></label>
              <label class="journal-note">用途或備註<input name="note" maxlength="200" placeholder="例如：午餐"></label>
              <label>日期<input name="date" type="date" required value="${day}"></label>
              <label>分類<select name="category"></select></label>
              <button type="submit" class="primary-button">記一筆</button>
              <button type="button" id="cancelLedgerEdit" class="text-link-button" hidden>取消修改</button>
            </div>
          </details>
          <p id="quickLedgerStatus" role="status" aria-live="polite"></p>
        </form>
        ${ledgerReceiptHtml(s)}
        <button type="button" class="journal-jump" data-month-open>查看全部明細 · 已核對 ${s.actual.checkedCount||0} / ${s.actualEntryCount} 筆 →</button>
      </section>
      <section class="journal-history"><div class="journal-row"><h3>最近明細</h3><button type="button" class="ml-link" data-month-open>查看全部 ${s.actualEntryCount} 筆 →</button></div>
        ${s.hasActualEntries?`<ul class="journal-lines">${s.recentEntries.map(e=>{
          const date=new Date(e.occurredAt).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric'});
          const category=canonicalLedgerCategory(e.type,e.category), title=e.note||e.ticker||category;
          const id=escapeHtml(e.id), safe=escapeHtml(title);
          const kind={expense:'支出',income:'收入',investment:'投入投資',investment_income:'投資流入'}[e.type];
          return `<li><div><strong>${safe}</strong><small>${date} · ${kind}${category!==title&&category!=='未分類'?' · '+escapeHtml(category):''}</small></div>
            <b class="${['income','investment_income'].includes(e.type)?'inflow':''}">${lineEntrySignedAmount(e)}</b>
            <div class="journal-actions"><button type="button" data-edit-entry="${id}" aria-label="修改 ${date} ${safe}">修改</button><button type="button" data-delete-entry="${id}" aria-label="刪除 ${date} ${safe}">刪除</button></div></li>`;
        }).join('')}</ul>`:'<p>還沒有紀錄。試著記下今天第一筆收支。</p>'}
      </section>
    </div>
    <aside class="journal-side" aria-label="月份與分析">
      ${journalSteps(s)}
      ${s.hasActualEntries?`<details class="journal-categories" ${categoriesOpen?'open':''}><summary>支出分類與明細</summary>${expenseCategoryOverviewHtml(s.actual)}${ledgerBreakdownHtml(s.actual)}</details>`:''}
      ${monthCloseSummaryHtml()}
      <div class="dashboard-secondary-actions"><button class="text-link-button" data-goto="inputView" data-focus-section="householdCashflowSection" type="button">我的資料</button><button class="text-link-button" data-goto="freeReportView" data-member-nav="report" type="button">我的報告</button></div>
    </aside>`;
  planning.dashboard();
  q('#dashboardPeriod').innerHTML=`<label class="month-picker"><input aria-label="查看月份" type="month" id="summaryMonth" value="${escapeHtml(s.monthKey)}"></label>`;
  const form=q('#quickLedgerForm'), fields=form.elements, details=form.querySelector('details');
  const sentence=fields.namedItem('sentence'), category=fields.namedItem('category');
  const status=q('#quickLedgerStatus');
  const setCategories=(value='')=>{
    const type=fields.namedItem('type').value, list=ledgerCategoryOptions[type]||[];
    category.innerHTML='<option value="">自動分類</option>'+[...new Set([...list,value])].filter(Boolean).map(v=>`<option>${escapeHtml(v)}</option>`).join('');
    category.value=value; category.parentElement.hidden=!list.length;
  };
  const preview=()=>{
    const raw=sentence.value.trim(), x=journalParse(raw,day);
    q('#ledgerPreview').classList.remove('entry-alert');
    q('#ledgerPreview').textContent=!raw?`${day} · 試試「薪水 38000」或「昨天捷運 40」`:x.error||`${x.date} · ${({income:'收入',expense:'支出',investment:'投入',investment_income:'流入'})[x.type]} · ${x.category} ${formatMoney(x.amount)}`;
    const hint=journalCategory(fields.namedItem('type').value,fields.namedItem('note').value);
    category.options[0].textContent='自動 · '+hint;
  };
  function mode(){
    const editing=!!form.dataset.entryId;
    if(editing)details.open=true;
    form.querySelector('.journal-fast').hidden=details.open;
    sentence.disabled=details.open;
    details.querySelector('summary').textContent=editing?'正在修改 · 請確認金額與日期':details.open?'改用一句話記帳':'逐欄填寫或補登';
    details.querySelector('[type=submit]').textContent=editing?'儲存修改':'記一筆';
    q('#dashboardRecentTitle').textContent=editing?'修改這筆紀錄':'記一筆';
    q('#cancelLedgerEdit').hidden=!editing;
    form.querySelectorAll('[type=submit]').forEach(b=>b.disabled=ledgerBusy);
  }
  if(draft){
    for(const [name,v] of Object.entries(draft))if(name!=='category')fields.namedItem(name).value=v;
    sentence.value=old.elements.namedItem('sentence').value;
    if(old.dataset.requestId)form.dataset.requestId=old.dataset.requestId;
    if(old.dataset.entryVersion)form.dataset.entryVersion=old.dataset.entryVersion;
    if(edit)form.dataset.entryId=edit;
    status.textContent=old.querySelector('[role=status]').textContent;
    details.open=manual;
  }
  setCategories(draft?.category);mode();preview();
  if(draft&&focusedName){
    const el=fields.namedItem(focusedName);el.focus({preventScroll:true});
    if(selection!=null)el.setSelectionRange(selection,selection);
  }
  details.ontoggle=()=>{mode();if(details.open)status.textContent='';};
  details.querySelector('summary').onclick=e=>{if(form.dataset.entryId)e.preventDefault();};
  form.oninput=e=>{delete form.dataset.requestId;status.textContent='';if(e.target.name==='type')setCategories();preview();};
  form.onsubmit=e=>saveQuickLedgerEntry(e,day);
  function reset(){
    delete form.dataset.entryId;delete form.dataset.entryVersion;delete form.dataset.requestId;form.reset();details.open=false;
    setCategories();status.textContent='';mode();preview();
  }
  q('#cancelLedgerEdit').onclick=()=>{reset();sentence.focus()};
  root.querySelectorAll('[data-edit-entry]').forEach(b=>b.onclick=()=>{
    if(ledgerBusy)return;
    if((form.dataset.entryId||sentence.value||fields.namedItem('amount').value||fields.namedItem('note').value)&&!window.confirm('放棄尚未儲存的輸入，改為修改這筆？'))return;
    const e=s.recentEntries.find(x=>x.id===b.dataset.editEntry);
    if(!e)return;
    reset();form.dataset.entryId=e.id;form.dataset.entryVersion=e.updatedAt||'';
    fields.namedItem('type').value=e.type;fields.namedItem('amount').value=e.amount;fields.namedItem('note').value=e.note||'';
    fields.namedItem('date').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(new Date(e.occurredAt));
    setCategories(e.category||'');mode();preview();fields.namedItem('amount').focus();
  });
  root.querySelectorAll('[data-delete-entry]').forEach(b=>b.onclick=()=>deleteQuickLedgerEntry(b.dataset.deleteEntry));
  const undo=root.querySelector('[data-undo-entry]');
  if(undo) undo.onclick=()=>deleteQuickLedgerEntry(ledgerReceipt.id,true);
  const retry=root.querySelector('[data-retry-ledger]');
  if(retry)retry.onclick=async()=>{if(await refreshLineSummary({month:ledgerReceipt.target,silent:true})){ledgerReceipt=null;renderDashboard();}};
  q('#summaryMonth').onchange=async e=>{
    const target=e.target.value;
    if((form.dataset.entryId||sentence.value||fields.namedItem('amount').value||fields.namedItem('note').value)&&!window.confirm('切換月份會清除尚未儲存的輸入，確定切換？')){e.target.value=s.monthKey;return;}
    if(!target||ledgerBusy||!await refreshLineSummary({month:target,silent:true})){
      e.target.value=s.monthKey;if(target)showToast('月份未切換，請再試一次。');
    }
  };
  bindGotoButtons();
}


function monthCloseSummaryHtml() {
  const summary = state.reportMeta?.lineSummary;
  const current = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit'}).format(new Date());
  const month = summary?.month < current ? summary : summary?.previousMonthSummary;
  if (!month) return '';
  const hasData = month.hasData ?? Object.values(month.counts || {}).some(n => n > 0);
  const hasInflow = Number(month.counts?.income || 0) + Number(month.counts?.investment_income || 0) > 0;
  const conclusion = !hasData ? '這個月尚無記錄。' : !hasInflow ? '補上收入，查看月結。' : `這個月${month.remaining < 0 ? '流出超過流入' : '留下'} ${formatMoney(Math.abs(month.remaining))}。`;
  return `<section class="month-close-summary" aria-label="月結摘要"><h3>${escapeHtml(month.month)} 月結</h3><p class="month-close-conclusion">${conclusion}</p><small>依目前記錄，補帳後自動更新。</small><button type="button" class="text-link-button" data-close-month="${escapeHtml(month.month)}">查看 ${Number(month.month.slice(5))} 月明細</button></section>`;
}

async function finishLedgerChange(s,target,message,entry) {
  const refreshed=await refreshLineSummary({silent:true,month:target});
  const now=dashboardSnapshot();
  if(journalKey(now)!==journalKey(s)&&now.monthKey!==target){ledgerBusy=false;renderDashboard();return;}
  if(!refreshed)ledgerReceipt={key:journalKey(now),message:message+'。摘要尚未更新，請勿重送。',target,retry:true};
  else ledgerReceipt={key:journalKey(now),message,id:entry?.id,amount:entry?.amount,updatedAt:now.recentEntries.find(e=>e.id===entry?.id)?.updatedAt};
  ledgerBusy=false;
  renderDashboard();
  const receipt=q('.journal-receipt');
  if(receipt){
    receipt.tabIndex=-1;
    receipt.focus({preventScroll:true});
    receipt.scrollIntoView({block:'nearest',behavior:'instant'});
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)receipt.animate([{opacity:.35,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:280});
  }
}
async function saveQuickLedgerEntry(event,day) {
  event.preventDefault();
  if(ledgerBusy)return;
  const form=event.currentTarget, manual=form.querySelector('details').open;
  const values=new FormData(form), status=q('#quickLedgerStatus'), editing=form.dataset.entryId;
  const s=dashboardSnapshot();
  let x;
  if(manual){
    const {type,note,amount,date,category}=Object.fromEntries(values);
    if(!form.reportValidity())return;
    if(ledgerTransfer.test(note)&&!window.confirm(transferHint+' 確定這是一筆尚未記過的收支？'))return;
    x={type,note,date,amount:Number(amount),category:category||(!ledgerCategoryOptions[type]?null:journalCategory(type,note))};
  }else{
    x=journalParse(values.get('sentence')||'',day);
    if(x.error){
      const hint=q('#ledgerPreview');
      status.textContent='';
      hint.textContent=x.error;
      hint.classList.add('entry-alert');
      q('#ledgerSentence').focus();
      return;
    }
  }
  const {date,...entry}=x;
  entry.occurredAt=date+'T12:00:00+08:00';
  const original=s.recentEntries.find(e=>e.id===editing);
  if(editing&&(!original||(original.updatedAt||'')!==(form.dataset.entryVersion||''))){status.textContent='這筆紀錄已變更，請重新選取明細。';return;}
  if(original&&original.type!==entry.type)entry.ticker=null;
  if(original && original.type===entry.type && !ledgerCategoryOptions[entry.type])entry.category=original.category;
  form.dataset.requestId ||= crypto.randomUUID();
  const requestId=form.dataset.requestId;
  ledgerBusy=true;
  form.querySelectorAll('button').forEach(b=>b.disabled=true);
  const url=editing?'/api/ledger/'+encodeURIComponent(editing):'/api/ledger';
  try{
    const result=await apiRequest(url,{method:editing?'PATCH':'POST',body:JSON.stringify(editing?{patch:entry,version:original.updatedAt}:{...entry,requestId})});
    const current=q('#quickLedgerForm');
    if(current.dataset.requestId===requestId){
      current.reset();current.querySelector('details').open=false;delete current.dataset.entryVersion;
      delete current.dataset.requestId;delete current.dataset.entryId;
      current.querySelector('[role=status]').textContent='';
    }
    const label=entry.note||entry.category||({investment:'投入投資',investment_income:'投資流入'}[entry.type]);
    await finishLedgerChange(s,date.slice(0,7),`✓ ${editing?'已更新':'已記下'} ${label} ${formatMoney(entry.amount)}`,editing?null:result.entry);
  }catch(error){
    ledgerBusy=false;
    q('#quickLedgerStatus').textContent=error.message+'，請先核對明細再重試。';
    q('#quickLedgerForm').querySelectorAll('button').forEach(b=>b.disabled=false);
  }
}
async function deleteQuickLedgerEntry(id,undo=false) {
  if(ledgerBusy)return;
  const s=dashboardSnapshot(),entry=s.recentEntries.find(e=>e.id===id);
  if(!entry||!window.confirm(`確定${undo?'撤銷新增':'刪除'}「${entry.note||entry.category||'此筆'} ${formatMoney(entry.amount)}」？`))return;
  ledgerBusy=true;
  try{
    await apiRequest('/api/ledger/'+encodeURIComponent(id)+'?version='+encodeURIComponent(entry.updatedAt),{method:'DELETE'});
    if(q('#quickLedgerForm').dataset.entryId===id)q('#cancelLedgerEdit').click();
    await finishLedgerChange(s,s.monthKey,undo?'已撤銷新增':'已刪除這筆紀錄');
  }catch(error){ledgerBusy=false;showToast(error.message);}
}


function updateProfileInputs() {
  profileFields.forEach((field) => {
    const input = q(`#${field}`);
    if (input) input.value = state.profile[field];
  });
}

function syncQuizInputs() {
  const hasStockRoute = Boolean(document.querySelector("[data-check-type='stock']"));
  if (state.leadProfile.checkType === "stock" && !hasStockRoute) {
    state.leadProfile.checkType = "cashflow";
  }
  const income = q("#quizIncome");
  const expense = q("#quizExpense");
  const savings = q("#quizSavings");
  if (income) income.value = state.profile.monthlyIncome || "";
  if (expense) expense.value = monthlyTotalExpense(state.profile) || "";
  if (savings) savings.value = state.profile.cashSavings || "";
  const stockBudget = q("#stockMonthlyBudget");
  if (stockBudget) stockBudget.value = state.leadProfile.stockMonthlyBudget || "";
  q("#dataConsent").checked = state.consent.accepted;
  q("#contactChannel").value = state.consent.contactChannel;
  q("#contactValue").value = state.consent.contactValue;
  const stockMode = state.leadProfile.checkType === "stock";
  q("#cashflowQuiz").hidden = stockMode;
  q("#stockQuiz").hidden = !stockMode;
  q("#quickCheckTitle").textContent = stockMode ? "股票投資安全評估" : "現金流基礎評估";
  q("#quickGenerateBtn").textContent = stockMode ? "產生股票安全報告" : "產生免費報告";
  document.querySelectorAll("[data-check-type]").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.checkType === state.leadProfile.checkType);
  });
  document.querySelectorAll("[data-capacity]").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.capacity === state.leadProfile.capacity);
  });
  document.querySelectorAll("[data-concern]").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.concern === state.leadProfile.concern);
  });
  document.querySelectorAll("[data-pressure]").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.pressure === state.leadProfile.debtInsurancePressure);
  });
  ["reason", "drop", "count", "horizon"].forEach((field) => {
    document.querySelectorAll(`[data-stock-${field}]`).forEach((button) => {
      button.classList.toggle("is-selected", button.dataset[`stock${field[0].toUpperCase()}${field.slice(1)}`] === state.leadProfile[`stock${field[0].toUpperCase()}${field.slice(1)}`]);
    });
  });
}

function currentFlowStep() {
  return Number(document.querySelector(".flow-step.is-active")?.dataset.flowStep || 1);
}

function setFlowStep(step) {
  const nextStep = Math.min(6, Math.max(1, Number(step) || 1));
  document.querySelectorAll(".flow-step").forEach((item) => {
    item.classList.toggle("is-active", Number(item.dataset.flowStep) === nextStep);
  });
  const bar = q("#flowProgressBar");
  if (bar) bar.style.width = `${(nextStep / 6) * 100}%`;
  const text = q("#flowProgressText");
  if (text) text.textContent = `第 ${nextStep} 步，共 6 步`;
  showValidationErrors("#quickValidationErrors", []);
}

function flowStepErrors(step) {
  const errors = [];
  if (step === 1 && (q("#quizIncome").value === "" || Number(q("#quizIncome").value) <= 0)) errors.push("填寫每月收入");
  if (step === 2 && (q("#quizExpense").value === "" || Number(q("#quizExpense").value) < 0)) errors.push("填寫每月必要支出");
  if (step === 3 && (q("#quizSavings").value === "" || Number(q("#quizSavings").value) < 0)) errors.push("填寫目前存款");
  return errors;
}

function syncFlowFromInputs() {
  const income = Number(q("#quizIncome")?.value || 0);
  const expense = Number(q("#quizExpense")?.value || 0);
  const savings = Number(q("#quizSavings")?.value || 0);
  if (income > 0) state.profile.monthlyIncome = income;
  if (expense >= 0 && q("#quizExpense")?.value !== "") {
    state.profile.fixedExpense = expense;
    state.profile.insuranceExpense = 0;
    state.profile.loanExpense = 0;
    state.profile.retirementMonthlyNeed = Math.max(30000, Math.round(expense / 1000) * 1000);
  }
  if (savings >= 0 && q("#quizSavings")?.value !== "") state.profile.cashSavings = savings;
  const monthlyInvestment = Math.min(capacityAmount(state.leadProfile.capacity || "5000to10000"), Math.max(0, income - expense));
  if (income > 0 && q("#quizExpense")?.value !== "") state.profile.monthlyInvestment = monthlyInvestment;
  refreshReports();
}

function bindFlowSteps() {
  document.querySelectorAll("[data-flow-next]").forEach((button) => {
    button.addEventListener("click", () => {
      const step = currentFlowStep();
      const errors = flowStepErrors(step);
      showValidationErrors("#quickValidationErrors", errors);
      if (errors.length) return;
      syncFlowFromInputs();
      setFlowStep(button.dataset.flowNext);
    });
  });
  document.querySelectorAll("[data-flow-back]").forEach((button) => {
    button.addEventListener("click", () => setFlowStep(button.dataset.flowBack));
  });
  ["quizIncome", "quizExpense", "quizSavings"].forEach((id) => {
    q(`#${id}`)?.addEventListener("input", () => {
      syncFlowFromInputs();
      renderQuickResult();
    });
  });
  setFlowStep(1);
}

function initTypewriter() {
  const target = document.querySelector("[data-typewriter]");
  if (!target) return;
  const fullText = target.dataset.typewriter || target.textContent;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    target.textContent = fullText;
    return;
  }
  target.textContent = "";
  let index = 0;
  const tick = () => {
    target.textContent = fullText.slice(0, index);
    index += 1;
    if (index <= fullText.length) window.setTimeout(tick, 42);
  };
  tick();
}

function initScrollAnimations() {
  const animated = document.querySelectorAll("[data-animate], #journalExampleBar .cashflow-track");
  if (!animated.length) return;
  if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    animated.forEach((item) => item.classList.add("is-visible"));
    return;
  }
  document.body.classList.add("motion-ready");
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.05 });
  document.querySelectorAll(".stagger-grid").forEach((group) => {
    [...group.children].filter((item) => item.hasAttribute("data-animate")).forEach((item, index) => {
      item.style.setProperty("--reveal-delay", `${Math.min(index, 5) * 90}ms`);
    });
  });
  // Paint the starting state before observing above-the-fold elements.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    animated.forEach((item) => observer.observe(item));
  }));
}

// Keep the destination visible below both sticky navigation rows.
function stickyHeight() {
  const height = [q(".app-header"), q("#memberNavigation")].reduce((sum, el) =>
    sum + (el && ["sticky", "fixed"].includes(getComputedStyle(el).position) ? el.offsetHeight : 0), 0);
  document.documentElement.style.setProperty("--dock", height + "px");
  return height;
}

function alignWorkspace(el, behavior) {
  if (!el?.getClientRects().length) return;
  const top = el.getBoundingClientRect().top + window.scrollY - stickyHeight() - 14;
  window.scrollTo({ top: Math.max(0, top), behavior });
}

function positionMonthClose() {
  const summary = q("#dashboardContent .month-close-summary");
  if (!summary) return;
  if (window.matchMedia("(max-width: 900px)").matches) {
    q("#dashboardContent .journal-steps")?.after(summary);
  } else {
    q("#dashboardContent .dashboard-secondary-actions")?.before(summary);
  }
}

function initStickyNav() {
  const header = q(".app-header");
  if (!header) return;
  const sizes = new ResizeObserver(stickyHeight);
  sizes.observe(header);
  sizes.observe(q("#memberNavigation"));
  window.matchMedia("(max-width: 900px)").addEventListener("change", positionMonthClose);
  const sync = () => header.classList.toggle("is-scrolled", window.scrollY > 24);
  sync();
  window.addEventListener("scroll", sync, { passive: true });
}

function loadBrandFonts() {
  if (document.querySelector("link[data-brand-fonts]")) return;
  const link = document.createElement("link");
  link.dataset.brandFonts = "true";
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;600&family=Noto+Serif+TC:wght@500;600;700&display=swap";
  document.head.appendChild(link);
}

function showValidationErrors(selector, errors) {
  const root = q(selector);
  if (!root) return;
  root.hidden = errors.length === 0;
  root.innerHTML = errors.length
    ? `<strong>請先完成以下資料</strong><ul>${errors.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>${errors.some((item) => item.includes("回到首頁")) ? `<button class="secondary-button mini-button" data-goto="landingView" data-focus-section="quickCheckPanel" type="button">回首頁完成同意</button>` : ""}`
    : "";
  bindGotoButtons();
}

function refreshVisibleDetailedValidation() {
  const root = q("#profileValidationErrors");
  if (root && !root.hidden) showValidationErrors("#profileValidationErrors", detailedValidationErrors());
}

function quickValidationErrors() {
  const errors = [];
  if (!state.consent.accepted) errors.push("勾選報告保存與資料使用同意");
  if (state.leadProfile.checkType === "cashflow") {
    if (q("#quizIncome").value === "" || Number(q("#quizIncome").value) <= 0) errors.push("填寫每月收入");
    if (q("#quizExpense").value === "" || Number(q("#quizExpense").value) < 0) errors.push("填寫每月固定支出");
    if (q("#quizSavings").value === "" || Number(q("#quizSavings").value) < 0) errors.push("填寫目前存款");
  } else {
    if (q("#stockMonthlyBudget").value === "" || Number(q("#stockMonthlyBudget").value) <= 0) errors.push("填寫每月股票投入金額");
    const answered = new Set(state.inputCompletion.stockAnswers);
    const labels = {
      stockReason: "選擇買股票的原因",
      stockDrop: "選擇股票跌 20% 時的做法",
      stockCount: "選擇目前個股檔數",
      stockHorizon: "選擇資金不能動用的期間"
    };
    Object.entries(labels).forEach(([key, label]) => {
      if (!answered.has(key)) errors.push(label);
    });
  }
  return errors;
}

function detailedValidationErrors() {
  const errors = [];


  if (!Number.isFinite(Number(state.profile.cashSavings)) || Number(state.profile.cashSavings) < 0) errors.push("填寫現金存款");
  if (!state.consent.accepted) errors.push("回到首頁勾選報告保存與資料使用同意");
  return errors;
}

function reportSubmission() {
  return {
    anonymousId: state.anonymousId,
    checkType: state.leadProfile.checkType,
    consent: {
      accepted: state.consent.accepted,
      acceptedAt: state.consent.acceptedAt
    },
    contact: {
      channel: state.consent.contactChannel,
      value: state.consent.contactValue
    },
    input: {
      inputVersion,
      profile: structuredClone(state.profile),
      holdings: structuredClone(state.holdings),
      monthlyCashflows: structuredClone(state.monthlyCashflows),
      inputCompletion: structuredClone(state.inputCompletion),
      leadProfile: structuredClone(state.leadProfile)
    },
    report: {
      reportVersion,
      generatedAt: state.reportMeta.generatedAt,
      score: latestReport.score,
      status: latestReport.status,
      breakdown: latestReport.breakdown,
      prescription: latestReport.prescription,
      stockSafety: latestReport.stockSafety,
      risks: latestReport.risks,
      overlap: {
        score: latestReport.overlap.score,
        topStock: latestReport.overlap.topStock,
        topSector: latestReport.overlap.topSector,
        message: latestReport.overlap.message
      }
    }
  };
}

async function saveGeneratedReport() {
  const existingLineSummary = state.reportMeta?.lineSummary || null;
  const existingLineBinding = state.reportMeta?.lineBinding || null;
  state.reportMeta = {
    generatedAt: new Date().toISOString(),
    inputVersion,
    reportVersion,
    storageStatus: backendAvailable() ? "saving" : "local_only",
    reportId: null,
    accessCode: null,
    expiresAt: null,
    entitlements: [],
    ...(existingLineSummary ? { lineSummary: existingLineSummary } : {}),
    ...(existingLineBinding ? { lineBinding: existingLineBinding } : {})
  };
  applyEntitlements([]);
  refreshReports();
  if (!backendAvailable()) {
    persist();
    return null;
  }
  try {
    const result = await apiRequest("/api/reports", {
      method: "POST",
      body: JSON.stringify(reportSubmission())
    });
    state.reportMeta = {
      ...state.reportMeta,
      storageStatus: "saved",
      reportId: result.report.id,
      accessCode: result.report.accessCode,
      expiresAt: result.report.expiresAt,
      entitlements: result.report.entitlements || []
    };
    applyEntitlements(result.report.entitlements || []);
    state.anonymousId = result.report.anonymousId;
    if (authState.authenticated) {
      const onboarding = await apiRequest("/api/users/me/onboarding/complete", {
        method: "POST",
        body: JSON.stringify({ reportId: result.report.id })
      });
      authState.user = onboarding.user;
      refreshMemberAuthUi();
    }
    persist();
    refreshReports();
    showToast("報告已加密保存");
    return result.report;
  } catch (error) {
    state.reportMeta.storageStatus = "save_failed";
    state.reportMeta.storageError = error.message;
    persist();
    refreshReports();
    showToast(`報告已產生，但後臺保存失敗：${error.message}`);
    return null;
  }
}

function applyQuickCheck() {
  if (state.leadProfile.checkType === "stock") {
    state.leadProfile.stockMonthlyBudget = Number(q("#stockMonthlyBudget")?.value || 0);
    state.profile.monthlyInvestment = Math.min(state.leadProfile.stockMonthlyBudget, Math.max(0, investableCashflow(state.profile)));
    refreshReports();
    persist();
    return;
  }
  const income = Number(q("#quizIncome")?.value || 0);
  const expense = Number(q("#quizExpense")?.value || 0);
  const savings = Number(q("#quizSavings")?.value || 0);
  const capacity = state.leadProfile.capacity || "5000to10000";
  const monthlyInvestment = Math.min(capacityAmount(capacity), Math.max(0, income - expense));
  state.profile.monthlyIncome = income;
  state.profile.fixedExpense = expense;
  state.profile.insuranceExpense = 0;
  state.profile.loanExpense = 0;
  state.profile.cashSavings = savings;
  state.profile.monthlyInvestment = monthlyInvestment;
  state.profile.retirementMonthlyNeed = Math.max(30000, Math.round(expense / 1000) * 1000);
  updateProfileInputs();

  refreshReports();
  persist();
}

function renderQuickResult() {
  const root = q("#quickResult");
  if (!root || !latestReport?.prescription) return;
  if (state.leadProfile.checkType === "stock") {
    const stock = latestReport.stockSafety;
    root.innerHTML = `
      <div class="quick-result-card stock-${stock.level}">
        <span>${stock.label} · ${stock.budgetTier}</span>
        <strong>${stock.title}。每月個股建議先控制在 ${formatMoney(stock.monthlyStockMax)} 內。</strong>
      </div>
    `;
    return;
  }
  const item = latestReport.prescription;
  root.innerHTML = `
    <div class="quick-result-card">
      <span>目前試算</span>
      <strong>每月可規劃 ${formatMoney(item.budget)}，先放 ${formatMoney(item.safety)} 安全水位，${formatMoney(item.invest)} 再投入。</strong>
    </div>
  `;
}

function hasEnteredHoldings(holdings) {
  return holdings.some((holding) => holdingAmount(holding) > 0);
}

function workspaceNavHtml(active = "freeReportView", activeSection = "") {
  const items = [
    { view: "freeReportView", label: "健檢結果" },
    { view: "inputView", label: "我的資料", section: "householdCashflowSection" },
    { view: "inputView", label: "我的投資", section: "etfAllocationSection" },
    { view: "dashboardView", label: "記收支", section: "dashboardRecentEntries" }
  ];
  return `
    <nav class="workspace-nav" aria-label="報告工作台導覽">
      <div class="workspace-tabs">
        ${items.map((item) => {
          const isActive = active === item.view && (!item.section || item.section === activeSection);
          const sectionAttr = item.section ? ` data-focus-section="${item.section}"` : "";
          return `<button class="workspace-tab ${isActive ? "is-active" : ""}" data-goto="${item.view}"${sectionAttr} type="button">${item.label}</button>`;
        }).join("")}
      </div>
      <div class="workspace-actions">
        <button class="text-link-button" data-goto="dashboardView" data-member-nav="overview" type="button">回本月總覽</button>
        <button class="text-link-button" data-goto="landingView" data-focus-section="quickCheckPanel" data-allow-member-onboarding="true" type="button">重新健檢</button>
      </div>
    </nav>
  `;
}

function decorateHoldingDependentReport(report) {
  if (hasEnteredHoldings(report.holdings)) return;
  const score = q("#freeReport .score-panel");
  if (!score) return;
  const metricValues = score.querySelectorAll(".metric strong");
  if (metricValues[1]) metricValues[1].textContent = "—";
  if (metricValues[2]) metricValues[2].textContent = "—";
}

function scoreHtml(report) {
  if (authState.user?.onboardingCompleted && (!dashboardSnapshot().actual.income || !dashboardSnapshot().actual.expense)) {
    return '<section class="score-panel"><h3>財務摘要</h3><strong class="missing-value" aria-label="尚無足夠記帳資料">—</strong><p>補上收入與支出後查看分析。</p></section>';
  }
  return `
    <section class="score-panel report-score-panel" id="reportScore" data-report-block="score">
      <span class="badge">${report.status}</span>
      <div class="score-circle" style="--score:${report.score}">
        <strong>${report.score}</strong>
      </div>
      <div class="metrics">
        <div class="metric"><span>本月結餘</span><strong>${formatMoney(investableCashflow(report.profile))}</strong></div>
        <div class="metric"><span>投資年配息估算（已知部分）</span><strong>${formatMoney(annualDividend(report.holdings))}</strong><small>${escapeHtml(yieldCoverageNote(report.holdings))}</small></div>
        <div class="metric"><span>高股息依賴</span><strong>${pct(report.highDividendRatio)}</strong></div>
        <div class="metric"><span>${state.simulationYears} 年後的退休缺口</span><strong>${premiumData ? formatMoney(report.gap.gap) : "見未來規劃"}</strong></div>
      </div>
    </section>
  `;
}

function breakdownHtml(report) {
  const labels = {
    saving: "儲蓄率",
    emergency: "緊急預備金",
    diversification: "投資分散度",
    stability: "現金流穩定度",
    retirement: "退休準備度"
  };
  return `
    <section class="panel">
      <h3>分數拆解</h3>
      <div class="breakdown">
        ${Object.entries(report.breakdown).map(([key, value]) => `
          <div class="bar-row">
            <div class="bar-meta"><span>${labels[key]}</span><strong>${Math.round(value)}</strong></div>
            <div class="bar-track"><div class="bar-fill" style="--value:${value}%"></div></div>
          </div>
        `).join("")}
      </div>
    </section>
  `;
}

function risksHtml(report, paid) {
  return `
    <section class="panel ${paid ? "" : "locked"}">
      <h3>3 大風險</h3>
      <div class="risk-list">
        ${report.risks.map((risk) => `
          <article class="risk-card ${risk.level === "high" ? "high" : risk.level === "low" ? "low" : ""}">
            <h4>${risk.title}</h4>
            <p>${paid ? risk.body : "已偵測到此風險，完整處理順序與調整方式在完整報告中解鎖。"}</p>
          </article>
        `).join("")}
      </div>
    </section>
  `;
}

function dataSourceHtml() {
  const db = etfDatabase;
  const quality = etfDataQuality;
  const missing = quality.warnings.filter((item) => item.includes("尚未接上官方資料")).slice(0, 3);
  const etfScope = quality.counts.etfs >= 20 ? "全市場快照" : `${quality.counts.etfs || 0} 檔樣本`;
  return `
    <section class="panel">
      <h3>資料來源狀態</h3>
      <div class="metrics">
        <div class="metric"><span>ETF 主檔</span><strong>${etfScope}</strong></div>
        <div class="metric"><span>股票主檔</span><strong>${quality.counts.stocks ? `${quality.counts.stocks} 檔` : "未接"}</strong></div>
        <div class="metric"><span>配息</span><strong>${quality.counts.distributions ? "已接" : "未接"}</strong></div>
        <div class="metric"><span>資料日</span><strong>${db?.metadata?.officialPerformanceDate || "無"}</strong></div>
        <div class="metric"><span>狀態</span><strong>${quality.status === "failed" ? "錯誤" : quality.warnings.length ? "有警示" : "通過"}</strong></div>
      </div>
      <p class="panel-note">正式入庫只採官方或可追溯來源；缺少 00878 成分股權重或全市場 ETF 分類時，會保留缺資料狀態，不用第三方資料硬補。</p>
      ${missing.length ? `<ul class="feature-list">${missing.map((item) => `<li>${item}</li>`).join("")}</ul>` : `<p>${quality.counts.etfs && quality.counts.distributions ? '目前 ETF 主檔與配息快照已可使用。' : '部分資料尚未載入，缺值不代表零。'}</p>`}
    </section>
  `;
}

function stockExposureHtml(report) {
  const exposure = report.overlap.stockExposure;
  const total = totalInvested(report.holdings);
  const sectorRows = groupExposureRows(exposure.rows, total);
  return `
    <section class="panel">
      <h3>整體股票重疊度</h3>
      <div class="metrics">
        <div class="metric"><span>重疊風險</span><strong>${report.overlap.score === null ? "—" : Math.round(report.overlap.score)}</strong></div>
        <div class="metric"><span>最大股票曝險</span><strong>${report.overlap.topStock.ticker}</strong></div>
        <div class="metric"><span>最大占比</span><strong>${report.overlap.stockExposure.rows.length ? pct(report.overlap.topStock.share) : "—"}</strong></div>
        <div class="metric"><span>穿透覆蓋率</span><strong>${total > 0 ? pct(exposure.coverageRate) : "—"}</strong></div>
      </div>
      <p>${report.overlap.score === null ? "—" : report.overlap.message}</p>${portfolioResultHtml(report.overlap.stockExposure.result)}
      <div class="inline-table">
        <div class="table-title">
          <h3>股票族群總佔比</h3>
          <span>依官方產業代碼歸納為 ${sectorRows.length} 類</span>
        </div>
        <p class="table-help">這裡不是股票代號清單，而是把 ETF 底層成分股與直接持股穿透後，依正式產業別整理成較容易理解的族群。</p>
        <table>
          <thead><tr><th>族群</th><th>主要官方產業</th><th>代表曝險</th><th>穿透金額</th><th>總佔比</th></tr></thead>
          <tbody>
            ${sectorRows.slice(0, 10).map((row) => `
              <tr>
                <td>${row.name}</td>
                <td>${row.industries || "未分類"}</td>
                <td>${row.examples || "-"}</td>
                <td>${formatMoney(row.amount)}</td>
                <td>${pct(row.share)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
      <div class="inline-table">
        <div class="table-title">
          <h3>前十大底層股票</h3>
          <span>${exposure.rows.length} 檔</span>
        </div>
        <table>
          <thead><tr><th>股票</th><th>名稱</th><th>族群</th><th>官方產業</th><th>金額</th><th>占比</th><th>來源數</th></tr></thead>
          <tbody>
            ${exposure.rows.slice(0, 10).map((row) => `
              <tr>
                <td>${row.ticker}</td>
                <td>${row.name}</td>
                <td>${row.sector}</td>
                <td>${row.industry || "未分類"}</td>
                <td>${formatMoney(row.amount)}</td>
                <td>${pct(row.share)}</td>
                <td>${new Set(row.sources.map((source) => source.ticker)).size}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
      ${exposure.unresolved.length ? `
        <div class="risk-list">
          ${exposure.unresolved.slice(0, 4).map((item) => `
            <article class="risk-card">
              <h4>${item.ticker} ${item.name}</h4>
              <p>${item.reason}，${item.amount === null ? "金額無法單獨判定" : `未穿透金額約 ${formatMoney(item.amount)}`}。</p>
            </article>
          `).join("")}
        </div>
      ` : ""}
    </section>
  `;
}

function beginnerPrescriptionHtml(report) {
  const item = report.prescription;
  return `
    <section class="panel prescription-panel" id="reportPriorityActions" data-report-block="actions">
      <span class="eyebrow">免費報告先給你方向</span>
      <h3>本月最該做的 3 件事</h3>
      <div class="prescription-grid">
        <article class="prescription-card">
          <span>先處理</span>
          <strong>${item.firstAction}</strong>
        </article>
        <article class="prescription-card">
          <span>月投入配置</span>
          <strong>${item.allocation}</strong>
        </article>
        <article class="prescription-card">
          <span>先不要做</span>
          <strong>${item.avoid}</strong>
        </article>
      </div>
      <p class="panel-note">你選的壓力狀態是「${pressureLabel(state.leadProfile?.debtInsurancePressure)}」，最想解決的是「${item.concern}」。完整報告會把安全水位、還款壓力、每月分配與月份現金流一起排進去。</p>
    </section>
  `;
}

function stockSafetyHtml(report) {
  const item = report.stockSafety;
  return `
    <section class="panel stock-safety-panel stock-${item.level}">
      <div class="stock-light-head">
        <span class="stock-light" aria-hidden="true"></span>
        <div>
          <strong>股票能不能買 · ${item.label}</strong>
          <h3>${item.title}</h3>
        </div>
      </div>
      <p>你填寫的每月股票投入上限是 ${formatMoney(item.statedBudget)}，分級為 ${item.budgetTier}。依目前現金流與安全水位，個股部位建議先控制在每月 ${formatMoney(item.monthlyStockMax)} 內。</p>
      <div class="stock-answer-grid">
        <article><span>你現在每月最多只適合拿多少買股票</span><strong>${formatMoney(item.monthlyStockMax)}</strong></article>
        <article><span>單一個股最多不要超過多少</span><strong>${formatMoney(item.singleStockMax)}</strong></article>
        <article><span>你目前不適合做什麼操作</span><strong>${item.avoid}</strong></article>
      </div>
      <p class="panel-note">目前個股檔數判定為 ${item.stockCount} 檔，緊急預備金約 ${item.reserveMonths.toFixed(1)} 個月。單一個股原則上不超過可投資資產 10%，也不要用 3 個月內會用到的生活費買股票。資料庫只用來查核代號、產業與集中風險，不提供選股推薦。</p>
    </section>
  `;
}

function trustSourceHtml() {
  const quality = etfDataQuality;
  return `
    <section class="panel trust-panel">
      <span class="eyebrow">資料來源</span>
      <h3>本工具先用你的現金流資料產生健康報告，有持股時才輔助查核官方資料。</h3>
      <div class="metrics">
        <div class="metric"><span>現金流題目</span><strong>5 題</strong></div>
        <div class="metric"><span>ETF 主檔</span><strong>${quality.counts.etfs || 0} 檔</strong></div>
        <div class="metric"><span>配息資料</span><strong>${quality.counts.distributions || 0} 筆</strong></div>
        <div class="metric"><span>資料狀態</span><strong>${quality.status === "failed" ? "需檢查" : "可查核"}</strong></div>
      </div>
      <button class="secondary-button" data-goto="databaseView" type="button">查看 ETF 官方資料與走勢</button>
    </section>
  `;
}

function journalLandscape() {
  return `<svg aria-hidden="true" class="journal-landscape" viewBox="0 0 240 135" fill="none">
    <circle cx="153" cy="60" r="28" fill="#f5cb89"/><g stroke="#edcd93" opacity=".45">
    <circle cx="153" cy="60" r="34"/><circle cx="153" cy="60" r="41" stroke-dasharray="1 5"/></g>
    <path d="M30 107Q86 63 120 73T180 72Q220 54 240 30V136H30Z" fill="#789c83"/>
    <path d="M2 128Q59 101 104 98T180 77T240 67V136H2Z" fill="#436f61"/>
    <path d="M0 135Q72 93 113 111T240 83V135Z" fill="#254f45"/>
    <g stroke="#ffdfab" stroke-width="1.4" stroke-linecap="round"><path d="M67 41q5-1 8 4q2-6 9-7M93 28q4 0 6 3q3-5 7-5M85 54q3 0 5 3q2-4 5-5"/></g>
    <path d="M125 136Q183 118 141 110T152 92Q127 100 149 106T152 136" fill="#ecd29c"/>
    <path fill="#fce2a6" d="M156 93V81l8-9 8 9v12Z"/><path fill="#bb8052" d="M172 93V81l-8-9h15l8 9v12Z"/>
    <path fill="#1d443b" d="M151 83l13-14h16l12 14h-20l-8-9-8 9Zm11 10v-7h4v7Zm31-2 8-17h-5l8-17 8 17h-5l9 17Zm18 8 12-23h-6l10-25 11 25h-6l10 23Z"/>
    <g fill="#a4b99c"><circle cx="105" cy="122" r="2"/><circle cx="89" cy="112" r="1.4"/><circle cx="218" cy="113" r="2"/><circle cx="205" cy="119" r="1.5"/></g>
  </svg>`;
}
function reportCashflowSummaryHtml(compact=false) {
  const s=dashboardSnapshot(), a=s.actual, counts=a.counts;
  const value=(key,amount)=>Number(counts[key])>0?formatMoney(amount):'—';
  const total=Number(a.income)+Number(a.investmentIncome);
  const top=[...(a.expenseCategories||[])].sort((x,y)=>y.amount-x.amount)[0];
  const previous=a.previousMonthSummary;
  const delta=previous?.counts?.expense>0 && counts.expense>0 ? a.expense-previous.expense:null;
  const prompt=!s.hasActualEntries?'記下第一筆，開始整理這個月。':!s.hasActualInflow?'還沒記收入，結餘先留白。':!counts.expense?'目前只有流入或投資紀錄，記得補上生活支出。':
    a.remaining<0?'流出較多，可以先核對大筆支出。':top?`${escapeHtml(top.category||'其他支出')}占生活支出 ${Math.round(top.amount/a.expense*100)}%，是目前最大類別。`:'可從明細核對本月收支。';
  const month=s.monthKey.split('-');
  return `<section class="report-cashflow-summary journal-balance" data-report-block="cashflow" aria-label="${escapeHtml(s.monthLabel)}收支">
    <div class="journal-scene">
      ${journalLandscape()}
      <div class="report-cashflow-grid ${Math.max(a.income,a.expense)>=1000000?'journal-large-grid':''}">
        <article><span>收入</span><strong>${value('income',a.income)}</strong></article>
        <article><span>生活支出</span><strong>${value('expense',a.expense)}</strong></article>
        <article><span>${month[0]} 年 ${Number(month[1])} 月 · ${s.hasActualInflow&&a.remaining<0?'流出超過流入':'結餘'}</span><strong class="${Math.abs(a.remaining)>=1000000?'journal-long':''}">${s.hasActualInflow?formatMoney(a.remaining):'—'}</strong></article>
      </div>
    </div>
    ${(a.investment||a.investmentIncome)?`<div class="journal-invest">投入投資 ${value('investment',a.investment)}　投資流入 ${value('investment_income',a.investmentIncome)}</div>`:''}
    <p class="journal-prompt">${prompt}</p>
    ${compact?'':`<div class="journal-analysis">
      ${s.hasActualInflow?`<h4>這筆結餘怎麼算？</h4><p>流入 ${formatMoney(total)} − 生活支出 ${formatMoney(a.expense)} − 投資投入 ${formatMoney(a.investment)} ＝ ${formatMoney(a.remaining)}</p>`:''}
      <small>僅計入已登錄的收支。流入含投資入帳，未記項目顯示「—」，結餘不代表帳戶餘額。</small>
      ${delta===null?'':`<p>和 ${escapeHtml(previous.month)} 的記錄相比，生活支出${!delta?'相同':(delta>0?'多 ':'少 ')+formatMoney(Math.abs(delta))}。兩個月記錄的天數可能不同。</p>`}
      ${counts.expense?`<h4>錢花在哪裡？</h4>${(a.expenseCategories||[]).map(c=>`<div class="journal-share"><div>${escapeHtml(c.category||'其他支出')} · ${c.count} 筆<strong>${formatMoney(c.amount)}</strong></div><meter aria-label="${escapeHtml(c.category||'其他支出')}占比" value="${c.amount}" max="${a.expense}"></meter></div>`).join('')}`:''}
      <button type="button" class="ml-link" data-month-open>查看全部明細 · ${s.actualEntryCount} 筆 →</button>
      ${s.hasActualInflow?`<details><summary>查看收支分配與比例</summary>${cashflowCompositionHtml(a,'收支分配')}</details>`:''}
    </div>`}
  </section>`;
}


function missingHoldingCalloutHtml(report) {
  if (hasEnteredHoldings(report.holdings)) return "";
  return `
    <section class="missing-data-callout report-missing-holdings">
      <div>
        <strong>ETF 指標還缺部位資料</strong>
        <p>補上代號與金額後，才會計算高股息依賴與年配息。</p>
      </div>
      <button class="secondary-button mini-button" data-goto="inputView" data-focus-section="etfAllocationSection" type="button">補 ETF 部位配置</button>
    </section>
  `;
}

function reportUpgradeCtaHtml() {
  if(state.paidUnlocked)return `
    <section class="report-upgrade-cta" id="reportUpgradeCta" data-report-block="upgrade">
      <div><span class="eyebrow">完整功能已開通</span><h3>查看你的完整財務分析</h3>
      <p>開啟詳細分析、配息壓力測試與月份規劃。</p></div>
      <button class="primary-button" data-goto="paidReportView" data-member-nav="report" type="button">開啟完整報告</button>
    </section>`;
  return `
    <section class="report-upgrade-cta" id="reportUpgradeCta" data-report-block="upgrade">
      <div>
        <span class="eyebrow">需要更完整的規劃時</span>
        <h3>查看完整月份規劃與諮詢方案</h3>
        <p>免費分數與三個行動會繼續保留；升級後再查看壓力測試、資產模擬與完整處理順序。</p>
      </div>
      <button class="primary-button" data-goto="upgradeView" data-member-nav="report" type="button">查看完整方案</button>
    </section>
  `;
}

function reportRecordHtml() {
  const meta = state.reportMeta;
  if (!meta) return "";
  const statusText = {
    saving: "正在加密保存",
    saved: "已加密保存",
    local_only: "目前只保存在這台裝置",
    save_failed: "後臺保存失敗"
  }[meta.storageStatus] || "尚未保存";
  return `
    <section class="panel report-record-panel">
      <h3>報告紀錄</h3>
      <div class="metrics">
        <div class="metric"><span>產生時間</span><strong>${new Date(meta.generatedAt).toLocaleString("zh-TW")}</strong></div>
        <div class="metric"><span>輸入版本</span><strong>${meta.inputVersion}</strong></div>
        <div class="metric"><span>報告版本</span><strong>${meta.reportVersion}</strong></div>
        <div class="metric"><span>保存狀態</span><strong>${statusText}</strong></div>
      </div>
      ${meta.reportId && authState.authenticated ? `
        <div class="access-code-box">
          <p>這份報告已歸戶到你的 LINE 會員帳號。重新整理、關閉後再開或換裝置登入，都會自動讀回最新資料。</p>
          <code>報告編號：${meta.reportId}</code>
        </div>
      ` : meta.reportId ? `
        <div class="access-code-box">
          <p>跨裝置重新開啟需要以下兩項資料。請自行保存，後臺不會顯示原始存取碼。</p>
          <code>報告編號：${meta.reportId}</code>
          <code>存取碼：${meta.accessCode}</code>
          <p class="panel-note">保存期限：${new Date(meta.expiresAt).toLocaleDateString("zh-TW")}</p>
        </div>
      ` : ""}
      ${meta.storageError ? `<p class="data-note warning">${escapeHtml(meta.storageError)}</p>` : ""}
      <div class="report-tools">
        ${authState.authenticated ? "" : `
          <label>報告編號<input id="restoreReportId" type="text" /></label>
          <label>存取碼<input id="restoreAccessCode" type="password" /></label>
          <button class="secondary-button" id="restoreReportBtn" type="button">重新開啟報告</button>
        `}
        <button class="secondary-button" id="downloadReportBtn" type="button">下載報告 JSON</button>
        ${meta.reportId ? `<button class="secondary-button danger-button" id="deleteReportBtn" type="button">刪除後臺報告</button>` : ""}
      </div>
    </section>
  `;
}

const ledgerCategoryOptions = {
  income: ["本薪", "獎金", "額外收入", "其他收入"],
  expense: ["房租", "伙食", "交通", "交際", "服飾", "生活帳單", "保險", "貸款", "醫療", "娛樂", "教育", "家庭", "其他支出"]
};

function canonicalLedgerCategory(type, category) {
  const value = String(category || "").trim();
  if (type === "income") {
    if (["固定收入", "月薪", "薪水"].includes(value)) return "本薪";
    if (["收入", ""].includes(value)) return "其他收入";
  }
  if (type === "expense" && value === "餐飲") return "伙食";
  return value || (type === "expense" ? "其他支出" : type === "income" ? "其他收入" : "未分類");
}

function lineEntryText(entry) {
  const type = { income: "收入", expense: "支出", investment: "投資買入", investment_income: "投資流入" }[entry.type] || "記帳";
  const category = canonicalLedgerCategory(entry.type, entry.category);
  const subject = entry.ticker || entry.note || category || type;
  const date = new Date(entry.occurredAt).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric" });
  return `${date} · ${type}／${category} · ${subject}`;
}

function lineEntrySignedAmount(entry) {
  const sign = ["expense", "investment"].includes(entry.type) ? "−" : "+";
  return `${sign}${formatMoney(entry.amount)}`;
}

function categoryRowsHtml(items = [], emptyText = "尚無分類資料") {
  if (!items.length) return `<p class="panel-note">${emptyText}</p>`;
  return `<div class="ledger-category-rows">${items.map((item) => `
    <div><span>${escapeHtml(canonicalLedgerCategory(item.type || "", item.category))} · ${Number(item.count || 0)} 筆</span><strong>${formatMoney(item.amount)}</strong></div>
  `).join("")}</div>`;
}

function expenseCategoryOverviewHtml(summary = {}) {
  const items = (summary.expenseCategories || [])
    .map((item) => ({ ...item, amount: Number(item.amount || 0), count: Number(item.count || 0) }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount || String(a.category).localeCompare(String(b.category), "zh-Hant"));
  const total = Number(summary.expense || 0);
  if (!items.length || total <= 0) return "";
  return `
    <section class="expense-category-overview" aria-labelledby="expenseCategoryOverviewTitle">
      <div class="expense-category-overview-head">
        <div>
          <span class="dashboard-kicker">本月支出統計</span>
          <h4 id="expenseCategoryOverviewTitle">支出分類總表</h4>
        </div>
        <strong>${formatMoney(total)}</strong>
      </div>
      <p>依目前實際支出由高到低排列；百分比以本月實際總支出計算。</p>
      <div class="expense-category-bars">
        ${items.map((item) => {
          const share = Math.round(item.amount / total * 1000) / 10;
          const category = canonicalLedgerCategory("expense", item.category);
          return `
            <article class="expense-category-bar">
              <div class="expense-category-bar-meta"><span>${escapeHtml(category)} · ${item.count} 筆</span><strong>${formatMoney(item.amount)} <small>${share}%</small></strong></div>
              <div class="expense-category-bar-track" role="progressbar" aria-label="${escapeHtml(category)}占本月支出的比例" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}"><span style="--expense-share:${share}%"></span></div>
            </article>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

function ledgerBreakdownHtml(summary = {}) {
  return `
    <div class="ledger-breakdowns">
      <details>
        <summary><span>收入細項</span><strong>${formatMoney(summary.income)}</strong></summary>
        ${categoryRowsHtml((summary.incomeCategories || []).map((item) => ({ ...item, type: "income" })), "本月尚無收入明細")}
      </details>
      <details>
        <summary><span>支出細項</span><strong>${formatMoney(summary.expense)}</strong></summary>
        ${categoryRowsHtml((summary.expenseCategories || []).map((item) => ({ ...item, type: "expense" })), "本月尚無支出明細")}
      </details>
    </div>
  `;
}

function ledgerCategorySelectHtml(entry) {
  const options = ledgerCategoryOptions[entry.type];
  if (!options) return `<span class="ledger-category-label">${escapeHtml(canonicalLedgerCategory(entry.type, entry.category))}</span>`;
  const selected = canonicalLedgerCategory(entry.type, entry.category);
  const values = options.includes(selected) ? options : [...options, selected];
  return `
    <select data-ledger-category data-entry-id="${escapeHtml(entry.id)}" data-entry-type="${escapeHtml(entry.type)}" aria-label="修改${entry.type === "income" ? "收入" : "支出"}分類">
      ${values.map((category) => `<option value="${escapeHtml(category)}" ${category === selected ? "selected" : ""}>${escapeHtml(category)}</option>`).join("")}
    </select>
  `;
}

function ledgerEditableEntriesHtml(entries = []) {
  if (!entries.length) return "";
  return `
    <div class="line-recent-entries ledger-entry-editor">
      <strong>本月記帳明細</strong>
      <p class="panel-note">系統會先自動分類；若分類不合適，可直接在此修正。</p>
      ${entries.map((entry) => `
        <div class="ledger-entry-row">
          <span>${escapeHtml(lineEntryText(entry))}</span>
          ${ledgerCategorySelectHtml(entry)}
          <strong>${lineEntrySignedAmount(entry)}</strong>
        </div>
      `).join("")}
    </div>
  `;
}

function lineSyncHtml() {
  const meta = state.reportMeta;
  if (!meta?.reportId) {
    return `
      <section class="panel line-sync-panel">
        <h3>LINE 懶人記帳同步</h3>
        <p>先完成免費健檢並保存報告，才可以把 LINE 記帳連到這份報告。</p>
      </section>
    `;
  }
  if (!meta.accessCode && !authState.authenticated) {
    return `
      <section class="panel line-sync-panel">
        <h3>LINE 懶人記帳同步</h3>
        <p>請在上方輸入報告編號與存取碼重新開啟報告，再建立 LINE 綁定。</p>
      </section>
    `;
  }
  const summary = meta.lineSummary;
  const binding = meta.lineBinding;
  return `
    <section class="panel line-sync-panel">
      <div class="panel-head">
        <div>
          <h3>LINE 懶人記帳同步</h3>
          <p class="panel-note">綁定後，在官方 LINE 輸入「買早餐 65」、「賺 3000」或「買 0056 10000」，本月數字會在此更新。</p>
        </div>
        <button class="secondary-button mini-button" id="refreshLineSummaryBtn" type="button">重新整理</button>
      </div>
      ${summary?.linked ? `
        <div class="metrics compact-metrics">
          <div class="metric"><span>本月總收入</span><strong>${formatMoney(summary.income)}</strong></div>
          <div class="metric"><span>投資流入</span><strong>${formatMoney(summary.investmentIncome)}</strong></div>
          <div class="metric"><span>本月總支出</span><strong>${formatMoney(summary.expense)}</strong></div>
          <div class="metric"><span>投資買入</span><strong>${formatMoney(summary.investment)}</strong></div>
          <div class="metric"><span>剩餘現金流</span><strong>${formatMoney(summary.remaining)}</strong></div>
        </div>
        ${(summary.etfPositions || []).length ? `
          <div class="line-etf-positions">
            <strong>LINE 累積 ETF 部位</strong>
            ${(summary.etfPositions || []).map((position) => `
              <div class="kv"><span>${escapeHtml(position.ticker)} · ${position.count} 筆</span><strong>${formatMoney(position.amount)}</strong></div>
            `).join("")}
          </div>
        ` : ""}
        ${ledgerBreakdownHtml(summary)}
        ${ledgerEditableEntriesHtml(summary.entries || summary.recentEntries || [])}
        <p class="panel-note">已同步 ${escapeHtml(summary.month)} 的實際記帳與 ETF 部位；收支摘要與報告共用實際記帳。</p>
        <p class="panel-note">LINE 使用者識別碼會雜湊保存，記帳備註與來源加密保存；記帳保留 3 年，可隨時刪除全部 LINE 財務資料。</p>
        <div class="button-row">
          <button class="secondary-button" data-goto="dashboardView" data-member-nav="overview" type="button">查看收支摘要</button>
          <button class="secondary-button" data-goto="inputView" data-focus-section="etfAllocationSection" type="button">查看 ETF 部位</button>
          <button class="secondary-button danger-button" id="deleteLineDataBtn" type="button">刪除全部 LINE 財務資料</button>
        </div>
      ` : authState.authenticated ? `
        <p class="panel-note">LINE 會員已連結。按「重新整理」讀取本月最新記帳資料。</p>
      ` : `
        <p class="panel-note">尚未綁定 LINE。按下按鈕取得 15 分鐘有效的 6 位數綁定碼。</p>
        ${binding?.status === "pending" ? `
          <div class="access-code-box line-binding-code">
            <p>請到官方 LINE 帳號傳送：</p>
            <code>綁定 ${binding.code}</code>
            <p class="panel-note">有效至：${new Date(binding.expiresAt).toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
        ` : ""}
        <button class="primary-button" id="createLineBindingBtn" type="button">產生 LINE 綁定碼</button>
      `}
      ${authState.authenticated ? `
        <div class="button-row member-account-tools">
          <button class="secondary-button" id="logoutAllBtn" type="button">登出所有裝置</button>
          <button class="secondary-button danger-button" id="deleteMemberAccountBtn" type="button">刪除會員帳號</button>
        </div>
      ` : ""}
    </section>
  `;
}

function isEtfHolding(holding) {
  return holding.assetKind === "etf" || Boolean(findEtf(holding.ticker))
    || /^0\d{3,5}[A-Z]?$/.test(String(holding.ticker || "").toUpperCase()) || /ETF/i.test(holding.type || "");
}

function syncLineEtfPositions(positions = []) {
  const previous = state.holdings;
  state.holdings = previous.filter((holding) => !isEtfHolding(holding));
  positions.filter((position) => position.ticker && Number(position.amount) > 0).forEach((position) => {
    const ticker = String(position.ticker).trim().toUpperCase();
    const existing = previous.find((holding) => isEtfHolding(holding) && holding.ticker.toUpperCase() === ticker);
    const holding = existing || normalizeHolding({ ticker, name: ticker, type: "ETF", amount: Number(position.amount) });
    holding.lots = existing && holdingAmount(existing) === Number(position.amount)
      ? existing.lots.map((lot) => ({ ...lot, source: "web" }))
      : [{ price: latestMarketPrice(ticker) || 0, amount: Number(position.amount), source: "web" }];
    holding.amount = Number(position.amount);
    holding.lineSynced = true;
    state.holdings.push(holding);
  });
  enrichHoldingsFromDatabase();
  mergeDuplicateHoldings();
}

function applyLineSummaryToState(summary) {
  if (!summary?.linked) return false;
  const month = Number(String(summary.month || "").slice(5, 7));
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!hasUnsyncedFinancialDraft()) {
    if (summary.financialSettings) {
      state.profile = { ...state.profile, ...summary.financialSettings.profile };
      state.monthlyCashflows = normalizeMonthlyCashflows(summary.financialSettings.monthlyCashflows, state.profile);
      state.holdings = summary.financialSettings.holdings.map(normalizeHolding);
    }
    if (summary.profile?.updatedAt || summary.financialSettings || summary.holdings?.length || summary.etfPositions?.length) syncLineEtfPositions(summary.holdings || summary.etfPositions || []);
  }
  updateProfileInputs();

  state.reportMeta.lineAppliedAt = new Date().toISOString();
  enrichHoldingsFromDatabase();
  renderHoldings();
  return true;
}

async function createLineBinding() {
  const meta = state.reportMeta;
  if (!backendAvailable() || !meta?.reportId || !meta.accessCode) {
    showToast("請先保存或重新開啟報告，再建立 LINE 綁定。");
    return;
  }
  try {
    const result = await apiRequest("/api/line/bindings", {
      method: "POST",
      body: JSON.stringify({ reportId: meta.reportId, accessCode: meta.accessCode })
    });
    state.reportMeta.lineBinding = result.binding;
    if (result.binding.status === "linked") {
      await refreshLineSummary({ silent: true });
      showToast("這份報告已綁定 LINE 帳本。");
      return;
    }
    refreshReports();
    showToast("已產生綁定碼，請到 LINE 傳送「綁定 6 位數碼」。");
  } catch (error) {
    showToast(error.message);
  }
}

let summaryRequestSequence = 0;
async function refreshLineSummary({ silent = false, month = state.reportMeta?.lineSummary?.month } = {}) {
  const meta = state.reportMeta || (state.reportMeta = {});
  const requestedFinancialSignature = JSON.stringify(financialSettingsSnapshot());
  const requestSequence = ++summaryRequestSequence;
  const requestOwner = financialOwner();
  if (!backendAvailable() || (!authState.authenticated && (!meta?.reportId || !meta.accessCode))) return null;
  try {
    const reportQuery = meta?.reportId ? `&reportId=${encodeURIComponent(meta.reportId)}` : "";
    const reportHeaders = meta?.accessCode ? { "X-Report-Access-Code": meta.accessCode } : {};
    const result = await apiRequest(`/api/users/me/cashflow?limit=20${month ? `&month=${encodeURIComponent(month)}` : ""}${reportQuery}`, {
      headers: reportHeaders
    });
    if (requestSequence !== summaryRequestSequence || requestOwner !== financialOwner()) return null;
    if (result.cashflow.linked && !result.cashflow.profile?.updatedAt) {
      const existingHoldings = result.cashflow.holdings || [];
      const [profileResult, holdingsResult] = await Promise.all([
        apiRequest("/api/profile", {
          method: "PATCH",
          headers: reportHeaders,
          body: JSON.stringify({ reportId: meta?.reportId || null, profile: state.profile })
        }),
        existingHoldings.length
          ? Promise.resolve({ holdings: existingHoldings })
          : apiRequest("/api/holdings", {
            method: "PATCH",
            headers: reportHeaders,
            body: JSON.stringify({
              reportId: meta?.reportId || null,
              holdings: state.holdings
                .filter(isEtfHolding)
                .map((holding) => ({ ticker: holding.ticker, amount: holdingAmount(holding) }))
                .filter((holding) => holding.ticker && holding.amount > 0)
            })
          })
      ]);
      result.cashflow.profile = profileResult.profile;
      result.cashflow.holdings = holdingsResult.holdings;
      result.cashflow.etfPositions = holdingsResult.holdings.map((holding) => ({ ...holding, count: 0 }));
    }
    if (requestSequence !== summaryRequestSequence || requestOwner !== financialOwner()) return null;
    state.reportMeta.lineSummary = result.cashflow;
    if (result.cashflow.linked) state.reportMeta.lineBinding = { status: "linked", linkedAt: result.cashflow.linkedAt };
    if (JSON.stringify(financialSettingsSnapshot()) === requestedFinancialSignature) applyLineSummaryToState(result.cashflow);
    persist();
    refreshReports();
    if (!silent) showToast(result.cashflow.linked ? "LINE 記帳摘要已更新。" : "尚未完成 LINE 綁定。");
    return result.cashflow;
  } catch (error) {
    if (!silent) showToast(error.message);
    return null;
  }
}

let financialSaveTimer;
let financialSaveQueue = Promise.resolve();
let manualFinancialSave = null;
function setFinancialSaveStatus(status, message) {
  const output = q("#financialSaveStatus");
  if (output) { output.dataset.status = status; output.textContent = message; }
  document.querySelectorAll("[data-save-financial]").forEach((button) => {
    button.disabled = status === "saving";
    button.setAttribute("aria-busy", String(status === "saving"));
  });
  const button = q("#saveFinancialDataBtn");
  if (button) button.textContent = status === "saving" ? "儲存中…" : "儲存全部變更";
}

function saveAllFinancialChanges() {
  if (manualFinancialSave) return manualFinancialSave;
  const save = async () => {
    try {
      clearTimeout(financialSaveTimer);
      persist();
      return await syncWebFinancialData();
    } catch (error) {
      setFinancialSaveStatus("error", "無法儲存，請保留此頁並重試：" + error.message);
      return false;
    }
  };
  manualFinancialSave = save().finally(() => { manualFinancialSave = null; });
  return manualFinancialSave;
}
function financialSettingsSnapshot() {
  return structuredClone({ profile: state.profile, monthlyCashflows: state.monthlyCashflows,
    holdings: state.holdings.map((holding) => ({ ...holding, assetKind: isEtfHolding(holding) ? "etf" : "stock" })) });
}
function financialOwner() { return authState.authenticated ? authState.user?.id : state.reportMeta?.reportId; }
function hasUnsyncedFinancialDraft() {
  return Boolean(state.financialDraft?.dirty && state.financialDraft.owner === financialOwner());
}
function queueFinancialSave() {
  state.financialDraft = { dirty: true, owner: financialOwner() };
  try { persist(); } catch (error) {
    setFinancialSaveStatus("error", "瀏覽器無法保存修改，請保留此頁並重試：" + error.message);
    return;
  }
  setFinancialSaveStatus("pending", "有新的變更，等待同步。");
  clearTimeout(financialSaveTimer);
  financialSaveTimer = setTimeout(() => syncWebFinancialData(), 600);
}
async function syncWebFinancialData({ silent = false } = {}) {
  const meta = state.reportMeta;
  if (!backendAvailable() || (!authState.authenticated && (!meta?.reportId || !meta.accessCode)) || !meta?.lineSummary?.linked) {
    setFinancialSaveStatus("local", "已儲存到此瀏覽器；尚未同步至帳號，其他裝置無法讀取。");
    return false;
  }
  const snapshot = financialSettingsSnapshot(), owner = financialOwner();
  const signature = JSON.stringify(snapshot);
  state.financialDraft = { dirty: true, owner };
  persist();
  const headers = meta.accessCode ? { "X-Report-Access-Code": meta.accessCode } : {};
  const save = async () => {
    if (financialOwner() !== owner) return false;
    setFinancialSaveStatus("saving", "正在儲存個人資料與持股部位…");
    try {
      await apiRequest("/api/financial-settings", { method: "PATCH", headers,
        body: JSON.stringify({ reportId: meta.reportId || null, settings: snapshot }) });
      const latestSaved = financialOwner() === owner && JSON.stringify(financialSettingsSnapshot()) === signature;
      if (latestSaved) state.financialDraft = { dirty: false, owner };
      persist();
      if (latestSaved) setFinancialSaveStatus("saved", "已儲存並同步，可重新開啟網站查看。");
      else setFinancialSaveStatus("pending", "先前修改已同步，還有新的變更待儲存。");
      if (!silent && latestSaved) showToast("個人資料與 ETF 部位已儲存並同步");
      return true;
    } catch (error) {
      persist();
      setFinancialSaveStatus("error", "同步失敗，修改保留在此瀏覽器；請按「儲存全部變更」重試。");
      showToast("同步失敗，修改保留在此瀏覽器；請按儲存重試：" + error.message);
      return false;
    }
  };
  financialSaveQueue = financialSaveQueue.then(save, save);
  return financialSaveQueue;
}

function clearLineSyncedState(summary) {
  syncLineEtfPositions([]);
}

async function updateLedgerEntryCategory(entryId, category) {
  const meta = state.reportMeta;
  if (!entryId || !category || (!authState.authenticated && (!meta?.reportId || !meta.accessCode))) return;
  const reportHeaders = meta?.accessCode ? { "X-Report-Access-Code": meta.accessCode } : {};
  try {
    await apiRequest(`/api/ledger/${encodeURIComponent(entryId)}`, {
      method: "PATCH",
      headers: reportHeaders,
      body: JSON.stringify({ reportId: meta?.reportId || null, patch: { category } })
    });
    await refreshLineSummary({ silent: true });
    showToast(`已改為「${category}」`);
  } catch (error) {
    showToast(error.message);
    refreshReports();
  }
}

async function deleteAllLineData() {
  const meta = state.reportMeta;
  if (!backendAvailable() || (!authState.authenticated && (!meta?.reportId || !meta.accessCode))) return;
  const confirmed = window.confirm("確定刪除全部 LINE 記帳、ETF 部位、財務設定與網頁綁定？刪除後無法復原。");
  if (!confirmed) return;
  try {
    clearTimeout(financialSaveTimer);
    await financialSaveQueue;
    const reportQuery = meta?.reportId ? `?reportId=${encodeURIComponent(meta.reportId)}` : "";
    const reportHeaders = meta?.accessCode ? { "X-Report-Access-Code": meta.accessCode } : {};
    await apiRequest(`/api/users/me/data${reportQuery}`, {
      method: "DELETE",
      headers: {
        ...reportHeaders,
        "X-Confirm-Delete": "DELETE LINE DATA"
      }
    });
    clearLineSyncedState(meta.lineSummary);
    state.financialDraft = null;
    delete state.reportMeta.lineSummary;
    delete state.reportMeta.lineBinding;
    delete state.reportMeta.lineAppliedAt;
    persist();

    renderHoldings();
    refreshReports();
    showToast("已刪除全部 LINE 財務資料與綁定。");
  } catch (error) {
    showToast(error.message);
  }
}

function downloadCurrentReport() {
  if (!authState.authenticated || !state.reportMeta) return;
  const submission=reportSubmission();
  if(!state.paidUnlocked)submission.report={score:latestReport.score,status:latestReport.status,breakdown:latestReport.breakdown};
  const blob = new Blob([JSON.stringify(submission, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `cashflow-report-${state.reportMeta.generatedAt.slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

async function restoreSavedReport() {
  const id = q("#restoreReportId")?.value.trim();
  const code = q("#restoreAccessCode")?.value.trim();
  if (!id || !code) return showToast("請輸入報告編號與存取碼");
  try {
    const result = await apiRequest(`/api/reports/${encodeURIComponent(id)}`, {
      headers: { "X-Report-Access-Code": code }
    });
    const payload = result.report.payload;
    state.profile = { ...state.profile, ...payload.input.profile };
    state.holdings = (payload.input.holdings || []).map(normalizeHolding);
    state.monthlyCashflows = normalizeMonthlyCashflows(payload.input.monthlyCashflows, state.profile);
    state.leadProfile = { ...state.leadProfile, ...payload.input.leadProfile };
    state.reportMeta = {
      generatedAt: result.report.createdAt,
      inputVersion: result.report.inputVersion,
      reportVersion: result.report.reportVersion,
      storageStatus: "saved",
      reportId: result.report.id,
      accessCode: code,
      expiresAt: result.report.expiresAt,
      entitlements: result.report.entitlements || []
    };
    applyEntitlements(result.report.entitlements || []);
    updateProfileInputs();
    syncQuizInputs();

    renderHoldings();
    refreshReports();
    persist();
    await refreshLineSummary({ silent: true });
    showToast("已重新開啟保存的報告");
  } catch (error) {
    showToast(error.message);
  }
}

async function deleteSavedReport() {
  const meta = state.reportMeta;
  if (!meta?.reportId || (!authState.authenticated && !meta.accessCode)) return;
  try {
    const headers = meta.accessCode ? { "X-Report-Access-Code": meta.accessCode } : {};
    await apiRequest(`/api/reports/${encodeURIComponent(meta.reportId)}`, {
      method: "DELETE",
      headers
    });
    state.reportMeta = { ...meta, storageStatus: "deleted", reportId: null, accessCode: null };
    sessionStorage.removeItem(reportAccessSessionKey);
    persist();
    refreshReports();
    showToast("後臺報告已刪除");
  } catch (error) {
    showToast(error.message);
  }
}

function renderFreeReport() {
  const report = latestReport;
  if (authState.user?.onboardingCompleted && !dashboardSnapshot().hasActualInflow) {
    q('#freeReport').innerHTML = `${workspaceNavHtml('freeReportView')}${reportCashflowSummaryHtml()}${monthCloseSummaryHtml()}${scoreHtml(report)}${reportUpgradeCtaHtml()}`;
    bindGotoButtons();
    return;
  }
  q("#freeReport").innerHTML = `
    ${workspaceNavHtml("freeReportView")}
    <div class="report-value-sequence">
      <div class="report-value-overview">
        ${reportCashflowSummaryHtml()}
        <div>${monthCloseSummaryHtml()}${scoreHtml(report)}</div>
      </div>
      ${state.leadProfile.checkType === "stock" ? stockSafetyHtml(report) : ""}
      ${beginnerPrescriptionHtml(report)}
      ${missingHoldingCalloutHtml(report)}
      ${reportUpgradeCtaHtml()}
    </div>
    <div class="stack report-detail-stack" id="freeReportDetails">
      ${reportRecordHtml()}
      ${lineSyncHtml()}
      ${breakdownHtml(report)}
      ${risksHtml(report, false)}
      ${trustSourceHtml()}
      <section class="panel">
        <h3>退休缺口方向</h3>
        <p>${premiumData ? `${state.simulationYears} 年後推估資產 ${formatMoney(report.gap.projected)}，距離目標仍差 ${formatMoney(report.gap.gap)}。` : "「未來規劃」可免費查看退休目標與缺口，詳細版可比較不同投入情境。"}</p>
      </section>
      <section class="panel">
        <h3>現金流摘要</h3>
        <p>目前每月可用現金流約 ${formatMoney(investableCashflow(report.profile))}。${state.paidUnlocked ? "可由完整報告查看月份月曆與配息試算。" : "月份月曆與配息試算可於開通後查看。"}</p>
      </section>
    </div>
  `;
  decorateHoldingDependentReport(report);
  bindGotoButtons();
  q("#restoreReportBtn")?.addEventListener("click", restoreSavedReport);
  q("#downloadReportBtn")?.addEventListener("click", downloadCurrentReport);
  q("#deleteReportBtn")?.addEventListener("click", deleteSavedReport);
  q("#createLineBindingBtn")?.addEventListener("click", createLineBinding);
  q("#refreshLineSummaryBtn")?.addEventListener("click", () => refreshLineSummary());
  q("#deleteLineDataBtn")?.addEventListener("click", deleteAllLineData);
  document.querySelectorAll("[data-ledger-category]").forEach((select) => {
    select.addEventListener("change", () => updateLedgerEntryCategory(select.dataset.entryId, select.value));
  });
  q("#logoutAllBtn")?.addEventListener("click", () => logoutMember(true));
  q("#deleteMemberAccountBtn")?.addEventListener("click", deleteMemberAccount);
}

function renderUpgrade() {
  // Background ledger/report refreshes must not discard an unfinished payment form.
  const plans=q('#plans'), renderKey=JSON.stringify([authState.user?.id || null,Boolean(state.paidUnlocked)]);
  if(plans.dataset.renderKey===renderKey && q('#manualPaymentOpen'))return;
  plans.dataset.renderKey=renderKey;
  q('#upgradeView .section-title p').textContent='一次 NT$1,500，同一 LINE 帳號持續查看更新的完整報告。';
  q('#plans').innerHTML=`
    <article class="plan-card"><h3>免費報告</h3><strong class="price">NT$0</strong><p>先掌握本月收支與優先調整方向。</p></article>
    <article class="plan-card highlight"><span class="badge">一次買斷</span><h3>完整報告</h3><strong class="price">NT$1,500</strong>
      <p>包含財務健檢與未來規劃詳細版。新增或修改收支、持股後，仍可查看更新的完整報告。</p>
      <ul class="feature-list"><li>同一 LINE 帳號持續使用，不按次收費</li><li>股票重疊分析、配息壓力測試</li><li>資產模擬、現金流月曆、列印報告</li></ul>
      <button class="primary-button" type="button" id="manualPaymentOpen">${state.paidUnlocked?'開啟完整報告':'查看付款方式與核款進度'}</button></article>
    <section class="panel manual-payment" id="manualPaymentPanel" hidden aria-label="完整報告付款"></section>
    <details class="panel"><summary>需要一對一諮詢？</summary><p>一對一諮詢總費用 ${formatTwd(consultationFeeTwd)}，與完整報告分開預約。請先聯絡確認時間與付款方式。</p>
      <a class="secondary-button cta-link" href="${escapeHtml(consultationIgUrl)}" target="_blank" rel="noopener noreferrer">IG 諮詢預約</a>
      ${consultationLineUrl?'<a class="secondary-button cta-link" href="'+escapeHtml(consultationLineUrl)+'" target="_blank" rel="noopener noreferrer">LINE 諮詢預約</a>':''}</details>`;
  q('#manualPaymentOpen').onclick=()=>state.paidUnlocked?goTo('paidReportView'):loadManualPayment();
}

async function loadManualPayment() {
  const panel=q('#manualPaymentPanel');if(!panel)return;
  panel.hidden=false;panel.innerHTML='<p role="status">正在確認付款進度…</p>';
  try { renderManualPayment(await apiRequest('/api/users/me/manual-payment?quotedAmount='+fullReportPriceTwd)); }
  catch(e){ panel.innerHTML='<p role="alert">'+escapeHtml(e.message)+'</p><button class="secondary-button" type="button" id="manualRetry">重試</button>';q('#manualRetry').onclick=loadManualPayment; }
}
function renderManualPayment(data) {
  const panel=q('#manualPaymentPanel');if(!panel)return;
  const r=data.request,p=data.product;panel.hidden=false;
  if(data.access.fullReport){panel.innerHTML='<h3 tabindex="-1">完整報告已開通</h3><p>不需要再次付款。</p><button class="primary-button" id="manualReport" type="button">查看更新的報告</button>';q('#manualReport').onclick=async()=>{await refreshMemberAccess();refreshReports();goTo('paidReportView');};return;}
  if (p.amount !== fullReportPriceTwd || p.currency !== 'TWD' || (r && ![300,fullReportPriceTwd].includes(r.amount))) {
    panel.innerHTML='<p role="alert">價格資料更新中，請重新整理確認金額後再轉帳。</p>';return;
  }
  const amount=r && r.status!=='rejected' ? r.amount : p.amount;
  const quote='NT$'+amount.toLocaleString('en-US');
  const labels={awaiting_payment:'等待付款回報',pending:'核款中',approved:'已核款',rejected:'需要重新核對'};
  panel.innerHTML=`<h3 tabindex="-1">${r?labels[r.status]:'LINE Pay 個人轉帳'}</h3>
    ${amount===300?'<p>這筆舊申請保留原價 NT$300，請以回報編號對應的金額為準。</p>':''}
    <ol class="payment-steps" aria-label="付款開通流程"><li>① 轉帳 ${quote}</li><li>② 回報付款</li><li>③ 核款後開通</li></ol>
    <p>回報後，預計 ${escapeHtml(p.reviewTime)}完成核款與開通。</p>
    ${r?'<p class="payment-reference">回報編號：'+escapeHtml(r.id)+'</p>':''}
    ${r?.status==='pending'?'<p role="status">付款回報已送出，正在等待人工核款。請勿重複轉帳。</p>':''}
    ${r?.reviewNote?'<p>核款說明：'+escapeHtml(r.reviewNote)+'</p>':''}
    ${r?.status==='approved'?'<p>此筆付款已核款，但目前帳號沒有完整報告權限。請聯絡管理員核對，勿再次轉帳。</p>':''}
    ${!r||r.status==='rejected'?'<p>付款前請先建立回報編號，將這筆付款綁定目前的 LINE 會員。</p><button class="primary-button" id="manualCreate" type="button">'+(r?'重新建立回報（已付款請勿再轉帳）':'建立付款回報編號')+'</button>':''}
    ${r?.status==='awaiting_payment'?`<div class="payment-transfer"><div><img class="payment-qr" src="./assets/linepay-personal-qr.jpg" alt="LINE Pay 個人轉帳收款 QR Code，收款人 chendino080077" width="482" height="485" />
      <a class="secondary-button cta-link" href="./assets/linepay-personal-qr.jpg" download="linepay-chendino080077.jpg">儲存收款碼</a></div>
      <div><p>應付 <strong>${quote}</strong></p><p>收款人：<strong>${escapeHtml(p.recipient)}</strong></p><p>轉帳前，請核對 LINE Pay 顯示的收款人。名稱不符請先停止付款並聯絡管理員。</p><details><summary>我正在用同一支手機</summary><p>先儲存收款碼，再於 LINE Pay 掃碼頁選取圖片；若你的版本不支援圖片辨識，請用另一個螢幕顯示收款碼。</p></details></div></div>
      <form id="manualPaymentForm"><h4>已完成轉帳？</h4><p>只填核款所需資料，不需上傳帳戶截圖。</p>
        <label>轉帳顯示名稱<input name="payer" required maxlength="80" autocomplete="off" /></label>
        <label>LINE Pay 交易編號<input name="reference" required maxlength="80" autocomplete="off" /></label>
        <label>轉帳日期與時間（台灣時間）<input name="paidAt" type="datetime-local" required /></label>
        <label class="payment-confirm"><input name="confirmed" type="checkbox" required />我已轉帳 ${quote} 給 chendino080077</label>
        <button class="primary-button" type="submit">送出付款回報</button><p>送出回報不會立即開通，請等待人工核款。</p></form>`:''}
    <p id="manualPaymentError" role="alert"></p><button class="secondary-button" id="manualRefresh" type="button">更新核款進度</button>`;
  q('#manualPaymentOpen').classList.toggle('secondary-open', !!panel.querySelector('.primary-button'));
  panel.querySelector('h3').focus({preventScroll:true});
  requestAnimationFrame(()=>alignWorkspace(panel,'instant'));
  q('#manualRefresh').onclick=loadManualPayment;
  const perform=async(button,task)=>{button.disabled=true;try{await task();await loadManualPayment();}catch(e){q('#manualPaymentError').textContent=e.message;button.disabled=false;}};
  if(q('#manualCreate'))q('#manualCreate').onclick=e=>perform(e.currentTarget,()=>apiRequest('/api/users/me/manual-payment',{method:'POST',body:JSON.stringify({quotedAmount:fullReportPriceTwd})}));
  if(q('#manualPaymentForm'))q('#manualPaymentForm').onsubmit=e=>{e.preventDefault();const f=e.currentTarget,button=f.querySelector('button');
    const paidAt=new Date(f.elements.paidAt.value+'+08:00');if(!Number.isFinite(paidAt.getTime()))return;
    perform(button,()=>apiRequest('/api/users/me/manual-payment/'+r.id+'/submit',{method:'POST',body:JSON.stringify({payer:f.elements.payer.value,reference:f.elements.reference.value,paidAt:paidAt.toISOString(),amount:r.amount,confirmed:f.elements.confirmed.checked})}));};
}

function renderDatabaseView() {
  const db = etfDatabase;
  const quality = etfDataQuality;
  const summary = q("#databaseSummary");
  if (!summary) return;

  summary.textContent = db
    ? `ETF 清單取得 ${observedTime(db.etfMaster?.observedAt)} · 最後更新 ${observedTime(db.metadata.refreshExecutedAt)} · 市場參考交易日 ${db.metadata.officialPerformanceDate || "官方未提供"}。${snapshotNotice} 明細依家庭收支持有的 ETF 顯示。`
    : "ETF 官方資料庫尚未載入";

  const statusText = {
    passed: "通過",
    passed_with_warnings: "有警示",
    failed: "失敗",
    loading: "載入中"
  }[quality.status] || quality.status;
  const classifiedCount = db?.etfs?.filter((etf) => etf.displayClassification?.confidence === "rule_based").length || 0;
  const officialAssetTypesCount = db?.etfs?.filter((etf) => etf.assetTypes?.length).length || 0;
  const freshnessSources = Object.entries(db?.metadata?.sourceFreshness?.sources || {});
  const sourceNames = { etfMaster: "ETF 上市櫃清單", stockMaster: "股票主檔／行情", twseStockDaily: "上市股票行情", tpexStockDaily: "上櫃股票行情", priceSeries: "歷史價格", issuerHoldings: "投信成分股", issuerNav: "投信淨值" };
  const sourceStatuses = { observed_without_source_date: "未提供日期", current: "資料日期較新", stale: "資料較舊", missing: "缺少資料", missing_date: "缺少來源日期", preserved_previous_snapshot: "保留前次資料", failed: "讀取失敗" };

  q("#dataQuality").innerHTML = `
    <section class="score-panel">
      <span class="badge">${statusText}</span>
      <div class="metrics">
        <div class="metric"><span>ETF 主檔</span><strong>${quality.counts.etfs}</strong></div>
        <div class="metric"><span>顯示分類</span><strong>${classifiedCount}</strong><small>規則透明標記</small></div>
        <div class="metric"><span>官方資產分類</span><strong>${officialAssetTypesCount}</strong><small>依本批官方欄位；未提供者保留未知</small></div>
        <div class="metric"><span>股票主檔</span><strong>${quality.counts.stocks}</strong></div>
        <div class="metric"><span>配息資料</span><strong>${quality.counts.distributions}</strong></div>
        <div class="metric"><span>已收錄資產明細</span><strong>${quality.counts.holdings}</strong></div>
        <div class="metric"><span>NAV/價格</span><strong>${quality.counts.navSeries + quality.counts.priceSeries}</strong></div>
      </div>
    </section>
    <section class="panel">
      <h3>官方來源真正資料日期</h3>
      <p class="panel-note">更新執行時間與官方資料日期分開記錄。官方端點沒有日期時會明確標示，不使用今天日期代替。</p>
      <div class="source-freshness-list">
        ${freshnessSources.map(([name, source]) => `
          <article>
            <strong>${escapeHtml(sourceNames[name] || name)}</strong>
            <span class="source-date">資料日期：${escapeHtml(source.sourceDataDate || "官方端點未提供日期")}</span>
            <span class="badge" title="${escapeHtml(source.status || "unknown")}">${escapeHtml(sourceStatuses[source.status] || "—")}</span>
            <small>${escapeHtml(source.evidence || "尚無來源說明")}</small>
          </article>
        `).join("")}
      </div>
    </section>
    <section class="panel">
      <h3>ETF 分類規則</h3>
      <p class="panel-note">主檔來自證交所與櫃買中心官方來源；顯示分類使用官方欄位、篩選器標籤與透明關鍵字規則，不覆蓋官方資產分類。</p>
      <div class="classification-strip">
        ${Object.entries((db?.etfs || []).reduce((acc, etf) => {
          const key = etf.displayClassification?.primary || "未分類";
          acc[key] = (acc[key] || 0) + 1;
          return acc;
        }, {})).sort((a, b) => b[1] - a[1]).map(([name, count]) => `
          <span><strong>${name}</strong>${count}</span>
        `).join("")}
      </div>
    </section>
    <section class="panel">
      <h3>資料檢查</h3>
      <div class="risk-list">
        ${quality.errors.map((item) => `<article class="risk-card high"><h4>錯誤</h4><p>${item}</p></article>`).join("")}
        ${quality.warnings.slice(0, 8).map((item) => `<article class="risk-card"><h4>警示</h4><p>${item}</p></article>`).join("")}
        ${!quality.errors.length && !quality.warnings.length ? `<article class="risk-card low"><h4>通過</h4><p>資料庫欄位與日期檢查通過。</p></article>` : ""}
      </div>
    </section>
  `;

  q("#etfDatabaseTable").innerHTML = db ? `
    <div class="table-title">
      <h3>ETF 主檔</h3>
      <span>${db.etfs.length} 檔</span>
    </div>
    <table>
      <thead><tr><th>代號</th><th>名稱</th><th>顯示分類</th><th>官方標籤</th><th>發行公司</th><th>追蹤指數</th><th>資產規模（新台幣）</th><th>基本資料出表日</th><th>最後成功取得</th><th>價格交易日</th><th>來源</th></tr></thead>
      <tbody>
        ${db.etfs.map((etf) => `
          <tr>
            <td>${etf.ticker}</td>
            <td>${etf.shortName}${etf.listingStatus === "upcoming" ? "（尚未掛牌）" : ""}</td>
            <td>${tagListHtml(classificationTags(etf))}</td>
            <td>${tagListHtml([...(etf.assetTypes || []), ...(etf.rewardTypes || []), ...(etf.themes || [])].slice(0, 4))}</td>
            <td>${etf.issuer}</td>
            <td>${etf.indexStatus === "not_applicable_active" ? "主動式，無追蹤指數" : etf.indexName || "尚待核對"}</td>
            <td>${Number.isFinite(etf.aumBillionTwd) ? number.format(etf.aumBillionTwd) + " 億" : "尚待核對"}</td>
            <td>${etf.profileSourceDate || "官方未提供"}</td>
            <td>${observedTime(etf.profileObservedAt || etf.performance?.observedAt)}</td>
            <td>${etfData.latestClose(db, etf.ticker)?.date || "尚無有日期價格"}</td>
            <td><a href="${etf.sourceUrl}" target="_blank" rel="noreferrer">${etf.listingMarket === "TPEx" ? "TPEx" : "TWSE"}</a></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  ` : `<p>ETF 資料庫尚未載入。</p>`;

  q("#databaseSectorTable").innerHTML = databaseSectorHtml(db);

  const held = heldEtfTickers();
  q("#priceSeriesTable").innerHTML = heldOfficialTable(db, held, "price");
  q("#holdingsTable").innerHTML = heldOfficialTable(db, held, "holdings");
  renderPriceChartControls();

  const heldNav = (db?.navSeries?.items || []).filter((row) => held.includes(row.ticker)).map((row) => {
    const close = db.priceSeries?.items?.find((item) => item.ticker === row.ticker && item.date === row.date)?.close;
    return { ...row, close: close ?? null, premiumDiscountPercent: close && row.nav > 0 ? (close / row.nav - 1) * 100 : null };
  });
  q("#navSeriesTable").innerHTML = heldNav.length ? `
    <div class="table-title">
      <h3>NAV/折溢價</h3>
      <span>${heldNav.length} 筆</span>
    </div>
    <table>
      <thead><tr><th>日期</th><th>ETF</th><th>收盤價</th><th>NAV</th><th>折溢價</th><th>來源</th></tr></thead>
      <tbody>
        ${heldNav.map((row) => `
          <tr>
            <td>${row.date}</td>
            <td>${row.ticker}</td>
            <td>${row.close === null ? "-" : row.close}</td>
            <td>${row.nav}</td>
            <td>${row.premiumDiscountPercent === null ? "-" : pct(row.premiumDiscountPercent, 2)}</td>
            <td><a href="${row.sourceUrl}" target="_blank" rel="noreferrer">官方</a></td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  ` : `<section class="panel"><p>尚未載入官方 NAV/折溢價。</p></section>`;

  requestAnimationFrame(drawOfficialPriceChart);
}

function observedTime(value) {
  const date = new Date(value || "");
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "short", timeStyle: "short", hour12: false }).format(date) + "（台灣）" : "尚無成功紀錄";
}

function heldOfficialTable(db, tickers, kind) {
  const title = kind === "price" ? "官方價格明細" : "官方成分／資產明細";
  if (!tickers.length) return `<section class="panel"><h3>${title}</h3><p>先在家庭收支加入 ETF，即可查看持有標的的官方明細。</p></section>`;
  return `<h3>${title} · 我的持有 ETF</h3>` + tickers.map((ticker) => {
    const rows = (kind === "price" ? db?.priceSeries?.items : db?.holdings?.items) || [];
    const items = rows.filter((row) => row.ticker === ticker).sort((a, b) => kind === "price" ? b.date.localeCompare(a.date) : Number(b.weight) - Number(a.weight));
    const request = etfRequestStates.get(ticker), coverage = db?.holdingsCoverage?.[ticker];
    const note = request?.status === "loading" ? "正在取得官方資料…" : !items.length ? "官方資料尚未接入；保留持有部位，稍後可重試。"
      : kind === "holdings" ? `資料日 ${items[0].asOfDate || "官方未提供"} · ${coverage?.complete ? "已驗證官方完整清單" : coverage?.publishedPositionsRead ? "已列出官方公布的資產明細；完整資產核對狀態另列" : "完整性待驗證"} · ${items.length} 筆，含 ${[...new Set(items.map(row => ({stock:"股票",bond:"債券",future:"期貨",option:"選擇權",repo:"附買回",fund:"基金",cash:"現金／保證金",other:"其他資產"}[row.assetType] || "股票")))].join("、")}；期貨權重可能表示曝險，不與現金重複加總。`
      : `${items.at(-1).date} → ${items[0].date}；列出全部已取得價格，沒有截斷筆數。`;
    const header = kind === "price" ? "<th>交易日</th><th>開盤</th><th>最高</th><th>最低</th><th>收盤</th><th>成交股數</th>" : "<th>資產代號</th><th>名稱</th><th>類型／幣別</th><th>權重／曝險</th><th>數量（依資產原單位）</th><th>官方來源</th>";
    const body = items.map((row) => kind === "price" ? `<tr data-etf="${ticker}"><td>${row.date}</td><td>${row.open ?? "—"}</td><td>${row.high ?? "—"}</td><td>${row.low ?? "—"}</td><td>${row.close ?? "—"}</td><td>${row.tradeVolume === null ? "—" : number.format(row.tradeVolume || 0)}</td></tr>`
      : `<tr data-etf="${ticker}"><td>${escapeHtml(row.holdingTicker)}</td><td>${escapeHtml(row.holdingName)}</td><td>${escapeHtml(({stock:"股票",bond:"債券",future:"期貨",option:"選擇權",repo:"附買回",fund:"基金",cash:"現金／保證金",other:"其他"}[row.assetType]||"股票") + "／" + (row.currency||"幣別待確認"))}</td><td>${row.weight == null ? "—" : pct(row.weight, 2)}</td><td>${(row.quantity ?? row.shares) == null ? "—" : number.format(row.quantity ?? row.shares) + " " + escapeHtml(row.quantityUnit||"")}</td><td><a href="${escapeHtml(row.sourceUrl)}" target="_blank" rel="noreferrer">官方</a></td></tr>`).join("");
    return `<details open class="held-etf-detail" data-held-etf="${ticker}"><summary>${ticker} ${escapeHtml(findEtf(ticker)?.shortName || "")} · ${items.length} 筆</summary><p class="panel-note">${escapeHtml(note)}</p>${items.length ? `<div class="etf-detail-scroll"><table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></div>` : ""}<button class="secondary-button mini-button" data-market-retry="${ticker}" type="button">重新查詢 ${ticker}</button></details>`;
  }).join("");
}

function renderPriceChartControls() {
  if (!priceSelectionInitialized && etfDatabase) {
    priceChartTickers = heldEtfTickers();
    priceSelectionInitialized = true;
  }
  q("#priceChartSelection").innerHTML = priceChartTickers.map((ticker) => `<button class="secondary-button mini-button" type="button" data-remove-chart="${ticker}" aria-label="移除比較 ${ticker}">${ticker} ${escapeHtml(findEtf(ticker)?.shortName || "")} ×</button>`).join("");
  q("#priceChartSelection").querySelectorAll("[data-remove-chart]").forEach((button) => button.addEventListener("click", () => {
    priceChartTickers = priceChartTickers.filter((ticker) => ticker !== button.dataset.removeChart);
    renderDatabaseView();
    q("#priceChartSearch").focus({ preventScroll: true });
  }));
  document.querySelectorAll("[data-market-retry]").forEach((button) => button.addEventListener("click", () => queueEtfData(button.dataset.marketRetry, priceChartMonths, true)));
}

function bindEtfChartControls() {
  q("#addPriceChartEtf").addEventListener("click", async () => {
    const entered = q("#priceChartSearch").value;
    if(!etfDatabase){q("#priceChartStatus").textContent="正在載入 ETF 清單，完成後會加入剛才輸入的標的…";await ensurePortfolioCatalog();}
    const etf = etfData.resolveEtf(etfDatabase, entered);
    if (!etf) { q("#priceChartStatus").textContent = "請從搜尋建議選擇正確 ETF 代號；有多筆結果時不會自動猜選。"; q("#priceChartSearch").setAttribute("aria-invalid", "true"); q("#priceChartSearch").focus(); return; }
    q("#priceChartSearch").removeAttribute("aria-invalid");
    priceChartTickers = [...new Set([...priceChartTickers, etf.ticker])];
    q("#priceChartSearch").value = "";
    renderDatabaseView(); queueEtfData(etf.ticker, priceChartMonths);
    q("#priceChartSearch").focus({ preventScroll: true });
  });
  q("#priceChartSearch").addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); q("#addPriceChartEtf").click(); }
  });
  q("#useHeldPriceEtfs").addEventListener("click", () => {
    priceChartTickers = heldEtfTickers(); renderDatabaseView();
    priceChartTickers.forEach((ticker) => queueEtfData(ticker, priceChartMonths));
  });
  q("#priceChartPeriod").addEventListener("change", (event) => {
    priceChartMonths = Number(event.target.value); renderDatabaseView();
    priceChartTickers.forEach((ticker) => queueEtfData(ticker, priceChartMonths));
  });
}

function databaseSectorHtml(db) {
  const rows = db?.holdings?.items || [];
  if (!heldEtfTickers().length) return `<section class="panel"><p>先在家庭收支加入 ETF，再查看官方成分股族群摘要。</p></section>`;
  const byTicker = heldEtfTickers().map((ticker) => {
    const etf = findEtf(ticker);
    const items = rows.filter((row) => row.ticker === etf.ticker && (!row.assetType || row.assetType === "stock"));
    const nonStockRows = rows.filter((row) => row.ticker === etf.ticker && row.assetType && row.assetType !== "stock").length;
    const bySector = items.reduce((acc, row) => {
      const sector = stockThemeGroup(row.sector);
      acc[sector] = (acc[sector] || 0) + Number(row.weight || 0);
      return acc;
    }, {});
    return {
      ticker: etf.ticker,
      name: etf.shortName,
      nonStockRows,
      sectors: groupEntries(bySector, 100),
      coverage: items.reduce((sum, row) => sum + Number(row.weight || 0), 0)
    };
  });
  return `
    <div class="table-title">
      <h3>官方成分股族群摘要</h3>
      <span>依股票部位權重加總；債券、期貨與現金見下方資產明細</span>
    </div>
    <table>
      <thead><tr><th>ETF</th><th>名稱</th><th>穿透覆蓋</th><th>主要族群</th></tr></thead>
      <tbody>
        ${byTicker.map((row) => `
          <tr>
            <td>${row.ticker}</td>
            <td>${row.name}</td>
            <td>${row.sectors.length ? pct(row.coverage) : row.nonStockRows ? "已取得非股票資產" : "待補"}</td>
            <td>${row.sectors.length ? row.sectors.map((sector) => `${sector.name} ${pct(sector.amount)}`).join(" / ") : row.nonStockRows ? "本批次有債券、期貨或其他資產；請查看全部明細" : "尚未接上官方成分股"}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function drawOfficialPriceChart() {
  const canvas = q("#officialPriceChart");
  if (!canvas) return;

  const containerWidth = canvas.parentElement.clientWidth - 36;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(200, containerWidth) * dpr;
  canvas.height = 240 * dpr;
  canvas.style.width = `${Math.max(200, containerWidth)}px`;
  canvas.style.height = "240px";
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const width = canvas.width / dpr;
  const height = canvas.height / dpr;
  const pad = 34;
  const comparison = etfData.priceComparison(etfDatabase, priceChartTickers, priceChartMonths);
  const normalized = comparison.normalized;
  q("#priceChartData").innerHTML = Object.keys(normalized).length
    ? `<table><caption>比較圖每日數值：起點 100，未計入配息</caption><thead><tr><th scope="col">ETF</th><th scope="col">日期</th><th scope="col">收盤價</th><th scope="col">相對價格</th></tr></thead><tbody>${Object.entries(normalized).flatMap(([ticker, rows]) => rows.map(row => `<tr><th scope="row">${escapeHtml(ticker)}</th><td>${escapeHtml(row.date)}</td><td>${row.close}</td><td>${row.normalizedClose.toFixed(2)}</td></tr>`)).join("")}</tbody></table>`
    : "<p>尚無可比較的每日數值；請參考上方資料狀態。</p>";
  ctx.clearRect(0, 0, width, height);
  renderPriceChartSummary(normalized);
  const loading = priceChartTickers.some((ticker) => etfRequestStates.get(ticker)?.status === "loading");
  const reasons = { empty_selection: "請輸入代號或中文名稱，加入比較 ETF。", missing_prices: "部分標的尚無可用價格資料，請重試或移除缺資料標的。", no_common_dates: "所選 ETF 沒有共同交易日，暫時無法比較。", split_not_verified: "期間內有分割事件，比例尚待官方確認，暫時無法比較。" };
  q("#priceChartStatus").textContent = loading ? "正在取得所選 ETF 的官方價格…" : comparison.reason === "available"
    ? `共同起點 ${comparison.start} → ${comparison.end}；${comparison.splitAdjusted ? "相對價格已依官方分割比例調整；" : ""}僅顯示已有官方價格的交易日，不含配息。`
    : reasons[comparison.reason];
  if (!Object.keys(normalized).length) return;
  const startTime = Date.parse(comparison.start), endTime = Date.parse(comparison.end);
  const allValues = Object.values(normalized).flat().map((row) => row.normalizedClose).filter((value) => Number.isFinite(value));
  const min = Math.floor(Math.min(...allValues) - 1);
  const max = Math.ceil(Math.max(...allValues) + 1);
  const span = Math.max(1, max - min);
  const colors = ["#0f766e", "#b45309", "#1d4ed8", "#7c3aed"];

  renderPriceChartSummary(normalized);

  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = "#d9e2df";
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const y = pad + i * ((height - pad * 2) / 3);
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
  }

  Object.entries(normalized).forEach(([ticker, sorted], index) => {
    ctx.strokeStyle = colors[index % colors.length];
    ctx.fillStyle = colors[index % colors.length];
    ctx.lineWidth = 3;
    ctx.beginPath();
    sorted.forEach((row, pointIndex) => {
      const x = pad + (Date.parse(row.date) - startTime) / Math.max(1, endTime - startTime) * (width - pad * 2);
      const y = height - pad - ((row.normalizedClose - min) / span) * (height - pad * 2);
      if (pointIndex === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.font = "12px Microsoft JhengHei, sans-serif";
    // Accessible legend is rendered as text in priceChartSummary.
  });

  ctx.fillStyle = "#65736f";
  ctx.font = "12px Microsoft JhengHei, sans-serif";
  ctx.fillText(`${max}`, width - pad - 34, 18);
  ctx.fillText(`${min}`, width - pad - 34, height - 10);
  ctx.fillText("相對價格", pad, height - 10);
}

function renderPriceChartSummary(normalized) {
  const root = q("#priceChartSummary");
  if (!root) return;
  const colors = ["#0f766e", "#b45309", "#1d4ed8", "#7c3aed"];
  root.innerHTML = Object.entries(normalized).map(([ticker, rows], index) => {
    const first = rows[0];
    const last = rows[rows.length - 1];
    const change = first ? last.normalizedClose - first.normalizedClose : 0;
    const nav = (etfDatabase?.navSeries?.items || []).find((row) => row.ticker === ticker && row.date === last?.date);
    const premium = nav?.nav > 0 ? (last.close / nav.nav - 1) * 100 : null;
    return `
      <div class="metric">
        <span><i class="chart-legend-dot" style="background:${colors[index % colors.length]}" aria-hidden="true"></i>${ticker} ${escapeHtml(findEtf(ticker)?.shortName || "")} ${last?.date || ""}</span>
        <strong>${last?.close ?? "-"}</strong>
        <small>${change >= 0 ? "+" : ""}${change.toFixed(2)}% · 同日 NAV ${nav?.nav ?? "待補"} · 折溢價 ${premium === null ? "待補" : pct(premium, 2)}</small>
      </div>
    `;
  }).join("");
}

function premiumPlaceholderHtml() {
  const canRetry=accessUnavailable||Boolean(premiumError);
  const title=accessUnavailable?'暫時無法確認會員權限':premiumError?'完整報告暫時無法載入':state.paidUnlocked?'正在載入完整報告':'完整功能尚未開通';
  const message=accessUnavailable?'請重新確認權限後再開啟報告。':premiumError||(state.paidUnlocked?'正在取得你的規劃資料，請稍候。':'完整功能由管理員手動開通，持續有效至撤銷。');
  return `<section class="panel" role="status"><h3>${title}</h3><p>${escapeHtml(message)}</p>
    ${canRetry?'<button class="primary-button" data-retry-premium type="button">重新載入完整報告</button>':!state.paidUnlocked?'<button class="primary-button" data-goto="upgradeView" type="button">查看開通方式</button>':''}</section>`;
}

function renderPaidReport() {
  const report = latestReport;
  const reportRoot=q('#paidReport');
  const openDisclosures=new Set([...reportRoot.querySelectorAll('details[open]')].map(node=>node.querySelector('summary')?.textContent));
  const focusedDisclosure=reportRoot.querySelector('summary:focus')?.textContent;
  if (!state.paidUnlocked || !premiumData) {
    q("#paidReport").innerHTML = premiumPlaceholderHtml();
    bindGotoButtons();
    return;
  }
  if (!dashboardSnapshot().hasActualInflow) {
    q('#paidReport').innerHTML = `${reportCashflowSummaryHtml()}${monthCloseSummaryHtml()}${scoreHtml(report)}${stockExposureHtml(report)}`;
    bindGotoButtons();
    return;
  }
  q("#paidReport").innerHTML = `
    ${reportCashflowSummaryHtml()}
    ${monthCloseSummaryHtml()}
    ${scoreHtml(report)}
    <details class="panel"><summary>試算依據與限制</summary><ul>${premiumData.assumptions.map(a=>`<li>${escapeHtml(a)}</li>`).join("")}</ul></details>
    <div class="stack">
      ${breakdownHtml(report)}
      ${risksHtml(report, true)}
      <details class="panel"><summary>資料來源與更新狀態${etfDataQuality.warnings.length?'（有缺項）':''}</summary>${dataSourceHtml()}</details>
      ${stockExposureHtml(report)}
      <section class="panel">
        <h3>配息壓力測試</h3>
        <p class="panel-note">${escapeHtml(yieldCoverageNote(report.holdings))}</p>
        <div class="metrics">
          <div class="metric"><span>月配息估算</span><strong>${formatMoney(report.stress.monthlyDividend)}</strong></div>
          <div class="metric"><span>配息下修 30% 後月現金流</span><strong>${formatMoney(report.stress.cut30)}</strong></div>
          <div class="metric"><span>配息下修 50% 後月現金流</span><strong>${formatMoney(report.stress.cut50)}</strong></div>
          <div class="metric"><span>狀態</span><strong>${report.stress.status}</strong></div>
        </div>
      </section>
      <section class="panel">
        <h3>配置建議</h3>
        <div class="risk-list">
          ${report.allocations.map((item) => `
            <article class="risk-card low">
              <h4>${item.name}</h4>
              <p>${item.target}</p>
              <p>${item.note}</p>
            </article>
          `).join("")}
        </div>
      </section>
      <section class="panel">
        <h3>下一步，先做這件事</h3>
        <p>${escapeHtml(report.actions[0] || '先持續記錄本月收支。')}</p>
        ${report.actions.length>1?`<details><summary>其他調整方向</summary><ul class="feature-list">${report.actions.slice(1).map(item=>`<li>${escapeHtml(item)}</li>`).join('')}</ul></details>`:''}
      </section>
      <section class="panel">
        <h3>一對一諮詢</h3>
        <p>${state.consultingUnlocked ? "諮詢訂金已支付，可接續安排人工檢視流程。" : `需要人工檢視 ETF、保險與貸款配置時，可預約 ${formatTwd(consultationFeeTwd)} 一對一諮詢。`}</p>
        <button class="secondary-button" data-goto="upgradeView" type="button">查看諮詢方案</button>
      </section>
    </div>
  `;
  reportRoot.querySelectorAll('details').forEach(node=>{
    const summary=node.querySelector('summary');
    if(openDisclosures.has(summary?.textContent))node.open=true;
    if(focusedDisclosure && summary?.textContent===focusedDisclosure)summary.focus({preventScroll:true});
  });
  bindGotoButtons();
}

function renderSimulation() {
  if (authState.user?.onboardingCompleted && !dashboardSnapshot().hasActualInflow) {
    q('#simulationTable').innerHTML = '<p>補上收入與支出後查看模擬。</p>';
    const canvas = q('#simulationChart');
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  if(!state.paidUnlocked||!premiumData){q('#simulationTable').innerHTML=premiumPlaceholderHtml();bindGotoButtons();const canvas=q('#simulationChart');canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);return;}
  drawSimulationChart(latestReport.simulation);
  q("#simulationTable").innerHTML = `
    <div class="table-title">
      <h3>${state.simulationYears} 年資產模擬</h3>
      <span>可切換 10 / 15 / 20 / 25 / 30 年</span>
    </div>
    <table>
      <thead><tr><th>年度</th><th>資產</th><th>累積投入</th><th>年配息</th><th>退休缺口方向</th></tr></thead>
      <tbody>
        ${latestReport.simulation.map((row) => `
          <tr>
            <td>第 ${row.year} 年</td>
            <td>${formatMoney(row.asset)}</td>
            <td>${formatMoney(row.contributed)}</td>
            <td>${formatMoney(row.yearlyDividend)}</td>
            <td>${row.gapDirection}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function drawSimulationChart(rows) {
  const canvas = q("#simulationChart");
  if (authState.user?.onboardingCompleted && !dashboardSnapshot().hasActualInflow) {
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const containerWidth = canvas.parentElement.clientWidth - 36;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(200, containerWidth) * dpr;
  canvas.height = 280 * dpr;
  canvas.style.width = `${Math.max(200, containerWidth)}px`;
  canvas.style.height = "280px";
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const width = canvas.width / dpr;
  const height = canvas.height / dpr;
  ctx.clearRect(0, 0, width, height);
  const pad = 38;
  const max = Math.max(...rows.map((row) => row.asset));
  const min = Math.min(...rows.map((row) => row.asset));
  const span = Math.max(1, max - min);

  ctx.strokeStyle = "#d9e2df";
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const y = pad + i * ((height - pad * 2) / 3);
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 3;
  ctx.beginPath();
  rows.forEach((row, index) => {
    const x = pad + index * ((width - pad * 2) / (rows.length - 1));
    const y = height - pad - ((row.asset - min) / span) * (height - pad * 2);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  ctx.fillStyle = "#0f766e";
  rows.forEach((row, index) => {
    const x = pad + index * ((width - pad * 2) / (rows.length - 1));
    const y = height - pad - ((row.asset - min) / span) * (height - pad * 2);
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = "#65736f";
  ctx.font = "12px Microsoft JhengHei, sans-serif";
  ctx.fillText(formatMoney(max), pad, 18);
  ctx.fillText("第 1 年", pad, height - 8);
  ctx.fillText(`第 ${rows.length} 年`, width - pad - 54, height - 8);
}

function renderCalendar() {
  if (!state.paidUnlocked || !premiumData) {q('#cashflowCalendar').innerHTML=premiumPlaceholderHtml();bindGotoButtons();return;}
  q('#cashflowCalendar').innerHTML = `<p>實際記帳 · ${escapeHtml(premiumData.cashflowPeriod || '')}</p>` + latestReport.calendar.map(month => `
    <article class="calendar-card ${month.status}${[month.income,month.expenses,month.investment,month.investable].every(value=>value==null)?' quiet-month':''}${month.monthKey===q('#summaryMonth')?.value?' current-month':''}"><h3>${escapeHtml(month.monthKey || month.month)}</h3>
      <div class="kv"><span>收入與投資流入</span><strong>${month.income == null ? '—' : formatMoney(month.income)}</strong></div>
      <div class="kv"><span>生活支出</span><strong>${month.expenses == null ? '—' : formatMoney(month.expenses)}</strong></div>
      <div class="kv"><span>投入投資</span><strong>${month.investment == null ? '—' : formatMoney(month.investment)}</strong></div>
      <div class="kv"><span>本月結餘</span><strong>${month.investable == null ? '—' : formatMoney(month.investable)}</strong></div>
      ${month.dividendEvents.length ? `<details><summary>預計配息事件</summary><ul>${month.dividendEvents.map(item=>`<li>${escapeHtml(item.ticker)} ${escapeHtml(item.payDate)} 每單位 ${item.amountPerUnit}</li>`).join('')}</ul><p>依公告與持有單位估算；結餘採實際入帳紀錄。</p></details>` : ''}
      <p class="${!month.reminder||month.reminder==='—'?'empty-reminder':''}">${escapeHtml(month.reminder || '')}</p>
    </article>`).join('');
}

async function loadAdminDashboard() {
  if(memberAccess.role!=='admin')return showToast('需要管理員權限');
  await loadMemberAdmin();
  await loadManualPaymentAdmin();
  const key = "";
  const status = q("#adminStatus");
  status.textContent = "正在載入客戶資料";
  try {
    const headers = { Authorization: `Bearer ${key}` };
    const [reportsResult, analyticsResult] = await Promise.all([
      apiRequest("/api/admin/reports?limit=200", { headers }),
      apiRequest("/api/admin/analytics", { headers })
    ]);
    const analytics = analyticsResult.analytics;
    const eventMap = Object.fromEntries(analytics.eventCounts.map((row) => [row.eventType, row.count]));
    const conversionMap = Object.fromEntries(analytics.conversions.map((row) => [row.status, row.count]));
    const generated = Number(eventMap.report_generated || 0);
    const started = Number(eventMap.quiz_started || 0);
    const ctaClicks = Number(eventMap.cta_clicked || 0);
    const converted = Number(conversionMap.converted || 0);
    q("#adminAnalytics").innerHTML = `
      <div class="metric"><span>完成健檢</span><strong>${generated}</strong></div>
      <div class="metric"><span>健檢完成率</span><strong>${started ? pct(generated / started * 100) : "0.0%"}</strong></div>
      <div class="metric"><span>重新開啟</span><strong>${eventMap.report_reopened || 0}</strong></div>
      <div class="metric"><span>導流點擊</span><strong>${ctaClicks}</strong></div>
      <div class="metric"><span>已聯絡</span><strong>${conversionMap.contacted || 0}</strong></div>
      <div class="metric"><span>已轉換</span><strong>${converted}</strong></div>
      <div class="metric"><span>轉換率</span><strong>${generated ? pct(converted / generated * 100) : "0.0%"}</strong></div>
    `;
    q("#adminReports").innerHTML = `
      <div class="table-title"><h3>客戶報告</h3><span>${reportsResult.reports.length} 筆</span></div>
      <table>
        <thead><tr><th>建立時間</th><th>匿名編號</th><th>類型</th><th>狀態</th><th>聯絡方式</th><th>追蹤</th><th>查看</th></tr></thead>
        <tbody>${reportsResult.reports.map((row) => `
          <tr>
            <td>${new Date(row.createdAt).toLocaleString("zh-TW")}</td>
            <td>${escapeHtml(row.anonymousId)}</td>
            <td>${row.checkType === "stock" ? "股票" : "現金流"}</td>
            <td>${escapeHtml(row.status)}</td>
            <td>${escapeHtml(row.contactChannel)}</td>
            <td>
              <select data-followup-id="${row.id}">
                ${["new", "contacted", "converted", "closed"].map((item) => `<option value="${item}" ${row.followupStatus === item ? "selected" : ""}>${item}</option>`).join("")}
              </select>
            </td>
            <td><button class="secondary-button mini-button" data-admin-report="${row.id}" type="button">查看</button></td>
          </tr>
        `).join("")}</tbody>
      </table>
    `;
    q("#adminReports").querySelectorAll("[data-admin-report]").forEach((button) => {
      button.addEventListener("click", () => loadAdminReport(key, button.dataset.adminReport));
    });
    q("#adminReports").querySelectorAll("[data-followup-id]").forEach((select) => {
      select.addEventListener("change", async () => {
        try {
          await apiRequest(`/api/admin/reports/${select.dataset.followupId}`, {
            method: "PATCH",
            headers,
            body: JSON.stringify({ followupStatus: select.value })
          });
          status.textContent = "追蹤狀態已更新";
        } catch (error) {
          status.textContent = error.message;
        }
      });
    });
    status.textContent = `已載入 ${reportsResult.reports.length} 筆客戶報告`;
  } catch (error) {
    status.textContent = error.message;
    q("#adminAnalytics").innerHTML = "";
    q("#adminReports").innerHTML = "";
  }
}

async function loadAdminReport(key, id) {
  const detail = q("#adminReportDetail");
  try {
    const result = await apiRequest(`/api/admin/reports/${id}`, {
      headers: { Authorization: `Bearer ${key}` }
    });
    const report = result.report;
    detail.hidden = false;
    detail.innerHTML = `
      <h3>客戶報告明細</h3>
      <div class="metrics">
        <div class="metric"><span>報告編號</span><strong>${report.id}</strong></div>
        <div class="metric"><span>匿名編號</span><strong>${escapeHtml(report.anonymousId)}</strong></div>
        <div class="metric"><span>建立時間</span><strong>${new Date(report.createdAt).toLocaleString("zh-TW")}</strong></div>
        <div class="metric"><span>聯絡資料</span><strong>${escapeHtml(report.contact?.value || "未提供")}</strong></div>
      </div>
      <button class="secondary-button" id="downloadAdminReportBtn" type="button">下載此報告</button>
      <pre class="admin-json">${escapeHtml(JSON.stringify(report.payload, null, 2))}</pre>
    `;
    q("#downloadAdminReportBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `customer-report-${report.id}.json`;
      link.click();
      URL.revokeObjectURL(link.href);
    });
  } catch (error) {
    detail.hidden = false;
    detail.textContent = error.message;
  }
}

function syncWorkspaceTabs() {
  document.querySelectorAll(".workspace-tab").forEach((tab) => {
    const sectionId = tab.dataset.focusSection || "";
    const isActive = tab.dataset.goto === activeView
      && (activeView !== "inputView" || sectionId === activeWorkspaceSection);
    tab.classList.toggle("is-active", isActive);
    if (isActive) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
}

function memberNavForLocation(viewId, sectionId = "") {
  if (viewId === "dashboardView") return sectionId === "dashboardRecentEntries" ? "ledger" : "overview";
  if (viewId === "inputView") return sectionId === "etfAllocationSection" ? "invest" : "budget";
  if (["freeReportView", "upgradeView", "paidReportView", "simulationView", "calendarView"].includes(viewId)) return "report";
  return "";
}

function syncMemberBottomNav() {
  document.querySelectorAll(".member-nav-item").forEach((item) => {
    const isActive = item.dataset.memberNav === activeMemberNav;
    item.classList.toggle("is-active", isActive);
    if (isActive) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
}

function scrollToWorkspaceSection(sectionId) {
  if (!sectionId) return;
  requestAnimationFrame(() => {
    const section = document.getElementById(sectionId);
    if (!section?.getClientRects().length) return;
    const heading = section.querySelector("h2,h3");
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    alignWorkspace(section, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");
  });
}

function syncViewUrl(viewId, sectionId, mode='push') {
  const url=new URL(location.href);
  url.searchParams.set('view',viewId);
  if(sectionId)url.searchParams.set('section',sectionId);else url.searchParams.delete('section');
  url.hash='';
  if(mode==='replace'||url.href!==location.href)history[mode==='replace'?'replaceState':'pushState'](null,'',url);
}

async function goTo(viewId, sectionId = "", memberNav = "", options = {}) {
  const sequence=++navigationSequence;
  // Resolve the destination before checking access. Leave the intent for retry on failure.
  const returnToLineReport = authState.authenticated && authState.user?.onboardingCompleted
    && ["landingView", "dashboardView", "freeReportView", "paidReportView"].includes(viewId)
    && sessionStorage.getItem(lineReportIntentKey) === "paidReportView";
  if (returnToLineReport) {
    viewId = "paidReportView";
    sectionId = "";
    memberNav = "report";
  }
  if(!availableViews.includes(viewId))viewId='dashboardView';
  if(viewId!=='landingView'&&!authState.authenticated){showToast('請先使用 LINE 登入');viewId='landingView';}
  if(authState.authenticated&&(viewId==='adminView'||premiumViews.includes(viewId))){
    const confirmed=await refreshMemberAccess();
    if(sequence!==navigationSequence)return;
    if(!confirmed){
      showToast(authState.authenticated?'暫時無法確認權限，請按「重新確認權限」。':'登入已逾時，請重新登入。');
      if(authState.authenticated){
        syncViewUrl(document.querySelector('.view.is-active')?.id||'dashboardView','', 'replace');
        return;
      }
      viewId='landingView';
    }
  }
  if(viewId==='adminView'&&memberAccess.role!=='admin'){showToast('需要管理員權限');viewId='dashboardView';options={...options,historyMode:'replace'};}
  if (["inputView", "databaseView"].includes(viewId)) void ensurePortfolioCatalog().then(()=>{renderHoldings();refreshReports();});
  const isCompletedMember = authState.authenticated && authState.user?.onboardingCompleted;
  if (isCompletedMember && returnToLineReport) sessionStorage.removeItem(lineReportIntentKey);
  if (viewId === "landingView" && isCompletedMember && !options.allowMemberOnboarding) {
    viewId = "dashboardView";
    sectionId = "";
    memberNav = "overview";
  }
  if (premiumViews.includes(viewId) && !state.paidUnlocked) {
    viewId = "upgradeView";
    showToast("完整報告、模擬與月曆需先解鎖");
  }
  if (viewId === "upgradeView" && activeView !== "upgradeView") {
    upgradeReturnLocation = { view: activeView, section: activeWorkspaceSection };
  }
  if (viewId === "inputView" && sectionId) {
    activeWorkspaceSection = sectionId;
    sessionStorage.setItem(workspaceSectionSessionKey, sectionId);
  }
  const resolvedSection = viewId === "inputView" ? sectionId || activeWorkspaceSection : sectionId;
  const nextMemberNav = memberNavItems.includes(memberNav) ? memberNav : memberNavForLocation(viewId, resolvedSection);
  if (nextMemberNav) {
    activeMemberNav = nextMemberNav;
    sessionStorage.setItem(memberNavSessionKey, activeMemberNav);
  }
  activeView = viewId;
  sessionStorage.setItem(viewSessionKey, viewId);
  document.querySelectorAll(".view").forEach((view) => view.classList.toggle("is-active", view.id === viewId));
  document.querySelectorAll(".tab").forEach((tab) => {
    const selected=tab.dataset.memberNav ? tab.dataset.memberNav===activeMemberNav : tab.dataset.view===viewId;
    tab.classList.toggle("is-active",selected);
    if(selected)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
  });
  syncViewUrl(viewId,resolvedSection,options.historyMode);
  syncWorkspaceTabs();
  syncMemberBottomNav();
  const heading = document.querySelector(`#${viewId} h2`);
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  if (viewId === "simulationView") requestAnimationFrame(() => drawSimulationChart(latestReport.simulation));
  if (sectionId) scrollToWorkspaceSection(sectionId);
  else window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function returnFromUpgrade() {
  const fallbackView = authState.authenticated && authState.user?.onboardingCompleted ? "dashboardView" : "freeReportView";
  const targetView = upgradeReturnLocation.view && upgradeReturnLocation.view !== "upgradeView"
    ? upgradeReturnLocation.view
    : fallbackView;
  const targetSection = targetView === "inputView" ? upgradeReturnLocation.section : "";
  goTo(targetView, targetSection);
}

function bindGotoButtons() {
  document.querySelectorAll('[data-close-month]').forEach(button => {button.onclick = async () => {if(await refreshLineSummary({month:button.dataset.closeMonth,silent:true}))await goTo('dashboardView');else showToast('月份未切換，請再試一次。');};});
  document.querySelectorAll('[data-retry-premium]').forEach(button=>{button.onclick=retryPremium;});
  document.querySelectorAll("[data-goto]").forEach((button) => {
    if (button.dataset.gotoBound === "true") return;
    button.dataset.gotoBound = "true";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      const sectionId = button.dataset.focusSection;
      const allowMemberOnboarding = button.dataset.allowMemberOnboarding === "true";
      goTo(button.dataset.goto, sectionId || "", button.dataset.memberNav || "", { allowMemberOnboarding });
    });
  });
}

function bindEvents() {
  bindEtfChartControls();
  document.querySelectorAll("[data-start-finances]").forEach((button) => button.addEventListener("click", (event) => {
    event.preventDefault();
    if (authState.configured && !authState.authenticated) {
      goTo("landingView");
      scrollToWorkspaceSection("memberAuthGate");
    } else if (authState.authenticated && authState.user?.onboardingCompleted) {
      goTo("dashboardView");
    } else {
      goTo("landingView", "", "", { allowMemberOnboarding: true });
      scrollToWorkspaceSection("quickCheckPanel");
    }
  }));
  for (const eventType of ["input", "change", "click"]) {
    document.addEventListener(eventType, (event) => {
      if (!event.target.closest("#inputView")) return;
      const before = JSON.stringify(financialSettingsSnapshot());
      queueMicrotask(() => {
        if (JSON.stringify(financialSettingsSnapshot()) !== before) queueFinancialSave();
      });
    }, true);
  }
  q("#lineLoginBtn")?.addEventListener("click", beginLineLogin);
  q("#memberLineLoginBtn")?.addEventListener("click", beginLineLogin);
  q("#logoutBtn")?.addEventListener("click", () => logoutMember(false));
  q('#retryMemberAccessBtn').addEventListener('click',async()=>{
    if(!authState.authenticated){beginLineLogin();return;}
    if(await refreshMemberAccess()){clearPremium();refreshReports();showToast('會員權限已更新，請選擇要開啟的頁面。');}
  });
  q("#refreshDashboardBtn")?.addEventListener("click", () => refreshLineSummary());
  document.querySelectorAll("[data-upgrade-back]").forEach((button) => button.addEventListener("click", returnFromUpgrade));
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {goTo(tab.dataset.view, tab.dataset.focusSection || "", tab.dataset.memberNav || "");});
  });
  document.querySelectorAll("[data-scroll-target]").forEach((button) => {
    button.addEventListener("click", () => {
      q(`#${button.dataset.scrollTarget}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  document.querySelectorAll("[data-check-type]").forEach((button) => {
    button.addEventListener("click", () => {
      state.leadProfile.checkType = button.dataset.checkType;
      syncQuizInputs();
      renderQuickResult();
      trackEvent("quiz_started", { checkType: state.leadProfile.checkType });
    });
  });
  document.querySelectorAll("[data-capacity]").forEach((button) => {
    button.addEventListener("click", () => {
      state.leadProfile.capacity = button.dataset.capacity;
      syncQuizInputs();
      refreshReports();
    });
  });
  document.querySelectorAll("[data-concern]").forEach((button) => {
    button.addEventListener("click", () => {
      state.leadProfile.concern = button.dataset.concern;
      syncQuizInputs();
      refreshReports();
    });
  });
  document.querySelectorAll("[data-pressure]").forEach((button) => {
    button.addEventListener("click", () => {
      state.leadProfile.debtInsurancePressure = button.dataset.pressure;
      syncQuizInputs();
      refreshReports();
    });
  });
  const stockBudget = q("#stockMonthlyBudget");
  if (stockBudget) {
    stockBudget.addEventListener("input", (event) => {
      state.leadProfile.stockMonthlyBudget = Number(event.target.value || 0);
      refreshReports();
    });
  }
  ["reason", "drop", "count", "horizon"].forEach((field) => {
    document.querySelectorAll(`[data-stock-${field}]`).forEach((button) => {
      button.addEventListener("click", () => {
        const key = `stock${field[0].toUpperCase()}${field.slice(1)}`;
        state.leadProfile[key] = button.dataset[key];
        if (!state.inputCompletion.stockAnswers.includes(key)) state.inputCompletion.stockAnswers.push(key);
        syncQuizInputs();
        refreshReports();
      });
    });
  });
  q("#dataConsent").addEventListener("change", (event) => {
    state.consent.accepted = event.target.checked;
    state.consent.acceptedAt = event.target.checked ? new Date().toISOString() : null;
    persist();
    if (!q("#quickValidationErrors").hidden) {
      showValidationErrors("#quickValidationErrors", quickValidationErrors());
    }
    refreshVisibleDetailedValidation();
  });
  q("#contactChannel").addEventListener("change", (event) => {
    state.consent.contactChannel = event.target.value;
  });
  q("#contactValue").addEventListener("input", (event) => {
    state.consent.contactValue = event.target.value;
  });
  q("#quickGenerateBtn").addEventListener("click", async () => {
    const errors = quickValidationErrors();
    showValidationErrors("#quickValidationErrors", errors);
    if (errors.length) return;
    applyQuickCheck();
    goTo("freeReportView");
    const report = await saveGeneratedReport();
    if (authState.authenticated && report) {
      goTo("dashboardView", "", "overview");
      showToast("首次健檢完成，已建立你的本月總覽。");
    }
  });
  q("#generateBtn").addEventListener("click", async () => {
    const errors = detailedValidationErrors();
    showValidationErrors("#profileValidationErrors", errors);
    if (errors.length) return;
    await analyzePortfolio();
    refreshReports();
    persist();
    goTo("freeReportView");
    await saveGeneratedReport();
  });
  document.querySelectorAll("[data-save-financial]").forEach((button) => button.addEventListener("click", saveAllFinancialChanges));
  q("#sampleBtn").addEventListener("click", () => {
    state = normalizeState(structuredClone(sampleState));
    updateProfileInputs();
    syncQuizInputs();

    renderHoldings();
    refreshReports();
    persist();
    showToast("已套用範例資料");
  });
  q("#analyzePortfolioBtn").addEventListener("click", analyzePortfolio);
  q("#addHoldingBtn").addEventListener("click", () => {
    state.holdings.push({ ticker: "", name: "", type: "ETF", amount: 0, lots: [{ price: 0, amount: 0 }], dividendYield: null, expenseRatio: 0, sector: "未分類ETF" });
    renderHoldings();
    refreshReports();
    q("#holdingEditor .holding-row:last-child [data-field='ticker']")?.focus();
  });
  q("#simulationYears").addEventListener("change", (event) => {
    state.simulationYears = Number(event.target.value);
    refreshReports();
    persist();
  });
  q("#reloadDataBtn").addEventListener("click", async () => {
    await loadEtfDatabase();
    for (const ticker of priceChartTickers) queueEtfData(ticker, priceChartMonths, true);
    renderHoldings(); refreshReports();
    showToast("已重新讀取保存資料，資料日期依各欄標示");
  });
  q("#printBtn").addEventListener("click", async () => {
    if(!await refreshMemberAccess())return;
    if (!state.paidUnlocked) return goTo("upgradeView");
    if(!premiumData)return showToast('請等完整報告載入後再匯出。');
    window.print();
  });
  // Include disclosures in printed reports, then restore the reader's screen choices.
  let printDetails=[];
  window.addEventListener('beforeprint',()=>{
    if(printDetails.length)return;
    printDetails=[...document.querySelectorAll('#paidReport details')].map(node=>({node,open:node.open}));
    printDetails.forEach(({node})=>node.open=true);
  });
  window.addEventListener('afterprint',()=>{printDetails.forEach(({node,open})=>node.open=open);printDetails=[];});
  q("#loadAdminBtn").addEventListener("click", loadAdminDashboard);
  q('#manualAdminRefresh').addEventListener('click',()=>loadManualPaymentAdmin());
  q('#manualAdminStatus').addEventListener('change',()=>loadManualPaymentAdmin());
  ["line-contact", "ig-contact", "form-contact", "consult-contact"].forEach((id) => {
    q(`#${id}`)?.addEventListener("click", () => trackEvent("cta_clicked", { target: id }));
  });
  window.addEventListener("resize", () => {
    if (activeView === "simulationView") drawSimulationChart(latestReport.simulation);
    if (activeView === "databaseView") drawOfficialPriceChart();
  });
  bindGotoButtons();
  bindFlowSteps();
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

function configureConsultationLinks() {
  const ig = q("#ig-contact");
  if (ig) {
    ig.href = consultationIgUrl;
    ig.target = "_blank";
    ig.rel = "noopener noreferrer";
  }
  const line = q("#line-contact");
  if (line) {
    if (consultationLineUrl) {
      line.href = consultationLineUrl;
      line.target = "_blank";
      line.rel = "noopener noreferrer";
      line.classList.remove("is-disabled");
    } else {
      line.href = "#contactPanel";
      line.removeAttribute("target");
      line.removeAttribute("rel");
      line.classList.add("is-disabled");
      line.setAttribute("aria-disabled", "true");
    }
  }
}

function portfolioPositions() {
  return state.holdings.map(h => ({ ticker: String(h.ticker || '').trim().toUpperCase(), amount: holdingAmount(h) })).filter(h => h.ticker && h.amount > 0);
}
function portfolioSignature() { return JSON.stringify(portfolioPositions().sort((a,b) => a.ticker.localeCompare(b.ticker))); }
function portfolioResult() {
  if(!memberAccess.fullReport)return {total:0,rows:[],repeated:[],sources:[],gaps:[],coveragePercent:null,status:'unavailable'};
  return window.CashflowPortfolioOverlap.calculate(portfolioPositions(), portfolioRuntime.signature === portfolioSignature() ? portfolioRuntime.data : {});
}
function invalidatePortfolioIfChanged() {
  if (portfolioRuntime.signature && portfolioRuntime.signature !== portfolioSignature()) {
    portfolioRuntime.controller?.abort();
    portfolioRuntime = { ...portfolioRuntime, generation:portfolioRuntime.generation+1, status:'changed', signature:null, data:{}, completed:0, total:0 };
  }
}
function renderPortfolioAnalysis() {
  const panel=q('#portfolioProgress'); if(!panel)return;
  const result=portfolioResult(), runtime=portfolioRuntime, running=runtime.status==='running';
  const labels={idle:'尚未送出持有部位',changed:'持有部位已變更',running:'正在核對持有部位',finished:'本次來源核對已結束',partial:'部分來源尚無法核對',timeout:'本次等待已結束',failed:'暫時無法完成核對',empty:'請先輸入持有部位'};
  q('#portfolioProgressTitle').textContent=labels[runtime.status]||labels.idle;
  const pending=Object.values(runtime.data).filter(d=>d.reasonCode==='fund_data_pending_update');
  q('#portfolioProgressMessage').textContent=runtime.message || (running ? `已處理 ${runtime.completed}／${runtime.total} 個標的（${runtime.total?Math.floor(runtime.completed/runtime.total*100):0}%），含待更新項目；沒有可沿用紀錄時，會先取得官方資料。完成數不代表資料完整通過率。` : pending.length ? '—' : result.status==='partial' ? '部分資料已取得，可展開資料說明。' : '填入部位後按下分析；只核對相關官方資料。');
  const progress=q('#portfolioProgressBar');progress.hidden=!running;progress.value=runtime.total ? runtime.completed/runtime.total*100 : 0;
  q('#analyzePortfolioBtn').disabled=running;
  q('#analyzePortfolioBtn').textContent=running?'正在核對…':'核對持有部位並分析重疊';
  q('#portfolioElapsed').textContent=running ? `已等待 ${Math.floor(runtime.elapsedMs/1000)} 秒；最多等待 60 秒，這是等待上限，不是預估完成時間。` : runtime.elapsedMs ? `本次等待 ${(runtime.elapsedMs/1000).toFixed(1)} 秒` : '';
  q('#portfolioOverlapResult').innerHTML=runtime.signature && !running ? portfolioResultHtml(result) : '';
}
function portfolioResultHtml(result) {
  const valid=result.rows.length>0, allPending=result.gaps.length>0&&result.gaps.every(g=>g.reason==='基金資料待更新');
  return `<section class="panel" aria-label="持有部位重疊分析結果">
    <h3>${result.status==='complete'?'已核對的股票曝險':valid?'已知部分的股票曝險':'投資有多少重複？'}</h3>
    <p>${escapeHtml(result.basis)}。${valid?`股票權重可計算部分占投入金額 ${pct(result.coveragePercent,2)}；這不是資料驗證通過率。`:'—'}</p>
    ${valid?`<p>${result.repeated.length?`已辨識 ${result.repeated.length} 檔共同持股。`:'已知資料中的共同持股為 0 檔。'}</p>
    <div class="portfolio-result-table" tabindex="0" role="region" aria-label="股票曝險表，可水平捲動"><table><thead><tr><th>股票</th><th>名稱</th><th>加權金額</th><th>占投入比例</th><th>持有來源</th></tr></thead><tbody>${result.rows.slice(0,20).map(r=>`<tr><td>${escapeHtml(r.ticker)}</td><td>${escapeHtml(r.name)}</td><td>${formatMoney(r.amount)}</td><td>${pct(r.share,2)}</td><td>${r.sources.map(s=>escapeHtml(s.ticker)).join('、')}</td></tr>`).join('')}</tbody></table></div><p class="panel-note">畫面顯示前 20 筆；計算包含全部 ${result.rows.length} 筆已識別股票。</p>`:''}
    ${result.gaps.length?`<details class="portfolio-warning"><summary>資料說明</summary><ul>${result.gaps.map(g=>`<li>${escapeHtml(g.ticker)} ${escapeHtml(g.reason)}${g.amount===null?'':`（投入金額約 ${formatMoney(g.amount)}）`}</li>`).join('')}</ul></details>`:''}
    <ul class="portfolio-source-list">${result.sources.map(s=>`<li><strong>${escapeHtml(s.ticker)}</strong>：實際持股基準日 ${escapeHtml(s.kind==='stock'?'個股不適用':s.holdingsDate||(s.valuationVerification?.status==='verified'?'未公開':'尚未獨立確認'))}${s.valuationVerification?.status==='verified'?`；官方估值日 ${escapeHtml(s.valuationVerification.date)}（已逐列核對 ${s.valuationVerification.matchedRows}／${s.valuationVerification.totalRows} 筆；不等於實際持股日）`:''}；收盤日 ${escapeHtml(s.priceDate||'未取得')}；淨值日 ${escapeHtml(s.navDate||'不適用或未取得')}。核對時間 ${escapeHtml(s.observedAt)}${s.reused?'（沿用 5 分鐘內同日核對紀錄）':''}。<a href="${escapeHtml(s.sourceUrl)}" target="_blank" rel="noopener noreferrer">官方來源</a>${s.otherGroups.flatMap(g=>g.items||[]).length?`<p>官方另列、未納入股票重疊的部位：${s.otherGroups.flatMap(g=>g.items||[]).map(r=>`${escapeHtml(r.code)} ${escapeHtml(r.name)}（官方權重 ${r.weight===null?'未提供':pct(r.weight,4)}）`).join('；')}。這些權重不代表已換算的底層股票曝險。</p>`:''}</li>`).join('')}</ul>
  </section>`;
}
async function analyzePortfolio() {
  await refreshMemberAccess();
  if(!state.paidUnlocked){showToast('詳細穿透需先開通完整功能');return;}
  if(portfolioRuntime.status==='running')return;
  const positions=portfolioPositions(),tickers=[...new Set(positions.map(p=>p.ticker))];
  if(!tickers.length){portfolioRuntime={...portfolioRuntime,status:'empty',message:'請先填入代號與大於零的投入金額。',data:{},signature:null};renderPortfolioAnalysis();return;}
  const generation=portfolioRuntime.generation+1,signature=portfolioSignature(),controller=new AbortController(),started=performance.now();
  portfolioRuntime={generation,signature,controller,status:'running',message:'',data:{},completed:0,total:tickers.length,elapsedMs:0};
  renderPortfolioAnalysis();
  // Keep elapsed time and progress visible after a customer starts analysis.
  q('#portfolioProgress').scrollIntoView({block:'center',behavior:'auto'});
  const deadline=setTimeout(()=>controller.abort('deadline'),60000);
  const clock=setInterval(()=>{if(portfolioRuntime.generation===generation)q('#portfolioElapsed').textContent=`已等待 ${Math.floor((performance.now()-started)/1000)} 秒；最多等待 60 秒。`;},1000);
  const current=()=>portfolioRuntime.generation===generation && signature===portfolioSignature();
  try {
    if(!backendAvailable())throw Error('尚未連接官方核對服務；無法確認最新資料。');
    const request=async(url,options={})=>{
      const response=await fetch(apiUrl(url),{...options,signal:controller.signal,cache:'no-store',credentials:'include',headers:{'Content-Type':'application/json'}});
      const payload=await response.json();if(!response.ok||!payload.ok)throw Error(payload.error||'官方核對服務暫時無法回覆');return payload.job;
    };
    let job=await request('/api/market/portfolio',{method:'POST',body:JSON.stringify({tickers})});
    while(current()){
      portfolioRuntime={...portfolioRuntime,status:job.status==='running'?'running':job.status,completed:job.completed,total:job.total,data:job.data,elapsedMs:performance.now()-started};
      renderPortfolioAnalysis();
      if(job.status!=='running')break;
      await new Promise((resolve,reject)=>{
        const onAbort=()=>{clearTimeout(timer);reject(Error('等待已結束'));};
        const timer=setTimeout(()=>{controller.signal.removeEventListener('abort',onAbort);resolve();},1000);
        if(controller.signal.aborted){clearTimeout(timer);reject(Error('等待已結束'));return;}
        controller.signal.addEventListener('abort',onAbort,{once:true});
      });
      job=await request(`/api/market/portfolio/${encodeURIComponent(job.id)}`);
    }
  }catch(error){
    if(current())portfolioRuntime={...portfolioRuntime,status:controller.signal.aborted?'timeout':'failed',message:controller.signal.aborted?'已達等待上限，尚未核對的資料保留未知；可稍後重試。':error.message,elapsedMs:performance.now()-started};
  }finally{
    clearTimeout(deadline);clearInterval(clock);
    if(current()){portfolioRuntime.elapsedMs=performance.now()-started;renderPortfolioAnalysis();refreshReports();}
  }
}
function demandStockExposure(holdings) {
  if(!memberAccess.fullReport)return {rows:[],bySector:{},topStock:{ticker:'待開通',name:'待開通',amount:0,share:0,sources:[]},repeatedStocks:[],unresolved:[],coverageRate:0,status:'unavailable',result:portfolioResult()};
  const result=window.CashflowPortfolioOverlap.calculate(holdings.map(h=>({ticker:h.ticker,amount:holdingAmount(h)})),portfolioRuntime.signature===portfolioSignature()?portfolioRuntime.data:{});
  const rows=result.rows.map(row=>{const stock=findStock(row.ticker);return {...row,sector:stockThemeGroup(stock?.industry),industry:industryDisplayName(stock?.industry)};});
  return {rows,bySector:rows.reduce((a,r)=>{a[r.sector]=(a[r.sector]||0)+r.amount;return a;},{}),
    topStock:rows[0]||{ticker:'—',name:'—',amount:0,share:0,sources:[]},
    repeatedStocks:rows.filter(row=>new Set(row.sources.map(s=>s.ticker)).size>1),
    unresolved:result.gaps.map(g=>({...g,name:'',amount:g.amount})),coverageRate:result.coveragePercent||0,status:result.status,result};
}

async function init() {
  const header=q('.app-header');
  new ResizeObserver(()=>document.documentElement.style.setProperty('--member-header-height',`${header.getBoundingClientRect().height}px`)).observe(header);
  window.addEventListener('popstate',()=>{
    const params=new URLSearchParams(location.search), section=params.get('section')||'';
    void goTo(params.get('view')||'landingView',/^[\w-]+$/.test(section)?section:'','',{historyMode:'replace'});
  });
  window.addEventListener('focus',()=>{clearPremium();void refreshMemberAccess();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){clearPremium();void refreshMemberAccess();}});
  setInterval(()=>{if(authState.authenticated&&!document.hidden)void refreshMemberAccess();},30000);
  if (memberAccess.role === "admin") {
    q(".admin-tab").hidden = false;
  }
  if (q("#journalExampleBar")) q("#journalExampleBar").innerHTML = cashflowCompositionHtml({ income: 42000, expense: 33000 }, "每月收支示範");
  initScrollAnimations();
  initStickyNav();
  loadBrandFonts();
  q('#exampleReportBtn').onclick=async()=>{
    try {
      const {report:r,label}=await apiRequest('/api/report-example');
      q('#exampleReportBody').innerHTML=`<p>${escapeHtml(label)}</p><div class="metrics">
        <div class="metric"><span>範例月收入</span><strong>${formatMoney(r.profile.monthlyIncome)}</strong></div>
        <div class="metric"><span>範例月支出</span><strong>${formatMoney(30000)}</strong></div>
        <div class="metric"><span>估算月配息</span><strong>${formatMoney(r.stress.monthlyDividend)}</strong></div>
      </div><h3>配息下修後，還剩多少現金流？</h3>
      <p>配息下修 30%：${formatMoney(r.stress.cut30)}／月；下修 50%：${formatMoney(r.stress.cut50)}／月。</p>
      <h3>範例調整方向</h3><ul>${r.actions.map(a=>`<li>${escapeHtml(a)}</li>`).join('')}</ul>
      <h3>試算依據</h3><ul>${r.assumptions.map(a=>`<li>${escapeHtml(a)}</li>`).join('')}</ul>`;
      q('#exampleReportDialog').showModal();q('#exampleReportTitle').focus();q('#exampleReportDialog').scrollTop=0;
    }catch(e){showToast(e.message);}
  };
  q('#closeExampleReportBtn').onclick=()=>q('#exampleReportDialog').close();
  q('#claimLegacyBtn').onclick=async()=>{
    try {
      const result=await apiRequest('/api/reports/claim',{method:'POST',body:JSON.stringify({reportId:q('#legacyReportId').value.trim(),accessCode:q('#legacyAccessCode').value.trim()})});
      applyMemberReport(result.report);q('#legacyAccessCode').value='';
      const onboarding=await apiRequest('/api/users/me/onboarding/complete',{method:'POST',body:JSON.stringify({reportId:result.report.id})});
      authState.user=onboarding.user;await refreshMemberAccess();
      renderHoldings();updateProfileInputs();refreshReports();showToast('舊報告已歸戶到你的會員帳號');
    }catch(e){showToast(e.message);}
  };
  syncInputs();
  bindEvents();
  await initializeMemberAuth();
  await refreshMemberAccess();
  await loadPaymentReadiness();
  const initialSection=new URLSearchParams(location.search).get('section')||'';
  if (q(`#${activeView}`)) await goTo(activeView, /^[\w-]+$/.test(initialSection)?initialSection:'', '',{historyMode:'replace'});
  document.body.dataset.appReady = "true";
  configureConsultationLinks();
  refreshReports();
  await handlePaymentReturn();
  await refreshLineSummary({ silent: true });
  if (hasUnsyncedFinancialDraft()) await syncWebFinancialData();
  registerServiceWorker();
  trackEvent("page_opened", { path: location.pathname });
}

// A1 / B2. Bind the report to the signed-in owner's selected month.
const planning = (() => {
 const $=q;
 const ui={page:'flow',paid:'health',steps:{},owner:null,amount:null,age:null};
 const selectedMonth=()=>dashboardSnapshot().monthKey;
 const entitled=()=>Boolean(authState.authenticated && memberAccess.fullReport && state.paidUnlocked && !accessUnavailable);
 const detailed=()=>entitled() && premiumData && premiumSignature===JSON.stringify(premiumInput());
 const readyAge=p=>Number.isInteger(p.age)&&p.age>0&&p.age<85;
 function retirementAge(p){
   return Number.isInteger(p.retirementAge)&&p.retirementAge>p.age&&p.retirementAge<=85
     ?p.retirementAge:Math.min(85,Math.max(60,p.age+5));
 }
 // The free estimate uses the same year-end contributions as the server.
 function forecast(profile,holdings,age,amount,annualRows){
   const total=totalInvested(holdings), start=total+profile.cashSavings*.25;
   const yieldRate=total?annualDividend(holdings)*100/total:3;
   const rate=clamp(yieldRate*.35+2.2,2.5,6.5);
   let projected=start;
   const series=[{year:0,asset:start}];
   for(let year=1;year<=age-profile.age;year++){
     projected=annualRows?annualRows[year-1].asset:projected*(1+rate/100)+amount*12;
     series.push({year,asset:projected});
   }
   const needed=profile.retirementMonthlyNeed*12*25;
   return {needed,projected,gap:Math.max(0,needed-projected),start,series,age,amount,rate};
 }
 function model(previous=false){
   const {actual}=dashboardSnapshot();
   const data=previous?(actual.previousMonthSummary||{}):actual;
   const holdings=state.holdings.filter(h=>h.ticker&&holdingAmount(h)>0);
   const p=state.profile;
   const profile={...p,monthlyIncome:Number(data.income||0),fixedExpense:Number(data.expense||0),
     insuranceExpense:0,loanExpense:0,monthlyInvestment:Number(data.investment||0),
     cashSavings:Number(p.cashSavings||0),retirementMonthlyNeed:Number(p.retirementMonthlyNeed||0),age:Number(p.age||0)};
   const missing=[!profile.monthlyIncome?'收入':'',!profile.fixedExpense?'生活支出':''].filter(Boolean);
   if(missing.length)return {valid:false,missing,score:null};
   const cash=investableCashflow(profile),balance=cash+Number(data.investmentIncome||0),expenses=profile.fixedExpense;
   const breakdown=calculateBreakdown(profile,holdings),score=scoreFromBreakdown(breakdown);
   if(previous)return {valid:true,cash,score};
   const months=profile.cashSavings/expenses,ratio=(profile.monthlyIncome-expenses)/profile.monthlyIncome*100;
   const overlap=overlapReport(holdings), highDividendRatio=highDividendDependency(holdings);
   const risks=buildRisks(profile,holdings,breakdown).map(x=>({title:escapeHtml(x.title),body:escapeHtml(x.body)}));
   const plan=readyAge(profile)&&profile.retirementMonthlyNeed>0?forecast(profile,holdings,retirementAge(profile),profile.monthlyInvestment):null;
   const stage=months<3?3:6,target=expenses*stage,gap=Math.max(0,target-profile.cashSavings);
   const installment=gap?Math.min(Math.ceil(Math.max(0,cash)/2),gap):0,duration=installment?Math.ceil(gap/installment):null;
   const tasks=[
    cash<0?['deficit','核對超出收入的支出與投入']:['fixed','核對這個月的固定支出'],
    gap?['reserve','留一筆錢補足預備金']:['reserve-ok','確認預備金可隨時動用'],
    !holdings.length?['portfolio','確認是否有未填的持倉']:overlap.topStock.share>=40?['overlap','確認最大持股占比']:['need','確認退休後的每月生活費']];

   return {data,profile,holdings,cash,balance,valid:true,score,breakdown,ratio,months,
     stress:premiumData?.planningStress,overlap,highDividendRatio,risks,allocations:premiumData?.allocations,
     plan,stage,target,gap,installment,duration,tasks};
 }
 const theme='B';
const palettes={
 A:['#6B432A','#865635','#B78050','#D29D65','#FAD383','#FFEFCB','#51321E','#F6DCAD','#C28855'],
 B:['#573825','#66504A','#81939A','#CAAB85','#F5C983','#FFF0CB','#304F61','#FFF0D3','#9F5132'],
 C:['#272322','#49342C','#8D4638','#CB7256','#F0A485','#FFE9CF','#251D1C','#FFF0D7','#B74A32']
};
const glyphs={
 plus:'M12 4v16M4 12h16',timer:'M12 3a9 9 0 1 0 9 9M12 3v9h9M16 3.8a9 9 0 0 1 4 4',
 bag:'M4 8h16l1 13H3L4 8ZM8 10V7a4 4 0 0 1 8 0v3',
 cup:'M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM17 9h2a3 3 0 0 1 0 6h-2M7 2v2M12 2v2',
 bus:'M5 17h14V6c0-4-14-4-14 0zM5 12h14M8 17l-2 4M16 17l2 4M8 14.5h1M15 14.5h1',
 stock:'M3 20h18M4 15l5-6 5 4 7-9M15 4h6v6',
 book:'M6 4h13v17H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM4 17h15M8 8h7M8 11h5',
 home:'M2 10 12 2l10 8M5 9v12h5v-7h4v7h5V9',
 edit:'M4 20h4L20 8a3 3 0 0 0-4-4L4 16Zm10-14 4 4M4 20h16',coin:'M5 5a10 10 0 1 0 14 14A10 10 0 0 0 5 5M9 15c6 3 9-3 3-3S9 6 15 9M12 6v12',
 trash:'M4 6h16M6 6l1 15h10l1-15M9 5V3h6v2M10 10v7M14 10v7',
 tick:'M3 11l6 6L21 5',lamp:'M9 18h6M10 21h4M8 15c0-2-3-3-3-7a7 7 0 0 1 14 0c0 4-3 5-3 7Z'
};
const glyph=name=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`;
function hillside(zone='dashboard'){
 const [bg,far,mid,near,sun,glow,tree,house,roof]=palettes[theme];
 const pine=(x,y,s,fill)=>`<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}"><path d="M-2 0v-13l-16 2 10-18-6 2 10-19-5 2L0-69l10 25-5-1 10 18-7-2 11 18-17-2V0Z"/></g>`;
 const forest=(x,y,n,s,c)=>Array.from({length:n},(_,i)=>pine(x+i*13,y+Math.sin(i*.8)*6,s*(.67+Math.cos(i*8)*.31),c)).join('');
 return `<svg class="hills" aria-hidden="true" viewBox="0 0 500 230" preserveAspectRatio="xMaxYMax meet">
 <defs><linearGradient id="mist${zone}" x1="0%" x2="0%" y1="0%" y2="100%"><stop stop-color="${bg}"/><stop offset="1" stop-color="${mid}"/></linearGradient></defs>
 <rect width="500" height="230" fill="url(#mist${zone})"/>
 <g fill="none" stroke="${glow}" stroke-width="1" opacity=".25"><circle cx="348" cy="91" r="65"/><circle cx="348" cy="91" r="78"/></g>
 <circle cx="348" cy="91" r="51" fill="${sun}"/>
 <path d="M179 69q6-5 13 2 2-8 13-8M223 51q9-5 15 2 3-9 14-9M265 72q6-6 14 0 2-6 11-7" fill="none" stroke="${glow}" stroke-width="2" stroke-linecap="round"/>
 <g stroke="${glow}" opacity=".7" stroke-linecap="round"><path d="M395 74h58m-80 5h58M255 106h91M285 100h65"/></g>
 <path fill="${far}" d="M0 140Q100 168 201 124Q248 95 316 129Q403 80 500 91V230H0Z"/>
 <path fill="${mid}" d="M0 190Q163 81 265 143Q306 165 398 127T500 101V230H0Z"/>
 ${forest(170,151,7,.52,far)}${forest(390,137,9,.67,far)}
 <path fill="${near}" d="M20 230Q158 199 252 170T500 137V230Z"/>
 <path d="M354 150c-80 14-29 26 14 32 84 12 8 26-14 48h-78c101-38 122-32 50-49-40-9-54-20 22-31" fill="${glow}" opacity=".85"/>
 <path d="M0 134Q169 129 315 230H0Z" fill="${far}"/>
 ${pine(297,153,.86,tree)}${pine(273,161,.58,tree)}
 <g transform="translate(323 99)">
 <path d="M5 25 27 1h44l18 24v25H5Z" fill="${house}"/><path d="M48 25h41v25H48Z" fill="${sun}"/>
 <path d="M50 0v-9h8V7" fill="${tree}"/><path fill="${roof}" d="M0 26 26-3h46l23 29H46L26 4 7 26Z"/>
 <path fill="${tree}" d="M19 50V32h13v18m27-19h8v10h-8zm14 0h8v10h-8z"/><circle cx="26" cy="20" r="4" fill="${roof}"/>
 <path d="M54-15c-12-8 14-10-1-19" fill="none" stroke="${house}" opacity=".82" stroke-width="2" stroke-linecap="round"/></g>
 <path fill="${tree}" d="M390 171q69-15 110-37v96H335Q456 187 390 171M0 178q165-8 235 52H0Z"/>
 ${pine(435,167,1.2,tree)}${pine(468,164,1.71,tree)}${pine(499,174,.97,tree)}${pine(165,216,1.11,tree)}${pine(191,222,.87,tree)}
 <g stroke="${glow}" opacity=".5"><path d="m232 183 4 4 1-7m-19 3 1-6 3 4m179-20 2 4 3-5m-141 48 3 4 1-7m-18-4 4 4 1-6"/></g></svg>`;
}
function decorateLedger(){
 const s=dashboardSnapshot(),r=$('#dashboardContent'),f=sel=>r.querySelector(sel);
 const thisMonth=journalToday().slice(0,7);
 f('.journal-landscape').outerHTML=hillside();
 const heading=f('.report-cashflow-grid article:last-child');
 heading.querySelector('span').textContent=s.monthLabel+' · '+(s.actual.remaining<0&&s.hasActualInflow?'流出超過流入':'結餘');
 const inv=f('.journal-invest');
 if(inv){inv.innerHTML=`<span>投入投資 <b>${formatMoney(s.actual.investment)}</b></span><span>投資流入 <b>${formatMoney(s.actual.investmentIncome)}</b></span>`}
 f('.journal-prompt').insertAdjacentHTML('afterbegin',glyph('lamp'));
 const tools=document.createElement('div');tools.className='tools';
 r.prepend(tools);tools.append(f('#dashboardRecentEntries'),f('.journal-steps'));
 positionMonthClose();
 f('.journal-steps .ml-open').innerHTML='核對明細 <span aria-hidden="true">→</span>';
 f('.journal-steps').prepend(Object.assign(document.createElement('h3'),{textContent:s.monthKey===thisMonth?'本月核對進度':'當月核對進度'}));
 f('#dashboardRecentTitle').insertAdjacentHTML('afterbegin',glyph('edit'));
 f('#quickLedgerForm .journal-fast button').insertAdjacentHTML('afterbegin',glyph('plus'));
 f('.journal-history h3').insertAdjacentHTML('afterbegin',glyph('book'));

 for(const [index,li] of [...r.querySelectorAll('.journal-lines li')].entries()){
  const e=s.recentEntries[index];
  const tag=({房租:'home',伙食:'cup',交通:'bus',家庭:'bag',娛樂:'bag'})[e.category] || (e.type.startsWith('invest')?'stock':'coin');
  li.insertAdjacentHTML('afterbegin',`<span class="typeglyph">${glyph(tag)}</span>`);
  for(const b of li.querySelectorAll('button')){
   b.title=b.textContent;b.innerHTML=glyph(b.hasAttribute('data-edit-entry')?'edit':'trash');
  }
 }
}

  const icons={
   arrow:'M4 12h16m-6-6 6 6-6 6', back:'M20 12H4m6-6-6 6 6 6',down:'m6 9 6 6 6-6',
   sprout:'M12 22v-8m0 2C6 16 3 12 3 7c6 0 9 3 9 9Zm0-5c0-5 4-9 10-9 0 5-3 9-10 9Z',
   heart:'M20 5c-3-3-6-2-8 1-2-3-5-4-8-1-5 5 2 11 8 16 6-5 13-11 8-16ZM4 12h4l2-3 3 6 2-3h5',
   bag:'M3 6v13c0 1 1 2 2 2h15V7H5a2 2 0 0 1 0-4h12v4M21 11h-5a2 2 0 1 0 0 4h5Z',
   cal:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 10h18M8 3v4m8-4v4M8 14h2m4 0h2M8 17h2',
   target:'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 9-9m-4 0v4h4',
   flag:'M5 22V3m0 1c6-5 9 4 15 0v11c-6 4-9-5-15 0',ok:'m4 12 5 5L20 6',bars:'M3 3v18h18M7 15v-3m5 3V5m5 10V9',
   book:'M4 5a2 2 0 0 1 2-2h14v18H6a2 2 0 0 1-2-2Zm0 14a2 2 0 0 1 2-2h14M8 8h8m-8 4h6',
   lock:'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
   rise:'M3 17 9 11l4 4 8-10m-6 0h6v6', clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-9-5v5l3 2',
   screen:'M4 4h16v13H4ZM8 21h8m-4-4v4M8 9h8m-8 4h4', close:'M5 5l14 14M19 5 5 19'
 };
 const i=name=>`<svg class="ri" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
 const go=(key,label,cls='rlink')=>`<button type="button" class="${cls}" data-rgoto="${key}">${label}</button>`;
 const nf=v=>v.toLocaleString('en-US');
 const header=(text,icon,extra='')=>`<div class="rline"><h3>${i(icon)}${text}</h3>${extra}</div>`;
 const details=(title,body,open=false)=>`<details class="rfold" ${open?'open':''}><summary>${title}${i('down')}</summary><div>${body}</div></details>`;
 const meter=(n,label)=>`<div class="rtrack" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n}"><b style="width:${n}%"></b></div>`;
 const moneyText=v=>v==null?'—':(v<0?'−$':'$')+nf(Math.round(Math.abs(v)));
 const wan=v=>Math.abs(v)<10000?nf(Math.round(v))+' 元':nf(Number((v/10000).toFixed(1)))+' 萬';
 const pc=v=>v==null?'—':v.toFixed(1)+'%';
 const price='NT$'+nf(fullReportPriceTwd);

 const ranks=[['日常收支','stability',18],['投資分散','diversification',20],['儲蓄能力','saving',24],['退休準備','retirement',16],['緊急預備金','emergency',22]];
 const calcRows=r=>ranks.map(([t,k,w])=>[t,Math.round(r.breakdown[k]),w]).sort((a,b)=>b[1]-a[1]);
 const ratio=(x,y)=>y?Math.max(0,Math.min(100,Math.floor(x*1000/y)/10)):0;
 const mname=()=>Number(selectedMonth().slice(5))+' 月';
 const button=(name,label,cls='rquiet')=>`<button type="button" data-act="${name}" class="${cls}">${label}</button>`;
 const ring=n=>`<div class="rring" aria-label="${n==null?'等待資料':'財務體質 '+n+' 分'}"><svg viewBox="0 0 112 112" aria-hidden="true"><circle cx="56" cy="56" r="50"/><circle cx="56" cy="56" r="50" pathLength="100" stroke-dasharray="${n??0} 100" transform="rotate(-90,56,56)"/></svg><span>${n??'—'}<small>／100</small></span></div>`;
 const note=()=>`<p class="rsample">${escapeHtml(selectedMonth().replace('-',' 年 '))} 月 · 依已記帳目與目前持倉試算</p>`;
 const delta=(r,last)=>!r.valid||!last.valid?null:r.score-last.score;
 const trend=n=>n===null?'首次健檢':n===0?'與上月持平':'比上月'+(n>0?'進步 ':'少 ')+Math.abs(n)+' 分';
 function refreshMini(){
   const t=$('#dashboardContent .tools');if(!t)return;
   const r=model(),change=delta(r,model(true));
   const short=change===null?'':change===0?'持平':(change>0?'↑ ':'↓ ')+Math.abs(change)+' 分';
   $('#dashboardContent .rmini')?.remove();
   t.insertAdjacentHTML('afterend',`<button type="button" class="rmini rcard" data-rgoto="health">${ring(r.score)}<span><span class="rminititle">我的財務近況 <b>${short}</b></span><span>${r.valid?'預備金可支應 '+r.months.toFixed(1)+' 個月':'補上'+r.missing.join('和')+'，開始健檢'}</span></span><span class="rminiend">查看健檢 ${i('arrow')}</span></button>`);
 }
 const intro=kind=>entitled()?`<section class="rcard rnext">${header('詳細版已解鎖','book')}<p>已開通健檢與規劃，可直接查看更新的報告。</p>${go(kind+'-plus','查看'+(kind==='health'?'健檢':'規劃')+'詳細版 '+i('arrow'),'rprimary')}</section>`:
 `<section class="rcard rnext">${header(kind==='health'?'想知道每月該留多少？':'如果每月多存一點呢？','sprout')}
 <p>${kind==='health'?'看看改善順序、每月金額和達標時間。':'比較不同投入金額和退休年齡，看看差距有多大。'}</p>
 ${go('pay','查看詳細版 · '+price+' '+i('arrow'),'rprimary')}
 <small>一次包含健檢與規劃，轉帳後由專人核款。</small></section>`;
 function endCard(kind){
   return `<section class="rcard rnext rbuy">${header('完整財務報告','book')}<p>含健檢、持倉、風險與逐年試算。下載檔案含個人財務資料，請妥善保管。</p>${button('download','下載完整報告（HTML）','rprimary')}<small role="status" id="download-note"></small>${go(kind,'回到免費初版','rquiet')}</section>`;
 }
 function tasks(r){
  const marks=ui.steps[selectedMonth()]||{},count=r.tasks.filter(([k])=>marks[k]).length;
  return `<section id="rtasks" class="rcard">
   ${header('這個月先做三件事','cal',`<b class="rtally" aria-live="polite">${count} / 3</b>`)}
   ${meter(Math.round(count/3*100),'本月任務完成比例')}
   <div class="rchecks">${r.tasks.map(([k,v],j)=>`<label><input id="rt-${j}" type="checkbox" data-task="${k}" ${marks[k]?'checked':''}><span>${i('ok')}</span>${v}</label>`).join('')}</div>
   <small class="rsub" role="status">${count===3?'三件事都完成了！下個月再回來看看變化。':'勾選進度保留到重新整理，分數依財務資料計算。'}</small>
  </section>`;
 }
 function snapshot(r,last){
  const {data:s}=r;
  return `<section class="rcard rsummary">
   ${header(mname()+'收支健檢','bag')}
   <div class="rmoney"><span>可用現金流</span><strong>${moneyText(r.cash)}</strong></div>
   <div class="rpair"><span>緊急預備金<b>${r.months.toFixed(1)} 個月</b></span><span>儲蓄率<b>${pc(r.ratio)}</b></span></div>
   ${details('現金流與分數怎麼算？',`收入 ${moneyText(s.income)} − 生活支出 ${moneyText(s.expense)} − 投入投資 ${moneyText(s.investment)}。帳本結餘另含投資流入 ${moneyText(s.investmentIncome)}，合計 ${moneyText(r.balance)}。儲蓄率為收入扣生活支出後占收入的比率。<br><br>${calcRows(r).map(([title,n,w])=>title+' '+n+' 分（占 '+w+'%）').join('<br>')}<br>先按原始分數加權，再四捨五入。退休準備分項沿用 65 歲基準。${!r.holdings.length?'<br>未填持倉，分散度採原公式的基準分 35 分。':''}`)}
   ${details('看進步紀錄',`${mname()} ${r.score} 分。${last.valid?'上月 '+last.score+' 分，上月可用現金流 '+moneyText(last.cash)+'。':'上月資料不足，先留下這次成績。'}<br>兩個月均以目前的存款和持倉、各月已記的收支試算。月中數字會隨補帳調整。`)}
   ${details('優先留意的項目',r.risks.map(x=>x.title).join('<br>')||'目前未觸發提醒。')}
   ${button('edit','調整健檢資料')}
  </section>`;
 }
 function incomplete(kind,r){
  return `<section class="rcard rempty">${header('再補一些資料就能健檢','bag')}<p>${mname()}還缺${r.missing.join('和')}。補齊後就能看分數、現金流與退休推算。${entitled()?'詳細版權限仍然保留。':''}</p>${button('entry','回帳本補記','rprimary')}${go('flow','查看收支分析','rquiet')}</section>`;
 }
 function health(r){
  const last=model(true);
  return `<div class="rcolumns"><div class="rstack">
    <section class="rhero rscore">${ring(r.score)}<div><span>${mname()}財務體質</span>
     <h3>${trend(delta(r,last))}</h3><p>${r.cash<0?'投入後還差 '+moneyText(-r.cash)+'。':'預備金可支應<br>'+r.months.toFixed(1)+' 個月生活費。'}</p></div>
    <svg aria-hidden="true" class="rbranch" viewBox="0 0 140 162" fill="none" stroke="currentColor"><path d="M132 2Q128 113 11 158M118 62Q102 26 124 6Q138 35 118 62ZM95 108Q117 73 139 80Q129 105 95 108ZM87 115Q54 100 69 60Q95 76 87 115ZM52 139Q94 114 113 136Q85 155 52 139ZM43 142Q27 135 22 103Q48 108 43 142Z"/></svg></section>
    ${snapshot(r,last)}
   </div><div class="rstack">${tasks(r)}${intro('health')}</div></div>`;
 }
 function scoreBreakdown(r){
  const rows=calcRows(r);
  return `<section class="rcard rbreak">${header(r.score+' 分是怎麼來的？','bars')}
    <div>${rows.map(([label,n])=>`<div class="rbarline"><span>${label}</span>${meter(n,label)}<b>${n}</b></div>`).join('')}</div>
    <p class="rhint">${rows.at(-1)[1]===100?'各項皆已達到評分上限。':rows.at(-1)[0]+'的分數最低，可以先從這裡看起。'}</p>
    ${details('查看評分比重',rows.map(([t,n,w])=>t+' '+w+'%').join('、')+'。退休準備分項採 65 歲基準。')}
   </section>`;
 }
 function steps(r){
   const {stage,target,gap,installment:x,duration:n,cash,profile:p}=r;
   const current=p.cashSavings;
   return `<section class="rhero rfocus"><span>${mname()}目標 · 存到 ${stage} 個月預備金</span>
    <h3>${gap?'還差 <em>'+moneyText(gap)+'</em>':'已達成目標'}</h3>
    ${meter(ratio(current,target),'預備金進度')}<p>已存 ${moneyText(current)} <span>目標 ${moneyText(target)}</span></p></section>
    <section class="rcard raction">${header(cash<0?'先處理現金流缺口':gap?'接下來怎麼做？':'維持這份餘裕','flag')}
    ${cash<=0?`<p>目前可用現金流 ${moneyText(cash)}。${cash<0?'先核對大筆支出與投入，缺口約 '+moneyText(-cash)+'。':'收支剛好打平。'}本期不安排額外提存。</p>`:!gap?`<p>已達六個月目標，超出 ${moneyText(current-target)}。可在未來規劃比較不同投入情境。</p>`:`<p>若每月都能留下 ${moneyText(cash)}，先用約一半補預備金，最多補到目標。</p>
    <div class="rsplit"><span>補預備金<b>${moneyText(x)}</b></span><span>彈性運用<b>${moneyText(cash-x)}</b></span></div>
    <ol class="rtimeline">${[...new Set([1,n])].map(j=>`<li><span>第 ${nf(j)} 個月</span><b>${moneyText(Math.min(target,current+j*x))}</b></li>`).join('')}</ol>`}
    ${details('看六個月的目標','以目前已記生活支出 '+moneyText(r.data.expense)+' 估算，六個月預備金為 '+moneyText(6*r.data.expense)+'。若當月未記完，請在月結後重算。')}
    ${button('edit','調整健檢資料')}</section>`;
 }
 function investing(r){
  const t=r.stress,o=r.overlap.stockExposure,total=totalInvested(r.holdings);
  const dist=r.holdings.map(h=>escapeHtml(h.name||h.ticker)+'　'+pc(holdingAmount(h)/total*100)).join('<br>');
  return `<section class="rcard rrisks">${header('投資與現金流','rise')}
    ${details('優先留意的項目',r.risks.map(x=>'<b>'+x.title+'</b><br>'+x.body).join('<br><br>'))}
    ${!total?'<p>目前未填持倉。填入持倉後可看分析。</p>':`
     ${details('配息減少 30% 或 50% 會怎樣？',`依持倉估算平均月配息 ${moneyText(t.monthlyDividend)}。以可用現金流加預估配息試算，未重複加計已記配息。缺殖利率者未計入預估配息。<br>原情境　${moneyText(t.baseSurplus)}<br>減 30%　${moneyText(t.cut30)}<br>減 50%　${moneyText(t.cut50)}`)}
     ${details('ETF 重疊與集中度',o.rows.length?`依可辨識的持倉成分，有 ${o.repeatedStocks.length} 檔重複持有。最大持股為 ${escapeHtml(o.topStock.name||o.topStock.ticker)}，占 ${pc(o.topStock.share)}。<br>${o.rows.slice(0,10).map(s=>escapeHtml(s.name||s.ticker)+'　'+moneyText(s.amount)+' · '+pc(s.share)).join('<br>')}<br>只列前十項，未揭露成分不計入重疊。`:'持倉成分不足，暫時無法判讀重疊程度。')}
     ${details('目前配置與三種情境',dist+'<br><br>高股息占比 '+pc(r.highDividendRatio)+'。以下為配置情境，僅供試算。<br><br>'+r.allocations.map(v=>'<b>'+v.name+'</b><br>'+v.target+'<br>'+v.note).join('<br><br>'))}`}
    </section>`;
 }
 function healthPlus(r){
   return `<div class="rcolumns"><div class="rstack">${steps(r)}</div><div class="rstack">${scoreBreakdown(r)}${investing(r)}${endCard('health')}</div></div>`;
 }
 const assumptions=r=>details('這些數字怎麼估算？',`從 ${r.profile.age} 歲起算，持倉金額加存款的 25% 作為起點，合計 ${moneyText(r.plan.start)}。用選取月份的投資金額推算往後每月投入，全年投入於年末加入。<br>假設年成長率 ${r.plan.rate.toFixed(3)}%，依持倉加權殖利率 × 0.35 ＋ 2.2 個百分點，限制在 2.5% 至 6.5%。沒有持倉時殖利率預設 3%，個別持倉缺殖利率以 0% 估算。<br>退休目標為每月生活費 × 12 × 25。未計通膨、稅費或市場波動，沒有保證收益。`);
 const gapText=f=>f.gap>0?'還差 '+wan(f.gap):f.projected>f.needed?'超出目標 '+wan(f.projected-f.needed):'剛好達標';
 function plan(r){
  const f=r.plan,pcNow=ratio(f.start,f.needed),next=Math.min(100,5*(Math.floor(f.start/f.needed*20)+1));
  return `<div class="rcolumns"><div class="rstack">
   <section class="rhero rmount">${hillside('retire')}<span>我的退休目標</span><h3><em>${wan(f.needed)}</em></h3>
   <p class="rretire"><span>${f.age} 歲退休</span><span class="rcost">每月生活費 ${wan(r.profile.retirementMonthlyNeed)}</span></p></section>
   <section class="rcard rsaved">${header('現在累積了多少？','sprout')}
   <div class="rmoney"><strong>${wan(f.start)}</strong><b>${pcNow}%</b></div>${meter(pcNow,'已累積比例')}
   <p>${f.start>=f.needed?'目前已達設定的累積目標。':'再累積 '+wan(next/100*f.needed-f.start)+'，就能達到 '+next+'%。'}</p>
   ${button('edit','調整健檢資料')}</section></div>
   <div class="rstack">
   <section class="rcard rforecast">${header('照目前的步調，'+f.age+' 歲時…','target')}
    <p>依 ${mname()}記錄，每月投入 ${nf(f.amount)} 元。</p>
    <div class="rpair"><span>預估資產<b>${wan(f.projected)}</b></span><span>預估缺口<b>${wan(f.gap)}</b></span></div>
    <div class="rprojection" style="--share:${ratio(f.projected,f.needed)}%" role="img" aria-label="${gapText(f)}"></div>
    <div class="rkey"><span>預估資產</span><span>距離目標</span></div>
    ${assumptions(r)}
   </section>${intro('plan')}</div></div>`;
 }
 function comparison(r){
  const age=ui.age??r.plan.age,amount=ui.amount??5000;
  return [compareScenario(r,age,r.data.investment),compareScenario(r,age,amount)];
 }
 function plot(r){
  const [base,f]=comparison(r),list=f.series,end=list.length-1;
  const hi=Math.max(base.projected,f.projected,f.needed)*1.15;
  const x=j=>25+254*j/end,y=n=>141-113*n/hi;
  const path=arr=>arr.map(({asset},j)=>(j?'L':'M')+x(j).toFixed(1)+' '+y(asset).toFixed(1)).join(' ');
  const diff=f.projected-base.projected,change=f.amount-base.amount;
  const text=change===0?'選擇的是帳本原投入金額。':`與每月 ${nf(base.amount)} 元相比，每月${change>0?'多':'少'}投入 ${nf(Math.abs(change))} 元，預計到 ${f.age} 歲會${diff>0?'多':'少'}累積 <b>${wan(Math.abs(diff))}</b>。`;
  const monthly=r.data.income-r.data.expense-f.amount;
  return `<div class="rprojection-amount" aria-live="polite"><span>${f.age} 歲時，預估可累積</span>
    <div><strong>${wan(f.projected)}</strong><b>${gapText(f)}</b></div></div>
    <svg class="rplot" role="img" viewBox="0 0 306 169" aria-label="${f.age} 歲，原投入可累積 ${wan(base.projected)}，此情境 ${wan(f.projected)}，目標 ${wan(f.needed)}。">
    <defs><linearGradient id="rfill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#719eb5" stop-opacity=".36"/><stop offset="1" stop-color="#88bbd2" stop-opacity=".03"/></linearGradient></defs>
    ${[0,.25,.50,.75].map(t=>`<path d="M25 ${y(t*hi)}H279" stroke="#e6dfd4"/>`).join('')}
    <path d="M25 ${y(f.needed)}H279" stroke="#9c612d" stroke-dasharray="5 4"/>
    <text x="18" y="16" fill="#874e2b">目標 ${wan(f.needed)}</text>
    <path d="${path(list)}L279 141H25Z" fill="url(#rfill)"/>
    <path d="${path(base.series)}" stroke="#a15a2d" stroke-width="2.3" fill="none" stroke-dasharray="5 4"/>
    <path d="${path(list)}" stroke="#335a75" stroke-width="3.2" fill="none"/>
    <circle cx="25" cy="${y(f.start)}" r="3.3" fill="#335a75"/>
    <circle cx="279" cy="${y(f.projected)}" r="5.2" stroke="#fff" stroke-width="2" fill="#335a75"/>
    <text x="286" y="16" text-anchor="end" font-weight="700" fill="#294e68">${wan(f.projected)}</text>
    <g fill="#69594c">${[...new Set([0,Math.floor(end/2),end])].map(j=>`<text x="${x(j)}" y="163" text-anchor="middle">${r.profile.age+j} 歲</text>`).join('')}</g></svg>
    <div class="rkey"><span>每月 ${nf(f.amount)} 元</span>${change?'<span>原本 '+nf(base.amount)+' 元</span>':''}</div>
    <p class="rhint">${text}${monthly<0?'<br>照目前收支，每月還差 '+moneyText(-monthly)+'，這個情境會超出預算。':''}</p>`;
 }
 function yearTable(r,all=false){
   const [base,f]=comparison(r),end=f.series.length-1;
   const indices=all?f.series.map(x=>x.year):[...new Set([0,Math.round(end/4),Math.round(end/2),Math.round(end*3/4),end])];
   return `<table><thead><tr><th>年齡</th><th>原本投入</th><th>選取情境</th></tr></thead><tbody>${indices.map(j=>`<tr><th scope="row">${r.profile.age+j} 歲</th><td>${wan(base.series[j].asset)}</td><td>${wan(f.series[j].asset)}</td></tr>`).join('')}</tbody></table>`;
 }
 function options(key,values,value,fmt){
  return `<div class="roptions" role="group" aria-label="${key==='age'?'退休年齡':'每月投入'}">${values.map(k=>`<button data-${key}="${k}" aria-pressed="${value===k}">${fmt(k)}</button>`).join('')}</div>`;
 }
 const ages=r=>[...new Set([60,65,r.plan.age,Math.min(85,r.profile.age+10),Math.min(85,r.profile.age+5)])].filter(x=>x>r.profile.age).slice(0,r.profile.age>=60?3:r.plan.age===60||r.plan.age===65?2:3).sort((a,b)=>a-b);
 const tableBlock=r=>yearTable(r)+details('展開逐年明細',yearTable(r,true));
 function planPlus(r){
  return `<div class="rcolumns rforecast-grid"><div class="rstack"><section class="rcard rwhat">
    ${header('換個步調，結果差多少？','rise')}
    <div class="rchoose"><span>每月投入</span>${options('amount',[2000,5000,8000],ui.amount??5000,k=>nf(k)+' 元')}</div>
    <div class="rchoose"><span>退休年齡</span>${options('age',ages(r),ui.age??r.plan.age,k=>k+' 歲')}</div>
    <div id="rfigure">${plot(r)}</div>${button('edit','調整健檢資料')}</section></div>
    <div class="rstack"><section class="rcard ryear">${header('資產累積時間表','cal')}<div id="ryears">${tableBlock(r)}</div>${assumptions(r)}</section>
    ${endCard('plan')}</div></div>`;
 }


 function download(){
  if(!detailed())return;
  const r=model();if(!r.valid)return;
  const [base,f]=comparison(r);
  const content=`<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(selectedMonth())} 完整財務報告</title>
  <style>body{font:16px/1.65 system-ui;max-width:760px;margin:auto;padding:20px;color:#493020}h1,h3,b{color:#294f6b}h1{font-size:26px}h3{border-top:1px solid #cebeaa;padding-top:14px}svg,button,.rtrack{display:none}details{margin:1em 0}summary{font-weight:bold}table{width:100%;border-collapse:collapse;text-align:right}td,th{border-bottom:1px solid #dccdbc;padding:5px}.rbarline,.rpair,.rmoney,.rsplit,.rtimeline li,.rhero p{display:flex;gap:1em;justify-content:space-between;flex-wrap:wrap}.rpair span b,.rsplit span b{display:block}tr,h3,summary{break-inside:avoid}h3,summary{break-after:avoid}</style>
  <h1>${escapeHtml(selectedMonth())} · 完整財務報告</h1><p>Chen Dino　依帳本與填寫資料試算，僅供參考。可用瀏覽器列印或另存 PDF。</p>
  <h2>財務健檢　${r.score} 分</h2><p>當月結餘 ${moneyText(r.balance)}，可用現金流 ${moneyText(r.cash)}。</p>
  ${snapshot(r,model(true))}<h3>本月三件事</h3>${r.tasks.map(([k,t])=>'<p>'+(ui.steps[selectedMonth()]?.[k]?'已完成 · ':'待完成 · ')+t+'</p>').join('')}
  ${steps(r)}${scoreBreakdown(r)}${investing(r)}
  <h2>未來規劃</h2><p>目標 ${moneyText(f.needed)}。依帳本每月投入 ${moneyText(r.data.investment)}，到 ${r.plan.age} 歲預估 ${moneyText(r.plan.projected)}，${gapText(r.plan)}。</p>
  <p>同樣到 ${f.age} 歲，原投入預估 ${moneyText(base.projected)}，改為每月 ${moneyText(f.amount)} 則預估 ${moneyText(f.projected)}，${gapText(f)}。</p>${assumptions(r)}${yearTable(r,true)}</html>`;
  const url=URL.createObjectURL(new Blob([content.replaceAll('<details ','<details open ')],{type:'text/html;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='Chen-Dino-'+selectedMonth()+'.html';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  const msg=$('#download-note');if(msg)msg.textContent='已送出下載，可由瀏覽器列印或另存 PDF。';
 }

 function compareScenario(r,age,amount){
   const rows=premiumData.planningSeries[amount];
   return forecast(r.profile,r.holdings,age,amount,rows);
 }
 function edit(){
   const p=state.profile;
   const d=document.createElement('dialog');
   d.className='rmodal';d.setAttribute('aria-labelledby','rmodal-title');
   const owner=financialOwner();
   const field=(label,key,min,max,value)=>`<label>${label}<input name="${key}" inputmode="numeric" type="number" required step="1" min="${min}" max="${max}" value="${Number(value)||0}"></label>`;
   d.innerHTML=`<div class="rline"><h2 id="rmodal-title">調整健檢資料</h2><button type="button" class="rx" aria-label="關閉視窗">×</button></div>
     <p>每月收支取自所選月份。這裡的資料會套用到各月。</p>
     <form id="rsetup"><div class="rinput">
     ${field('現在年齡','age',1,84,p.age)}${field('目標退休年齡','retirementAge',2,85,retirementAge(p))}
     ${field('退休每月生活費（元）','retirementMonthlyNeed',1,1000000000,p.retirementMonthlyNeed)}${field('可動用存款（元）','cashSavings',0,1000000000,p.cashSavings)}
     </div><button type="button" class="rquiet" id="editAssets">前往我的投資調整持倉</button>
     <p role="alert" id="rproblem"></p><button class="rprimary" type="submit">套用並重算</button></form>`;
   document.body.append(d);
   d.querySelector('.rx').onclick=()=>d.close();
   d.querySelector('#editAssets').onclick=()=>{d.close();goTo('inputView','etfAllocationSection','invest')};
   d.onclose=()=>d.remove();
   d.querySelector('form').onsubmit=async e=>{
     e.preventDefault();
     if(!owner||owner!==financialOwner()||!authState.authenticated){d.close();return}
     const values=Object.fromEntries([...new FormData(e.currentTarget)].map(([k,v])=>[k,Number(v)]));
     if(values.retirementAge<=values.age){d.querySelector('#rproblem').textContent='退休年齡要大於現在年齡。';return}
     Object.assign(state.profile,values);
     for(const k of ['age','cashSavings','retirementMonthlyNeed'])state.inputCompletion.profile[k]=true;
     ui.age=null;d.close();updateProfileInputs();queueFinancialSave();refreshReports();
     const ok=await saveAllFinancialChanges();
     if(owner===financialOwner())showToast(ok?'已儲存並重算。':'已重算，尚未同步。請在我的資料確認儲存狀態。');
   };
   d.showModal();
 }
 function display(){
   const root=q('#journalReport'),paid=q('#journalDetails');
   if(!root||!paid)return;
   const owner=authState.authenticated?financialOwner():null;
   if(owner!==ui.owner){
     Object.assign(ui,{owner,page:'flow',paid:'health',steps:{},age:null,amount:null});
     document.querySelector('dialog.rmodal')?.close();
   }
   if(!owner){root.innerHTML=paid.innerHTML='';q('#freeReport').hidden=false;return}
   const r=model();
   if(r.plan&&!ages(r).includes(ui.age))ui.age=null;
   function tabs(key,list){
     return `<nav class="rtabs" aria-label="${key==='page'?'我的報告分類':'詳細版分類'}">${list.map(([k,label])=>`<button type="button" aria-pressed="${ui[key]===k}" data-rgoto="${k+(key==='paid'?'-plus':'')}">${label}</button>`).join('')}</nav>`;
   }
   const choices=[['health','財務健檢'],['plan','未來規劃']];
   function view(kind,plus){
     if(kind==='flow')return '';
     if(!r.valid)return incomplete(kind,r);
     if(!r.plan&&(kind==='plan'||plus))return `<section class="rcard"><p>請填寫現在年齡、預計退休年齡與每月生活費，再查看退休試算。</p>${button('edit','調整健檢資料','rprimary')}</section>`;
     return (kind==='health'?(plus?healthPlus:health):(plus?planPlus:plan))(r)+note();
   }
   q('#freeReport').hidden=ui.page!=='flow';
   root.dataset.kind=ui.page;
   root.innerHTML=`<div class="rtitle">${tabs('page',[['flow','收支分析'],...choices])}</div><div class="rbody">${view(ui.page,false)}</div>`;
   paid.hidden=!detailed()||!premiumData.planningSeries;
   paid.innerHTML=paid.hidden?'':`<div class="rtitle">${tabs('paid',choices)}</div><div class="rbody">${view(ui.paid,true)}</div>`;
 }
 function pulse(element, offset=3) {
   if (!element?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
   element.animate([
     {opacity:.67, transform:'translateY('+offset+'px)'},
     {opacity:1, transform:'translateY(0)'}
   ], {duration:190, easing:'cubic-bezier(.2,.7,.2,1)'});
 }
 function boot(){
   document.addEventListener('click',async e=>{
     const b=e.target.closest('.warm-report button,.rmini');
     if(!authState.authenticated||!b)return;
     const route=b.dataset.rgoto;
     if(route==='pay'){goTo('upgradeView');return}
     if(route){
       const plus=route.endsWith('-plus');
       const page=route.split('-')[0];
       if(!['flow','health','plan'].includes(page))return;
       if(plus){ui.paid=page;await goTo('paidReportView','','report')}
       else {ui.page=page;await goTo('freeReportView','','report')}
       display();
       const report=plus?q('#journalDetails'):q('#journalReport');
       if (b.closest('.rtabs') && report.closest('.view.is-active')) {
         if (e.detail===0) report.querySelector('.rtabs [aria-pressed="true"]')?.focus({preventScroll:true});
         pulse(report.querySelector('.rbody'));
       }
       return;
     }
     if(b.dataset.act==='entry')return goTo('dashboardView','dashboardRecentEntries','ledger');
     if(b.dataset.act==='edit')return edit();
     if(!detailed())return;
     if(b.dataset.act==='download')return download();
     for(const key of ['age','amount'])if(b.dataset[key]){
       ui[key]=Number(b.dataset[key]);const r=model();
       for(const el of b.parentNode.children)el.setAttribute('aria-pressed',String(el===b));
       q('#rfigure').innerHTML=plot(r);q('#ryears').innerHTML=tableBlock(r);
       pulse(q('#rfigure .rprojection-amount'));
     }
   });
   document.addEventListener('change',e=>{
     if(!e.target.matches('#journalReport [data-task]'))return;
     const boxes=ui.steps[selectedMonth()]??={};boxes[e.target.dataset.task]=e.target.checked;
     const startWidth=q('#rtasks .rtrack b')?.getBoundingClientRect().width;
     const id=e.target.id;q('#rtasks').outerHTML=tasks(model());q('#'+id).focus({preventScroll:true});
     const bar=q('#rtasks .rtrack b');
     if (bar?.animate && startWidth!=null && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
       bar.animate([{width:startWidth+'px'}, {width:bar.getBoundingClientRect().width+'px'}], {duration:230,easing:'ease-out'});
     }
     pulse(q('#rtasks .rsub'),2);
   });
 }
 function dashboard(){decorateLedger();if(authState.authenticated)refreshMini()}
 return {display,dashboard,boot};
})();

planning.boot();
init();

async function loadMemberAdmin() {
  const root=q('#memberAdminList'),query=q('#memberSearch').value.trim();
  try {const result=await apiRequest('/api/admin/members?q='+encodeURIComponent(query));
    root.innerHTML=result.members.map(m=>`<article class="panel"><p>會員編號：<strong>${escapeHtml(m.id)}</strong></p><p>${m.access.role==='admin'?'管理員':m.access.fullReport?'完整功能已開通，持續有效至撤銷':'免費會員'}</p>${m.access.role==='admin'?'':`<button type="button" class="secondary-button" data-member-id="${m.id}" data-active="${!m.access.fullReport}">${m.access.fullReport?'撤銷完整功能':'開通完整功能'}</button>`} <button type="button" class="secondary-button" data-audit-id="${m.id}">查看操作紀錄</button></article>`).join('')||'<p>找不到會員。</p>';
    root.querySelectorAll('[data-member-id]').forEach(button=>button.onclick=async()=>{const reason=q("#memberAccessReason").value;if(!reason.trim()){showToast("請填寫操作原因");q("#memberAccessReason").focus();return;}
      button.disabled=true;try{await apiRequest('/api/admin/members/'+button.dataset.memberId+'/access',{method:'PATCH',body:JSON.stringify({active:button.dataset.active==='true',reason})});await loadMemberAdmin();}catch(e){showToast(e.message);button.disabled=false;}});
    root.querySelectorAll('[data-audit-id]').forEach(button=>button.onclick=async()=>{try{const r=await apiRequest('/api/admin/members/'+button.dataset.auditId+'/access');q('#memberAudit').textContent=JSON.stringify(r.audit,null,2);}catch(e){showToast(e.message);}});
  }catch(e){root.textContent=e.message;}
}

async function loadManualPaymentAdmin(before='') {
  const root=q('#manualAdminList'); if(!root)return;
  try {
    const status=q('#manualAdminStatus').value;
    const result=await apiRequest('/api/admin/manual-payments?status='+encodeURIComponent(status)+'&before='+encodeURIComponent(before));
    root.innerHTML=result.requests.map(r=>`<article class="panel"><h4>回報 ${escapeHtml(r.id)}</h4><p>會員：<strong>${escapeHtml(r.userId)}</strong></p><p>應付 NT$${r.amount}</p>
      ${r.details?`<dl><dt>轉帳顯示名稱</dt><dd>${escapeHtml(r.details.payer)}</dd><dt>會員填寫的交易編號</dt><dd>${escapeHtml(r.details.reference)}</dd><dt>轉帳時間（台灣）</dt><dd>${escapeHtml(new Date(r.details.paidAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}))}</dd></dl>`:'<p>會員尚未送出轉帳資料。</p>'}
      ${r.reviewNote?'<p>核款說明：'+escapeHtml(r.reviewNote)+'</p>':''}
      ${r.status==='pending'?`<form class="manual-review-form" data-amount="${r.amount}" data-request="${r.id}"><label>實際收款紀錄的交易編號<input name="verifiedReference" maxlength="80" autocomplete="off" /></label><label>實收金額<input name="receivedAmount" type="number" min="0" step="1" /></label>
      <label class="payment-confirm"><input name="verified" type="checkbox" />我已在 LINE Pay 核對收款人、交易編號及 NT$${r.amount.toLocaleString('en-US')} 到款</label>
      <label>核款說明（會員看得到）<textarea name="note" required maxlength="300"></textarea></label><button class="primary-button" type="submit" value="approve">確認到款並開通</button> <button class="secondary-button" type="submit" value="reject">未通過，請會員核對</button><p role="alert" data-review-error></p></form>`:''}
      <button class="secondary-button" type="button" data-payment-audit="${r.id}">核款操作紀錄</button><pre data-payment-log></pre></article>`).join('')||'<p>此狀態沒有回報。</p>';
    if(result.nextCursor){const button=document.createElement('button');button.className='secondary-button';button.type='button';button.textContent='下一頁';button.onclick=()=>loadManualPaymentAdmin(result.nextCursor);root.append(button);}
    root.querySelectorAll('.manual-review-form').forEach(form=>form.onsubmit=async e=>{
      e.preventDefault();const action=e.submitter.value, fields=form.elements;
      const body={action,note:fields.note.value,verifiedReference:fields.verifiedReference.value,receivedAmount:Number(fields.receivedAmount.value),verified:fields.verified.checked};
      if(action==='approve'&&(!body.verified||!body.verifiedReference.trim()||body.receivedAmount!==Number(form.dataset.amount))){form.querySelector('[data-review-error]').textContent='請核對實際到款、交易編號與應付金額，再勾選確認。';return;}
      form.querySelectorAll('button').forEach(b=>b.disabled=true);
      try{await apiRequest('/api/admin/manual-payments/'+form.dataset.request,{method:'PATCH',body:JSON.stringify(body)});await loadManualPaymentAdmin(before);await loadMemberAdmin();}
      catch(error){form.querySelector('[data-review-error]').textContent=error.message;form.querySelectorAll('button').forEach(b=>b.disabled=false);}
    });
    root.querySelectorAll('[data-payment-audit]').forEach(button=>button.onclick=async()=>{const target=button.parentElement.querySelector('[data-payment-log]');try{const result=await apiRequest('/api/admin/manual-payments/'+button.dataset.paymentAudit+'/audit');target.textContent=result.audit.map(a=>new Date(a.createdAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})+' '+a.action+' ('+a.actorId+')').join('\n');}catch(e){target.textContent=e.message;}});
  } catch(e){root.textContent=e.message;}
}
