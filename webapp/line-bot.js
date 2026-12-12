const crypto = require("crypto");
const { readStatementImage, parseStatementImage, clarifyStatement, parseStatementAnswer, statementError } = require("./statement-reader");

const lineReplyEndpoint = "https://api.line.me/v2/bot/message/reply";
const lineContentEndpoint = "https://api-data.line.me/v2/bot/message";
const openAiResponsesEndpoint = "https://api.openai.com/v1/responses";
const openAiTranscriptionEndpoint = "https://api.openai.com/v1/audio/transcriptions";

function lineChannelSecret() {
  return String(process.env.LINE_CHANNEL_SECRET || "");
}

function lineChannelAccessToken() {
  return String(process.env.LINE_CHANNEL_ACCESS_TOKEN || "");
}

function boundedInteger(value, fallback, minimum, maximum) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(minimum, Math.min(maximum, Math.round(parsed))) : fallback;
}

function lineVoiceConfig() {
  return {
    enabled: process.env.LINE_VOICE_TRANSCRIPTION_ENABLED === "1" && Boolean(process.env.OPENAI_API_KEY),
    pilotMode: process.env.LINE_VOICE_PILOT_MODE === "1",
    consentVersion: String(process.env.LINE_VOICE_CONSENT_VERSION || "v1").trim().slice(0, 40) || "v1",
    dailyLimit: boundedInteger(process.env.LINE_VOICE_DAILY_LIMIT, 30, 1, 100),
    model: String(process.env.OPENAI_TRANSCRIPTION_MODEL || "gpt-4o-mini-transcribe").slice(0, 80),
    maxDurationSeconds: boundedInteger(process.env.LINE_VOICE_MAX_DURATION_SECONDS, 60, 5, 300),
    maxBytes: boundedInteger(process.env.LINE_VOICE_MAX_BYTES, 10 * 1024 * 1024, 1024, 25 * 1024 * 1024),
    downloadTimeoutMs: boundedInteger(process.env.LINE_VOICE_DOWNLOAD_TIMEOUT_MS, 12000, 3000, 30000),
    transcriptionTimeoutMs: boundedInteger(process.env.LINE_VOICE_TRANSCRIPTION_TIMEOUT_MS, 20000, 5000, 45000)
  };
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function lineReadiness() {
  const secret = lineChannelSecret();
  const token = lineChannelAccessToken();
  const voice = lineVoiceConfig();
  return {
    channelSecretConfigured: secret.length >= 16,
    channelAccessTokenConfigured: token.length >= 32,
    configured: secret.length >= 16 && token.length >= 32,
    ledgerEnabled: true,
    bindingEnabled: true,
    webSyncEnabled: true,
    ledgerCommandsEnabled: true,
    privacyDeleteEnabled: true,
    aiParserConfigured: Boolean(process.env.OPENAI_API_KEY && process.env.LINE_AI_PARSER_ENABLED === "1"),
    imageParserConfigured: Boolean(process.env.OPENAI_API_KEY && process.env.LINE_IMAGE_PARSER_ENABLED === "1" && token),
    imageDailyLimit: 10,
    imageMaxBytes: 8388608,
    imageMaxEntries: 40,
    voiceTranscriptionConfigured: voice.enabled,
    voicePilotMode: voice.pilotMode,
    voiceConsentMode: voice.pilotMode ? "single_use" : "persistent",
    voiceConsentVersion: voice.consentVersion,
    voiceDailyLimit: voice.dailyLimit,
    voiceMaxDurationSeconds: voice.maxDurationSeconds,
    voiceMaxBytes: voice.maxBytes,
    voiceTranscriptionModel: voice.model,
    richMenuAutoDeploy: process.env.LINE_RICH_MENU_AUTO_DEPLOY === "1",
    replyDisabled: process.env.LINE_REPLY_DISABLED === "1"
  };
}

function verifyLineSignature(rawBody, signature) {
  const secret = lineChannelSecret();
  if (!secret) {
    const error = new Error("LINE_CHANNEL_SECRET 尚未設定");
    error.statusCode = 503;
    throw error;
  }
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("base64");
  return safeEqual(expected, signature);
}

function parseLineWebhook(rawBody) {
  try {
    return JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody));
  } catch {
    const error = new Error("LINE webhook JSON 格式不正確");
    error.statusCode = 400;
    throw error;
  }
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function voiceError(code, message) {
  const error = new Error(message);
  error.voiceCode = code;
  return error;
}

function audioFilename(contentType = "") {
  const normalized = String(contentType).split(";")[0].trim().toLowerCase();
  const extension = {
    "audio/aac": "aac",
    "audio/flac": "flac",
    "audio/m4a": "m4a",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/ogg": "ogg",
    "audio/wav": "wav",
    "audio/webm": "webm"
  }[normalized] || "m4a";
  return `line-voice.${extension}`;
}

async function downloadLineAudio(messageId, options = {}) {
  const token = lineChannelAccessToken();
  if (!token) throw voiceError("line_token_missing", "LINE 語音下載憑證尚未設定");
  const config = lineVoiceConfig();
  const fetchImpl = options.fetchImpl || fetch;
  const waitImpl = options.waitImpl || wait;
  const id = encodeURIComponent(String(messageId || ""));
  if (!id) throw voiceError("message_id_missing", "LINE 語音訊息缺少 message ID");

  let response = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    response = await fetchImpl(`${lineContentEndpoint}/${id}/content`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(config.downloadTimeoutMs)
    });
    if (response.status !== 202) break;
    if (attempt < 2) await waitImpl(400 * (attempt + 1));
  }
  if (response?.status === 202) throw voiceError("line_audio_processing", "LINE 尚在準備語音檔");
  if (!response?.ok) {
    const code = [404, 410].includes(response?.status) ? "line_audio_expired" : "line_audio_download_failed";
    throw voiceError(code, `LINE 語音下載失敗（HTTP ${response?.status || "unknown"}）`);
  }

  const declaredSize = Number(response.headers?.get?.("content-length") || 0);
  if (declaredSize > config.maxBytes) throw voiceError("audio_too_large", "語音檔案超過大小限制");
  const contentType = String(response.headers?.get?.("content-type") || "audio/m4a").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("audio/") && contentType !== "application/octet-stream") {
    throw voiceError("invalid_audio_type", "LINE 回傳的內容不是音訊格式");
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length) throw voiceError("empty_audio", "LINE 回傳空白語音檔");
  if (buffer.length > config.maxBytes) throw voiceError("audio_too_large", "語音檔案超過大小限制");
  return { buffer, contentType, filename: audioFilename(contentType) };
}

async function transcribeLineAudio(audio, options = {}) {
  const config = lineVoiceConfig();
  if (!config.enabled) throw voiceError("voice_disabled", "語音記帳功能尚未啟用");
  const form = new FormData();
  form.append("file", new Blob([audio.buffer], { type: audio.contentType || "audio/m4a" }), audio.filename || "line-voice.m4a");
  form.append("model", config.model);
  form.append("language", "zh");
  form.append("response_format", "json");
  form.append("prompt", "台灣中文記帳語音，常見詞包含早餐、午餐、晚餐、房租、薪水、獎金、ETF、股票、買入、配息、賣出、新台幣。只需逐字轉錄，不要改寫金額。");
  const response = await (options.fetchImpl || fetch)(openAiTranscriptionEndpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(config.transcriptionTimeoutMs)
  });
  if (!response.ok) throw voiceError("transcription_failed", `OpenAI 語音轉錄失敗（HTTP ${response.status}）`);
  const payload = await response.json();
  const transcript = String(payload?.text || "").replace(/\s+/g, " ").trim();
  if (transcript.length > 500) throw voiceError("transcript_too_long", "語音轉錄超過 500 字");
  if (!transcript) throw voiceError("empty_transcript", "沒有辨識到可用的語音內容");
  return transcript;
}

function voiceFailureReply(error) {
  return {
    voice_disabled: "語音記帳目前尚未啟用，請先使用文字記帳。",
    line_audio_processing: "LINE 還在準備這段語音，請稍後再傳一次。",
    line_audio_expired: "這段語音已無法下載，請重新錄一段 60 秒內的語音。",
    audio_too_large: "這段語音檔案太大，請縮短為 60 秒內並重新傳送。",
    empty_audio: "這段語音沒有可辨識的內容，請重新錄製。",
    empty_transcript: "我沒有聽清楚，請用「日期、用途、金額」重新說一次，例如：昨天晚餐三百五十元。",
    transcript_too_long: "這段語音超過 500 字，請分段傳送；沒有截斷或寫入任何帳目。"
  }[error?.voiceCode] || "語音辨識暫時失敗，這次沒有寫入帳本；請稍後重試或先用文字記帳。";
}

function connectionReplyText() {
  return [
    "LINE 記帳已接通。",
    "可以試著輸入：買早餐 65、賺 3000、買 0056 10000。",
    "完成網頁綁定後，收入、支出與 ETF 部位會同步到現金流報告。"
  ].join("\n");
}

function formatMoney(value) {
  return `NT$${Math.round(Number(value || 0)).toLocaleString("zh-TW")}`;
}

function firstAmount(text) {
  const normalized = String(text || "").replace(/[,，]/g, "")
    .replace(/(?:\d{4}\s*[年/-]\s*)?\d{1,2}\s*[月/-]\s*\d{1,2}\s*[日號]?/g, " ")
    .replace(/\b[A-Z]+-\d+\b/gi, " ");
  const ticker = firstTicker(normalized);
  const amountText = ticker ? normalized.replace(new RegExp(`\\b${ticker}\\b`, "i"), " ") : normalized;
  const match = amountText.match(/(?:NT\$?\s*)?(\d+(?:\.\d+)?)\s*(萬|千|[kw])?(?:\s*(?:元|塊|台幣|twd))?/i);
  if (!match) return 0;
  const multiplier = /萬|w/i.test(match[2] || "") ? 10000 : /千|k/i.test(match[2] || "") ? 1000 : 1;
  return Math.round(Number(match[1]) * multiplier);
}

function chineseNumeralValue(value) {
  const raw = String(value || "");
  const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const units = { 十: 10, 百: 100, 千: 1000, 萬: 10000, 万: 10000, 億: 100000000, 亿: 100000000 };
  if (!raw || ![...raw].every((character) => character in digits || character in units)) return null;
  if ([...raw].every((character) => character in digits)) {
    return Number([...raw].map((character) => digits[character]).join(""));
  }

  let total = 0;
  let section = 0;
  let number = 0;
  let lowestUnit = Infinity;
  for (const character of raw) {
    if (character in digits) {
      number = digits[character];
      continue;
    }
    const unit = units[character];
    lowestUnit = Math.min(lowestUnit, unit);
    if (unit < 10000) {
      section += (number || 1) * unit;
    } else {
      section = (section + number) * unit;
      total += section;
      section = 0;
    }
    number = 0;
  }
  let result = total + section + number;
  const finalCharacter = raw.at(-1);
  const previousCharacter = raw.at(-2);
  if (finalCharacter in digits && digits[finalCharacter] > 0 && lowestUnit >= 100 && previousCharacter !== "零" && previousCharacter !== "〇") {
    result += digits[finalCharacter] * (lowestUnit / 10 - 1);
  }
  return Number.isSafeInteger(result) ? result : null;
}

function normalizeVoiceTranscript(text) {
  const convert = (value) => {
    const number = chineseNumeralValue(value);
    return number === null ? value : String(number);
  };
  const numerals = "零〇一二兩两三四五六七八九十百千萬万億亿";
  const currencyPattern = new RegExp(`([${numerals}]+)(?=\\s*(?:元|塊錢?|台幣|twd))`, "gi");
  const amountContextPattern = new RegExp(`((?:花了?|買了?|付了?|繳了?|支出|收入|月薪|薪水|獎金|配息|收到|賣出|賣|投資|早餐|午餐|晚餐|宵夜|飲料|咖啡|房租|租金|交通|加油|停車費?|保險|保費|水費|電費|瓦斯|網路|電話費|手機費)\\s*)([${numerals}]+)`, "gi");
  return String(text || "")
    .replace(new RegExp(`([${numerals}]+)(?=\\s*[年月日號])`, "g"), (_, value) => convert(value))
    .replace(/(\d)\s*([年月日號])\s*/g, "$1$2")
    // Preserve the spoken boundary between a numeric ticker and a Chinese amount.
    // Example: 「買0050一萬元」 must become 「買0050 10000元」, not 「買005010000元」.
    .replace(currencyPattern, (_, value) => ` ${convert(value)}`)
    .replace(amountContextPattern, (_, prefix, value) => `${prefix}${convert(value)}`)
    .replace(/\s+/g, " ")
    .trim();
}

