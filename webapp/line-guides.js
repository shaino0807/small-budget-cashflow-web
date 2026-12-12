"use strict";
// Shared LINE Flex components. Buttons send navigation words, never a sample transaction.
const labels = ["記帳", "本月摘要", "完整報告", "綁定帳號"];
const commands = new Set([...labels, "教學", "怎麼用", "記帳教學", "記帳範例", "摘要教學", "ETF 配置", "報告教學", "綁定說明", "查看待處理"]);
const text = (value, style={}) => ({type:"text", text:value, size:"sm", color:"#425E56", wrap:true, ...style});
const box = (contents, extra={}) => ({type:"box", layout:"vertical", spacing:"md", contents, ...extra});
const button = (label, target=label, primary=false) => ({
  type:"button", style:primary?"primary":"secondary", height:"sm", ...(primary?{color:"#087756"}:{}),
  action:target.startsWith("https://") ? {type:"uri",label,uri:target} : {type:"message",label,text:target}
});
const section = (title, hint) => box([text(title,{weight:"bold",color:"#073F34"}),text(hint)],{spacing:"xs"});
const divider = () => ({type:"separator",color:"#DFEAE5"});
function card(title, prompt, rows, buttons) {
  return {type:"flex",altText:title+"｜"+prompt,contents:{
    type:"bubble",size:"mega",
    header:box([text(title,{size:"xl",weight:"bold",color:"#FFFFFF"}),text(prompt,{color:"#D1F7E8"})],
      {paddingAll:"18px",backgroundColor:"#064638",spacing:"sm"}),
    body:box(rows,{paddingAll:"18px",spacing:"lg"}),
    footer:box(buttons,{paddingAll:"14px",spacing:"sm"})
  }};
}
function destinations() {
  const site=new URL(process.env.SITE_PUBLIC_BASE_URL || "https://small-budget-cashflow-api.onrender.com/");
  if(site.protocol!=="https:")throw Error("HTTPS required");
  const account=site.href;
  site.searchParams.set("view","paidReportView");
  site.searchParams.set("from","line-menu");
  return {account,report:site.href};
}
function menu(name) {
  return {size:{width:2500,height:843},selected:true,name,chatBarText:"開啟現金流選單",
    areas:labels.map((label,i)=>({bounds:{x:i%2*1250,y:i<2?0:421,width:1250,height:i<2?421:422},
      action:{type:"message",label,text:label}}))};
}
const money = n => Number(n).toLocaleString("zh-TW")+" 元";
function render(command, ctx={}) {
  const {account,report}=destinations();
  const {voice=false,image=false,voiceReady=false,imageReady=false,pilot=false,pending=false,summary:s}=ctx;
  const book=button("開始記帳","記帳",true);
  switch(command) {
    case "怎麼用": case "教學":
      return card("第一次用，從哪裡開始？","隨時輸入「教學」回到這裡。",[
        section("先記一筆，再看本月摘要","輸入「早餐 65 元」就能記支出。想看網站上的報告，請用同一個 LINE 帳號登入。")
      ],labels.map((l,i)=>button(l,l,i===0)));
    case "記帳": case "記帳教學": {
      const buttons=[button("查看更多範例","記帳範例",true)];
      if(!pending && voice && !voiceReady)buttons.push(button("啟用語音記帳",pilot?"啟用語音測試":"啟用語音記帳"));
      if(!pending && image && !imageReady)buttons.push(button("啟用圖片記帳"));
      buttons.push(button("記帳教學","教學"));
      return card("想記什麼？","在聊天室輸入用途和金額。",[
        section("文字記帳","支出　早餐 65 元\n收入　薪水 35000 元"),
        divider(),section("語音記帳",voice?(voiceReady?"錄一段語音說「午餐花了 120 元」。":"先看說明並同意，再錄音說「午餐花了 120 元」。"):"目前未開放，請先輸入文字。"),
        section("圖片記帳",image?(imageReady?"傳清楚的收據，先遮住姓名、帳號與卡號。":"先看說明並同意，再傳遮住個資的收據。"):"目前未開放，請先輸入文字。"),
        text(voice||image?"辨識後請核對日期、用途和金額。":"想再看說明，隨時輸入「教學」。",{size:"xs"})
      ],buttons);
    }
    case "記帳範例":
      return card("這樣寫就可以","看範例不會入帳，傳送文字才會記錄。",[
        section("買早餐","早餐 65 元"),section("收到薪水","薪水 35000 元"),
        section("買入 ETF","買 0056 10000"),section("收到配息","0056 配息 800")
      ],[book,button("查看本月摘要","本月摘要")]);
    case "本月摘要": {
      const buttons=[button("ETF 配置","ETF 配置",true),button("查看明細","查明細"),button("怎麼看摘要","摘要教學")];
      if(!s.hasData)return card("本月還沒有記帳","先從今天的一筆支出開始。",[
        section("例如早餐花了 65 元","在聊天室輸入「早餐 65 元」，再點本月摘要，就能看到這筆支出。")
      ],[book,button("ETF 配置"),button("怎麼看摘要","摘要教學")]);
      const metric=(label,value)=>box([text(label,{flex:4}),text(money(value),{align:"end",flex:6,weight:"bold",color:"#073F34"})],{layout:"horizontal"});
      return card("本月摘要",s.month+"　依目前帳本紀錄",[
        metric("收入",s.income),metric("投資流入",s.investmentIncome),metric("生活支出",s.expense),
        metric("投資買入",s.investment),divider(),metric("剩餘現金流",s.remaining),
        text(s.remaining<0?"目前流出比流入多 "+money(-s.remaining)+"，可以先查看明細。":"扣掉支出和投資買入後，還有 "+money(s.remaining)+"。")
      ],buttons);
    }
    case "摘要教學":
      return card("怎麼看摘要？","剩餘現金流是這個月進來的錢減掉出去的錢。",[
        section("舉例來說","薪水 35,000 元，生活支出 22,000 元，如果沒有其他收支，還有 13,000 元。"),
        section("如果又買了 ETF 呢？","再投資 3,000 元，這個月剩下 10,000 元。投資買入會單獨列出。")
      ],[button("看我的摘要","本月摘要",true),button("ETF 配置")]);
    case "ETF 配置": {
      const items=(s.etfPositions||[]).filter(h=>h.amount>0);
      const total=items.reduce((v,h)=>v+h.amount,0);
      const lines=items.slice(0,8).map(h=>h.ticker+"　"+money(h.amount)+"（"+(100*h.amount/total).toFixed(1)+"%）");
      if(items.length>8)lines.push("另有 "+(items.length-8)+" 筆持有部位");
      return card("ETF 配置","依帳本記錄的持有金額計算，未換算即時市值。",[
        section(total?"持有金額合計 "+money(total):"還沒有持有紀錄",lines.join("\n")||"買入後，這裡就能看到各檔占比。"),
        section("怎麼記錄？","買入可輸入「買 0056 10000」，領到配息可輸入「0056 配息 800」。")
      ],[book,button("返回摘要","本月摘要")]);
    }
    case "完整報告":
      return card("完整報告","看懂每月收支和資產配置。",[
        section("這個月還能留下多少錢？","一起看收入、生活支出與投資，了解錢花在哪裡。"),
        section("第一次查看","使用同一個 LINE 帳號登入並完成首次健檢。完整報告需已開通權限。")
      ],[button("查看我的報告",report,true),button("報告使用教學","報告教學")]);
    case "報告教學":
      return card("報告先看哪裡？","先確認資料月份，再看這兩個地方。",[
        section("01　看每月結餘","比較收入和支出，再確認本月投資買入的金額。"),
        section("02　看資產配置","確認各檔 ETF 的持有金額是否與帳本一致。若有缺漏，先回帳本補記。")
      ],[button("開啟我的報告",report,true),button("回本月摘要","本月摘要")]);
    case "綁定帳號":
      return card("綁定帳號","把 LINE 記帳和網頁帳本連在一起。",[
        section("01　開啟網站","點下方按鈕，用現在聊天的 LINE 帳號登入。"),
        section("02　完成登入","依畫面完成授權。第一次使用，請先完成現金流健檢。"),
        section("03　核對帳本","打開本月明細，確認最近一筆日期和金額。")
      ],[button("開始登入與綁定",account,true),button("怎麼確認已綁定？","綁定說明")]);
    case "綁定說明":
      return card("怎麼確認已綁定？","不用再記一筆，直接比對已有的紀錄。",[
        section("先看 LINE，再看網站","點「查看明細」，找最近一筆。登入網站後，選同一月份核對用途和金額。"),
        section("找不到相同紀錄？","確認兩邊使用相同 LINE 帳號和月份。不要把密碼或驗證碼傳給他人。")
      ],[button("查看明細","查明細",true),button("開啟網站",account)]);
    default: throw Error("Unknown guide");
  }
}
module.exports={commands,menu,render,labels};
