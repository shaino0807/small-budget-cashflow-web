"use strict";
const fs=require("node:fs"), path=require("node:path"), os=require("node:os"), crypto=require("node:crypto"), assert=require("node:assert/strict");
Object.assign(process.env,{CUSTOMER_DATA_DIR:fs.mkdtempSync(path.join(os.tmpdir(),"cashflow-private-")),
  CUSTOMER_DATA_KEY:crypto.randomBytes(32).toString("base64"),ACCESS_CODE_PEPPER:crypto.randomBytes(32).toString("hex"),
  LINE_CHANNEL_SECRET:"local-demo-secret-only",LINE_CHANNEL_ACCESS_TOKEN:"local-demo-token-only",LINE_REPLY_DISABLED:"0",
  LINE_AI_PARSER_ENABLED:"0",LINE_RICH_MENU_AUTO_DEPLOY:"0",LINE_VOICE_TRANSCRIPTION_ENABLED:"1",LINE_VOICE_PILOT_MODE:"0",
  LINE_IMAGE_PARSER_ENABLED:"1",OPENAI_API_KEY:"mock",SITE_PUBLIC_BASE_URL:"https://example.test/app/"});
const guides=require("../line-guides"), {handleLineWebhook}=require("../line-bot");
const store=require("../customer-store").createStore();
const owner="U"+"1".repeat(32),other="U"+"2".repeat(32), original="richmenu-"+"a".repeat(32),id="richmenu-"+"b".repeat(32);
const results=[],fixtures={};
const {deploy}=require("./deploy-line-rich-menu");
let definition,image,linked=original,sent,seq=0,changed=0,uploads=0,validated=0,invalid=false,failReply=false,failValidation=false;
const ok=data=>Response.json(data);
global.fetch=async(url,opts)=>{
  const uri=new URL(url);
  assert.equal(uri.origin,uri.pathname.endsWith("/content")?"https://api-data.line.me":"https://api.line.me");
  const key=opts.method+" "+uri.pathname.slice("/v2/bot/".length);
  if(key==="POST message/reply"){sent=JSON.parse(opts.body).messages;return ok({});}
  if(key==="GET user/all/richmenu")return linked?ok({richMenuId:linked}):new Response(null,{status:404});
  if(key==="POST message/validate/reply"){
    const messages=JSON.parse(opts.body).messages;
    assert(messages.length<=5 && messages.every(m=>m.type==="flex"));validated+=messages.length;
    return failValidation?new Response(null,{status:400}):ok({});
  }
  if(key==="POST richmenu/validate")return ok({});
  if(key==="GET richmenu/list")return ok({richmenus:definition?[{...definition,richMenuId:id}]:[]});
  if(key==="POST richmenu"){assert(!definition);definition=JSON.parse(opts.body);return ok({richMenuId:id});}
  if(key==="POST richmenu/"+id+"/content"){uploads++;image=opts.body;return ok({});}
  if(key==="GET richmenu/"+id+"/content")return new Response(invalid?Buffer.from("corrupt"):image);
  if(key==="GET richmenu/"+id)return ok(definition);
  if(key==="POST user/all/richmenu/"+id){
    assert(image && !invalid && validated>=10);
    linked=id;changed++;
    if(failReply)throw Error("lost response");
    return ok({});
  }
  throw Error("Unplanned test request: "+key);
};

async function send(text,userId=owner,type="user") {
  sent=null;
  await handleLineWebhook(JSON.stringify({events:[{type:"message",source:{type,userId},message:{type:"text",id:"test-"+(++seq),text},replyToken:"mock"}]}),{store});
  assert(sent);return JSON.stringify(sent);
}
async function check(name,fn){await fn();results.push(name);}
(async()=>{
await check("invalid Flex stops before creation or switch",async()=>{
    failValidation=true;
    await assert.rejects(deploy(),/HTTP 400/);failValidation=false;
    assert(!definition);assert.equal(linked,original);
  });
  await check("bad image leaves six-grid default unchanged",async()=>{
    invalid=true;await assert.rejects(deploy(),/Image verification/);invalid=false;
    assert.equal(linked,original);assert.equal(changed,0);
  });
  await check("lost switch response reconciled; restart does not rewrite default",async()=>{
    failReply=true;const first=await deploy();failReply=false;
    assert(first.defaultVerified && first.imageVerified && first.flexValidated);
    assert.equal(first.previousDefault,original);
    assert.equal(linked,id);assert.equal(changed,1);assert.equal(uploads,1);
    assert.deepEqual(first.actions,guides.labels);
    assert.deepEqual(definition.areas.map(a=>a.bounds),[
      {x:0,y:0,width:1250,height:421},{x:1250,y:0,width:1250,height:421},
      {x:0,y:421,width:1250,height:422},{x:1250,y:421,width:1250,height:422}
    ]);
    assert.equal((await deploy()).switched,false);assert.equal(changed,1);
  });
  await check("manual rollback is preserved on restart",async()=>{
    linked=original;await assert.rejects(deploy(),/changed externally/);
    assert.equal(linked,original);assert.equal(changed,1);linked=id;
  });
  await check("all friends have all guides; groups cannot see private summaries",async()=>{
    for(const label of guides.labels){
      assert.match(await send(label,other),/"flex"/);
      const group=await send(label,owner,"group");assert.match(group,/一對一/);assert(!group.includes("flex"));
    }
    assert.equal(store.lineLedgerSummary(other).hasData,false);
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
  await check("separate account stays empty after first user logs income",async()=>{
    const otherSummary=await send("本月摘要",other);
    assert.match(otherSummary,/還沒有/);assert(!otherSummary.includes("25,735"));
    assert(!store.linePendingInput(other));
  });
  const out=process.argv[2];if(out)fs.writeFileSync(out,JSON.stringify(fixtures,null,2));
  console.log(JSON.stringify({passed:results.length,results,changed,uploads}));
})().catch(err=>{console.error(err);process.exitCode=1;});