function firstTicker(text) {
  const value = String(text || "").toUpperCase();
  const numeric = value.match(/\b(00\d{2,4}|0\d{4,5})\b/);
  if (numeric) return numeric[1];
  if (!/ETF|股票|投資|證券|配息|股息|買入|賣出/.test(value)) return "";
  const alpha = value.replace(/\b[\w.-]+\.(?:COM|NET|IO)\b/g, "").match(/\b([A-Z]{2,5})\b/);
  return alpha && alpha[1] !== "ETF" ? alpha[1] : "";
}

function compactNote(text) {
  return String(text || "")
    .replace(/[,，]/g, "")
    .replace(/\d+(?:\.\d+)?\s*(?:萬|千|[kw])?\s*(?:元|塊|台幣|twd)?/ig, "")
    .replace(/\b(買|付|花|繳|支出|得|賺|收入|薪水|獎金|ETF|投資|購入)\b/ig, "")
    .trim()
    .slice(0, 80);
}

function taipeiDateParts(value = new Date()) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(value).filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
}

function parseOccurredAt(text, now = new Date()) {
  const raw = String(text || "").replace(/\s+/g, "");
  const today = taipeiDateParts(now);
  let date = new Date(`${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}T12:00:00+08:00`);
  if (/前天/.test(raw)) date = new Date(date.getTime() - 2 * 86400000);
  else if (/昨天|昨日/.test(raw)) date = new Date(date.getTime() - 86400000);
  const full = raw.match(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})日?/);
  if (full) {
    const year = Number(full[1] || today.year);
    const month = Number(full[2]);
    const day = Number(full[3]);
    const explicit = new Date(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T12:00:00+08:00`);
    if (Number.isFinite(explicit.getTime())) date = explicit;
  }
  return date.toISOString();
}

function expenseCategory(text) {
  const raw = String(text || "");
  if (/房租|租金|管理費/.test(raw)) return "房租";
  if (/保險|保費/.test(raw)) return "保險";
  if (/貸款|房貸|車貸|信貸|還款/.test(raw)) return "貸款";
  if (/水費|電費|瓦斯|網路|電話費|手機費|電話帳單|續約|訂閱|render\.com/i.test(raw)) return "生活帳單";
  if (/交際|應酬|請客|送禮|聚餐|生日|慶生|禮物|伴手禮|紅包|婚禮|喜宴|宴客|聚會/.test(raw)) return "交際";
  if (/衣服|衣物|服飾|外套|褲子|裙子|鞋子|包包|項鍊|首飾|耳環|戒指|手鍊|手錶|帽子|襪子|眼鏡|皮夾/.test(raw)) return "服飾";
  if (/伙食|早餐|午餐|晚餐|飲料|咖啡|餐|吃|便當|宵夜/.test(raw)) return "伙食";
  if (/交通|加油|停車|捷運|火車|計程車|uber/i.test(raw)) return "交通";
  if (/醫療|看醫生|藥/.test(raw)) return "醫療";
  if (/電影|遊戲|娛樂|唱歌|旅遊/.test(raw)) return "娛樂";
  if (/學費|課程|補習|書籍/.test(raw)) return "教育";
  if (/家用|孝親|小孩|育兒/.test(raw)) return "家庭";
  return /固定支出/.test(raw) ? "固定支出" : "其他支出";
}

function incomeCategory(text) {
  const raw = String(text || "");
  if (/獎金|年終|績效|分紅/.test(raw)) return "獎金";
  if (/本薪|固定收入|月薪|薪水/.test(raw)) return "本薪";
  if (/兼職|副業|接案|稿費|外快/.test(raw)) return "額外收入";
  return "其他收入";
}

function profilePatchFor({ raw, type, category, amount }) {
  if (type === "income" && category === "本薪" && /設定|固定收入金額/.test(raw)) return { monthlyIncome: amount };
  if (type !== "expense") return null;
  if (!/設定|固定支出金額|保險金額|貸款金額/.test(raw)) return null;
  if (category === "保險") return { insuranceExpense: amount };
  if (category === "貸款") return { loanExpense: amount };
  if (["房租", "生活帳單", "固定支出"].includes(category)) return { fixedExpense: amount };
  return null;
}

function parseLedgerMessage(text) {
  const raw = String(text || "").trim();
  const amount = firstAmount(raw);
  const ticker = firstTicker(raw);
  const hasDividend = /配息|股息|現金股利|領息|收到股利|收到配息/.test(raw);
  const hasSale = /賣(?:出|掉)?|出售|贖回|出場/.test(raw);
  const hasBuy = /買|購入|投入|定期定額|加碼/.test(raw);
  const hasInvestmentContext = /ETF|股票|投資|證券/.test(raw) || Boolean(ticker) || hasDividend || hasSale;
  const hasInvestment = /ETF|投資|購入|定期定額|加碼/.test(raw) || (ticker && hasBuy);
  const hasIncome = /得|賺|收入|本薪|月薪|薪水|獎金|年終|兼職|副業|外快|領到|收到/.test(raw);
  const inferredExpenseCategory = expenseCategory(raw);
  const hasExpense = /買|付|花|繳|支出|刷|扣款/.test(raw) || inferredExpenseCategory !== "其他支出";
  if (!amount) {
    if (hasInvestmentContext) return { intent: "help", reason: "missing_investment_details" };
    if (hasIncome) return { intent: "help", reason: "missing_income_amount" };
    if (hasExpense) return { intent: "help", reason: "missing_expense_amount" };
    return { intent: "help", reason: "missing_amount" };
  }
  if (hasInvestmentContext && /賺|獲利|漲了|上漲/.test(raw) && !hasDividend && !hasSale) {
    return { intent: "help", reason: "unrealized_investment_gain" };
  }
  if (hasDividend || hasSale) {
    const category = hasDividend ? "投資配息" : "投資賣出";
    return {
      intent: "ledger",
      type: "investment_income",
      amount,
      ticker,
      category,
      note: compactNote(raw) || ticker || category,
      occurredAt: parseOccurredAt(raw)
    };
  }
  if (hasInvestment) {
    return {
      intent: "ledger",
      type: "investment",
      amount,
      ticker,
      category: "ETF",
      note: compactNote(raw) || ticker || "投資",
      occurredAt: parseOccurredAt(raw)
    };
  }
  if (hasIncome) {
    const category = incomeCategory(raw);
    return {
      intent: "ledger",
      type: "income",
      amount,
      category,
      note: compactNote(raw) || category,
      occurredAt: parseOccurredAt(raw),
      profilePatch: profilePatchFor({ raw, type: "income", category, amount })
    };
  }
  if (hasExpense) {
    const category = inferredExpenseCategory;
    return {
      intent: "ledger",
      type: "expense",
      amount,
      category,
      note: compactNote(raw) || category,
      occurredAt: parseOccurredAt(raw),
      profilePatch: profilePatchFor({ raw, type: "expense", category, amount })
    };
  }
  return { intent: "help", reason: "unknown_keyword" };
}

function parseBindingMessage(text) {
  const match = String(text || "").trim().match(/^(?:綁定|绑定|bind)\s*(\d{6})$/i);
  return match ? { intent: "binding", code: match[1] } : null;
}

function parseLineCommand(text) {
  const raw = String(text || "").trim().replace(/[,，]/g, "");
  if (/^啟用語音記帳$/.test(raw)) return { intent: "command", command: "request_voice_consent" };
  if (/^同意並啟用語音記帳$/.test(raw)) return { intent: "command", command: "accept_voice_consent" };
  if (/^停用語音記帳$/.test(raw)) return { intent: "command", command: "disable_voice" };
  if (/^啟用語音測試$/.test(raw)) return { intent: "command", command: "enable_voice_pilot" };
  if (/^(?:取消|按錯)$/.test(raw)) return { intent: "command", command: "cancel_current" };
  if (/^(?:記一筆)?支出$/.test(raw)) return { intent: "command", command: "prompt_expense" };
  if (/^(?:記一筆)?收入$/.test(raw)) return { intent: "command", command: "prompt_income" };
  if (/^(?:ETF配置|ETF部位|補ETF部位|投資ETF)$/i.test(raw)) return { intent: "command", command: "prompt_investment" };
  if (/^綁定網頁(?:帳號|報告)?$/.test(raw)) return { intent: "command", command: "prompt_binding" };
  if (/^修改(?:上一筆|最後一筆)$/.test(raw)) return { intent: "command", command: "prompt_update_last" };
  if (/^(?:查詢?)?(?:本月)?(?:明細|摘要|統計)$/.test(raw)) return { intent: "command", command: "details" };
  if (/^確認刪除全部(?:資料|記帳|財務資料)$/.test(raw)) return { intent: "command", command: "confirm_delete_all" };
  if (/^確認刪除此筆$/.test(raw)) return { intent: "command", command: "confirm_delete_selected" };
  if (/^(?:確認|確認記帳|確認語音記帳)$/.test(raw)) return { intent: "command", command: "confirm_current" };
  if (/^刪除全部(?:資料|記帳|財務資料)$/.test(raw)) return { intent: "command", command: "request_delete_all" };
  const deleteIndexed = raw.match(/^刪除第?\s*(\d+)\s*筆$/);
  if (deleteIndexed) return { intent: "command", command: "delete_indexed", index: Number(deleteIndexed[1]) };
  if (/^刪除(?:上一筆|最後一筆)$/.test(raw)) return { intent: "command", command: "delete_last" };
  const selectDeleteCandidate = raw.match(/^選擇刪除第?\s*(\d+)\s*筆$/);
  if (selectDeleteCandidate) return { intent: "command", command: "select_delete_candidate", index: Number(selectDeleteCandidate[1]) };
  const updateIndexed = raw.match(/^修改第?\s*(\d+)\s*筆\s*(?:金額)?\s*(\d+(?:\.\d+)?(?:萬|千|[kw])?)$/i);
  if (updateIndexed) return { intent: "command", command: "update_indexed", index: Number(updateIndexed[1]), amount: firstAmount(updateIndexed[2]) };
  const update = raw.match(/^(?:(?:修改)(?:上一筆|最後一筆)|(?:上一筆|最後一筆)改成?)\s*(?:金額)?\s*(\d+(?:\.\d+)?(?:萬|千|[kw])?)$/i);
  if (update) return { intent: "command", command: "update_last", amount: firstAmount(update[1]) };
  const deleteMatching = raw.match(/^(?:刪除|取消)(?:(今天|昨天|昨日)的?)?(.+)$/);
  if (deleteMatching) {
    const query = String(deleteMatching[2] || "").replace(/(?:的)?(?:記帳|紀錄|记录)$/, "").trim().slice(0, 40);
    if (query) {
      return {
        intent: "command",
        command: "request_delete_matching",
        query,
        dateScope: deleteMatching[1] === "今天" ? "today" : deleteMatching[1] ? "yesterday" : null
      };
    }
  }
  return null;
}

function openAiOutputText(response) {
  if (typeof response?.output_text === "string") return response.output_text;
  return (response?.output || [])
    .flatMap((item) => item.content || [])
    .filter((item) => item.type === "output_text")
    .map((item) => item.text || "")
    .join("");
}

function shouldUseAiParser(text, deterministic) {
  if (process.env.LINE_AI_PARSER_ENABLED !== "1" || !process.env.OPENAI_API_KEY) return false;
  if (["missing_amount", "missing_income_amount", "missing_expense_amount", "missing_investment_details", "unrealized_investment_gain"].includes(deterministic.reason)) return false;
  if (deterministic.intent === "help") return true;
  return transactionAmountCount(text) > 1;
}

function transactionAmountCount(text) {
  const normalized = String(text).replace(/[,，](?=\d{3}\b)/g, "")
    .replace(/(?:\d{4}\s*[年/-]\s*)?\d{1,2}\s*[月/-]\s*\d{1,2}\s*[日號]?/g, "")
    .replace(/\b[A-Z]+-\d+\b/gi, "").replace(/\b(?:00\d{2,4}|0\d{4,5})\b/g, "");
  return (normalized.match(/\d+(?:\.\d+)?\s*(?:萬|千|[kw])?/gi) || []).length;
}

async function parseLedgerMessageWithAi(text) {
  if (!firstAmount(text) || String(text).length > 5000) return null;
  const today = taipeiDateParts();
  const response = await fetch(openAiResponsesEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.OPENAI_LINE_PARSER_MODEL || "gpt-5.4-nano",
      store: false,
      input: [
        {
          role: "system",
          content: "你是台灣家庭記帳文字解析器。只抽取使用者明確說出的交易，不推測不存在的金額。買生活用品是 expense；買 ETF 或股票是 investment；ETF 或股票配息、已賣出收到的款項是 investment_income；薪水或一般收到款項是 income。收入分類優先使用本薪、獎金、額外收入、其他收入；支出分類優先使用房租、伙食、交通、交際、服飾、生活帳單、保險、貸款、醫療、娛樂、教育、家庭、其他支出。尚未賣出的帳面獲利不算現金收入。最多拆成 50 筆，不可漏掉任何交易；無法完整處理時回傳空陣列。商家名稱及網址不是投資標的。日期使用 Asia/Taipei。"
        },
        {
          role: "user",
          content: `今天是 ${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}。請解析：${String(text || "")}`
        }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "cashflow_ledger_entries",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              entries: {
                type: "array",
                maxItems: 50,
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    type: { type: "string", enum: ["income", "expense", "investment", "investment_income"] },
                    amount: { type: "integer", minimum: 1, maximum: 1000000000 },
                    category: { type: "string", maxLength: 30 },
                    ticker: { type: ["string", "null"], maxLength: 12 },
                    note: { type: "string", maxLength: 80 },
                    occurredAt: { type: "string" }
                  },
                  required: ["type", "amount", "category", "ticker", "note", "occurredAt"]
                }
              }
            },
            required: ["entries"]
          }
        }
      }
    }),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`OpenAI parser HTTP ${response.status}`);
  const payload = JSON.parse(openAiOutputText(await response.json()) || "{}");
  if (!Array.isArray(payload.entries) || payload.entries.length > 50) throw new Error("辨識筆數不完整");
  const entries = payload.entries.map((entry) => {
    let type = ["income", "expense", "investment", "investment_income"].includes(entry.type) ? entry.type : null;
    const servicePattern = /\b(?:[a-z0-9-]+\.)+(?:com|net|io|co|app|org)\b|續約|訂閱|服務費/i;
    const serviceExpense = servicePattern.test(String(entry.note || ""))
      || (payload.entries.length === 1 && servicePattern.test(text) && !/ETF|股票|投資|買入/i.test(text));
    if (type === "investment" && serviceExpense) type = "expense";
    const amount = Math.round(Number(entry.amount));
    if (!type || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000) return null;
    let category = String(entry.category || (type === "expense" ? "其他支出" : type === "income" ? "其他收入" : type === "investment_income" ? "投資流入" : "ETF")).slice(0, 30);
    if (type === "expense" && serviceExpense) category = "生活帳單";
    if (type === "expense" && category === "餐飲") category = "伙食";
    if (type === "income" && ["固定收入", "月薪", "薪水"].includes(category)) category = "本薪";
    if (type === "income" && category === "收入") category = "其他收入";
    if (type === "investment") category = "投資買入";
    if (type === "investment_income" && !["投資配息", "投資賣出", "投資流入"].includes(category)) category = "投資流入";
    if (type === "expense" && /^(?:ETF|股票|投資.*|本薪|薪水|獎金|收入|其他收入)$/.test(category)) category = expenseCategory(entry.note);
    if (type === "income" && /^(?:ETF|股票|投資.*|.*支出|生活帳單)$/.test(category)) category = incomeCategory(entry.note);
    const occurred = new Date(entry.occurredAt);
    return {
      type,
      amount,
      category,
      ticker: ["investment", "investment_income"].includes(type) && entry.ticker ? String(entry.ticker).trim().toUpperCase().slice(0, 12) : "",
      note: String(entry.note || category).slice(0, 80),
      occurredAt: Number.isFinite(occurred.getTime()) ? occurred.toISOString() : parseOccurredAt(text),
      profilePatch: profilePatchFor({ raw: text, type, category, amount })
    };
  }).filter(Boolean);
  if (entries.length !== payload.entries.length) throw new Error("部分交易辨識失敗");
  return entries.length ? { intent: "ledger_batch", entries, parser: "ai" } : null;
}

async function parseIncomingMessage(text) {
  const command = parseLineCommand(text);
  if (command) return command;
  const binding = parseBindingMessage(text);
  if (binding) return binding;
  if (String(text).trim().split(/\n|；|;/).filter((line) => line.trim()).length > 1) {
    return parseMultilineLedger(text);
  }
  const deterministic = parseLedgerMessage(text);
  if (transactionAmountCount(text) > 1 && !shouldUseAiParser(text, deterministic)) return { intent: "batch_review", entries: [], unresolved: ["這則訊息包含多個金額，請每行輸入一筆，整批尚未入帳。"] };
  if (!shouldUseAiParser(text, deterministic)) return deterministic;
  try {
    const parsed = await parseLedgerMessageWithAi(text);
    if (parsed && transactionAmountCount(text) === parsed.entries.length) return parsed;
    return { intent: "batch_review", entries: [], unresolved: ["無法完整辨識，請每行輸入一筆日期、用途與金額。"] };
  } catch {
    return { intent: "batch_review", entries: [], unresolved: ["辨識失敗，尚未入帳，請每行輸入一筆。"] };
  }
}

function ledgerTypeLabel(type) {
  return {
    expense: "支出",
    income: "收入",
    investment: "投資買入",
    investment_income: "投資流入"
  }[type] || "記帳";
}

function summaryReplyText(entry, summary) {
  const title = `已記錄${ledgerTypeLabel(entry.type)}：${entry.note || entry.category || ""} ${formatMoney(entry.amount)}`.trim();
  const tickerLine = entry.ticker ? `ETF/標的：${entry.ticker}\n` : "";
  return [
    title,
    tickerLine + `${summary.month} 月統計`,
    `總收入：${formatMoney(summary.income)}`,
    `投資流入：${formatMoney(summary.investmentIncome)}`,
    `總支出：${formatMoney(summary.expense)}`,
    `投資總額：${formatMoney(summary.investment)}`,
    `剩餘現金流：${formatMoney(summary.remaining)}`
  ].join("\n");
}

function batchSummaryReplyText(entries, summary) {
  return [
    `已記錄 ${entries.length} 筆：`,
    ...entries.map((entry, index) => `${index + 1}. ${ledgerTypeLabel(entry.type)} ${entry.note || entry.category} ${formatMoney(entry.amount)}`),
    ...compactSummaryLines(summary)
  ].join("\n");
}

function entryReplyText(entry) {
  if (!entry) return "";
  const date = new Date(entry.occurredAt).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
  const subject = entry.ticker || entry.note || entry.category || ledgerTypeLabel(entry.type);
  return `${date} ${ledgerTypeLabel(entry.type)} ${subject} ${formatMoney(entry.amount)}`;
}

function compactSummaryLines(summary) {
  return [
    `${summary.month} 月統計`,
    `總收入：${formatMoney(summary.income)}`,
    `投資流入：${formatMoney(summary.investmentIncome)}`,
    `總支出：${formatMoney(summary.expense)}`,
    `投資總額：${formatMoney(summary.investment)}`,
    `剩餘現金流：${formatMoney(summary.remaining)}`
  ];
}

function detailsReplyText(entries, summary) {
  if (!entries.length) return `目前 ${summary.month} 還沒有記帳資料。`;
  return [
    `${summary.month} 最近明細`,
    ...entries.map((entry, index) => `${index + 1}. ${entryReplyText(entry)}`),
    "需要修正時，輸入「修改上一筆 80」或「刪除上一筆」。"
  ].join("\n");
}

function mutationReplyText(action, result, summary) {
  if (!result.entry) return "目前沒有可以修改或刪除的記帳資料。";
  const title = action.startsWith("delete") ? `已刪除第 ${result.index || 1} 筆` : `已修改第 ${result.index || 1} 筆`;
  const duplicate = result.duplicate ? "（這個指令已處理過，未重複執行）" : "";
  return [title + duplicate, entryReplyText(result.entry), ...compactSummaryLines(summary), "回到網頁按「重新整理」即可同步最新結果。"].join("\n");
}

function helpReplyText(reason = "") {
  if (reason === "missing_expense_amount") {
    return "請補上支出金額，例如：買早餐 65、付房租 12000。\n若要結束，請按「取消」或輸入「取消／按錯」。";
  }
  if (reason === "missing_income_amount") {
    return "請補上收入金額，例如：月薪 5萬、獎金 3000。\n若要結束，請按「取消」或輸入「取消／按錯」。";
  }
  if (reason === "missing_investment_details") {
    return "請選擇買入、收到配息或賣出，並提供金額。\n例如：買 0056 10000、0056 配息 800、賣出 0056 收到 12000。\n若要結束，請按「取消」或輸入「取消／按錯」。";
  }
  if (reason === "unrealized_investment_gain") {
    return "這筆是已經賣出收到的款項，還是尚未賣出的帳面損益？\n已賣出請輸入：賣出 0056 收到 12000。\n尚未賣出不會記入現金流；也可以輸入「取消／按錯」。";
  }
  return [
    "我還沒看懂這筆。",
    "你可以這樣輸入：",
    "買早餐 65",
    "付房租 12000",
    "賺 3000",
    "買 0056 10000",
    "0056 配息 800",
    "賣出 0056 收到 12000",
    "查明細",
    "修改上一筆 80",
    "刪除上一筆",
    "刪除全部資料",
    "取消／按錯"
  ].join("\n");
}

function summaryFlexMessage(title, subtitle, summary, allowUndo = true) {
  const siteUrl = String(process.env.SITE_PUBLIC_BASE_URL || "https://shaino0807.github.io/small-budget-cashflow-web/");
  const metric = (label, value, color = "#04342C") => ({
    type: "box",
    layout: "horizontal",
    margin: "md",
    contents: [
      { type: "text", text: label, size: "sm", color: "#65736F", flex: 3 },
      { type: "text", text: formatMoney(value), size: "sm", color, weight: "bold", align: "end", flex: 4 }
    ]
  });
  const messageButton = (label, text, primary = false) => ({
    type: "button",
    style: primary ? "primary" : "secondary",
    color: primary ? "#1D9E75" : undefined,
    height: "sm",
    action: { type: "message", label, text }
  });
  return {
    type: "flex",
    altText: `${title}｜收入 ${formatMoney(summary.income)}、投資流入 ${formatMoney(summary.investmentIncome)}、支出 ${formatMoney(summary.expense)}、投資買入 ${formatMoney(summary.investment)}`,
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#04342C" },
        footer: { separator: true, separatorColor: "#DDE8E4" }
      },
      header: {
        type: "box",
        layout: "vertical",
        paddingAll: "20px",
        contents: [
          { type: "text", text: title, color: "#FFFFFF", weight: "bold", size: "lg", wrap: true },
          { type: "text", text: subtitle || `${summary.month} 月現金流`, color: "#9FE1CB", size: "sm", margin: "sm", wrap: true }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "20px",
        contents: [
          { type: "text", text: `${summary.month} 月統計`, color: "#04342C", weight: "bold", size: "md" },
          metric("總收入", summary.income),
          metric("投資流入", summary.investmentIncome, "#12654E"),
          metric("總支出", summary.expense, "#B42318"),
          metric("投資買入", summary.investment, "#7C3AED"),
          { type: "separator", margin: "lg", color: "#DDE8E4" },
          metric("剩餘現金流", summary.remaining, Number(summary.remaining) >= 0 ? "#1D9E75" : "#B42318")
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "16px",
        contents: [
          { type: "box", layout: "horizontal", spacing: "sm", contents: [messageButton("本月摘要", "本月摘要", true), messageButton("修改上一筆", "修改上一筆")] },
          { type: "box", layout: "horizontal", spacing: "sm", contents: [
            { type: "button", style: "secondary", height: "sm", action: { type: "uri", label: "完整報告", uri: siteUrl } },
            messageButton("補 ETF 部位", "ETF 配置")
          ] },
          ...(allowUndo ? [messageButton("按錯／撤銷剛才這筆", "按錯")] : [])
        ]
      }
    }
  };
}

async function replyLineMessage(replyToken, messages) {
  if (!replyToken || process.env.LINE_REPLY_DISABLED === "1") {
    return { skipped: true, reason: process.env.LINE_REPLY_DISABLED === "1" ? "reply_disabled" : "missing_reply_token" };
  }
  const token = lineChannelAccessToken();
  if (!token) return { skipped: true, reason: "channel_access_token_not_configured" };
  const response = await fetch(lineReplyEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ replyToken, messages })
  });
  if (!response.ok) {
    const error = new Error(`LINE reply API HTTP ${response.status}`);
    error.statusCode = 502;
    throw error;
  }
  return { skipped: false };
}

function pendingPrompt(command) {
  return {
    prompt_expense: {
      type: "expense",
      label: "支出",
      text: "請輸入支出內容與金額，例如：買早餐 65、付房租 12000。"
    },
    prompt_income: {
      type: "income",
      label: "收入",
      text: "請輸入收入內容與金額，例如：月薪 5萬、獎金 3000。"
    },
    prompt_investment: {
      type: "investment",
      label: "ETF／股票交易",
      text: "請選擇買入、收到配息或賣出，並提供金額。\n例如：買 0056 10000、0056 配息 800、賣出 0056 收到 12000。"
    },
    prompt_binding: {
      type: "binding",
      label: "綁定網頁帳號",
      text: process.env.LINE_LIFF_URL
        ? `請開啟會員帳本，LINE 會自動登入並同步你的記帳資料。\n${process.env.LINE_LIFF_URL}`
        : `請先開啟現金流網站完成免費健檢，在報告的「LINE 懶人記帳同步」取得 6 位數碼，再傳送「綁定 123456」。\n${String(process.env.SITE_PUBLIC_BASE_URL || "https://shaino0807.github.io/small-budget-cashflow-web/")}`
    },
    prompt_update_last: {
      type: "update",
      label: "修改上一筆",
      text: "請在後面加上正確金額，例如：修改上一筆 80。"
    },
    request_delete_all: {
      type: "delete_all",
      label: "刪除全部資料",
      text: "這會刪除所有 LINE 記帳、ETF 部位、財務設定與網頁綁定，而且無法復原。\n若確定要刪除，請輸入：確認刪除全部資料"
    }
  }[command] || null;
}

function canceledPrefix(canceled) {
  return canceled?.label ? `已取消「${canceled.label}」　+$0\n` : "";
}

function cancelReplyText(result) {
  if (result?.kind === "pending") {
    return `已取消「${result.label}」　+$0\n這個項目沒有寫入記帳，也不會影響現金流。`;
  }
  if (result?.kind === "entry" && result.entry) {
    const subject = result.label || result.entry.ticker || result.entry.note || result.entry.category || ledgerTypeLabel(result.entry.type);
    return `已撤銷剛才的「${subject}」　+$0\n現金流與 ETF 部位已回復。`;
  }
  return "目前沒有待輸入或剛完成可撤銷的項目。較早的紀錄請使用「刪除上一筆」或「刪除第 N 筆」。";
}

function cancelableTextMessage(text) {
  return {
    type: "text",
    text,
    quickReply: {
      items: [{
        type: "action",
        action: { type: "message", label: "取消", text: "取消" }
      }]
    }
  };
}

// Every nonempty source line is accounted for. Unknown lines block the whole batch.
function parseMultilineLedger(text) {
  const lines = String(text).split(/\n|；|;/).map((line) => line.trim());
  if (text.length > 5000 || lines.filter(Boolean).length > 60) return { intent: "batch_review", entries: [], unresolved: ["內容超過 60 行或 5,000 字，請分批傳送。"] };
  let date = "";
  const entries = [], unresolved = [];
  for (const [lineIndex, original] of lines.entries()) {
    if (!original) continue;
    const line = original.replace(/^[・•·\-*]\s*/, "").trim();
    const prefix = line.match(/^(?:(\d{4})\s*[年/-]\s*)?(\d{1,2})\s*[月/-]\s*(\d{1,2})\s*[日號]?\s*[:：]?/);
    if (prefix) {
      date = `${prefix[1] || date.slice(0, 4) || taipeiDateParts().year}-${prefix[2].padStart(2, "0")}-${prefix[3].padStart(2, "0")}`;
      const check = new Date(`${date}T12:00:00+08:00`);
      if (!Number.isFinite(check.getTime()) || taipeiDateParts(check).day !== Number(prefix[3])) {
        date = "";
        unresolved.push(`${original}（日期無效）`); continue;
      }
    }
    const body = prefix ? line.slice(prefix[0].length).trim() : line;
    if (!body) continue;
    if (body.length > 300) { unresolved.push(`原文第 ${lineIndex + 1} 行超過 300 字，請縮短用途後重傳；尚未入帳。`); continue; }
    const amounts = body.replace(/[,，]/g, "").replace(/\b[A-Z]+-\d+\b/gi, "").replace(/\b(?:00\d{2,4}|0\d{4,5})\b/g, "").match(/\d+(?:\.\d+)?\s*(?:萬|千|[kw])?/gi) || [];
    if (amounts.length !== 1 || /(?:^|\s)-\s*\d|轉帳|匯款|信用卡.*(?:繳|付款)|繳.*信用卡/.test(body)) {
      unresolved.push(`${original}（請確認金額及是否為消費、信用卡還款或自己帳戶轉帳）`); continue;
    }
    let entry = parseLedgerMessage(body);
    if (entry.intent === "help" && entry.reason === "unknown_keyword" && /[a-z\u4e00-\u9fff]/i.test(body)) entry = parseLedgerMessage(`付 ${body}`);
    if (entry.intent !== "ledger") { unresolved.push(original); continue; }
    entry.note = body;
    entry.sourceLine = lineIndex + 1;
    if (date) entry.occurredAt = new Date(`${date}T12:00:00+08:00`).toISOString();
    entries.push(entry);
  }
  return { intent: "batch_review", entries, unresolved, parser: "line_rules" };
}

function batchReviewText(entries, unresolved = []) {
  const total = (type) => entries.filter((entry) => entry.type === type).reduce((sum, entry) => sum + entry.amount, 0);
  return [`辨識 ${entries.length} 筆，尚未入帳。`, ...entries.map((entry, index) => `${index + 1}. ${entry.sourceLine ? `〔原文第 ${entry.sourceLine} 行〕` : ""}${new Date(entry.occurredAt).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" })} ${ledgerTypeLabel(entry.type)} ${entry.note || entry.category} ${formatMoney(entry.amount)}`),
    `收入 ${formatMoney(total("income"))}／支出 ${formatMoney(total("expense"))}／投資買入 ${formatMoney(total("investment"))}／投資流入 ${formatMoney(total("investment_income"))}`,
    "信用卡帳單付款與已記錄的消費可能重複；請勿重複計入。",
    ...(unresolved.length ? ["以下項目尚待釐清，本批全部不入帳。請修正後重傳：", ...unresolved] : ["核對後輸入「確認記帳」，或輸入「取消」。"])
  ].join("\n");
}

function deleteCandidateLine(entry, index = null) {
  const date = taipeiDateParts(new Date(entry.occurredAt));
  const prefix = index === null ? "" : `${index}. `;
  const subject = entry.note || entry.ticker || entry.category || ledgerTypeLabel(entry.type);
  return `${prefix}${date.month}/${date.day} ${subject} ${formatMoney(entry.amount)}`;
}

function deleteCandidateMessage(text, candidates) {
  return {
    type: "text",
    text,
    quickReply: {
      items: [
        ...candidates.slice(0, 5).map((entry, index) => ({
          type: "action",
          action: {
            type: "message",
            label: `第${index + 1}筆 ${formatMoney(entry.amount)}`.slice(0, 20),
            text: `選擇刪除第${index + 1}筆`
          }
        })),
        { type: "action", action: { type: "message", label: "取消", text: "取消" } }
      ]
    }
  };
}

function deleteConfirmationMessage(text) {
  return {
    type: "text",
    text,
    quickReply: {
      items: [
        { type: "action", action: { type: "message", label: "確認刪除", text: "確認刪除此筆" } },
        { type: "action", action: { type: "message", label: "取消", text: "取消" } }
      ]
    }
  };
}

function deleteConfirmationText(entry) {
  return [
    "請確認要刪除這筆記帳：",
    deleteCandidateLine(entry),
    `類型：${ledgerTypeLabel(entry.type)}`,
    `分類：${entry.category || "未分類"}`,
    "",
    "只有按「確認刪除」後才會移除；若選錯請按「取消」。"
  ].join("\n");
}

function deleteDateKey(dateScope) {
  if (!dateScope) return null;
  const date = new Date(Date.now() - (dateScope === "yesterday" ? 86400000 : 0));
  const parts = taipeiDateParts(date);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function voiceConfirmationMessage(text) {
  return {
    type: "text",
    text,
    quickReply: {
      items: [
        { type: "action", action: { type: "message", label: "確認記帳", text: "確認語音記帳" } },
        { type: "action", action: { type: "message", label: "取消", text: "取消" } }
      ]
    }
  };
}

function voicePrivacyUrl() {
  const base = String(process.env.SITE_PUBLIC_BASE_URL || "https://shaino0807.github.io/small-budget-cashflow-web/").replace(/\/+$/, "");
  return `${base}/privacy.html`;
}

function voiceConsentText(config) {
  return [
    "啟用語音記帳前，請先確認：",
    "1. 你的 LINE 語音會由後端下載到記憶體，並送往 OpenAI 轉成文字；原始音訊不寫入磁碟。",
    "2. 轉錄後只建立待確認資料，必須再按「確認記帳」才會寫入帳本。",
    "3. 每位使用者每日最多轉錄 30 次；辨識模糊、失敗或超過上限都不會入帳。",
    "4. 可隨時輸入「停用語音記帳」，或使用「刪除全部資料」清除相關資料。",
    `隱私說明：${voicePrivacyUrl()}`,
    "",
    "若同意以上處理方式，請按「同意並啟用」。"
  ].join("\n");
}

function voiceConsentMessage(config) {
  return {
    type: "text",
    text: voiceConsentText(config),
    quickReply: {
      items: [
        { type: "action", action: { type: "message", label: "同意並啟用", text: "同意並啟用語音記帳" } },
        { type: "action", action: { type: "message", label: "取消", text: "取消" } }
      ]
    }
  };
}

function parseVoiceLedgerTranscript(transcript) {
  const normalized = normalizeVoiceTranscript(transcript).replace(/(\d),(?=\d{3}(?:\D|$))/g, "$1")
    .replace(/(?<![\d/年月-])(\d+(?:\.\d+)?(?:元|塊錢?)?)(?=(?:今天|昨天|前天)?(?:早餐|午餐|晚餐|宵夜|停車|加油|房租|飲料|咖啡))/g, "$1，");
  const amountCount = (normalized.replace(/(?:\d{4}[年/-])?\d{1,2}[月/-]\d{1,2}[日號]?/g, " ").replace(/\b(?:00\d{2,4}|0\d{4,5})\b/g, " ").match(/\d+(?:\.\d+)?/g) || []).length;
  if (amountCount <= 1) return parseSingleVoiceLedgerTranscript(normalized);
  const segments = normalized.split(/[,，、;；。]|(?:以及|還有|然後|接著|另外|再來)/).map(value => value.trim()).filter(Boolean);
  if (segments.length > 40) return { intent: "help", reason: "multiple_entries", clarification: "這段超過 40 筆，請分段傳送；沒有截斷或入帳。" };
  if (segments.length < 2) return { intent: "help", reason: "multiple_entries", clarification: "有多個金額，但還無法分清各筆用途。請在每筆說出用途與金額，例如：今天停車180，晚餐180。" };
  let dateContext = "";
  const entries = [], issues = [];
  for (const [index, segment] of segments.entries()) {
    const explicitDate = segment.match(/今天|今日|昨天|昨日|前天|(?:\d{4}[年/-])?\d{1,2}[月/-]\d{1,2}[日號]?/);
    if (explicitDate) dateContext = explicitDate[0];
    if (/^(今天|今日|昨天|昨日|前天)$/.test(segment)) continue;
    const parsed = parseSingleVoiceLedgerTranscript(explicitDate ? segment : `${dateContext} ${segment}`);
    if (parsed.intent === "ledger" && !/轉帳|匯款|繳.{0,5}卡費|信用卡.{0,5}(繳|付款)/.test(segment)) entries.push(parsed);
    else issues.push(`第 ${index + 1} 段：${parsed.clarification || "請確認用途、金額及是否為轉帳或繳卡費。"}`);
  }
  if (issues.length) return { intent: "help", reason: "batch_missing_fields", clarification: [...entries.map(entry => `已辨識：${entry.note} ${formatMoney(entry.amount)}`), ...issues, "本批全部尚未入帳，請補齊後重新提供完整明細。"].join("\n") };
  return { intent: "ledger_batch", entries, parser: "rules" };
}

function parseSingleVoiceLedgerTranscript(transcript) {
  const normalized = normalizeVoiceTranscript(transcript);
  const spokenDate = normalized.match(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})[日號]?/);
  if (spokenDate) {
    const actual = taipeiDateParts(new Date(parseOccurredAt(normalized)));
    if ((spokenDate[1] && actual.year !== Number(spokenDate[1])) || actual.month !== Number(spokenDate[2]) || actual.day !== Number(spokenDate[3])) {
      return { intent: "help", reason: "invalid_date", clarification: "日期不存在，請核對年月日後重新提供。" };
    }
  }
  const withoutDateOrTicker = normalized
    .replace(/(?:\d{4}[年/-])?\d{1,2}[月/-]\d{1,2}日?/g, " ")
    .replace(/\b(?:00\d{2,4}|0\d{4,5})\b/g, " ");
  const amountMatches = withoutDateOrTicker.match(/\d+(?:\.\d+)?\s*(?:萬|千|[kw])?(?:\s*(?:元|塊|台幣|twd))?/gi) || [];
  const segments = normalized.split(/[,，、;；。]|(?:以及|還有)/).map((value) => value.trim()).filter(Boolean);
  const ledgerSegments = segments.map((value) => parseLedgerMessage(value)).filter((value) => value.intent === "ledger");
  if (amountMatches.length > 1 || ledgerSegments.length > 1) return { intent: "help", reason: "multiple_entries" };
  const parsed = parseLedgerMessage(normalized);
  const purposes = [...new Set(normalized.match(/早餐|午餐|晚餐|宵夜|飲料|咖啡|停車費?|加油|房租|租金|保費|水費|電費|電話費|手機費/g) || [])];
  // One amount must not silently swallow a second purpose, even without punctuation.
  if (amountMatches.length === 1 && (purposes.length > 1 || (segments.length > 1 && ledgerSegments.length === 1 && segments.some(segment => parseLedgerMessage(segment).reason === "missing_expense_amount")))) {
    return { intent: "help", reason: "ambiguous_amount_scope", clarification: `有辨識到金額 ${formatMoney(firstAmount(normalized))}，但提到${purposes.length ? `「${purposes.join("、")}」` : "多個用途"}。請確認這是其中一筆還是合計；若為多筆，請分開說明每筆金額。` };
  }
  const missing = [];
  const hasDate = /今天|今日|昨天|昨日|前天|(?:\d{4}[年/-])?\d{1,2}[月/-]\d{1,2}[日號]?/.test(normalized);
  if (!hasDate) missing.push("日期（例如今天、昨天或 9 月 8 日）");
  if (!amountMatches.length || !firstAmount(normalized)) missing.push("金額");
  const purposeText = withoutDateOrTicker.replace(/\d+(?:\.\d+)?\s*(?:元|塊錢?|台幣|twd)?/gi, "")
    .replace(/今天|今日|昨天|昨日|前天|幫我|我們|我的?|請|記帳|記錄|一下|這筆|這次|總共|一共|花費|花了?|付了?|繳了?|買了?|支出|收入|共|了|錢|號|啊|喔|吧|呢|[\s，,。；;、]/g, "");
  if ((!purposeText && !parsed.ticker) || (parsed.intent !== "ledger" && !/missing_.*amount/.test(parsed.reason || ""))) missing.push("用途（例如停車費或晚餐）");
  if (missing.length) return { intent: "help", reason: "missing_fields", clarification: `還缺少：${missing.join("、")}。請補齊後重新說一次。` };
  if (parsed.intent !== "ledger") return { ...parsed, clarification: "用途或交易類型尚無法確認，請說明是收入、支出或投資，以及實際金額。" };
  parsed.note = compactNote(normalized.replace(/(?:\d{4}[年/-])?\d{1,2}[月/-]\d{1,2}[日號]?/g, ""));
  return parsed;
}

