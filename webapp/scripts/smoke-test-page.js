const { spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const cliArgs = process.argv.slice(2);
const explicitTargetUrl = cliArgs.find((arg) => !arg.startsWith("--"));
const shouldServe = cliArgs.includes("--serve");
const requestedPort = explicitTargetUrl ? Number(new URL(explicitTargetUrl).port) : 0;
const smokeServerPort = requestedPort > 0 ? requestedPort : 5400 + Math.floor(Math.random() * 400);
const targetUrl = explicitTargetUrl || (shouldServe ? `http://127.0.0.1:${smokeServerPort}/` : "http://127.0.0.1:5188/");
const screenshotArg = cliArgs.find((arg) => arg.startsWith("--screenshot="));
const screenshotPath = screenshotArg ? path.resolve(screenshotArg.slice("--screenshot=".length)) : "";
const screenshotViewArg = cliArgs.find((arg) => arg.startsWith("--screenshot-view="));
const screenshotView = screenshotViewArg ? screenshotViewArg.slice("--screenshot-view=".length) : "landingView";
const screenshotSectionArg = cliArgs.find((arg) => arg.startsWith("--screenshot-section="));
const screenshotSection = screenshotSectionArg ? screenshotSectionArg.slice("--screenshot-section=".length) : "";
const viewportArg = cliArgs.find((arg) => arg.startsWith("--viewport="));
const viewportMatch = viewportArg?.match(/^(?:--viewport=)(\d+)x(\d+)$/i);
const viewportWidth = viewportMatch ? Number(viewportMatch[1]) : 390;
const viewportHeight = viewportMatch ? Number(viewportMatch[2]) : 844;
const mobileViewport = viewportWidth <= 640;
const chromePath = process.env.CHROME_PATH || [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
].find((item) => fs.existsSync(item));

if (!chromePath) {
  console.error("Chrome or Edge executable not found");
  process.exit(1);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    }).on("error", reject).setTimeout(1500, function () { this.destroy(new Error("Local DevTools request timed out")); });
  });
}

async function waitForHttp(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return true;
    } catch {
      // retry
    }
    await wait(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function send(ws, method, params = {}) {
  const id = ++send.nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    send.pending.set(id, { resolve, reject });
  });
}
send.nextId = 0;
send.pending = new Map();

async function evalValue(ws, expression) {
  const result = await send(ws, "Runtime.evaluate", { expression, returnByValue: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Runtime.evaluate failed");
  }
  return result.result.value;
}

async function waitForPageReady(ws, timeoutMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const ready = await evalValue(ws, `Boolean(document.body?.dataset?.appReady === "true" && document.querySelector("#landingView"))`);
      if (ready) return;
    } catch {
      // retry until the document is available
    }
    await wait(250);
  }
  let debug = {};
  try {
    debug = await evalValue(ws, `({ href: location.href, readyState: document.readyState, body: Boolean(document.body), html: document.documentElement?.outerHTML?.slice(0, 120) || "" })`);
  } catch (error) {
    debug = { error: error.message };
  }
  throw new Error(`Timed out waiting for page DOM: ${JSON.stringify(debug)}`);
}

