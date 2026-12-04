const {test}=require('node:test');const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const begin=source.indexOf('function renderUpgrade() {'),end=source.indexOf('\nasync function loadManualPayment()',begin);
test('background refresh preserves the existing form; member or entitlement change resets it',()=>{
  let renders=0,markup='',draft='';const button={};const plans={dataset:{},get innerHTML(){return markup;},set innerHTML(value){markup=value;draft='';renders++;}};
  const state={paidUnlocked:false},authState={user:{id:'member-a'}};
  const c={state,authState,consultationFeeTwd:1500,consultationIgUrl:'https://example.test',consultationLineUrl:'',formatTwd:n=>'NT$'+n,escapeHtml:String,goTo(){},loadManualPayment(){},q:selector=>selector==='#plans'?plans:selector==='#manualPaymentOpen'?(renders?button:null):{textContent:''}};
  vm.createContext(c);vm.runInContext(source.slice(begin,end),c);c.renderUpgrade();draft='尚未送出的付款資料';c.renderUpgrade();
  assert.equal(renders,1);assert.equal(draft,'尚未送出的付款資料');
  state.paidUnlocked=true;c.renderUpgrade();assert.equal(renders,2);assert.match(markup,/開啟完整報告/);
  authState.user.id='member-b';state.paidUnlocked=false;c.renderUpgrade();assert.equal(renders,3);assert.equal(draft,'');
});
test('print events include collapsed disclosures and restore the original screen state',()=>{
  const nodes=[{open:false},{open:true}],events={};
  const start=source.indexOf('  let printDetails=[];'),end=source.indexOf('  q("#loadAdminBtn")',start);
  assert.ok(start>=0&&end>start);
  vm.runInNewContext(source.slice(start,end),{window:{addEventListener:(name,fn)=>events[name]=fn},document:{querySelectorAll:()=>nodes}});
  events.beforeprint();events.beforeprint();assert.deepEqual(nodes.map(n=>n.open),[true,true]);
  events.afterprint();assert.deepEqual(nodes.map(n=>n.open),[false,true]);
  events.beforeprint();events.afterprint();assert.deepEqual(nodes.map(n=>n.open),[false,true]);
});