function voiceLedgerCandidate(parsed) {
  if (parsed?.intent === "ledger") return { entry: parsed, parser: "rules" };
  if (parsed?.intent === "ledger_batch" && parsed.entries?.length === 1) {
    return { entry: parsed.entries[0], parser: parsed.parser || "ai" };
  }
  if (parsed?.intent === "ledger_batch" && parsed.entries?.length > 1) return { entries: parsed.entries, parser: parsed.parser || "rules" };
  return { reason: parsed?.reason || "unrecognized", clarification: parsed?.clarification };
}

function voiceClarificationText(transcript, candidate) {
  return `我聽到：「${transcript}」\n\n${candidate.clarification || "請補充日期、用途與金額。"}\n這次沒有寫入帳本。`;
}

function voiceConfirmationText(transcript, entry) {
  if (Array.isArray(entry)) return `我聽到：「${transcript}」\n\n${batchReviewText(entry)}\n按「確認記帳」會一次寫入全部 ${entry.length} 筆；按「取消」全部取消。`;
  const date = taipeiDateParts(new Date(entry.occurredAt));
  const dateText = `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
  const details = [
    `我聽到：「${transcript}」`,
    "",
    `日期：${dateText}`,
    `類型：${ledgerTypeLabel(entry.type)}`,
    `分類：${entry.category || "未分類"}`,
    `金額：${formatMoney(entry.amount)}`
  ];
  if (entry.ticker) details.push(`標的：${entry.ticker}`);
  details.push(`備註：${entry.note || entry.category || "語音記帳"}`);
  details.push("", "請按「確認記帳」後才會寫入；若辨識錯誤請按「取消」並重新說一次。");
  return details.join("\n");
}

function stageVoiceBatch(store, userId, event, transcript, candidate, config) {
  const current = lineVoiceConfig(), preference = store.lineVoicePreference(userId);
  if (!current.enabled || (config.pilotMode ? store.linePendingInput(userId)?.type !== "voice_pilot" : !preference.enabled || preference.consentVersion !== current.consentVersion)) throw voiceError("voice_disabled", "語音同意已撤銷或處理已取消");
  return store.startLinePendingInput({ lineUserId: userId, type: "voice_confirmation", label: "多筆語音待確認", sourceMessageId: event.message.id,
    payload: { transcript, entries: candidate.entries, sourceMessageId: String(event.message.id), parser: candidate.parser,
      pilotMode: config.pilotMode, consentVersion: config.consentVersion } });
}

async function handleLineAudioEvent(event, options = {}) {
  const userId = event.source?.userId || "";
  const config = lineVoiceConfig();
  let replyText = "語音記帳暫時無法使用，請先用文字記帳。";
  let messages = null;
  let voiceStatus = "rejected";
  let pending = false;
  let transcript = "";
  let parser = null;

  if (!options.store || !userId) {
    replyText = "LINE 記帳後端尚未準備好，請稍後再試。";
  } else if (!config.enabled) {
    replyText = voiceFailureReply(voiceError("voice_disabled", "disabled"));
    voiceStatus = "disabled";
  } else if (event.message?.contentProvider?.type !== "line") {
    replyText = "目前只支援直接在 LINE 聊天室錄製或傳送的語音，這次沒有寫入帳本。";
    voiceStatus = "unsupported_provider";
  } else if (Number(event.message.duration || 0) > config.maxDurationSeconds * 1000) {
    replyText = `語音請控制在 ${config.maxDurationSeconds} 秒內，這次沒有寫入帳本。`;
    voiceStatus = "too_long";
  } else {
    const currentPending = options.store.linePendingInput(userId);
    if (currentPending?.type === "voice_confirmation" && currentPending.payload?.sourceMessageId === event.message.id) {
      transcript = currentPending.payload.transcript || "";
      parser = currentPending.payload.parser || "rules";
      replyText = voiceConfirmationText(transcript, currentPending.payload.entries || currentPending.payload.entry);
      messages = [voiceConfirmationMessage(replyText)];
      voiceStatus = "awaiting_confirmation";
      pending = true;
    } else if (options.store.lineSourceMessageHandled({ lineUserId: userId, sourceMessageId: event.message.id })) {
      replyText = "這段語音已經處理過，不會重複辨識或入帳。";
      voiceStatus = "duplicate";
    } else if (config.pilotMode && currentPending?.type !== "voice_pilot") {
      replyText = "目前語音記帳正在小規模測試。若你同意將下一段語音送往 OpenAI 轉成文字，請先輸入「啟用語音測試」；這段語音沒有下載、沒有轉錄，也沒有寫入帳本。";
      voiceStatus = "pilot_not_enabled";
    } else if (!config.pilotMode) {
      const preference = options.store.lineVoicePreference(userId);
      if (!preference.enabled || preference.consentVersion !== config.consentVersion) {
        replyText = `尚未啟用語音記帳，請先輸入「啟用語音記帳」閱讀說明並同意；這段語音沒有下載、沒有轉錄，也沒有寫入帳本。\n${voicePrivacyUrl()}`;
        voiceStatus = preference.enabled ? "consent_version_expired" : "consent_required";
      } else {
        const usage = options.store.consumeLineVoiceDailyAttempt({ lineUserId: userId, dailyLimit: config.dailyLimit });
        if (!usage.allowed) {
          replyText = `你今天的語音轉錄已達 ${config.dailyLimit} 次上限。這段語音沒有下載、沒有轉錄，也沒有寫入帳本；請改用文字記帳，明天（台灣時間）會重新計算。`;
          voiceStatus = "daily_limit_reached";
        } else {
          try {
            const audio = await downloadLineAudio(event.message.id, options);
            transcript = await transcribeLineAudio(audio, options);
            const candidate = voiceLedgerCandidate(parseVoiceLedgerTranscript(transcript));
            if (candidate.reason === "multiple_entries") {
              replyText = voiceClarificationText(transcript, candidate);
              voiceStatus = "multiple_entries";
            } else if (candidate.entries) {
              const staged = stageVoiceBatch(options.store, userId, event, transcript, candidate, config);
              replyText = `${canceledPrefix(staged.canceled)}${voiceConfirmationText(transcript, candidate.entries)}`;
              messages = [voiceConfirmationMessage(replyText)];
              parser = candidate.parser;
              voiceStatus = "awaiting_confirmation";
              pending = true;
            } else if (!candidate.entry) {
              replyText = voiceClarificationText(transcript, candidate);
              voiceStatus = "unrecognized";
            } else {
              parser = candidate.parser;
              const pendingResult = options.store.startLinePendingInput({
                lineUserId: userId,
                type: "voice_confirmation",
                label: "語音記帳待確認",
                sourceMessageId: event.message.id,
                payload: {
                  transcript,
                  entry: candidate.entry,
                  sourceMessageId: String(event.message.id || "").slice(0, 80),
                  durationMs: Number(event.message.duration || 0),
                  contentType: audio.contentType,
                  transcriberModel: config.model,
                  parser
                }
              });
              replyText = `${canceledPrefix(pendingResult.canceled)}${voiceConfirmationText(transcript, candidate.entry)}`;
              messages = [voiceConfirmationMessage(replyText)];
              voiceStatus = "awaiting_confirmation";
              pending = true;
            }
          } catch (error) {
            replyText = voiceFailureReply(error);
            voiceStatus = error.voiceCode || "failed";
          }
        }
      }
    } else {
      try {
        const audio = await downloadLineAudio(event.message.id, options);
        transcript = await transcribeLineAudio(audio, options);
        const candidate = voiceLedgerCandidate(parseVoiceLedgerTranscript(transcript));
        if (candidate.reason === "multiple_entries") {
          replyText = voiceClarificationText(transcript, candidate);
          voiceStatus = "multiple_entries";
        } else if (candidate.entries) {
          const staged = stageVoiceBatch(options.store, userId, event, transcript, candidate, config);
          replyText = `${canceledPrefix(staged.canceled)}${voiceConfirmationText(transcript, candidate.entries)}`;
          messages = [voiceConfirmationMessage(replyText)];
          parser = candidate.parser;
          voiceStatus = "awaiting_confirmation";
          pending = true;
        } else if (!candidate.entry) {
          replyText = voiceClarificationText(transcript, candidate);
          voiceStatus = "unrecognized";
        } else {
          parser = candidate.parser;
          const pendingResult = options.store.startLinePendingInput({
            lineUserId: userId,
            type: "voice_confirmation",
            label: "語音記帳待確認",
            sourceMessageId: event.message.id,
            payload: {
              transcript,
              entry: candidate.entry,
              sourceMessageId: String(event.message.id || "").slice(0, 80),
              durationMs: Number(event.message.duration || 0),
              contentType: audio.contentType,
              transcriberModel: config.model,
              parser
            }
          });
          replyText = `${canceledPrefix(pendingResult.canceled)}${voiceConfirmationText(transcript, candidate.entry)}`;
          messages = [voiceConfirmationMessage(replyText)];
          voiceStatus = "awaiting_confirmation";
          pending = true;
        }
      } catch (error) {
        replyText = voiceFailureReply(error);
        voiceStatus = error.voiceCode || "failed";
      }
    }
  }

  const result = await replyLineMessage(event.replyToken, messages || [{ type: "text", text: replyText }]);
  return {
    eventType: event.type,
    messageType: event.message.type,
    parsedIntent: pending ? "voice_confirmation" : "voice_help",
    ledgerType: null,
    ledgerCount: 0,
    parser: parser ? `voice_${parser}` : "voice",
    binding: null,
    command: null,
    commandDuplicate: false,
    pending,
    canceled: null,
    voiceStatus,
    transcriptPresent: Boolean(transcript),
    userId: userId ? "present" : "missing",
    ...result
  };
}

function reviewMessages(text, confirm = false) {
  const chunks = [];
  for (let offset = 0; offset < text.length; offset += 4000) chunks.push({ type: "text", text: text.slice(offset, offset + 4000) });
  if (confirm && chunks.length) chunks[chunks.length - 1].quickReply = { items: [
    { type: "action", action: { type: "message", label: "確認記帳", text: "確認記帳" } },
    { type: "action", action: { type: "message", label: "取消", text: "取消" } }
  ] };
  return chunks;
}

function statementReviewText(parsed) {
  if (!parsed.unresolved.length) return batchReviewText(parsed.entries);
  if (parsed.clarification) {
    const needsYear = parsed.clarification.rows.some(row => !row.date);
    const needsCurrency = parsed.clarification.rows.some(row => row.currency === "unknown");
    return [`已擷取 ${parsed.reviewLines.length} 筆，尚未入帳。`, ...parsed.reviewLines.map(line => line.split("\n待補：")[0]),
      "請先核對上列用途與金額。信用卡消費與繳卡費請勿重複計入。",
      needsYear ? "這批明細是哪一年？可直接回覆「全部為 2026 年」（請填實際年份）。" : "年份已補齊。",
      needsCurrency ? "金額是什麼幣別？可直接回覆「台幣」。目前只支援台幣，不會自動換匯。" : "金額以台幣計，不會自動換匯。",
      "補齊日期即代表確認上列明細，檢查無重複後會整批入帳；若有錯誤請先輸入「取消」。待補資料保留 30 分鐘。"].join("\n");
  }
  return [`已擷取 ${parsed.reviewLines.length} 筆明細，尚未入帳。`, ...parsed.reviewLines,
    "信用卡商家消費與繳卡費是不同項目；已記過的消費不要重複計入。",
    "資料尚待補充，本批全部不入帳。", ...parsed.unresolved,
    parsed.clarification ? "若這批明細只有年份／幣別待補，請回覆「圖片補充 西元年份 台幣」，例如：圖片補充 2026 台幣。請使用實際年份與幣別；30 分鐘內可補充，之後仍須核對並確認入帳。" : "請依各筆缺少的欄位補齊後重新提供明細。",
    "可輸入「取消」結束。"].join("\n");
}

function stageStatementReview(store, userId, parsed, sourceMessageId, commandId) {
  const duplicates = store.lineBatchDuplicateWarnings(userId, parsed.entries);
  parsed.unresolved.push(...duplicates);
  if (duplicates.length) parsed.clarification = null;
  store.clearLinePendingInput({ lineUserId: userId });
  if (!parsed.unresolved.length && parsed.entries.length) {
    store.startLinePendingInput({ lineUserId: userId, type: "batch_confirmation", label: "圖片明細確認", sourceMessageId: commandId,
      payload: { entries: parsed.entries, sourceMessageId, parser: "statement_image" } });
    return true;
  }
  if (parsed.clarification) store.startLinePendingInput({ lineUserId: userId, type: "image_clarification", label: "圖片年份／幣別待補", sourceMessageId: commandId,
    payload: { clarification: parsed.clarification, sourceMessageId, autoCommitAfterClarification: true } });
  return false;
}

async function handleStatementEvent(event, options) {
  const userId = event.source?.userId, store = options.store;
  const attemptId = event.message?.id;
  let startedAttempt = false;
  const ownsAttempt = () => {
    const current = store.linePendingInput(userId);
    return current?.type === "image_processing" && current.payload?.attemptId === attemptId;
  };
  const assertActive = () => {
    if (process.env.LINE_IMAGE_PARSER_ENABLED !== "1" || !store.lineImageConsent(userId) || !ownsAttempt()) {
      throw statementError("圖片處理已取消或停用，結果已捨棄，尚未入帳。");
    }
  };
  let replyText = "圖片記帳尚未啟用，請先輸入「啟用圖片記帳」。", pending = false;
  try {
    if (!store || !userId) throw statementError("圖片記帳後端尚未準備好。");
    if (event.source?.type !== "user") throw statementError("為保護明細隱私，請在與官方帳號的一對一聊天使用圖片記帳。");
    if (typeof attemptId !== "string" || !attemptId || attemptId.length > 80) throw statementError("圖片訊息編號不完整，請重新傳送。");
    if (process.env.LINE_IMAGE_PARSER_ENABLED !== "1" || !process.env.OPENAI_API_KEY || !lineChannelAccessToken()) throw statementError("圖片記帳功能尚未開放，請先使用文字記帳。");
    if (store.lineImageConsent(userId)) {
      if (store.linePendingInput(userId)) throw statementError("已有處理中或待確認項目，請先核對、確認或取消後再傳圖片。");
      if (!store.claimLineImageAttempt(userId, event.message.id)) throw statementError("這張圖片已處理過，或今日已達 10 次上限。請先查看先前回覆。");
      store.startLinePendingInput({ lineUserId: userId, type: "image_processing", label: "圖片辨識中", sourceMessageId: `image:${attemptId}`, payload: { attemptId } });
      startedAttempt = true;
      const image = await readStatementImage(event.message.id, { fetchImpl: options.fetchImpl || fetch });
      assertActive();
      if (store.lineSourceMessageHandled({ lineUserId: userId, sourceMessageId: `${image.hash}:1` })) throw statementError("這張圖片已經入帳，不會重複記錄。");
      const parsed = await parseStatementImage(image, { fetchImpl: options.fetchImpl || fetch });
      assertActive();
      pending = stageStatementReview(store, userId, parsed, image.hash, event.message.id);
      replyText = statementReviewText(parsed);
    }
  } catch (error) {
    if (startedAttempt && ownsAttempt()) store.clearLinePendingInput({ lineUserId: userId });
    replyText = error.statementSafe ? error.message : "圖片處理暫時失敗，尚未入帳，請稍後重試。";
  }
  const result = await replyLineMessage(event.replyToken, reviewMessages(replyText, pending));
  return { messageType: "image", parsedIntent: "statement_review", pending, ledgerCount: 0, ...result };
}

async function handleLineWebhook(rawBody, options = {}) {
  const body = parseLineWebhook(rawBody);
  const events = Array.isArray(body.events) ? body.events : [];
  const replies = [];
  for (const event of events) {
    if (event.type !== "message") continue;
    if (event.message?.type === "image") {
      replies.push(await handleStatementEvent(event, options));
      continue;
    }
    if (event.message?.type === "audio") {
      replies.push(await handleLineAudioEvent(event, options));
      continue;
    }
    if (event.message?.type !== "text") continue;
    const text = String(event.message.text || "");
    const userId = event.source?.userId || "";
    // Only signed, one-to-one pilot commands are consumed before parsing ledger entries.
    const trial = await require("./line-pilot").route(event, options.store, {
      voice: lineVoiceConfig(), image: lineReadiness().imageParserConfigured,
      voiceConfirmationMessage, voiceConfirmationText,
      reviewMessages, batchReviewText, voiceConsentMessage, cancelableTextMessage
    });
    if (trial) {
      replies.push({ messageType: "text", ledgerCount: 0, ...await replyLineMessage(event.replyToken, trial) });
      continue;
    }
    const imagePending = options.store && userId ? options.store.linePendingInput(userId) : null;
    if (/^圖片補充/.test(text.trim()) || (imagePending?.type === "image_clarification" && !parseLineCommand(text) && !["啟用圖片記帳", "同意並啟用圖片記帳", "停用圖片記帳"].includes(text.trim()))) {
      let reply, confirm = false, ledgerCount = 0, recordedEntries = [];
      try {
        if (!options.store || !userId || event.source?.type !== "user") throw statementError("請在與官方帳號的一對一聊天補充圖片資料。");
        if (process.env.LINE_IMAGE_PARSER_ENABLED !== "1" || !options.store.lineImageConsent(userId)) throw statementError("圖片記帳已停用，沒有變更待確認資料。");
        const pending = options.store.linePendingInput(userId);
        if (pending?.type !== "image_clarification") throw statementError("目前沒有待補充的圖片，可能已取消或超過 30 分鐘；請重新傳送。");
        const answer = parseStatementAnswer(text);
        if (!answer) throw statementError("目前正補充這批圖片。請直接回覆年份，例如「全部為 2026 年」，或幣別，例如「台幣」；也可輸入「取消」。原明細仍保留，尚未入帳。");
        const parsed = clarifyStatement(pending.payload.clarification, answer.year, answer.currency);
        confirm = stageStatementReview(options.store, userId, parsed, pending.payload.sourceMessageId, event.message.id);
        reply = statementReviewText(parsed);
        if (confirm && pending.payload.autoCommitAfterClarification === true) {
          const entries = options.store.confirmLineBatch(userId);
          ledgerCount = entries.length;
          recordedEntries = entries;
          confirm = false;
          reply = `補充完成，已整批入帳 ${entries.length} 筆。\n${batchReviewText(entries).split("\n").slice(1, -2).join("\n")}\n如有錯誤可輸入「按錯」。`;
        }
      } catch (error) { reply = error.statementSafe ? error.message : "圖片資料補充失敗，尚未入帳，請重新核對。"; }
      const messages = reviewMessages(reply, confirm);
      if (recordedEntries.length) {
        const months = [...new Set(recordedEntries.map(entry => {
          const date = taipeiDateParts(new Date(entry.occurredAt));
          return `${date.year}-${String(date.month).padStart(2, "0")}`;
        }))];
        // Keep the complete receipt and append summaries within LINE's five-message limit.
        for (const month of months.slice(0, Math.max(0, 5 - messages.length))) {
          messages.push(summaryFlexMessage(`已入帳 ${recordedEntries.length} 筆圖片明細`, "補充完成，已整批保存", options.store.lineLedgerSummary(userId, month)));
        }
      }
      replies.push({ messageType: "text", ledgerCount, pending: confirm, ...await replyLineMessage(event.replyToken, messages) });
      continue;
    }
    if (["啟用圖片記帳", "同意並啟用圖片記帳", "停用圖片記帳"].includes(text.trim())) {
      let reply = "圖片記帳後端尚未準備好。";
      if (options.store && userId) {
        if (text.trim() === "停用圖片記帳") {
          options.store.setLineImageConsent(userId, false);
          reply = "已停用圖片記帳，待確認內容已取消。";
        } else if (process.env.LINE_IMAGE_PARSER_ENABLED !== "1") reply = "圖片記帳功能尚未開放。";
        else if (text.trim() === "啟用圖片記帳") {
          options.store.startLinePendingInput({ lineUserId: userId, type: "image_consent", label: "圖片記帳同意", sourceMessageId: event.message.id });
          reply = "圖片會送往 OpenAI 辨識，請先遮住姓名、帳號、卡號與地址。原圖只在後端記憶體暫存；候選明細加密保存 30 分鐘，確認後才入帳並保存 1,095 天。每日最多 10 張，每張 8 MB、40 筆，只支援台幣整數金額。轉帳或信用卡繳款需釐清，避免重複計支出。可輸入「停用圖片記帳」撤銷，或「刪除全部資料」依確認流程刪除。\n同意請輸入「同意並啟用圖片記帳」；不同意請輸入「取消」。";
        } else if (options.store.linePendingInput(userId)?.type === "image_consent") {
          options.store.setLineImageConsent(userId, true);
          options.store.clearLinePendingInput({ lineUserId: userId });
          reply = "已啟用圖片記帳，請傳送清晰明細圖片（包含年份及日期），辨識後仍需確認才入帳。";
        } else reply = "請先輸入「啟用圖片記帳」閱讀說明。";
      }
      replies.push({ messageType: "text", ledgerCount: 0, ...await replyLineMessage(event.replyToken, [{ type: "text", text: reply }]) });
      continue;
    }
    let replyText = connectionReplyText();
    let ledgerResult = null;
    let bindingResult = null;
    let commandResult = null;
    const parsed = await parseIncomingMessage(text);
    if (parsed.intent === "command") {
      if (!options.store || !userId) {
        replyText = "LINE 記帳後端尚未準備好，請稍後再試。";
      } else {
        try {
          const prompt = pendingPrompt(parsed.command);
          if (parsed.command === "cancel_current") {
            const result = options.store.cancelCurrentLineInput({
              lineUserId: userId,
              sourceMessageId: event.message.id
            });
            commandResult = { command: parsed.command, result };
            replyText = cancelReplyText(result);
          } else if (parsed.command === "request_voice_consent" || (parsed.command === "enable_voice_pilot" && !lineVoiceConfig().pilotMode)) {
            const voice = lineVoiceConfig();
            if (!voice.enabled) {
              commandResult = { command: parsed.command, result: { kind: "disabled" } };
              replyText = "語音記帳目前尚未開放，這次不會下載語音、送往 OpenAI 或寫入帳本。";
            } else {
              const consentPending = options.store.startLinePendingInput({
                lineUserId: userId,
                type: "voice_consent",
                label: "語音記帳同意待確認",
                sourceMessageId: event.message.id,
                payload: { consentVersion: voice.consentVersion }
              });
              commandResult = {
                command: "request_voice_consent",
                voiceConsentRequest: true,
                pending: true,
                result: consentPending
              };
              replyText = voiceConsentText(voice);
            }
          } else if (parsed.command === "accept_voice_consent") {
            const voice = lineVoiceConfig();
            if (!voice.enabled || voice.pilotMode) {
              commandResult = { command: parsed.command, result: { kind: "disabled" } };
              replyText = "正式語音記帳目前尚未開放，沒有建立授權。";
            } else if (
              options.store.linePendingInput(userId)?.type !== "voice_consent"
              || options.store.linePendingInput(userId)?.payload?.consentVersion !== voice.consentVersion
            ) {
              commandResult = { command: parsed.command, result: { kind: "disclosure_required" } };
              replyText = "請先輸入「啟用語音記帳」閱讀完整說明，再按「同意並啟用」；目前沒有建立授權。";
            } else {
              const consent = options.store.enableLineVoice({
                lineUserId: userId,
                consentVersion: voice.consentVersion,
                sourceMessageId: event.message.id
              });
              commandResult = { command: parsed.command, result: consent };
              replyText = `已啟用語音記帳。之後可直接傳送語音，每日最多 ${voice.dailyLimit} 次；每筆仍須按「確認記帳」才會寫入。可隨時輸入「停用語音記帳」。`;
            }
          } else if (parsed.command === "disable_voice") {
            const disabled = options.store.disableLineVoice({
              lineUserId: userId,
              sourceMessageId: event.message.id
            });
            commandResult = { command: parsed.command, result: disabled };
            replyText = "已停用語音記帳。之後收到的語音不會下載或送往 OpenAI；既有帳目不受影響。";
          } else if (parsed.command === "enable_voice_pilot") {
            const voice = lineVoiceConfig();
            if (!voice.enabled) {
              commandResult = { command: parsed.command, result: { kind: "disabled" } };
              replyText = "語音測試目前尚未開放，這次不會下載語音、送往 OpenAI 或寫入帳本。";
            } else if (!voice.pilotMode) {
              commandResult = { command: parsed.command, result: { kind: "not_required" } };
              replyText = "語音記帳目前已開放，不需要另行啟用；傳送語音後仍須按「確認記帳」才會寫入。";
            } else {
              const pending = options.store.startLinePendingInput({
                lineUserId: userId,
                type: "voice_pilot",
                label: "語音測試授權",
                sourceMessageId: event.message.id
              });
              commandResult = { command: parsed.command, pending: true, result: pending };
              replyText = [
                `${canceledPrefix(pending.canceled)}已啟用一次語音測試，請在 30 分鐘內傳送下一段語音。`,
                "該語音會從 LINE 下載到後端記憶體並送往 OpenAI 轉成文字；原始音訊不寫入磁碟。",
                "系統只會建立待確認資料，必須再按「確認記帳」才會寫入帳本；辨識錯誤可按「取消」。"
              ].join("\n");
            }
          } else if (parsed.command === "confirm_current") {
            const pending = options.store.linePendingInput(userId);
            const payload = pending?.type === "voice_confirmation" ? pending.payload : null;
            if (pending?.type === "voice_confirmation" && payload?.entries) {
              if (event.source?.type !== "user") throw new Error("請在一對一聊天確認語音明細。");
              const entries = options.store.confirmLineVoiceBatch(userId);
              ledgerResult = { entries, summary: options.store.lineLedgerSummary(userId), parser: "voice_rules" };
              replyText = batchSummaryReplyText(entries, ledgerResult.summary);
            } else if (pending?.type === "batch_confirmation") {
              try {
                if (pending.payload?.parser === "statement_image" && event.source?.type !== "user") throw new Error("請在與官方帳號的一對一聊天確認圖片明細。");
                const entries = options.store.confirmLineBatch(userId);
                ledgerResult = { entries, summary: options.store.lineLedgerSummary(userId), parser: pending.payload.parser };
                replyText = batchSummaryReplyText(entries, ledgerResult.summary);
              } catch (error) {
                replyText = error.statusCode === 409 ? "這批明細已有重複紀錄，本次未新增任何帳目。請取消後核對重傳。"
                  : pending.payload?.parser === "statement_image" ? "這批圖片明細無法確認，可能已停用、逾期、重複或不在一對一聊天，尚未入帳。請取消後重新核對。" : error.message;
              }
            } else if (pending?.type === "image_clarification") {
              replyText = "圖片尚缺年份／幣別，請先回覆「圖片補充 西元年份 台幣」，補齊後核對預覽再確認；目前未入帳。";
            } else if (!payload?.entry || !payload.sourceMessageId) {
              replyText = "目前沒有待確認的記帳。請先傳送明細或語音。";
              commandResult = { command: parsed.command, result: { kind: "none" } };
            } else {
              try {
                const entry = options.store.addLineLedgerEntry({
                  lineUserId: userId,
                  ...payload.entry,
                  source: {
                    platform: "line",
                    parser: `voice_${payload.parser || "rules"}`,
                    messageId: payload.sourceMessageId,
                    messageText: payload.transcript,
                    replyToken: event.replyToken ? "present" : "missing",
                    voice: {
                      durationMs: payload.durationMs || 0,
                      contentType: payload.contentType || "",
                      transcriberModel: payload.transcriberModel || ""
                    }
                  }
                });
                options.store.clearLinePendingInput({ lineUserId: userId });
                options.store.markLineUndoTarget({ lineUserId: userId, entries: [entry] });
                const summary = options.store.lineLedgerSummary(userId);
                commandResult = { command: parsed.command, result: { entry }, summary };
                replyText = summaryReplyText(entry, summary);
              } catch (error) {
                if (error.statusCode !== 409) throw error;
                options.store.clearLinePendingInput({ lineUserId: userId });
                commandResult = { command: parsed.command, result: { duplicate: true } };
                replyText = "這段語音已經記錄過，不會重複入帳。";
              }
            }
          } else if (parsed.command === "request_delete_matching") {
            const canceled = options.store.clearLinePendingInput({ lineUserId: userId });
            const search = options.store.lineDeleteCandidates({
              lineUserId: userId,
              query: parsed.query,
              dateKey: deleteDateKey(parsed.dateScope),
              limit: 5
            });
            if (!search.candidates.length) {
              commandResult = { command: parsed.command, result: { kind: "none" }, candidates: [] };
              const dateText = parsed.dateScope === "today" ? "今天" : parsed.dateScope === "yesterday" ? "昨天" : "最近 90 天";
              replyText = `${canceledPrefix(canceled)}找不到${dateText}符合「${parsed.query}」的記帳，沒有刪除任何資料。請換更明確的用途、分類或標的名稱。`;
            } else {
              const pendingType = search.candidates.length === 1 ? "delete_confirmation" : "delete_candidates";
              const pending = options.store.startLinePendingInput({
                lineUserId: userId,
                type: pendingType,
                label: search.candidates.length === 1 ? "指定刪除待確認" : "指定刪除候選",
                sourceMessageId: event.message.id,
                payload: {
                  query: parsed.query,
                  dateKey: search.dateKey,
                  total: search.total,
                  candidates: search.candidates
                }
              });
              commandResult = {
                command: parsed.command,
                pending: true,
                result: pending,
                candidates: search.candidates,
                deleteConfirmation: search.candidates.length === 1
              };
              replyText = search.candidates.length === 1
                ? deleteConfirmationText(search.candidates[0])
                : [
                    `找到 ${search.total} 筆符合「${parsed.query}」的記帳${search.total > search.candidates.length ? "，先列出最近 5 筆" : ""}：`,
                    ...search.candidates.map((entry, index) => deleteCandidateLine(entry, index + 1)),
                    "",
                    "請選擇要刪除的編號；選擇後仍需再次確認，現在尚未刪除。"
                  ].join("\n");
            }
          } else if (parsed.command === "select_delete_candidate") {
            const current = options.store.linePendingInput(userId);
            const candidates = current?.type === "delete_candidates" && Array.isArray(current.payload?.candidates)
              ? current.payload.candidates
              : [];
            const selected = candidates[Number(parsed.index) - 1] || null;
            if (!selected) {
              commandResult = {
                command: parsed.command,
                pending: Boolean(candidates.length),
                result: { kind: candidates.length ? "invalid_selection" : "none" },
                candidates
              };
              replyText = candidates.length
                ? `請選擇第 1 到第 ${candidates.length} 筆；目前沒有刪除任何資料。`
                : "目前沒有待選擇的刪除候選，請先輸入例如「刪除晚餐」。";
            } else {
              const pending = options.store.startLinePendingInput({
                lineUserId: userId,
                type: "delete_confirmation",
                label: "指定刪除待確認",
                sourceMessageId: event.message.id,
                payload: {
                  query: current.payload.query,
                  dateKey: current.payload.dateKey,
                  candidates: [selected]
                }
              });
              commandResult = {
                command: parsed.command,
                pending: true,
                result: pending,
                candidates: [selected],
                deleteConfirmation: true
              };
              replyText = deleteConfirmationText(selected);
            }
          } else if (parsed.command === "confirm_delete_selected") {
            const current = options.store.linePendingInput(userId);
            const selected = current?.type === "delete_confirmation" ? current.payload?.candidates?.[0] : null;
            if (!selected?.id || !selected.updatedAt) {
              commandResult = { command: parsed.command, result: { kind: "none" } };
              replyText = "目前沒有待確認的指定刪除項目，沒有刪除任何資料。";
            } else {
              const result = options.store.deleteSelectedLineLedgerEntry({
                lineUserId: userId,
                entryId: selected.id,
                expectedUpdatedAt: selected.updatedAt,
                sourceMessageId: event.message.id
              });
              options.store.clearLinePendingInput({ lineUserId: userId });
              const summary = options.store.lineLedgerSummary(userId);
              commandResult = { command: parsed.command, result, summary };
              replyText = result.entry
                ? ["已刪除指定記帳", entryReplyText(result.entry), ...compactSummaryLines(summary), "回到網頁按「重新整理」即可同步最新結果。"].join("\n")
                : "這筆記帳已不存在或在確認前被修改，因此沒有刪除任何資料。請重新搜尋後再選擇。";
            }
          } else if (prompt) {
            const pending = options.store.startLinePendingInput({
              lineUserId: userId,
              type: prompt.type,
              label: prompt.label,
              sourceMessageId: event.message.id
            });
            commandResult = { command: parsed.command, pending: true, result: pending };
            replyText = `${canceledPrefix(pending.canceled)}${prompt.text}\n若要結束，請按「取消」或輸入「取消／按錯」。`;
          } else if (parsed.command === "confirm_delete_all") {
            const deleted = options.store.deleteLineUserData({ lineUserId: userId });
            commandResult = { command: parsed.command, deleted };
            replyText = `已刪除全部 LINE 財務資料。\n記帳 ${deleted.ledgerEntries} 筆、ETF 部位 ${deleted.holdings} 筆、網頁綁定 ${deleted.bindings} 筆。`;
          } else if (parsed.command === "details") {
            const canceled = options.store.clearLinePendingInput({ lineUserId: userId });
            const summary = options.store.lineLedgerSummary(userId);
            const entries = options.store.lineLedgerEntries(userId, summary.month, 8);
            commandResult = { command: parsed.command, entries, summary };
            replyText = `${canceledPrefix(canceled)}${detailsReplyText(entries, summary)}`;
          } else {
            const canceled = options.store.clearLinePendingInput({ lineUserId: userId });
            const isDelete = parsed.command.startsWith("delete");
            const isIndexed = parsed.command.endsWith("indexed");
            const result = isDelete
              ? isIndexed
                ? options.store.deleteIndexedLineLedgerEntry({ lineUserId: userId, index: parsed.index, sourceMessageId: event.message.id })
                : options.store.deleteLastLineLedgerEntry({ lineUserId: userId, sourceMessageId: event.message.id })
              : isIndexed
                ? options.store.updateIndexedLineLedgerEntry({ lineUserId: userId, index: parsed.index, amount: parsed.amount, sourceMessageId: event.message.id })
                : options.store.updateLastLineLedgerEntry({ lineUserId: userId, amount: parsed.amount, sourceMessageId: event.message.id });
            options.store.markLineUndoTarget({ lineUserId: userId, entries: [] });
            const summary = options.store.lineLedgerSummary(userId);
            commandResult = { command: parsed.command, result, summary };
            replyText = `${canceledPrefix(canceled)}${mutationReplyText(parsed.command, result, summary)}`;
          }
        } catch (error) {
          replyText = error.message || "記帳指令處理失敗，請稍後再試。";
        }
      }
    } else if (parsed.intent === "binding") {
      if (!options.store || !userId) {
        replyText = "目前無法確認你的 LINE 身分，請稍後再試。";
      } else {
        try {
          bindingResult = options.store.bindLineReport({ lineUserId: userId, code: parsed.code });
          options.store.clearLinePendingInput({ lineUserId: userId });
          replyText = "綁定成功。之後在 LINE 記錄的收入、支出與 ETF 投資，會同步到這份網頁報告。";
        } catch (error) {
          replyText = error.message || "綁定失敗，請回到網頁重新產生綁定碼。";
        }
      }
    } else if (["ledger_batch", "batch_review"].includes(parsed.intent)) {
      if (!options.store || !userId) replyText = "LINE 記帳後端尚未準備好，請稍後再試。";
      else if (options.store.lineSourceMessageHandled({ lineUserId: userId, sourceMessageId: event.message.id })) replyText = "這則明細已處理過，請查看先前的待確認內容或已入帳紀錄。";
      else {
        options.store.clearLinePendingInput({ lineUserId: userId });
        const unresolved = parsed.unresolved || [];
        replyText = batchReviewText(parsed.entries, unresolved);
        if (!unresolved.length && parsed.entries.length) {
          options.store.startLinePendingInput({ lineUserId: userId, type: "batch_confirmation", label: "多筆明細確認", sourceMessageId: event.message.id,
            payload: { entries: parsed.entries, sourceMessageId: event.message.id, parser: parsed.parser || "ai" } });
          commandResult = { pending: true };
        }
      }
    } else if (parsed.intent === "ledger") {
      if (!options.store || !userId) {
        replyText = "LINE 記帳後端尚未準備好，請稍後再試。";
      } else {
        try {
          const entry = options.store.addLineLedgerEntry({
            lineUserId: userId,
            type: parsed.type,
            amount: parsed.amount,
            category: parsed.category,
            ticker: parsed.ticker,
            note: parsed.note,
            occurredAt: parsed.occurredAt,
            profilePatch: parsed.profilePatch,
            source: {
              platform: "line",
              messageId: event.message.id,
              messageText: text,
              replyToken: event.replyToken ? "present" : "missing"
            }
          });
          options.store.clearLinePendingInput({ lineUserId: userId });
          options.store.markLineUndoTarget({ lineUserId: userId, entries: [entry] });
          const summary = options.store.lineLedgerSummary(userId);
          ledgerResult = { entry, summary };
          replyText = summaryReplyText(entry, summary);
        } catch (error) {
          if (error.statusCode !== 409) throw error;
          const summary = options.store.lineLedgerSummary(userId);
          replyText = [
            "這筆 LINE 訊息已經記錄過，不會重複入帳。",
            `${summary.month} 月統計`,
            `總收入：${formatMoney(summary.income)}`,
            `投資流入：${formatMoney(summary.investmentIncome)}`,
            `總支出：${formatMoney(summary.expense)}`,
            `投資總額：${formatMoney(summary.investment)}`,
            `剩餘現金流：${formatMoney(summary.remaining)}`
          ].join("\n");
        }
      }
    } else if (parsed.intent === "help" && options.store && userId && ["missing_expense_amount", "missing_income_amount", "missing_investment_details", "unrealized_investment_gain"].includes(parsed.reason)) {
      const promptType = parsed.reason === "missing_expense_amount"
        ? "expense"
        : parsed.reason === "missing_income_amount"
          ? "income"
          : "investment";
      const label = promptType === "expense" ? "支出" : promptType === "income" ? "收入" : "ETF／股票交易";
      const pending = options.store.startLinePendingInput({
        lineUserId: userId,
        type: promptType,
        label,
        sourceMessageId: event.message.id
      });
      commandResult = { command: `prompt_${promptType}`, pending: true, result: pending };
      replyText = `${canceledPrefix(pending.canceled)}${helpReplyText(parsed.reason)}`;
    } else if (!/測試|test|hello|hi|嗨|哈囉/i.test(text)) {
      replyText = helpReplyText(parsed.reason);
    }
    let messages = [{ type: "text", text: replyText }];
    if (ledgerResult?.summary) {
      const recorded = ledgerResult.entry || ledgerResult.entries?.[0];
      const title = ledgerResult.entries?.length > 1 ? `已記錄 ${ledgerResult.entries.length} 筆` : `已記錄${ledgerTypeLabel(recorded?.type)}`;
      const subtitle = ledgerResult.entries?.length > 1
        ? ledgerResult.entries.map((entry) => `${entry.note || entry.category} ${formatMoney(entry.amount)}`).join("、").slice(0, 100)
        : `${recorded?.note || recorded?.category || ""} ${formatMoney(recorded?.amount)}`;
      messages = [summaryFlexMessage(title, subtitle, ledgerResult.summary)];
    } else if (commandResult?.summary && commandResult?.result?.entry) {
      const actionTitle = commandResult.command === "confirm_current"
        ? "已確認語音記帳"
        : commandResult.command.includes("delete")
          ? "已刪除記帳"
          : "已修改記帳";
      messages = [summaryFlexMessage(actionTitle, entryReplyText(commandResult.result.entry), commandResult.summary, false)];
    } else if (commandResult?.deleteConfirmation) {
      messages = [deleteConfirmationMessage(replyText)];
    } else if (commandResult?.candidates?.length) {
      messages = [deleteCandidateMessage(replyText, commandResult.candidates)];
    } else if (commandResult?.voiceConsentRequest) {
      messages = [voiceConsentMessage(lineVoiceConfig())];
    } else if (commandResult?.pending) {
      messages = [cancelableTextMessage(replyText)];
    }
    if (["batch_review", "ledger_batch"].includes(parsed.intent)) messages = reviewMessages(replyText, Boolean(commandResult?.pending));
    const result = await replyLineMessage(event.replyToken, messages);
    replies.push({
      eventType: event.type,
      messageType: event.message.type,
      parsedIntent: parsed.intent,
      ledgerType: ledgerResult?.entry?.type || commandResult?.result?.entry?.type || null,
      ledgerCount: ledgerResult?.entries?.length || (ledgerResult?.entry || commandResult?.result?.entry ? 1 : 0),
      parser: ledgerResult?.parser || (commandResult?.command === "confirm_current" ? "voice" : "rules"),
      binding: bindingResult ? "linked" : null,
      command: commandResult?.command || null,
      commandDuplicate: Boolean(commandResult?.result?.duplicate),
      pending: Boolean(commandResult?.pending),
      candidateCount: commandResult?.candidates?.length || 0,
      canceled: commandResult?.result?.canceled?.label || commandResult?.result?.kind || null,
      userId: event.source?.userId ? "present" : "missing",
      ...result
    });
  }
  return { receivedEvents: events.length, replies };
}

module.exports = {
  handleLineWebhook,
  lineReadiness,
  parseBindingMessage,
  parseIncomingMessage,
  parseMultilineLedger,
  batchReviewText,
  statementReviewText,
  parseLineCommand,
  parseLedgerMessage,
  parseVoiceLedgerTranscript,
  parseLedgerMessageWithAi,
  summaryFlexMessage,
  verifyLineSignature
};