async function main() {
  let serverProcess = null;
  let chromeProcess = null;
  let customerDataDir = null;
  let memberSessionToken;
  const failures = [];
  const requestUrls = new Map();
  const consoleErrors = [];
  const runtimeErrors = [];
  const badResponses = [];

  try {
    if (shouldServe) {
      customerDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cashflow-smoke-data-"));
      const serverEnv = {
          ...process.env,
          SMOKE_TEST: "1",
          PORT: String(smokeServerPort),
          ALLOWED_ORIGINS: `http://localhost:${smokeServerPort},http://127.0.0.1:${smokeServerPort}`,
          CUSTOMER_DATA_DIR: customerDataDir,
          CUSTOMER_DATA_KEY: crypto.randomBytes(32).toString("base64"),
          ACCESS_CODE_PEPPER: crypto.randomBytes(24).toString("base64url"),
          ADMIN_API_KEY: crypto.randomBytes(24).toString("base64url"),
          GITHUB_ACTIONS_TOKEN: "",
          LINE_LOGIN_CHANNEL_ID: "isolated-smoke",
          LINE_LOGIN_CHANNEL_SECRET: crypto.randomBytes(24).toString("hex"),
          API_PUBLIC_BASE_URL: targetUrl,
          SITE_PUBLIC_BASE_URL: targetUrl,
          LINE_REPLY_DISABLED: "1"
        };
      Object.assign(process.env,serverEnv);
      const memberStore=require("../customer-store").createStore();
      const member=memberStore.findOrCreateUserByLineId("Usmoke-member");
      memberSessionToken=memberStore.createUserSession(member.id).token;
      memberStore.close();
      serverProcess=spawn(process.execPath,[path.join(__dirname,"..","server.js")], {
        cwd:path.join(__dirname,"..",".."), env:serverEnv,
        windowsHide: true,
        stdio: "ignore"
      });
      await waitForHttp(targetUrl);
    }

    const debuggingPort = 9300 + Math.floor(Math.random() * 400);
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cashflow-smoke-"));
    chromeProcess = spawn(chromePath, [
      "--headless=new",
      `--remote-debugging-port=${debuggingPort}`,
      `--user-data-dir=${userDataDir}`,
      "--disable-software-rasterizer",
      "--disable-gpu-compositing",
      "--in-process-gpu",
      "--no-sandbox",
      `--window-size=${viewportWidth},${viewportHeight}`,
      "about:blank"
    ], { windowsHide: true, stdio: "ignore" });

    let version;
    const versionUrl = `http://127.0.0.1:${debuggingPort}/json/version`;
    const versionDeadline = Date.now() + 30000;
    let lastVersionError = "no response";
    while (Date.now() < versionDeadline) {
      if (chromeProcess.exitCode !== null || chromeProcess.signalCode) throw new Error(`Chrome exited before DevTools readiness (code=${chromeProcess.exitCode}, signal=${chromeProcess.signalCode})`);
      try {
        version = await fetchJson(versionUrl);
        if (version?.webSocketDebuggerUrl) break;
        lastVersionError = "missing debugger URL";
      } catch (error) { lastVersionError = error.code || error.message; }
      await wait(250);
    }
    if (!version?.webSocketDebuggerUrl) throw new Error(`Chrome DevTools endpoint did not start within 30 seconds (${lastVersionError})`);
    const targets = await fetchJson(`http://127.0.0.1:${debuggingPort}/json/list`);
    const pageTarget = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
    if (!pageTarget) throw new Error("Chrome page target did not start");

    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });

    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && send.pending.has(message.id)) {
        const pending = send.pending.get(message.id);
        send.pending.delete(message.id);
        if (message.error) pending.reject(new Error(message.error.message));
        else pending.resolve(message.result);
        return;
      }
      if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        consoleErrors.push(message.params.args.map((arg) => arg.value || arg.description || "").join(" "));
      }
      if (message.method === "Runtime.exceptionThrown") {
        runtimeErrors.push(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text || "runtime exception");
      }
      if (message.method === "Network.requestWillBeSent") requestUrls.set(message.params.requestId, message.params.request.url);
      if (message.method === "Network.loadingFailed") {
        const reason = message.params.errorText || message.params.blockedReason || "loadingFailed";
        const url = requestUrls.get(message.params.requestId) || "";
        const expectedFontBlock = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url)
          && ["net::ERR_BLOCKED_BY_CLIENT", "net::ERR_NETWORK_ACCESS_DENIED", "inspector"].includes(reason);
        if (!expectedFontBlock) failures.push(`${reason}: ${url}`);
      }
      if (message.method === "Network.responseReceived") {
        const status = message.params.response.status;
        const url = message.params.response.url;
        if (status >= 400 && !url.includes("fonts.gstatic.com") && !url.includes("fonts.googleapis.com")) {
          badResponses.push({ status, url });
        }
      }
    });

    await send(ws, "Runtime.enable");
    await send(ws, "Emulation.setFocusEmulationEnabled", { enabled: true });
    await send(ws, "Network.enable");
    // Local functional regression must not wait on a third-party font stylesheet.
    // Live font rendering is checked separately in the browser visual review.
    await send(ws, "Network.setBlockedURLs", { urls: ["https://fonts.googleapis.com/*", "https://fonts.gstatic.com/*"] });
    await send(ws, "Page.enable");
    await send(ws, "Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        window.__smokeFailedApiResponses = [];
        const originalFetch = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const response = await originalFetch(...args);
          if (response.status >= 400) {
            let body = "";
            try { body = (await response.clone().text()).slice(0, 500); } catch {}
            const request = args[0];
            const url = request instanceof Request ? request.url : String(request);
            window.__smokeFailedApiResponses.push({ url, status: response.status, body });
          }
          return response;
        };
      })()`
    });
    await send(ws, "Emulation.setDeviceMetricsOverride", {
      width: viewportWidth,
      height: viewportHeight,
      deviceScaleFactor: mobileViewport ? 2 : 1,
      mobile: mobileViewport
    });
    await send(ws, "Emulation.setUserAgentOverride", {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
    });

    if(memberSessionToken)await send(ws,"Network.setCookie",{name:"__Host-cashflow_session",value:memberSessionToken,url:targetUrl,secure:true,httpOnly:true,sameSite:"Lax",path:"/"});
    await send(ws, "Page.navigate", { url: targetUrl });
    try { await waitForPageReady(ws); } catch (error) {
      console.error(JSON.stringify({ consoleErrors, runtimeErrors, failedRequests: failures, badResponses,
      requests: [...requestUrls.values()], serverExited: serverProcess?.exitCode }, null, 2));
      throw error;
    }
    await wait(4500);
    // An asynchronous ETF refresh can still be displaying its temporary mobile notice.
    // Wait for the real base status; keep the exact branding assertion below.
    const landingStatusDeadline = Date.now() + 12000;
    while (Date.now() < landingStatusDeadline && await evalValue(ws, `Boolean(document.querySelector("#headerStatus")?.classList.contains("is-notification"))`)) {
      await wait(200);
    }

    const landing = await evalValue(ws, `(() => {
      const text = document.body.innerText || "";
      return {
        title: document.title,
        activeView: document.querySelector(".view.is-active")?.id,
        brand: document.querySelector(".brand h1")?.textContent,
        heroTitle: document.querySelector("#landingTitle")?.textContent,
        hasPain: Boolean(document.querySelector("#painPoints")),
        hasSolution: Boolean(document.querySelector("#solutionPanel")),
        hasFlow: Boolean(document.querySelector("#quickCheckPanel .flow-step.is-active")),
        hasServices: Boolean(document.querySelector("#servicePanel")),
        hasTestimonials: Boolean(document.querySelector("#testimonialPanel")),
        hasCta: Boolean(document.querySelector("#contactPanel")),
        hasMotionStage: Boolean(document.querySelector("#journalExampleBar .cashflow-track")),
        hasMotionCards: document.querySelectorAll(".journal-hero [data-animate]").length === 3,
        hasAdvancedInputEntry: text.includes("填寫我的資料"),
        hasIg: text.includes("@chendino080077"),
        headerStatus: document.querySelector("#headerStatus")?.textContent,
        painKicker: document.querySelector("#painPoints .section-kicker")?.textContent,
        painTitle: document.querySelector("#painPoints .section-heading h2")?.textContent,
        solutionTitle: document.querySelector("#solutionPanel h2")?.textContent,
        quickCheckTitle: document.querySelector("#quickCheckTitle")?.textContent,
        serviceTitle: document.querySelector("#servicePanel .section-heading h2")?.textContent,
        testimonialTitle: document.querySelector("#testimonialPanel h2")?.textContent,
        contactTitle: document.querySelector("#contactTitle")?.textContent,
        formQuestionTitles: [...document.querySelectorAll("#quickCheckPanel [data-flow-step] > h3")].map((item) => item.textContent.trim()),
        memberTitles: [
          "#dashboardTitle",
          "#inputTitle",
          "#freeTitle",
          "#upgradeTitle",
          "#paidTitle",
          "#simulationTitle",
          "#calendarTitle"
        ].map((selector) => document.querySelector(selector)?.textContent?.trim()),
        internalCopyLeaked: [
          "使用者回饋後先改這裡",
          "首頁不要再像工具箱",
          "新的網站流程",
          "正式 LINE / 表單網址提供後"
        ].some((copy) => text.includes(copy)),
        headerHeight: Math.round(document.querySelector(".brand-nav")?.getBoundingClientRect().height || 0),
        heroFontSize: parseFloat(getComputedStyle(document.querySelector("#landingTitle")).fontSize),
        heroImageLoaded: document.querySelector(".journal-hero-photo")?.complete && document.querySelector(".journal-hero-photo")?.naturalWidth > 0,
        contactReadable: [...document.querySelectorAll(".final-cta .contact-card")].every(e => getComputedStyle(e).color === "rgb(80, 52, 35)" && getComputedStyle(e).opacity === "1"),
        bodyOverflow: Math.max(0, document.body.scrollWidth - document.documentElement.clientWidth)
      };
    })()`);

    await send(ws, "Runtime.evaluate", {
      expression: `document.querySelector('.flow-step.is-active [data-flow-next]').click()`
    });
    await wait(250);
    const requiredValidation = await evalValue(ws, `(() => ({
      step: document.querySelector(".flow-step.is-active")?.dataset.flowStep,
      errorsVisible: !document.querySelector("#quickValidationErrors")?.hidden,
      errorCount: document.querySelectorAll("#quickValidationErrors li").length
    }))()`);

    const fillStep = async (selector, value) => {
      await send(ws, "Runtime.evaluate", {
        expression: `(() => {
          const input = document.querySelector(${JSON.stringify(selector)});
          input.value = ${JSON.stringify(value)};
          input.dispatchEvent(new Event("input", { bubbles: true }));
          document.querySelector('.flow-step.is-active [data-flow-next]')?.click();
        })()`
      });
      await wait(350);
    };

    await send(ws, "Runtime.evaluate", { expression: `document.querySelector('[data-goto="inputView"]').click()` });
    await wait(350);
    const advancedInput = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      hasMonthlyEditor: Boolean(document.querySelector("#monthlyCashflowEditor")),
      visibleMonthRows: document.querySelectorAll("#monthlyCashflowEditor .month-row").length,
      monthTabCount: document.querySelectorAll("#monthlyCashflowEditor [data-select-month]").length,
      activeMonthTabs: document.querySelectorAll("#monthlyCashflowEditor .month-tab.is-active").length,
      activeMonth: Number(document.querySelector("#monthlyCashflowEditor .month-tab.is-active")?.dataset.selectMonth || 0),
      hasHoldingEditor: Boolean(document.querySelector("#holdingEditor")),
      panelBackdrop: getComputedStyle(document.querySelector("#etfAllocationSection")).backdropFilter,
      title: document.querySelector("#inputTitle")?.textContent || ""
    }))()`);

    await send(ws, "Runtime.evaluate", {
      expression: `(() => {
        document.querySelector("#addHoldingBtn")?.click();
        let value = "";
        for (const character of "00919") {
          value += character;
          const ticker = document.querySelector("#holdingEditor .holding-row:last-child [data-field='ticker']");
          ticker.value = value;
          ticker.dispatchEvent(new Event("input", { bubbles: true }));
        }
      })()`
    });
    await wait(300);
    // The catalog is now demand-loaded; retain early input and wait for its actual UI result.
    for (let i = 0; i < 100; i += 1) {
      if (await evalValue(ws, `document.querySelector("#holdingEditor .holding-row:last-child")?.textContent.includes("系統已帶入")`)) break;
      await wait(100);
    }
    await send(ws, "Runtime.evaluate", {
      expression: `(() => {
        const amount = document.querySelector("#holdingEditor .holding-row:last-child [data-holding-amount]");
        amount.value = "10000";
        amount.dispatchEvent(new Event("input", { bubbles: true }));
      })()`
    });
    await wait(250);
    const simpleHoldingEditor = await evalValue(ws, `(() => {
      const row = document.querySelector("#holdingEditor .holding-row:last-child");
      const holding = state.holdings[state.holdings.length - 1];
      return {
        addButtonLabel: document.querySelector("#addHoldingBtn")?.textContent.trim() || "",
        primaryInputCount: row?.querySelectorAll(".holding-primary input").length || 0,
        ticker: row?.querySelector('[data-field="ticker"]')?.value || "",
        amount: Number(row?.querySelector("[data-holding-amount]")?.value || 0),
        identity: row?.querySelector(".holding-identity")?.innerText || "",
        advancedOpen: row?.querySelector(".holding-advanced")?.open || false,
        typeLocked: row?.querySelector('[data-field="type"]')?.disabled || false,
        yieldLocked: row?.querySelector('[data-field="dividendYield"]')?.readOnly || false,
        officialYield: holding?.dividendYield ?? null,
        officialYieldStatus: holding?.yieldStatus || null,
        yieldInput: row?.querySelector('[data-field="dividendYield"]')?.value ?? "",
        storedAmount: Number(holding?.amount || 0),
        lotAmount: Number(holding?.lots?.[0]?.amount || 0),
        bodyOverflow: Math.max(0, document.body.scrollWidth - document.documentElement.clientWidth)
      };
    })()`);
    await send(ws, "Runtime.evaluate", {
      expression: `document.querySelector("#holdingEditor .holding-row:last-child [data-remove]")?.click()`
    });
    await wait(200);

    await send(ws, "Runtime.evaluate", { expression: `showToast("通知不遮擋內容")` });
    await wait(100);
    const notificationBehavior = await evalValue(ws, `(() => ({
      desktopToastCount: document.querySelectorAll("body > .toast").length,
      headerNotification: document.querySelector("#headerStatus")?.classList.contains("is-notification") || false,
      headerText: document.querySelector("#headerStatus")?.textContent || "",
      bodyOverflow: Math.max(0, document.body.scrollWidth - document.documentElement.clientWidth)
    }))()`);
    await send(ws, "Runtime.evaluate", { expression: `clearToast()` });
    const notificationRestored = await evalValue(ws, `(() => ({
      desktopToastCount: document.querySelectorAll("body > .toast").length,
      headerNotification: document.querySelector("#headerStatus")?.classList.contains("is-notification") || false
    }))()`);

    const monthSwitching = await evalValue(ws, `({
      annualRemoved: !document.querySelector('#monthlyIncome') && !document.querySelector('#applyProfileToMonthsBtn'),
      monthEditorRemoved: !document.querySelector('#monthlyCashflowEditor'),
      ledgerEntryAvailable: Boolean(document.querySelector('#quickLedgerForm')),
      bodyOverflow: Math.max(0,document.body.scrollWidth-document.documentElement.clientWidth)
    })`);
    const annualBudgetSync = await evalValue(ws, `(() => {
      const originalMonths=JSON.stringify(state.monthlyCashflows),originalSummary=JSON.stringify(state.reportMeta.lineSummary);
      const savings=document.querySelector('#cashSavings');savings.value='100000';savings.dispatchEvent(new Event('input',{bubbles:true}));
      return {monthsUnchanged:JSON.stringify(state.monthlyCashflows)===originalMonths,ledgerUnchanged:JSON.stringify(state.reportMeta.lineSummary)===originalSummary};
    })()`);
    const detailedValidationCleared = await evalValue(ws, `(() => {
      state.profile.monthlyIncome = 42000;
      state.profile.fixedExpense = 33000;
      state.profile.cashSavings = 100000;
      state.inputCompletion.profile = {};
      state.consent.accepted = true;
      showValidationErrors("#profileValidationErrors", detailedValidationErrors());
      return document.querySelector("#profileValidationErrors")?.hidden === true;
    })()`);
    await send(ws, "Runtime.evaluate", {
      expression: `document.querySelector('[data-select-month="' + (new Date().getMonth() + 1) + '"]')?.click()`
    });
    await send(ws, "Runtime.evaluate", { expression: `window.goTo("landingView")` });
    await wait(250);

    await fillStep("#quizIncome", "42000");
    await fillStep("#quizExpense", "33000");
    await fillStep("#quizSavings", "80000");
    await send(ws, "Runtime.evaluate", { expression: `document.querySelector('[data-pressure="some"]').click(); document.querySelector('.flow-step.is-active [data-flow-next]').click();` });
    await wait(350);
    await send(ws, "Runtime.evaluate", { expression: `document.querySelector('[data-concern="allocation"]').click(); document.querySelector('.flow-step.is-active [data-flow-next]').click();` });
    await wait(350);
    const consentStep = await evalValue(ws, `(() => ({
      step: document.querySelector(".flow-step.is-active")?.dataset.flowStep,
      progress: document.querySelector("#flowProgressText")?.textContent,
      consentVisible: Boolean(document.querySelector("#dataConsent"))
    }))()`);

    await send(ws, "Runtime.evaluate", { expression: `(() => {
      const consent = document.querySelector("#dataConsent");
      consent.checked = false;
      consent.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector("#quickGenerateBtn").click();
    })()` });
    await wait(450);
    const consentErrorLayout = await evalValue(ws, `(() => {
      const error = document.querySelector("#quickValidationErrors");
      const step = document.querySelector(".consent-step");
      return {
        visible: !error.hidden,
        gap: error.getBoundingClientRect().top - step.getBoundingClientRect().bottom,
        bodyOverflow: Math.max(0, document.documentElement.scrollWidth - innerWidth)
      };
    })()`);
    await send(ws, "Runtime.evaluate", { expression: `(() => {
      const consent = document.querySelector("#dataConsent");
      consent.checked = true;
      consent.dispatchEvent(new Event("change", { bubbles: true }));
    })()` });
    const consentErrorCleared = await evalValue(ws, `document.querySelector("#quickValidationErrors").hidden`);

    await send(ws, "Runtime.evaluate", {
      expression: `(() => {
        const consent = document.querySelector("#dataConsent");
        consent.checked = true;
        consent.dispatchEvent(new Event("change", { bubbles: true }));
        document.querySelector("#quickGenerateBtn").click();
      })()`
    });
    await wait(1200);
    if(await evalValue(ws,`document.querySelector(".view.is-active")?.id`) !== "dashboardView")throw Error("Member onboarding must return to dashboard");
    await send(ws,"Runtime.evaluate",{expression:`goTo("freeReportView")`});

    await send(ws, "Runtime.evaluate", {
      expression: `(() => {
        const month = String(new Date().getMonth() + 1).padStart(2, "0");
        const summary = {
          linked: true,
          month: new Date().getFullYear() + "-" + month,
          income: 50000,
          investmentIncome: 800,
          expense: 65,
          investment: 10000,
          counts: { income: 1, expense: 1, investment: 1, investment_income: 1 },
          incomeCategories: [{ category: "本薪", amount: 50000, count: 1 }],
          expenseCategories: [{ category: "伙食", amount: 65, count: 1 }],
          etfPositions: [{ ticker: "0056", amount: 10000, count: 1 }],
          recentEntries: [
            {
              type: "investment_income",
              amount: 800,
              ticker: "0056",
              note: "配息",
              occurredAt: new Date().toISOString()
            },
            {
              type: "investment",
              amount: 10000,
              ticker: "0056",
              note: "0056",
              occurredAt: new Date().toISOString()
            }
          ],
          entries: []
        };
        summary.entries = summary.recentEntries.map((entry, index) => ({ ...entry, id: "00000000-0000-4000-8000-00000000000" + index }));
        state.financialDraft = null;
        state.reportMeta.lineSummary = summary;
        applyLineSummaryToState(summary);
        applyLineSummaryToState(summary);
        refreshReports();
      })()`
    });
    await wait(350);
    const freeReport = await evalValue(ws, `(() => {
      const text = document.querySelector("#freeReport")?.innerText || "";
      const workspaceNav = document.querySelector("#freeReport > .workspace-nav");
      return {
        activeView: document.querySelector(".view.is-active")?.id,
        hasWorkspaceNav: Boolean(workspaceNav),
        workspaceNavDisplay: workspaceNav ? getComputedStyle(workspaceNav).display : "missing",
        hasMissingEtfPrompt: Boolean(document.querySelector("#freeReport .report-missing-holdings")),
        hasPrescription: text.includes("本月最該做的 3 件事"),
        hasFirstAction: text.includes("先處理"),
        hasAllocation: text.includes("月投入配置"),
        hasAvoid: text.includes("先不要做"),
        hasNumbers: /5,000|10,000|NT|\\$/.test(text),
        hasLineSyncPanel: Boolean(document.querySelector("#freeReport .line-sync-panel")),
        hasLineBindingAction: Boolean(document.querySelector("#freeReport #createLineBindingBtn")),
        hasHeaderSalesButton: Boolean(document.querySelector("#freeReportView > .section-title [data-goto='upgradeView']")),
        cashflowMetricCount: document.querySelectorAll("#freeReport .report-cashflow-grid article").length,
        upgradeButtonCount: document.querySelectorAll("#freeReport .report-upgrade-cta [data-goto='upgradeView']").length,
        scoreOrder: [...document.querySelectorAll("#freeReport [data-report-block]")].findIndex((item) => item.dataset.reportBlock === "score"),
        cashflowOrder: [...document.querySelectorAll("#freeReport [data-report-block]")].findIndex((item) => item.dataset.reportBlock === "cashflow"),
        actionsOrder: [...document.querySelectorAll("#freeReport [data-report-block]")].findIndex((item) => item.dataset.reportBlock === "actions"),
        upgradeOrder: [...document.querySelectorAll("#freeReport [data-report-block]")].findIndex((item) => item.dataset.reportBlock === "upgrade"),
        detailPanelShadow: document.querySelector("#freeReport .report-detail-stack .panel") ? getComputedStyle(document.querySelector("#freeReport .report-detail-stack .panel")).boxShadow : "missing",
        bodyOverflow: Math.max(0, document.body.scrollWidth - document.documentElement.clientWidth)
      };
    })()`);

    const lineApplied = await evalValue(ws, `(() => {
      const month = new Date().getMonth() + 1;
      const row = document.querySelector('.month-row[data-month="' + month + '"]');
      const holdingRows = [...document.querySelectorAll("#holdingEditor .holding-row")];
      const holding = holdingRows.find((item) => item.querySelector('[data-field="ticker"]')?.value === "0056");
      return {
        income: dashboardSnapshot().actual.income,
        expense: dashboardSnapshot().actual.expense,
        investment: dashboardSnapshot().actual.investment,
        ticker: holding?.querySelector('[data-field="ticker"]')?.value || "",
        lineLots: holding?.querySelectorAll(".lot-row").length || 0,
        editable: !holding?.querySelector("[data-holding-amount]")?.readOnly,
        lineAmount: Number(holding?.querySelector('.lot-row [data-lot-field="amount"]')?.value || 0),
        recentEntries: document.querySelectorAll("#freeReport .ledger-entry-row").length,
        categoryBreakdowns: document.querySelectorAll("#freeReport .ledger-breakdowns details").length,
        privacyDelete: Boolean(document.querySelector("#freeReport #deleteLineDataBtn"))
      };
    })()`);

    await send(ws, "Runtime.evaluate", {
      expression: `(() => {
        document.body.dataset.memberAuth = "ready";
        window.goTo("dashboardView", "", "overview");
        renderDashboard();
      })()`
    });
    await wait(350);
    await send(ws, "Runtime.evaluate", {expression: `document.querySelector('#dashboardContent .journal-categories > summary').click()`});
    const dashboard = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      selectedMonth: document.querySelector('#summaryMonth')?.value,
      quickAdd: !!document.querySelector('#ledgerSentence'),
      amountPreview: journalParse('早餐 65',journalToday()).amount,
      transferGuard: Boolean(journalParse('轉帳給自己5000',journalToday()).error),
      period: document.querySelector("#dashboardContent .report-cashflow-grid article:last-child span")?.textContent || "",
      income: document.querySelector('#dashboardContent .report-cashflow-grid article:nth-child(1) strong')?.textContent || "",
      investmentIncome: document.querySelector('#dashboardContent .report-cashflow-summary')?.textContent || "",
      expense: document.querySelector('#dashboardContent .report-cashflow-grid article:nth-child(2) strong')?.textContent || "",
      investment: document.querySelector('#dashboardContent .report-cashflow-summary')?.textContent || "",
      remaining: document.querySelector('#dashboardContent .report-cashflow-grid article:nth-child(3) strong')?.textContent || "",
      budgetRemaining: document.querySelector('.dashboard-budget-comparison > div:nth-child(1) strong')?.textContent || "",
      actualRemaining: document.querySelector('.dashboard-budget-comparison > div:nth-child(2) strong')?.textContent || "",
      variance: document.querySelector('.dashboard-budget-comparison > div:nth-child(3) strong')?.textContent || "",
      recentEntries: document.querySelectorAll("#dashboardContent .journal-lines > li").length,
      recentAmounts: [...document.querySelectorAll("#dashboardContent .journal-lines > li > b")].map((item) => item.textContent || ""),
      reminderCount: document.querySelectorAll("#dashboardContent .report-cashflow-summary > p").length,
      categoryBreakdowns: document.querySelectorAll("#dashboardContent .journal-categories .ledger-breakdowns details").length,
      expenseCategorySummaryRows: document.querySelectorAll("#dashboardContent .journal-categories .expense-category-bar").length,
      expenseCategorySummaryText: document.querySelector("#dashboardContent .journal-categories .expense-category-overview")?.innerText || "",
      budgetComparison: document.querySelectorAll(".dashboard-budget-comparison > div").length,
      bottomNavCount: document.querySelectorAll(".member-nav-item").length,
      bottomNavDisplay: getComputedStyle(document.querySelector(".member-bottom-nav")).display,
      activeBottomTabs: document.querySelectorAll(".member-nav-item.is-active").length,
      activeBottomLabel: document.querySelector(".member-nav-item.is-active span:last-child")?.textContent || "",
      headerHeight: Math.round(document.querySelector(".brand-nav")?.getBoundingClientRect().height || 0),
      bodyOverflow: Math.max(0, document.body.scrollWidth - document.documentElement.clientWidth)
    }))()`);

    await send(ws, "Runtime.evaluate", {
      expression: `document.querySelector('[data-member-nav="ledger"]')?.click()`
    });
    await wait(350);
    const ledgerNavigation = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      activeBottomTabs: document.querySelectorAll(".member-nav-item.is-active").length,
      activeBottomLabel: document.querySelector(".member-nav-item.is-active span:last-child")?.textContent || ""
    }))()`);

    await send(ws, "Runtime.evaluate", {
      expression: `document.querySelector('[data-member-nav="invest"]')?.click()`
    });
    await wait(750);
    const workspaceJump = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      hasEtfSection: Boolean(document.querySelector("#etfAllocationSection")),
      hasHoldingEditor: Boolean(document.querySelector("#holdingEditor")),
      hasBackHome: Boolean(document.querySelector('#inputView [data-goto="landingView"]')),
      hasDashboardReturn: Boolean(document.querySelector('#inputView [data-goto="dashboardView"]')),
      activeWorkspaceTabs: document.querySelectorAll('#inputView .workspace-tab.is-active').length,
      activeWorkspaceLabel: document.querySelector('#inputView .workspace-tab.is-active')?.textContent?.trim() || "",
      bodyOverflow: Math.max(0, document.body.scrollWidth - document.documentElement.clientWidth)
    }))()`);

    await send(ws, "Runtime.evaluate", {
      expression: `(() => {
        const savedSummary = state.reportMeta.lineSummary;
        state.reportMeta.lineSummary = {
          ...savedSummary,
          income: 0,
          investmentIncome: 0,
          expense: 0,
          investment: 0,
          counts: { income: 0, expense: 0, investment: 0, investment_income: 0 },
          entries: [],
          recentEntries: []
        };
        renderDashboard();
        window.__emptyActualDashboard = {
          status: document.querySelector('#dashboardContent .report-cashflow-summary > p')?.textContent || "",
          metrics: [...document.querySelectorAll('#dashboardContent .report-cashflow-grid strong')].map((item) => item.textContent || ""),
          actualRemaining: document.querySelector('.dashboard-budget-comparison > div:nth-child(2) strong')?.textContent || "",
          variance: document.querySelector('.dashboard-budget-comparison > div:nth-child(3) strong')?.textContent || "",
          ledgerStatus: document.querySelector('#dashboardContent .journal-history > p:last-child')?.textContent || ""
        };
        state.reportMeta.lineSummary = {
          ...savedSummary,
          income: 0,
          investmentIncome: 0,
          expense: 1065,
          investment: 0,
          counts: { income: 0, expense: 2, investment: 0, investment_income: 0 },
          expenseCategories: [{ category: "伙食", amount: 1000, count: 1 }, { category: "交通", amount: 65, count: 1 }],
          entries: [],
          recentEntries: []
        };
        renderDashboard();
        window.__expenseOnlyDashboard = {
          remaining: document.querySelector('#dashboardContent .report-cashflow-grid article:last-child strong')?.textContent,
          income: document.querySelector('#dashboardContent .report-cashflow-grid article:nth-child(1) strong')?.textContent || "",
          incomeNote: document.querySelector('#dashboardContent .report-cashflow-summary > p')?.textContent || "",
          variance: document.querySelector('.dashboard-budget-comparison > div:nth-child(3) strong')?.textContent || "",
          varianceNote: document.querySelector('.dashboard-budget-comparison > div:nth-child(3) small')?.textContent || "",
          categoryRows: document.querySelectorAll('#dashboardContent .journal-categories .expense-category-bar').length
        };
        state.reportMeta.lineSummary = savedSummary;
        renderDashboard();
      })()`
    });
    const emptyActualDashboard = await evalValue(ws, "window.__emptyActualDashboard");
    const expenseOnlyDashboard = await evalValue(ws, "window.__expenseOnlyDashboard");
    await send(ws, "Runtime.evaluate", {
      expression: `(() => {
        authState = { ...authState, authenticated: true, user: { ...(authState.user || {}), onboardingCompleted: true } };
        document.querySelector('.site-links [data-focus-section="solutionPanel"]')?.click();
      })()`
    });
    await wait(450);
    const headerNavigation = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      solutionVisible: document.querySelector("#solutionPanel")?.offsetParent !== null,
      aboutConfigured: document.querySelector('.site-links [data-focus-section="aboutDino"]')?.dataset.goto === "landingView",
      homeButtonCount: document.querySelectorAll('[data-goto="landingView"]').length
    }))()`);

    await send(ws, "Runtime.evaluate", { expression: `window.goTo("freeReportView", "", "report")` });
    await send(ws, "Runtime.evaluate", {
      expression: `document.querySelector('#freeReport .report-upgrade-cta [data-goto="upgradeView"]')?.click()`
    });
    await wait(350);
    const upgradeNavigation = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      backButtonCount: document.querySelectorAll('#upgradeView [data-upgrade-back]').length,
      prices: [...document.querySelectorAll("#upgradeView .plan-card .price")].map((item) => item.textContent.trim()),
      hasFreeActionButton: Boolean(document.querySelector('#upgradeView [data-plan="free"]')),
      freeStatus: document.querySelector("#upgradeView .plan-card .plan-status")?.textContent.trim() || "",
      fullReportAction: document.querySelector('#manualPaymentOpen')?.textContent.trim() || '',
      lifetimeCopy: document.querySelector('#plans')?.textContent.includes('新增或修改收支、持股後，仍可查看更新的完整報告。'),
      consultingPrice: document.querySelector('#plans > details')?.textContent.includes('NT$1,500'),
      consultationSeparate: document.querySelector('#plans > details')?.textContent.includes('分開預約'),
      igBookingCount: [...document.querySelectorAll('#plans > details a')].filter(e=>e.textContent.includes('IG')).length,
      bodyOverflow: Math.max(0, document.body.scrollWidth - document.documentElement.clientWidth)
    }))()`);
    await send(ws, "Runtime.evaluate", {
      expression: `document.querySelector('#upgradeView .upgrade-return-actions [data-upgrade-back]')?.click()`
    });
    await wait(750);
    const upgradeReturn = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      activeWorkspaceTabs: document.querySelectorAll('#freeReport .workspace-tab.is-active').length,
      activeWorkspaceLabel: document.querySelector('#freeReport .workspace-tab.is-active')?.textContent?.trim() || ""
    }))()`);

    await send(ws, "Runtime.evaluate", { expression: `document.body.dataset.appReady = "reloading"` });
    await send(ws, "Page.reload", { ignoreCache: true });
    await waitForPageReady(ws);
    await wait(1000);
    const f5Persistence = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      reportId: state.reportMeta?.reportId || null,
      hasSessionAccess: Boolean(authState.authenticated && authState.user?.id),
      income: Number(state.profile.monthlyIncome || 0)
    }))()`);

    // Invalidate the old document's ready flag before the second F5, too.
    // Otherwise the readiness poll can finish before navigation even commits.
    await send(ws, "Runtime.evaluate", { expression: `window.goTo("dashboardView", "", "overview"); document.body.dataset.appReady = "reloading"` });
    await send(ws, "Page.reload", { ignoreCache: true });
    await waitForPageReady(ws);
    await wait(1000);
    const dashboardF5Persistence = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      activeBottomTabs: document.querySelectorAll(".member-nav-item.is-active").length,
      activeBottomLabel: document.querySelector(".member-nav-item.is-active span:last-child")?.textContent || "",
      hasMetrics: document.querySelectorAll("#dashboardView .report-cashflow-grid article").length === 3,
      bodyOverflow: Math.max(0, document.body.scrollWidth - document.documentElement.clientWidth)
    }))()`);

    await send(ws, "Runtime.evaluate", {
      expression: `window.goTo("databaseView")`
    });
    for (let i = 0; i < 12; i++) {
      const rows = await evalValue(ws, `document.querySelectorAll("#etfDatabaseTable tbody tr").length`);
      if (rows > 0) break;
      await wait(500);
    }
    const database = await evalValue(ws, `(() => ({
      activeView: document.querySelector(".view.is-active")?.id,
      etfRows: document.querySelectorAll("#etfDatabaseTable tbody tr").length,
      bodyOverflow: Math.max(0, document.body.scrollWidth - document.documentElement.clientWidth)
    }))()`);

    if (screenshotPath) {
      await send(ws, "Runtime.evaluate", {
        expression: `(() => {
          const viewId = ${JSON.stringify(screenshotView)};
          const sectionId = ${JSON.stringify(screenshotSection)};
          if (viewId === "dashboardView") document.body.dataset.memberAuth = "ready";
          window.goTo(viewId, sectionId);
          if (sectionId === "etfAllocationSection" && !document.querySelector("#holdingEditor .holding-row")) {
            document.querySelector("#sampleBtn")?.click();
            document.querySelector(".toast")?.remove();
          }
          if (sectionId) scrollToWorkspaceSection(sectionId);
        })()`
      });
      await wait(500);
      const shot = await send(ws, "Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      fs.writeFileSync(screenshotPath, Buffer.from(shot.data, "base64"));
    }

    const financialCheck = await send(ws, "Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `(async () => {
      const originalApi = apiRequest;
      const originalState = structuredClone(state);
      const originalAuth = structuredClone(authState);
      const originalConfirm = window.confirm;
      const saved = [];
      try {
        authState.authenticated = true;
        authState.user = { id: "synthetic-member", onboardingCompleted: true };
        state.financialDraft = null;
        state.reportMeta.lineSummary = { linked: true };
        apiRequest = async (url, options) => { saved.push(JSON.parse(options.body).settings); return { ok: true }; };
        goTo("inputView");
        const originalMonths=JSON.stringify(state.monthlyCashflows);
        const savings = document.querySelector("#cashSavings");
        savings.value = "72000"; savings.dispatchEvent(new Event("input", { bubbles: true }));
        state.holdings = [];
        renderHoldings();
        await Promise.resolve();
        clearTimeout(financialSaveTimer);
        const saveButton = document.querySelector("#saveFinancialDataBtn");
        let finishSave;
        apiRequest = async (url, options) => {
          saved.push(JSON.parse(options.body).settings);
          return new Promise((resolve) => { finishSave = resolve; });
        };
        saveButton.click();
        await Promise.resolve();
        const savingVisible = saveButton.disabled && saveButton.textContent.includes("儲存中") && document.querySelector("#financialSaveStatus").dataset.status === "saving";
        saveButton.click();
        const repeatedClickBlocked = saved.length === 1;
        finishSave({ ok: true });
        const synced = await manualFinancialSave;
        const savedVisible = !saveButton.disabled && document.querySelector("#financialSaveStatus").dataset.status === "saved";
        const latest = saved.at(-1);
        const oldReport = { id: "old", payload: { input: { profile: { monthlyIncome: 10000 }, holdings: [{ ticker: "0056", type: "ETF", amount: 5000 }], monthlyCashflows: {} } } };
        const cashflow = { linked: true, month: "2026-09", profile: { updatedAt: "now" }, holdings: [], financialSettings: latest };
        applyMemberBootstrap({ report: oldReport, cashflow });
        const restored = state.profile.cashSavings === 72000 && JSON.stringify(state.monthlyCashflows) === originalMonths && state.holdings.length === 0;
        state.profile.cashSavings = 73000;
        apiRequest = async () => { throw new Error("synthetic offline"); };
        const failed = !(await syncWebFinancialData({ silent: true }));
        const failureVisible = document.querySelector("#financialSaveStatus").dataset.status === "error" && !saveButton.disabled;
        // Simulate same-account reload from the actual browser storage, then stale bootstrap.
        state = normalizeState(JSON.parse(localStorage.getItem(storageKey)));
        applyMemberBootstrap({ report: oldReport, cashflow });
        const draftSurvives = state.profile.cashSavings === 73000 && hasUnsyncedFinancialDraft();
        apiRequest = async (url, options) => { saved.push(JSON.parse(options.body).settings); return { ok: true }; };
        const retry = await syncWebFinancialData({ silent: true });
        let releaseSave;
        financialSaveQueue = new Promise((resolve) => { releaseSave = resolve; });
        const deletionCalls = [];
        window.confirm = () => true;
        apiRequest = async (url) => { deletionCalls.push(url); return { ok: true }; };
        const deleting = deleteAllLineData();
        await Promise.resolve();
        const deleteWaitedForSave = deletionCalls.length === 0;
        releaseSave(true);
        await deleting;
        const deletionClearedDraft = state.financialDraft === null && deletionCalls.length === 1;
        authState.authenticated = false;
        state.reportMeta = {};
        await saveAllFinancialChanges();
        const localOnlyVisible = document.querySelector("#financialSaveStatus").dataset.status === "local" && document.querySelector("#financialSaveStatus").textContent.includes("此瀏覽器");
        const panelFits = document.querySelector(".financial-save-panel").getBoundingClientRect().right <= document.documentElement.clientWidth;
        return { synced, savingVisible, repeatedClickBlocked, savedVisible, failureVisible, localOnlyVisible, panelFits, restored, failed, draftSurvives, retry, deleteWaitedForSave, deletionClearedDraft, emptyEtfSaved: latest.holdings.length === 0, historicalMonthsPreserved: JSON.stringify(latest.monthlyCashflows) === originalMonths };
      } finally {
        clearTimeout(financialSaveTimer);
        apiRequest = originalApi; window.confirm = originalConfirm; state = originalState; Object.assign(authState, originalAuth);
        persist();
      }
    })()` });
    if (financialCheck.exceptionDetails) throw new Error(financialCheck.exceptionDetails.exception?.description || "financial UI check failed");
    const financialPersistence = financialCheck.result.value;
    const etfCustomerCheck = await send(ws, "Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `(async () => {
      for (let count = 0; etfQueueRunning && count < 100; count++) await new Promise(resolve => setTimeout(resolve, 20));
      if (etfQueueRunning) throw new Error('Market queue did not finish');
      const originalDb = etfDatabase, originalState = state, originalTickers = priceChartTickers;
      const originalRequests = [...etfRequestStates], originalMonths = priceChartMonths;
      try {
        const date = etfData.today(), from = etfData.monthsBefore(date, 12);
        etfDatabase = structuredClone(originalDb);
        // This fixture replaces the underlying prices and payments, so its previous
        // catalog summaries cannot describe the synthetic portfolio.
        delete etfDatabase.yieldSummaries;
        delete etfDatabase.datasetCounts;
        etfDatabase.marketCoverage = {...etfDatabase.marketCoverage, asOf:date};
        etfDatabase.distributionHistory = {};
        etfDatabase.holdingsCoverage = {};
        etfDatabase.distributions = [];
        etfDatabase.holdings.items = [];
        etfDatabase.priceSeries.items = [];
        for (const ticker of ['0050', '0056', '006208']) {
          etfRequestStates.set(ticker, {status:'loaded', months:6});
          etfDatabase.priceSeries.items.push({ticker, date:etfData.monthsBefore(date, 1), close:40}, {ticker,date,close:50});
          etfDatabase.holdings.items.push(...Array.from({length:100},(_,index)=>({ticker,holdingTicker:String(1000+index),holdingName:'公司'+index,weight:0.99,shares:100,asOfDate:date,sourceUrl:'https://www.yuantaetfs.com/'})));
          etfDatabase.holdingsCoverage[ticker] = {complete:true,rows:100,asOfDate:date};
          etfDatabase.distributionHistory[ticker] = {complete:true,from,to:date};
          etfDatabase.distributions.push({ticker,payDate:date,exDividendDate:date,amountPerUnit:2.5});
        }
        state = normalizeState({...structuredClone(originalState), holdings:[]});
        renderHoldings();
        for (const name of ['元大台灣50', '0056']) {
          document.querySelector('#addHoldingBtn').click();
          const input = document.querySelector('#holdingEditor .holding-row:last-child [data-field="ticker"]');
          input.value=name; input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true}));
          const amount=document.querySelector('#holdingEditor .holding-row:last-child [data-holding-amount]');
          amount.value='10000'; amount.dispatchEvent(new Event('input',{bubbles:true}));
        }
        document.querySelector('#etfAllocationSection [data-goto="databaseView"]').click();
        document.querySelector('#useHeldPriceEtfs').click();
        const fullHeldRows = [...document.querySelectorAll('#holdingsTable [data-held-etf]')].map(e=>({ticker:e.dataset.heldEtf,open:e.open,rows:e.querySelectorAll('tbody tr').length}));
        const heldPriceRows = [...document.querySelectorAll('#priceSeriesTable [data-held-etf]')].map(e=>e.dataset.heldEtf);
        const autoYield = [...document.querySelectorAll('#holdingEditor [data-field="dividendYield"]')].every(e=>e.readOnly && Number(e.value)===5);
        const nameResolved = state.holdings[0].ticker==='0050';
        const search=document.querySelector('#priceChartSearch'); search.value='006208'; document.querySelector('#addPriceChartEtf').click();
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const independentComparison = priceChartTickers.includes('006208') && !document.querySelector('#holdingsTable [data-held-etf="006208"]');
        const sameDateBase = document.querySelector('#priceChartStatus').textContent.includes(etfData.monthsBefore(date,1));
        const widthFits = document.documentElement.scrollWidth <= document.documentElement.clientWidth;
        document.querySelector('#priceChartSelection button').focus();
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const focusDiagnostic = {active:document.activeElement.outerHTML.slice(0,200),view:document.querySelector('.view.is-active')?.id,outline:getComputedStyle(document.activeElement).outlineStyle,rules:[...document.styleSheets[0].cssRules].filter(rule=>rule.selectorText?.includes('priceChartSelection')).map(rule=>rule.cssText)};
        const keyboardFocus = document.activeElement.matches('#priceChartSelection button') && getComputedStyle(document.activeElement).outlineStyle!=='none';
        etfDatabase.distributionHistory['0050'].complete=false; enrichHoldingsFromDatabase(); renderHoldings();
        const missingYield = state.holdings[0].dividendYield===null && document.querySelector('#holdingEditor .holding-row [data-field="dividendYield"]').value==='' && yieldCoverageNote().includes('只計已知部分');
        state.holdings=[]; renderHoldings(); document.querySelector('#useHeldPriceEtfs').click();
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const emptyClears = priceChartTickers.length===0 && document.querySelector('#priceChartSummary').children.length===0 && !document.querySelector('#holdingsTable [data-held-etf]');
        return {nameResolved,autoYield,fullHeldRows,heldPriceRows,independentComparison,sameDateBase,widthFits,keyboardFocus,focusDiagnostic,missingYield,emptyClears};
      } finally {
        etfDatabase=originalDb; state=originalState; priceChartTickers=originalTickers; priceChartMonths=originalMonths;
        etfRequestStates.clear(); originalRequests.forEach(([key,value])=>etfRequestStates.set(key,value));
        enrichHoldingsFromDatabase(); renderHoldings(); refreshReports(); persist();
      }
    })()` });
    if (etfCustomerCheck.exceptionDetails) throw new Error(etfCustomerCheck.exceptionDetails.exception?.description || 'ETF customer UI check failed');
    const etfCustomer = etfCustomerCheck.result.value;
    const failedApiResponses = await evalValue(ws, "window.__smokeFailedApiResponses || []");
    const result = {
      url: targetUrl,
      viewport: `${viewportWidth}x${viewportHeight} ${mobileViewport ? "mobile" : "desktop"}`,
      consoleErrors,
      runtimeErrors,
      failedRequests: failures,
      badResponses,
      failedApiResponses,
      financialPersistence,
      etfCustomer,
      landing,
      requiredValidation,
      advancedInput,
      simpleHoldingEditor,
      notificationBehavior,
      notificationRestored,
      monthSwitching,
      annualBudgetSync,
      detailedValidationCleared,
      consentStep,
      consentErrorLayout,
      consentErrorCleared,
      freeReport,
      lineApplied,
      dashboard,
      emptyActualDashboard,
      expenseOnlyDashboard,
      ledgerNavigation,
      workspaceJump,
      headerNavigation,
      upgradeNavigation,
      upgradeReturn,
      f5Persistence,
      dashboardF5Persistence,
      database,
      checks: Object.fromEntries([
        ["['nameResolved','autoYield','independentComparison','sameDateBase','widthFits','keyboardFocus','missingYield','emptyClears'].every(key=>etfCustomer[key])", Boolean(['nameResolved','autoYield','independentComparison','sameDateBase','widthFits','keyboardFocus','missingYield','emptyClears'].every(key=>etfCustomer[key]))] ,
        ["JSON.stringify(etfCustomer.fullHeldRows)===JSON.stringify([{ticker:'0050',open:true,rows:100},{ticker:'0056',open:true,rows:100}])", Boolean(JSON.stringify(etfCustomer.fullHeldRows)===JSON.stringify([{ticker:'0050',open:true,rows:100},{ticker:'0056',open:true,rows:100}]))] ,
        ["JSON.stringify(etfCustomer.heldPriceRows)===JSON.stringify(['0050','0056'])", Boolean(JSON.stringify(etfCustomer.heldPriceRows)===JSON.stringify(['0050','0056']))] ,
        ["Object.values(financialPersistence).every(Boolean) && consoleErrors.length === 0", Boolean(Object.values(financialPersistence).every(Boolean) && consoleErrors.length === 0)] ,
        ["runtimeErrors.length === 0", Boolean(runtimeErrors.length === 0)] ,
        ["failures.length === 0", Boolean(failures.length === 0)] ,
        ["badResponses.length === 0", Boolean(badResponses.length === 0)] ,
        ["landing.activeView === \"landingView\"", Boolean(landing.activeView === "landingView")] ,
        ["landing.brand === \"Chen Dino\"", Boolean(landing.brand === "Chen Dino")] ,
        ["landing.heroTitle.includes(\"理財，是為了好好生活\")", Boolean(landing.heroTitle.includes("理財，是為了好好生活"))] ,
        ["landing.hasPain", Boolean(landing.hasPain)] ,
        ["landing.hasSolution", Boolean(landing.hasSolution)] ,
        ["landing.hasFlow", Boolean(landing.hasFlow)] ,
        ["landing.hasServices", Boolean(landing.hasServices)] ,
        ["landing.hasTestimonials", Boolean(landing.hasTestimonials)] ,
        ["landing.hasCta", Boolean(landing.hasCta)] ,
        ["landing.hasMotionStage", Boolean(landing.hasMotionStage)] ,
        ["landing.hasMotionCards", Boolean(landing.hasMotionCards)] ,
        ["landing.hasAdvancedInputEntry", Boolean(landing.hasAdvancedInputEntry)] ,
        ["landing.hasIg", Boolean(landing.hasIg)] ,
        ["landing.headerStatus === \"首次現金流健檢\"", Boolean(landing.headerStatus === "首次現金流健檢")] ,
        ["landing.painKicker === \"常見現金流困境\"", Boolean(landing.painKicker === "常見現金流困境")] ,
        ["landing.painTitle === \"錢的事，一次整理一點就好。\"", Boolean(landing.painTitle === "錢的事，一次整理一點就好。")] ,
        ["landing.solutionTitle === \"從五個小問題，開始認識自己的現金流。\"", Boolean(landing.solutionTitle === "從五個小問題，開始認識自己的現金流。")] ,
        ["landing.quickCheckTitle === \"現金流基礎評估\"", Boolean(landing.quickCheckTitle === "現金流基礎評估")] ,
        ["landing.serviceTitle === \"從基礎健檢到完整規劃，依需求取得合適分析\"", Boolean(landing.serviceTitle === "從基礎健檢到完整規劃，依需求取得合適分析")] ,
        ["landing.testimonialTitle === \"清楚的分析流程，協助使用者掌握下一步\"", Boolean(landing.testimonialTitle === "清楚的分析流程，協助使用者掌握下一步")] ,
        ["landing.contactTitle === \"進一步釐清您的現金流與資產配置\"", Boolean(landing.contactTitle === "進一步釐清您的現金流與資產配置")] ,
        ["landing.formQuestionTitles.join(\"|\") === [\n          \"請填寫每月平均收入\",\n          \"請估算每月必要支出\",\n          \"請填寫目前可運用存款\",\n          \"請評估貸款與保險支出壓力\",\n          \"請選擇目前優先改善的財務目標\",\n          \"確認資料保存並產生健檢報告\"\n        ].join(\"|\")", Boolean(landing.formQuestionTitles.join("|") === [
          "請填寫每月平均收入",
          "請估算每月必要支出",
          "請填寫目前可運用存款",
          "請評估貸款與保險支出壓力",
          "請選擇目前優先改善的財務目標",
          "確認資料保存並產生健檢報告"
        ].join("|"))] ,
        ["landing.memberTitles.join(\"|\") === [\n          \"本月總覽\",\n          \"我的資料與投資\",\n          \"我的報告\",\n          \"專業分析方案\",\n          \"完整財務分析報告\",\n          \"資產成長模擬\",\n          \"現金流與配息月曆\"\n        ].join(\"|\")", Boolean(landing.memberTitles.join("|") === [
          "本月總覽",
          "我的資料與投資",
          "我的報告",
          "專業分析方案",
          "完整財務分析報告",
          "資產成長模擬",
          "現金流與配息月曆"
        ].join("|"))] ,
        ["!landing.internalCopyLeaked", Boolean(!landing.internalCopyLeaked)] ,
        ["landing.headerHeight <= 130", Boolean(landing.headerHeight <= 130)] ,
        ["landing.heroFontSize >= 29", Boolean(landing.heroFontSize >= 29)] ,
        ["landing.heroImageLoaded", Boolean(landing.heroImageLoaded)] ,
        ["landing.contactReadable", Boolean(landing.contactReadable)] ,
        ["landing.bodyOverflow === 0", Boolean(landing.bodyOverflow === 0)] ,
        ["requiredValidation.step === \"1\"", Boolean(requiredValidation.step === "1")] ,
        ["requiredValidation.errorsVisible", Boolean(requiredValidation.errorsVisible)] ,
        ["requiredValidation.errorCount >= 1", Boolean(requiredValidation.errorCount >= 1)] ,
        ["advancedInput.activeView === \"inputView\"", Boolean(advancedInput.activeView === "inputView")] ,
        ["!advancedInput.hasMonthlyEditor", Boolean(!advancedInput.hasMonthlyEditor)] ,
        ["advancedInput.visibleMonthRows === 0", Boolean(advancedInput.visibleMonthRows === 0)] ,
        ["advancedInput.monthTabCount === 0", Boolean(advancedInput.monthTabCount === 0)] ,
        ["advancedInput.activeMonthTabs === 0", Boolean(advancedInput.activeMonthTabs === 0)] ,
        ["advancedInput.activeMonth === 0", Boolean(advancedInput.activeMonth === 0)] ,
        ["advancedInput.hasHoldingEditor", Boolean(advancedInput.hasHoldingEditor)] ,
        ["advancedInput.panelBackdrop === \"none\"", Boolean(advancedInput.panelBackdrop === "none")] ,
        ["advancedInput.title === \"我的資料與投資\"", Boolean(advancedInput.title === "我的資料與投資")] ,
        ["simpleHoldingEditor.addButtonLabel.includes(\"新增部位\")", Boolean(simpleHoldingEditor.addButtonLabel.includes("新增部位"))] ,
        ["simpleHoldingEditor.primaryInputCount === 2", Boolean(simpleHoldingEditor.primaryInputCount === 2)] ,
        ["simpleHoldingEditor.ticker === \"00919\"", Boolean(simpleHoldingEditor.ticker === "00919")] ,
        ["simpleHoldingEditor.amount === 10000", Boolean(simpleHoldingEditor.amount === 10000)] ,
        ["simpleHoldingEditor.identity.includes(\"系統已帶入\")", Boolean(simpleHoldingEditor.identity.includes("系統已帶入"))] ,
        ["!simpleHoldingEditor.identity.includes(\"等待輸入代號\")", Boolean(!simpleHoldingEditor.identity.includes("等待輸入代號"))] ,
        ["!simpleHoldingEditor.advancedOpen", Boolean(!simpleHoldingEditor.advancedOpen)] ,
        ["simpleHoldingEditor.typeLocked", Boolean(simpleHoldingEditor.typeLocked)] ,
        ["simpleHoldingEditor.yieldLocked", Boolean(simpleHoldingEditor.yieldLocked)] ,
        ["(simpleHoldingEditor.officialYield === null\n          ? simpleHoldingEditor.identity.includes(\"配息資料待補\") && simpleHoldingEditor.yieldInput === \"\"\n          : Number(simpleHoldingEditor.yieldInput) === simpleHoldingEditor.officialYield\n            && simpleHoldingEditor.identity.includes(simpleHoldingEditor.officialYieldStatus === \"non_distributing\" ? \"官方確認不配息\" : \"近12個月配息殖利率\"))", Boolean((simpleHoldingEditor.officialYield === null
          ? simpleHoldingEditor.identity.includes("配息資料待補") && simpleHoldingEditor.yieldInput === ""
          : Number(simpleHoldingEditor.yieldInput) === simpleHoldingEditor.officialYield
            && simpleHoldingEditor.identity.includes(simpleHoldingEditor.officialYieldStatus === "non_distributing" ? "官方確認不配息" : "近12個月配息殖利率")))] ,
        ["simpleHoldingEditor.storedAmount === 10000", Boolean(simpleHoldingEditor.storedAmount === 10000)] ,
        ["simpleHoldingEditor.lotAmount === 10000", Boolean(simpleHoldingEditor.lotAmount === 10000)] ,
        ["simpleHoldingEditor.bodyOverflow === 0", Boolean(simpleHoldingEditor.bodyOverflow === 0)] ,
        ["(!mobileViewport || notificationBehavior.headerText.includes(\"通知不遮擋內容\"))", Boolean((!mobileViewport || notificationBehavior.headerText.includes("通知不遮擋內容")))] ,
        ["notificationBehavior.desktopToastCount === (mobileViewport ? 0 : 1)", Boolean(notificationBehavior.desktopToastCount === (mobileViewport ? 0 : 1))] ,
        ["notificationBehavior.headerNotification === mobileViewport", Boolean(notificationBehavior.headerNotification === mobileViewport)] ,
        ["notificationBehavior.bodyOverflow === 0", Boolean(notificationBehavior.bodyOverflow === 0)] ,
        ["notificationRestored.desktopToastCount === 0", Boolean(notificationRestored.desktopToastCount === 0)] ,
        ["!notificationRestored.headerNotification", Boolean(!notificationRestored.headerNotification)] ,
        ["monthSwitching.annualRemoved && monthSwitching.monthEditorRemoved && monthSwitching.ledgerEntryAvailable && monthSwitching.bodyOverflow === 0", Boolean(monthSwitching.annualRemoved && monthSwitching.monthEditorRemoved && monthSwitching.ledgerEntryAvailable && monthSwitching.bodyOverflow === 0)] ,
        ["annualBudgetSync.monthsUnchanged && annualBudgetSync.ledgerUnchanged", Boolean(annualBudgetSync.monthsUnchanged && annualBudgetSync.ledgerUnchanged)] ,
        ["detailedValidationCleared", Boolean(detailedValidationCleared)] ,
        ["consentStep.step === \"6\"", Boolean(consentStep.step === "6")] ,
        ["consentStep.consentVisible", Boolean(consentStep.consentVisible)] ,
        ["consentErrorLayout.visible", Boolean(consentErrorLayout.visible)] ,
        ["consentErrorLayout.gap >= 20", Boolean(consentErrorLayout.gap >= 20)] ,
        ["consentErrorLayout.bodyOverflow === 0", Boolean(consentErrorLayout.bodyOverflow === 0)] ,
        ["consentErrorCleared", Boolean(consentErrorCleared)] ,
        ["freeReport.activeView === \"freeReportView\"", Boolean(freeReport.activeView === "freeReportView")] ,
        ["freeReport.hasWorkspaceNav", Boolean(freeReport.hasWorkspaceNav)] ,
        ["(mobileViewport ? freeReport.workspaceNavDisplay === \"none\" : freeReport.workspaceNavDisplay !== \"none\")", Boolean((mobileViewport ? freeReport.workspaceNavDisplay === "none" : freeReport.workspaceNavDisplay !== "none"))] ,
        ["!freeReport.hasMissingEtfPrompt", Boolean(!freeReport.hasMissingEtfPrompt)] ,
        ["freeReport.hasPrescription", Boolean(freeReport.hasPrescription)] ,
        ["freeReport.hasFirstAction", Boolean(freeReport.hasFirstAction)] ,
        ["freeReport.hasAllocation", Boolean(freeReport.hasAllocation)] ,
        ["freeReport.hasAvoid", Boolean(freeReport.hasAvoid)] ,
        ["freeReport.hasNumbers", Boolean(freeReport.hasNumbers)] ,
        ["freeReport.hasLineSyncPanel", Boolean(freeReport.hasLineSyncPanel)] ,
        ["!freeReport.hasLineBindingAction", Boolean(!freeReport.hasLineBindingAction)] ,
        ["!freeReport.hasHeaderSalesButton", Boolean(!freeReport.hasHeaderSalesButton)] ,
        ["freeReport.cashflowMetricCount === 3", Boolean(freeReport.cashflowMetricCount === 3)] ,
        ["freeReport.upgradeButtonCount === 1", Boolean(freeReport.upgradeButtonCount === 1)] ,
        ["freeReport.scoreOrder >= 0", Boolean(freeReport.scoreOrder >= 0)] ,
        ["freeReport.cashflowOrder === 0 && freeReport.scoreOrder > freeReport.cashflowOrder", Boolean(freeReport.cashflowOrder === 0 && freeReport.scoreOrder > freeReport.cashflowOrder)] ,
        ["freeReport.actionsOrder > freeReport.scoreOrder", Boolean(freeReport.actionsOrder > freeReport.scoreOrder)] ,
        ["freeReport.upgradeOrder > freeReport.actionsOrder", Boolean(freeReport.upgradeOrder > freeReport.actionsOrder)] ,
        ["freeReport.detailPanelShadow === \"none\"", Boolean(freeReport.detailPanelShadow === "none")] ,
        ["freeReport.bodyOverflow === 0", Boolean(freeReport.bodyOverflow === 0)] ,
        ["lineApplied.income === 50000", Boolean(lineApplied.income === 50000)] ,
        ["lineApplied.expense === 65", Boolean(lineApplied.expense === 65)] ,
        ["lineApplied.investment === 10000", Boolean(lineApplied.investment === 10000)] ,
        ["lineApplied.ticker === \"0056\"", Boolean(lineApplied.ticker === "0056")] ,
        ["lineApplied.editable", Boolean(lineApplied.editable)] ,
        ["lineApplied.lineLots === 1", Boolean(lineApplied.lineLots === 1)] ,
        ["lineApplied.lineAmount === 10000", Boolean(lineApplied.lineAmount === 10000)] ,
        ["lineApplied.recentEntries === 2", Boolean(lineApplied.recentEntries === 2)] ,
        ["lineApplied.categoryBreakdowns === 2", Boolean(lineApplied.categoryBreakdowns === 2)] ,
        ["lineApplied.privacyDelete", Boolean(lineApplied.privacyDelete)] ,
        ["dashboard.activeView === \"dashboardView\"", Boolean(dashboard.activeView === "dashboardView")] ,
        ["dashboard.period.includes(\"年\")", Boolean(dashboard.period.includes("年"))] ,
        ["/50,000/.test(dashboard.income)", Boolean(/50,000/.test(dashboard.income))] ,
        ["/800/.test(dashboard.investmentIncome)", Boolean(/800/.test(dashboard.investmentIncome))] ,
        ["/65/.test(dashboard.expense)", Boolean(/65/.test(dashboard.expense))] ,
        ["/10,000/.test(dashboard.investment)", Boolean(/10,000/.test(dashboard.investment))] ,
        ["/40,735/.test(dashboard.remaining)", Boolean(/40,735/.test(dashboard.remaining))] ,
        ["dashboard.recentEntries === 2", Boolean(dashboard.recentEntries === 2)] ,
        ["dashboard.recentAmounts.some((value) => /\\+.*800/.test(value))", Boolean(dashboard.recentAmounts.some((value) => /\+.*800/.test(value)))] ,
        ["dashboard.recentAmounts.some((value) => /−.*10,000/.test(value))", Boolean(dashboard.recentAmounts.some((value) => /−.*10,000/.test(value)))] ,
        ["dashboard.reminderCount >= 1", Boolean(dashboard.reminderCount >= 1)] ,
        ["dashboard.categoryBreakdowns === 2", Boolean(dashboard.categoryBreakdowns === 2)] ,
        ["dashboard.expenseCategorySummaryRows === 1", Boolean(dashboard.expenseCategorySummaryRows === 1)] ,
        ["dashboard.expenseCategorySummaryText.includes(\"伙食\")", Boolean(dashboard.expenseCategorySummaryText.includes("伙食"))] ,
        ["dashboard.expenseCategorySummaryText.includes(\"100%\")", Boolean(dashboard.expenseCategorySummaryText.includes("100%"))] ,
        ["dashboard.budgetComparison === 0", Boolean(dashboard.budgetComparison === 0)] ,
        ["dashboard.bottomNavCount === 4", Boolean(dashboard.bottomNavCount === 4)] ,
        ["dashboard.bottomNavDisplay === (mobileViewport ? \"grid\" : \"none\")", Boolean(dashboard.bottomNavDisplay === (mobileViewport ? "grid" : "none"))] ,
        ["dashboard.activeBottomTabs === 1", Boolean(dashboard.activeBottomTabs === 1)] ,
        ["dashboard.activeBottomLabel === \"本月總覽\"", Boolean(dashboard.activeBottomLabel === "本月總覽")] ,
        ["dashboard.headerHeight <= 66", Boolean(dashboard.headerHeight <= 66)] ,
        ["dashboard.bodyOverflow === 0", Boolean(dashboard.bodyOverflow === 0)] ,
        ["emptyActualDashboard.status.includes('記下第一筆')", Boolean(emptyActualDashboard.status.includes('記下第一筆'))] ,
        ["emptyActualDashboard.metrics.length === 3", Boolean(emptyActualDashboard.metrics.length === 3)] ,
        ["emptyActualDashboard.metrics.every(value=>value==='—')", Boolean(emptyActualDashboard.metrics.every(value=>value==='—'))] ,
        ["emptyActualDashboard.actualRemaining === '' && emptyActualDashboard.variance === ''", Boolean(emptyActualDashboard.actualRemaining === '' && emptyActualDashboard.variance === '')] ,
        ["emptyActualDashboard.ledgerStatus.includes('還沒有紀錄')", Boolean(emptyActualDashboard.ledgerStatus.includes('還沒有紀錄'))] ,
        ["expenseOnlyDashboard.income === '—'", Boolean(expenseOnlyDashboard.income === '—')] ,
        ["expenseOnlyDashboard.incomeNote.includes('還沒記收入')", Boolean(expenseOnlyDashboard.incomeNote.includes('還沒記收入'))] ,
        ["expenseOnlyDashboard.variance === '' && expenseOnlyDashboard.varianceNote === ''", Boolean(expenseOnlyDashboard.variance === '' && expenseOnlyDashboard.varianceNote === '')] ,
        ["expenseOnlyDashboard.remaining === '—'", expenseOnlyDashboard.remaining === '—'],
        ["dashboard.monthPicker", /^\d{4}-\d{2}$/.test(dashboard.selectedMonth)],
        ["dashboard.quickAdd", dashboard.quickAdd === true],
        ["dashboard.amountPreview", dashboard.amountPreview === 65],
        ["dashboard.transferGuard", dashboard.transferGuard === true],
        ["expenseOnlyDashboard.categoryRows === 2", Boolean(expenseOnlyDashboard.categoryRows === 2)] ,
        ["ledgerNavigation.activeView === \"dashboardView\"", Boolean(ledgerNavigation.activeView === "dashboardView")] ,
        ["ledgerNavigation.activeBottomTabs === 1", Boolean(ledgerNavigation.activeBottomTabs === 1)] ,
        ["ledgerNavigation.activeBottomLabel === \"記收支\"", Boolean(ledgerNavigation.activeBottomLabel === "記收支")] ,
        ["workspaceJump.activeView === \"inputView\"", Boolean(workspaceJump.activeView === "inputView")] ,
        ["workspaceJump.hasEtfSection", Boolean(workspaceJump.hasEtfSection)] ,
        ["workspaceJump.hasHoldingEditor", Boolean(workspaceJump.hasHoldingEditor)] ,
        ["workspaceJump.hasBackHome", Boolean(workspaceJump.hasBackHome)] ,
        ["workspaceJump.hasDashboardReturn", Boolean(workspaceJump.hasDashboardReturn)] ,
        ["workspaceJump.activeWorkspaceTabs === 1", Boolean(workspaceJump.activeWorkspaceTabs === 1)] ,
        ["workspaceJump.activeWorkspaceLabel === \"我的投資\"", Boolean(workspaceJump.activeWorkspaceLabel === "我的投資")] ,
        ["workspaceJump.bodyOverflow === 0", Boolean(workspaceJump.bodyOverflow === 0)] ,
        ["headerNavigation.activeView === \"dashboardView\"", Boolean(headerNavigation.activeView === "dashboardView")] ,
        ["!headerNavigation.solutionVisible", Boolean(!headerNavigation.solutionVisible)] ,
        ["headerNavigation.aboutConfigured", Boolean(headerNavigation.aboutConfigured)] ,
        ["headerNavigation.homeButtonCount >= 3", Boolean(headerNavigation.homeButtonCount >= 3)] ,
        ["upgradeNavigation.activeView === \"upgradeView\"", Boolean(upgradeNavigation.activeView === "upgradeView")] ,
        ["upgradeNavigation.backButtonCount === 2", Boolean(upgradeNavigation.backButtonCount === 2)] ,
        ["JSON.stringify(upgradeNavigation.prices) === JSON.stringify(['NT$0','NT$1,500'])", Boolean(JSON.stringify(upgradeNavigation.prices) === JSON.stringify(['NT$0','NT$1,500']))] ,
        ["!upgradeNavigation.hasFreeActionButton", Boolean(!upgradeNavigation.hasFreeActionButton)] ,
        ["upgradeNavigation.fullReportAction === '查看付款方式與核款進度'", Boolean(upgradeNavigation.fullReportAction === '查看付款方式與核款進度')] ,
        ["upgradeNavigation.lifetimeCopy && upgradeNavigation.consultingPrice && upgradeNavigation.consultationSeparate", Boolean(upgradeNavigation.lifetimeCopy && upgradeNavigation.consultingPrice && upgradeNavigation.consultationSeparate)] ,
        ["upgradeNavigation.igBookingCount === 1", Boolean(upgradeNavigation.igBookingCount === 1)] ,
        ["upgradeNavigation.bodyOverflow === 0", Boolean(upgradeNavigation.bodyOverflow === 0)] ,
        ["upgradeReturn.activeView === \"freeReportView\"", Boolean(upgradeReturn.activeView === "freeReportView")] ,
        ["upgradeReturn.activeWorkspaceTabs === 1", Boolean(upgradeReturn.activeWorkspaceTabs === 1)] ,
        ["upgradeReturn.activeWorkspaceLabel === \"健檢結果\"", Boolean(upgradeReturn.activeWorkspaceLabel === "健檢結果")] ,
        ["f5Persistence.activeView === \"freeReportView\"", Boolean(f5Persistence.activeView === "freeReportView")] ,
        ["Boolean(f5Persistence.reportId)", Boolean(Boolean(f5Persistence.reportId))] ,
        ["f5Persistence.hasSessionAccess", Boolean(f5Persistence.hasSessionAccess)] ,
        ["f5Persistence.income === 42000", Boolean(f5Persistence.income === 42000)] ,
        ["dashboardF5Persistence.activeView === \"dashboardView\"", Boolean(dashboardF5Persistence.activeView === "dashboardView")] ,
        ["dashboardF5Persistence.activeBottomTabs === 1", Boolean(dashboardF5Persistence.activeBottomTabs === 1)] ,
        ["dashboardF5Persistence.activeBottomLabel === \"本月總覽\"", Boolean(dashboardF5Persistence.activeBottomLabel === "本月總覽")] ,
        ["dashboardF5Persistence.hasMetrics", Boolean(dashboardF5Persistence.hasMetrics)] ,
        ["dashboardF5Persistence.bodyOverflow === 0", Boolean(dashboardF5Persistence.bodyOverflow === 0)] ,
        ["database.activeView === \"databaseView\"", Boolean(database.activeView === "databaseView")] ,
        ["database.etfRows > 0", Boolean(database.etfRows > 0)] ,
        ["database.bodyOverflow === 0", Boolean(database.bodyOverflow === 0)]
      ])
    };
    result.failedChecks = Object.entries(result.checks).filter(([,pass])=>!pass).map(([name])=>name);
    result.passed = result.failedChecks.length === 0;
    console.log(JSON.stringify(result, null, 2));
    ws.close();
    process.exitCode = result.passed ? 0 : 1;
  } finally {
    if (chromeProcess && !chromeProcess.killed) chromeProcess.kill();
    if (serverProcess && !serverProcess.killed) serverProcess.kill();
    await wait(300);
    if (customerDataDir) fs.rmSync(customerDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
