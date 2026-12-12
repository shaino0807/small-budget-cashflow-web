"use strict";
const fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto");
const guides=require("./line-guides");
const sha=x=>crypto.createHash("sha256").update(x).digest("hex");
const invite={digest:"4247a9f607aa0d69f81797961ab0e2e21b4f6c9ff6bcf8aec1ace97ff8093c5f",until:Date.parse("2026-12-20T00:00:00+08:00")};
const asText=text=>[{type:"text",text}];
const dir=()=>{
  const data=process.env.CUSTOMER_DATA_DIR;
  if(!data || !path.isAbsolute(data))throw Error("Missing persistent pilot directory");
  return path.join(data,"line-private-menu");
};
function read(name) {
  try { return JSON.parse(fs.readFileSync(path.join(dir(),name),"utf8")); }
  catch(e){ if(e.code==="ENOENT")return null; throw e; }
}
function write(name,value) {
  const target=path.join(dir(),name), tmp=target+"."+crypto.randomUUID();
  fs.writeFileSync(tmp,JSON.stringify(value),{mode:0o600,flag:"wx"});
  fs.renameSync(tmp,target);
}
function menuId(id) {
  if(!/^richmenu-[a-f0-9]{32}$/.test(id))throw Error("Invalid LINE menu ID");
  return id;
}
async function api(route,method="GET",body,optional=false) {
  const token=process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if(!token)throw Error("LINE unavailable");
  const image=route.endsWith("/content");
  const headers={Authorization:"Bearer "+token};
  if(body)headers["Content-Type"]=image?"image/png":"application/json";
  const res=await fetch((image?"https://api-data.line.me":"https://api.line.me")+"/v2/bot/"+route,{
    method,headers,body:body && !image?JSON.stringify(body):body,redirect:"error",signal:AbortSignal.timeout(7000)
  });
  if(optional && res.status===404)return null;
  if(!res.ok)throw Error("LINE "+method+" "+route.split("/")[0]+" HTTP "+res.status);
  if(image && method==="GET")return Buffer.from(await res.arrayBuffer());
  const raw=await res.text();
  return raw?JSON.parse(raw):{};
}
async function current(who) {
  const result=await api("user/"+who+"/richmenu","GET",undefined,true);
  return result===null?null:menuId(result.richMenuId);
}
function matches(a,b) {
  return a.name===b.name && a.chatBarText===b.chatBarText && a.selected===b.selected &&
    a.size.width===b.size.width && a.size.height===b.size.height && a.areas.length===4 &&
    a.areas.every(({bounds,action},i)=>Object.entries(b.areas[i].bounds).every(([k,v])=>bounds[k]===v)
      && action.type==="message" && action.text===b.areas[i].action.text);
}
async function prepare() {
  fs.mkdirSync(dir(),{recursive:true,mode:0o700});
  const image=fs.readFileSync(path.join(__dirname,"assets","line-pilot.png"));
  if(image.length>1000000 || image.readUInt32BE(16)!==2500 || image.readUInt32BE(20)!==843)throw Error("Unexpected pilot image");
  const definition=guides.menu("Cashflow private 4 "+sha(image).slice(0,16));
  const before=await current("all");
  await api("richmenu/validate","POST",definition);
  const sample={month:"2026-12",hasData:true,income:35000,investmentIncome:0,expense:22000,investment:0,remaining:13000,etfPositions:[]};
  const messages=[...guides.commands].filter(k=>!["怎麼用","記帳教學","查看待處理"].includes(k))
    .map(k=>guides.render(k,{voice:true,image:true,summary:sample}));
  messages.push(guides.render("本月摘要",{summary:{hasData:false}}));
  for(let i=0;i<messages.length;i+=5)await api("message/validate/reply","POST",{messages:messages.slice(i,i+5)});
  const {richmenus}=await api("richmenu/list");
  const existing=richmenus.find(m=>matches(m,definition));
  const id=menuId(existing?.richMenuId || (await api("richmenu","POST",definition)).richMenuId);
  if(before===id)throw Error("Pilot must never be the default");
  const content="richmenu/"+id+"/content";
  let bytes=existing?await api(content,"GET",undefined,true):null;
  if(!bytes){
    await api(content,"POST",image);
    bytes=await api(content);
  }
  if(sha(bytes)!==sha(image))throw Error("Pilot image verification failed");
  if(!matches(await api("richmenu/"+id),definition))throw Error("Pilot layout mismatch");
  if(await current("all")!==before)throw Error("Default changed during preparation");
  write("menu.json",{id});
  return {scope:"private-pilot",imageVerified:true,defaultUnchanged:true,flexValidated:true,reused:!!existing};
}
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
let busy=false;
async function change(uid,identity,claim,enable) {
  if(busy)return asText("正在確認選單，請稍後再試。");
  busy=true;
  try {
    const id=menuId(read("menu.json")?.id);
    const previous=await current(uid);
    if(!claim) {
      if(previous===id)throw Error("Untracked existing link");
      claim={identity,previous,active:false};
      fs.writeFileSync(path.join(dir(),"claim.json"),JSON.stringify(claim),{flag:"wx",mode:0o600});
    }
    const target=enable?id:claim.previous;
    if(previous!==target){
      if(previous!==(enable?claim.previous:id))return asText("你的個人選單已變更，這次沒有覆蓋。");
      const route="user/"+uid+"/richmenu";
      if(target)await api(route+"/"+menuId(target),"POST");
      else await api(route,"DELETE");
      if(await current(uid)!==target)throw Error("Link not confirmed");
    }
    write("claim.json",{...claim,active:enable});
    console.log(enable?"LINE pilot: personal menu verified":"LINE pilot: original menu restored");
    return enable?[...asText("四格選單已啟用。看不到時請重新進入聊天室。想還原可輸入「切回原選單」。"),guides.render("教學")]:
      asText("已切回原選單。日後可輸入「恢復四格」再次使用。");
  }finally{busy=false;}
}
async function route(event,store,h,invitation=invite) {
  const input=event.message.text.trim(), pair=input.startsWith("四格試用");
  const toggle=["切回原選單","恢復四格"].includes(input);
  if(!pair && !toggle && !guides.commands.has(input))return null;
  const uid=event.source?.userId;
  if(event.source?.type!=="user" || !/^U[0-9a-f]{32}$/.test(uid))return pair?asText("請在官方帳號的私人聊天室操作。"):null;
  if(!process.env.CUSTOMER_DATA_DIR || !process.env.LINE_CHANNEL_SECRET)return pair?asText("試用尚未準備好。"):null;
  let owner=false;
  try{
    const identity=crypto.createHmac("sha256",process.env.LINE_CHANNEL_SECRET).update("pilot:"+uid).digest("hex");
    const claim=read("claim.json");
    owner=claim?.identity===identity;
    if(pair){
      const code=input.match(/^四格試用\s*([a-f0-9]{32})$/i)?.[1];
      if(!code || sha(code.toLowerCase())!==invitation.digest || Date.now()>=invitation.until || (claim&&!owner))
        return asText("試用碼無效、已使用或已到期。");
      if(event.deliveryContext?.isRedelivery)return asText("請查看目前的選單。");
      if(owner && !claim.active)return asText("此帳號已配對。需要時請輸入「恢復四格」。");
      return await change(uid,identity,claim,true);
    }
    if(!owner)return null;
    if(toggle) {
      if(event.deliveryContext?.isRedelivery)return asText("請查看目前的選單。");
      return await change(uid,identity,claim,input==="恢復四格");
    }
    if(!claim.active)return null;
    const pending=store.linePendingInput(uid);
    if(input==="查看待處理")return resume(pending,h);
    const voice=h.voice.enabled && !!process.env.LINE_CHANNEL_ACCESS_TOKEN;
    const pref=voice?store.lineVoicePreference(uid):{};
    const message=guides.render(input,{voice,image:h.image,pending:!!pending,pilot:h.voice.pilotMode,
      voiceReady:h.voice.pilotMode?pending?.type==="voice_pilot":pref.enabled && pref.consentVersion===h.voice.consentVersion,
      imageReady:h.image && store.lineImageConsent(uid),
      summary:["本月摘要","ETF 配置"].includes(input)?store.lineLedgerSummary(uid):null});
    return pending?[message,pendingNotice(pending)]:[message];
  }catch(e){
    console.error("LINE private menu: request not confirmed");
    if(!pair && !owner)return null;
    return asText(pair||toggle?"尚未確認選單切換。請稍後重試，已配對可輸入「恢復四格」。":"暫時無法讀取教學，請稍後再試。");
  }
}
module.exports={prepare,route};
