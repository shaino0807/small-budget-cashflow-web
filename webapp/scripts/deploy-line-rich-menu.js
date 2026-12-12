"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const guides = require("../line-guides");
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex");

function menuId(value) {
  if (!/^richmenu-[0-9a-f]{32}$/.test(value)) throw Error("Invalid rich menu identifier");
  return value;
}
async function api(route, method="GET", body, optional=false) {
  const content = route.endsWith("/content");
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) throw Error("Missing LINE channel access token");
  const headers = {Authorization:"Bearer "+token};
  if (body) headers["Content-Type"] = content ? "image/png" : "application/json";
  const response = await fetch((content ? "https://api-data.line.me" : "https://api.line.me")+"/v2/bot/"+route,{
    method,headers,body:body && !content ? JSON.stringify(body) : body,
    redirect:"error",signal:AbortSignal.timeout(6500)
  });
  if (optional && response.status===404) return null;
  if (!response.ok) throw Error("LINE "+method+" "+route.split("/")[0]+" HTTP "+response.status);
  if (content && method==="GET") return Buffer.from(await response.arrayBuffer());
  const raw = await response.text();
  return raw ? JSON.parse(raw) : {};
}
async function current() {
  const result = await api("user/all/richmenu","GET",undefined,true);
  return result===null ? null : menuId(result.richMenuId);
}
function matches(menu, expected) {
  return menu.name===expected.name && menu.chatBarText===expected.chatBarText &&
    menu.selected===expected.selected && menu.size.width===expected.size.width &&
    menu.size.height===expected.size.height && menu.areas.length===4 &&
    menu.areas.every(({bounds,action},i) =>
      Object.entries(expected.areas[i].bounds).every(([k,v])=>bounds[k]===v) &&
      action.type==="message" && action.text===expected.areas[i].action.text);
}
function samples() {
  const summary={month:"2026-12",hasData:true,income:35000,investmentIncome:0,expense:22000,investment:0,remaining:13000,etfPositions:[]};
  const cards=[...guides.commands].filter(k=>!["怎麼用","記帳教學","查看待處理"].includes(k))
    .map(k=>guides.render(k,{voice:true,image:true,summary}));
  cards.push(guides.render("本月摘要",{summary:{hasData:false}}),guides.render("記帳"));
  return cards;
}
async function deploy({dryRun=false}={}) {
  const image = fs.readFileSync(path.join(__dirname,"../assets/line-rich-menu.png"));
  if(image.length>1000000 || image.toString("hex",0,8)!=="89504e470d0a1a0a" ||
    image.readUInt32BE(16)!==2500 || image.readUInt32BE(20)!==843) throw Error("Invalid four-grid PNG");
  const imageSha256=hash(image);
  const revision=hash(JSON.stringify(guides.menu("four-grid"))+imageSha256).slice(0,16);
  const definition=guides.menu("小資現金流 四格 "+revision);
  if(dryRun)return {ok:true,dryRun:true,richMenu:definition,imageBytes:image.length,imageSha256};
  const root=process.env.CUSTOMER_DATA_DIR;
  if(!root || !path.isAbsolute(root))throw Error("A persistent directory is required");
  const state=path.join(root,"line-default-"+revision+".json");
  const before=await current();
  // If an operator restored a different default, never overwrite it on restart.
  const record=fs.existsSync(state)?JSON.parse(fs.readFileSync(state,"utf8")):null;
  if(record && before!==record.target && (record.verified || before!==record.previous))
    throw Error("Default was changed externally, preserving it");
  await api("richmenu/validate","POST",definition);
  const cards=samples();
  for(let i=0;i<cards.length;i+=5) await api("message/validate/reply","POST",{messages:cards.slice(i,i+5)});
  const {richmenus}=await api("richmenu/list");
  const candidates=richmenus.filter(m=>matches(m,definition));
  const existing=candidates.find(m=>m.richMenuId===before) || candidates[0];
  if(record && existing?.richMenuId!==record.target)throw Error("Saved menu missing or changed");
  const id=menuId(existing?.richMenuId || (await api("richmenu","POST",definition)).richMenuId);
  const content="richmenu/"+id+"/content";
  let bytes=existing?await api(content,"GET",undefined,true):null;
  if(!bytes){
    if(before===id)throw Error("Cannot upload over current default");
    await api(content,"POST",image);
    bytes=await api(content);
  }
  if(hash(bytes)!==imageSha256)throw Error("Image verification failed");
  const remote=await api("richmenu/"+id);
  if(!matches(remote,definition))throw Error("Rich menu layout mismatch");
  const save=verified=>{
    const tmp=state+"."+crypto.randomUUID();
    fs.writeFileSync(tmp,JSON.stringify({previous:record?record.previous:before,target:id,verified}),{flag:"wx",mode:0o600});
    fs.renameSync(tmp,state);
  };
  if(await current()!==before)throw Error("Concurrent default change, leaving it untouched");
  if(id!==before){
    save(false);
    // A lost POST response must be reconciled by reading LINE, not by resending.
    try { await api("user/all/richmenu/"+id,"POST"); }
    catch(e){ if(await current()!==id)throw e; }
  }
  if(await current()!==id)throw Error("Default switch not confirmed");
  if(!record?.verified)save(true);
  return {ok:true,scope:"default",defaultVerified:true,richMenuId:id,previousDefault:record?record.previous:before,
    imageVerified:true,imageSha256,actions:remote.areas.map(a=>a.action.text),
    flexValidated:true,validatedCards:cards.length,reused:!!existing,switched:before!==id};
}
module.exports={deploy};
if(require.main===module)deploy({dryRun:process.argv.includes("--dry-run")})
  .then(result=>console.log(JSON.stringify(result)))
  .catch(error=>{console.error(error.message);process.exitCode=1;});
