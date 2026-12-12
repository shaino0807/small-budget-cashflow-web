"use strict";
const fs=require("node:fs"), path=require("node:path"), os=require("node:os"), crypto=require("node:crypto"), assert=require("node:assert/strict");
Object.assign(process.env,{CUSTOMER_DATA_DIR:fs.mkdtempSync(path.join(os.tmpdir(),"cashflow-private-")),
  CUSTOMER_DATA_KEY:crypto.randomBytes(32).toString("base64"),ACCESS_CODE_PEPPER:crypto.randomBytes(32).toString("hex"),
  LINE_CHANNEL_SECRET:"local-demo-secret-only",LINE_CHANNEL_ACCESS_TOKEN:"local-demo-token-only",LINE_REPLY_DISABLED:"0",
  LINE_AI_PARSER_ENABLED:"0",LINE_RICH_MENU_AUTO_DEPLOY:"0",LINE_VOICE_TRANSCRIPTION_ENABLED:"1",LINE_VOICE_PILOT_MODE:"0",
  LINE_IMAGE_PARSER_ENABLED:"1",OPENAI_API_KEY:"mock",SITE_PUBLIC_BASE_URL:"https://example.test/app/"});
const pilot=require("../line-pilot"), guides=require("../line-guides"), {handleLineWebhook}=require("../line-bot");
const store=require("../customer-store").createStore();
const owner="U"+"1".repeat(32),other="U"+"2".repeat(32), original="richmenu-"+"a".repeat(32),id="richmenu-"+"b".repeat(32);
const code=crypto.randomBytes(16).toString("hex"),pair="四格試用 "+code;
const invite={digest:crypto.createHash("sha256").update(code).digest("hex"),until:Date.now()+60000};
const route=pilot.route;
pilot.route=(...args)=>route(...args,invite);
let definition,image,linked=original,sent,seq=0,changed=0,globalWrites=0,uploads=0,unavailable=false;
const results=[],fixtures={};
const ok=data=>Response.json(data);
global.fetch=async(url,opts)=>{
  const uri=new URL(url),method=opts.method;
  assert.equal(uri.origin,uri.pathname.endsWith("/content")?"https://api-data.line.me":"https://api.line.me");
  const key=method+" "+uri.pathname.slice("/v2/bot/".length);
  if(key==="POST message/reply"){sent=JSON.parse(opts.body).messages;return ok({});}
  if(key==="GET user/all/richmenu")return ok({richMenuId:original});
  if(key.includes("user/all/"))globalWrites++;
  if(key==="POST message/validate/reply"){assert(JSON.parse(opts.body).messages.length<=5);return ok({});}
  if(key==="POST richmenu/validate")return ok({});
  if(key==="GET richmenu/list")return ok({richmenus:definition?[{...definition,richMenuId:id}]:[]});
  if(key==="POST richmenu"){assert(!definition);definition=JSON.parse(opts.body);return ok({richMenuId:id});}
  if(key==="POST richmenu/"+id+"/content"){uploads++;image=opts.body;return ok({});}
  if(key==="GET richmenu/"+id+"/content")return new Response(image);
  if(key==="GET richmenu/"+id)return ok(definition);
  if(key==="GET user/"+owner+"/richmenu")return linked?ok({richMenuId:linked}):new Response(null,{status:404});
  if(key==="POST user/"+owner+"/richmenu/"+id||key==="POST user/"+owner+"/richmenu/"+original){
    if(unavailable)return new Response(null,{status:503});
    linked=key.split("/").at(-1);changed++;return ok({});
  }
  if(key==="DELETE user/"+owner+"/richmenu"){linked=null;changed++;return ok({});}
  throw Error("Unplanned test request: "+key);
};
async function send(text,userId=owner,type="user") {
  sent=null;
  await handleLineWebhook(JSON.stringify({events:[{type:"message",source:{type,userId},message:{type:"text",id:"test-"+(++seq),text},replyToken:"mock"}]}),{store});
  assert(sent);return JSON.stringify(sent);
}
async function check(name,fn){await fn();results.push(name);}
(async()=>{
  await check("provision, verify and reuse without link",async()=>{
    assert((await pilot.prepare()).defaultUnchanged);assert((await pilot.prepare()).reused);
    assert.equal(uploads,1);assert.equal(changed,0);assert.equal(globalWrites,0);
    assert.deepEqual(definition.areas.map(a=>a.action.text),guides.labels);
    assert.equal(definition.areas.reduce((n,a)=>n+a.bounds.width*a.bounds.height,0),2500*843);
  });
  await check("reject invalid, expired and group claims",async()=>{
    assert.match(await send("四格試用 xxx"),/無效/);
    invite.until=0;assert.match(await send(pair),/到期/);invite.until=Date.now()+60000;
    assert.match(await send(pair,other,"group"),/私人/);assert.equal(changed,0);
  });
  await check("failed link is not success, recover only on same account",async()=>{
    unavailable=true;assert.match(await send(pair),/尚未確認/);unavailable=false;
    assert.match(await send(pair,other),/無效/);assert.equal(linked,original);
    assert.match(await send("恢復四格"),/已啟用/);assert.equal(linked,id);
    await send(pair);assert.equal(changed,1);
  });
  await check("legacy default users and group messages cannot use private guides",async()=>{
    assert.equal(await pilot.route({message:{text:"記帳"},source:{type:"group",userId:owner}}),null);
    for(const text of guides.commands)assert.equal(await pilot.route({message:{text},source:{type:"user",userId:other}}),null);
    assert(!/想記什麼/.test(await send("記帳",other)));
  });
  await check("empty ledger and four repeatable entry points",async()=>{
    assert.match(await send("本月摘要"),/還沒有/);fixtures.empty=sent[0];
    for(const k of [...guides.commands].filter(x=>x!=="查看待處理")){
      const result=await send(k);assert.equal(sent[0].type,"flex");assert.equal(await send(k),result);
      fixtures[k]=sent[0];assert(Buffer.byteLength(result)<30000);
    }
    assert.equal(store.lineLedgerSummary(owner).hasData,false);assert(!store.linePendingInput(owner));
    assert.match(JSON.stringify(fixtures["完整報告"]),/view=paidReportView&from=line-menu/);
    assert.match(JSON.stringify(fixtures["綁定帳號"]),/https:\/\/example.test\/app\//);
    assert.match(await send("記帳"),/啟用語音記帳/);
  });
  await check("media availability and no fabricated consent",async()=>{
    process.env.OPENAI_API_KEY="";const closed=await send("記帳");
    assert.match(closed,/目前未開放/);assert(!closed.includes("啟用語音記帳"));process.env.OPENAI_API_KEY="mock";
    assert(!store.lineImageConsent(owner));assert(!store.lineVoicePreference(owner).enabled);
  });
  await check("examples match ledger, summary, holdings and detail routes",async()=>{
    for(const t of ["早餐 65 元","薪水 35000 元","買 0056 10000","0056 配息 800"])await send(t);
    const s=store.lineLedgerSummary(owner);
    assert.deepEqual([s.expense,s.income,s.investment,s.investmentIncome,s.remaining],[65,35000,10000,800,25735]);
    assert.match(await send("本月摘要"),/25,735/);fixtures["本月摘要"]=sent[0];
    assert.match(await send("ETF 配置"),/0056/);fixtures["ETF 配置"]=sent[0];assert.match(await send("查明細"),/65/);
  });
  await check("pending clarification is preserved without accidental booking",async()=>{
    store.startLinePendingInput({lineUserId:owner,type:"image_clarification",label:"圖片待核對",sourceMessageId:"pending",payload:{test:true}});
    const old=store.linePendingInput(owner);
    for(const k of [...guides.labels,"教學","記帳範例","ETF 配置"]){assert.match(await send(k),/仍保留/);assert.deepEqual(store.linePendingInput(owner),old);}
    assert.match(await send("查看待處理"),/年份/);assert.equal(store.lineLedgerSummary(owner).remaining,25735);
  });
  await check("can restore a previous custom link or original default",async()=>{
    await send("切回原選單");assert.equal(linked,original);
    assert.equal(await pilot.route({message:{text:"記帳"},source:{type:"user",userId:owner}}),null);
    await send("恢復四格");assert.equal(linked,id);await send("切回原選單");
    process.env.CUSTOMER_DATA_DIR=fs.mkdtempSync(path.join(os.tmpdir(),"cashflow-default-"));linked=null;
    await pilot.prepare();await send(pair);assert.equal(linked,id);await send("切回原選單");assert.equal(linked,null);
    assert.equal(globalWrites,0);assert.equal(uploads,1);
  });
  const out=process.argv[2];if(out)fs.writeFileSync(out,JSON.stringify(fixtures,null,2));
  console.log(JSON.stringify({passed:results.length,results,globalWrites,uploads}));
})().catch(err=>{console.error(err);process.exitCode=1;});
