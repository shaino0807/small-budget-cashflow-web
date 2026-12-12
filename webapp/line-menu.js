"use strict";
const guides=require("./line-guides");
const asText=text=>[{type:"text",text}];
function pendingNotice(pending) {
  return {type:"text",text:"「"+pending.label+"」仍保留。請先核對或取消，再開始另一筆。",
    quickReply:{items:["查看待處理","取消"].map(label=>({type:"action",action:{type:"message",label,text:label}}))}};
}
function resume(p,h) {
  if(!p)return asText("目前沒有待處理項目。");
  if(p.type==="voice_confirmation")return [h.voiceConfirmationMessage(h.voiceConfirmationText(p.payload.transcript||"",p.payload.entries||p.payload.entry))];
  if(p.type==="batch_confirmation")return h.reviewMessages(h.batchReviewText(p.payload.entries),true);
  if(p.type==="voice_consent")return [h.voiceConsentMessage(h.voice)];
  const instruction={image_clarification:"請回覆圖片缺少的年份或幣別。",image_consent:"請回到先前的圖片說明，閱讀後決定是否同意。",voice_pilot:"請在原期限內傳送語音。",income:"請輸入收入用途和金額。",expense:"請輸入支出用途和金額。",investment:"請輸入買入、配息或賣出明細。"};
  return [h.cancelableTextMessage(p.label+"\n"+(instruction[p.type]||"請回到先前訊息核對，或輸入「取消」。"))];
}

// Route exact navigation words before parsing ledger input. No invitation or role is required.
async function route(event,store,h) {
  const input=String(event.message?.text || "").trim();
  if(!guides.commands.has(input))return null;
  const uid=event.source?.userId;
  if(event.source?.type!=="user" || !uid)return asText("請在與官方帳號的一對一聊天使用現金流選單。");
  try {
    const pending=store.linePendingInput(uid);
    if(input==="查看待處理")return resume(pending,h);
    const voice=h.voice.enabled && !!process.env.LINE_CHANNEL_ACCESS_TOKEN;
    const pref=voice?store.lineVoicePreference(uid):{};
    const message=guides.render(input,{voice,image:h.image,pending:!!pending,pilot:h.voice.pilotMode,
      voiceReady:h.voice.pilotMode?pending?.type==="voice_pilot":pref.enabled && pref.consentVersion===h.voice.consentVersion,
      imageReady:h.image && store.lineImageConsent(uid),
      summary:["本月摘要","ETF 配置"].includes(input)?store.lineLedgerSummary(uid):null});
    return pending?[message,pendingNotice(pending)]:[message];
  } catch {
    console.error("LINE guide unavailable");
    return asText("暫時無法讀取選單，請稍後再試。這次沒有新增帳目。");
  }
}
module.exports={route};
