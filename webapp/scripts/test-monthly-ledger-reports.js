const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
Object.assign(process.env, {CUSTOMER_DATA_DIR:fs.mkdtempSync(path.join(os.tmpdir(),'cashflow-month-report-')),
  CUSTOMER_DATA_KEY:crypto.randomBytes(32).toString('base64'),ACCESS_CODE_PEPPER:crypto.randomBytes(32).toString('hex'),ADMIN_API_KEY:crypto.randomBytes(32).toString('hex')});
const store = require('../customer-store').createStore();
const {calculate} = require('../member-report');
const user = store.findOrCreateUserByLineId('U'+'7'.repeat(32));
const profile = {monthlyIncome:999999,fixedExpense:88888,insuranceExpense:1000,loanExpense:2000,monthlyInvestment:3000,cashSavings:120000,age:35,retirementMonthlyNeed:30000};
const legacyMonths = {1:{monthlyIncome:999999,fixedExpense:88888,insuranceExpense:1000,loanExpense:2000,monthlyInvestment:3000}};
store.saveFinancialSettings({userId:user.id,settings:{profile,monthlyCashflows:legacyMonths,holdings:[]}});
const entry = (type,amount,month='2026-01') => store.addLineLedgerEntryForUser({userId:user.id,type,amount,occurredAt:month+'-15T12:00:00+08:00',category:type==='expense'?'伙食':'其他收入',note:'合成驗收'});
const reportFor = (summary,holdings=[],db={}) => calculate({profile,monthlyCashflows:legacyMonths,holdings,cashflowMonth:summary.month,monthlySummaries:summary.monthlySummaries},db);

test('empty months never inherit annual estimates or legacy monthly budgets',()=>{
  const summary=store.lineCashflowForUser(user.id,'2026-01');
  const report=reportFor(summary);
  assert.equal(report.cashflow.hasData,false);
  assert.equal(report.profile.monthlyIncome,0);
  assert.equal(report.calendar[0].income,null);
  assert.equal(report.calendar[0].investable,null);
  assert.equal(report.stress.cut30,null);
  assert.equal(summary.financialSettings.monthlyCashflows[1].monthlyIncome,999999);
});

test('actual ledger, monthly summary, report and calendar agree after add/edit/delete',()=>{
  entry('income',42000);entry('expense',30000);entry('investment',5000);entry('investment_income',1000);
  const lunch=entry('expense',100);
  let summary=store.lineCashflowForUser(user.id,'2026-01');
  assert.equal(summary.remaining,7900);
  assert.equal(reportFor(summary).calendar[0].investable,7900);
  store.updateLineLedgerEntryForUser({userId:user.id,entryId:lunch.id,patch:{amount:200}});
  summary=store.lineCashflowForUser(user.id,'2026-01');
  assert.equal(summary.monthlySummaries['2026-01'].remaining,7800);
  assert.equal(reportFor(summary).calendar[0].investable,7800);
  store.deleteLineLedgerEntryForUser({userId:user.id,entryId:lunch.id});
  summary=store.lineCashflowForUser(user.id,'2026-01');
  assert.equal(summary.remaining,8000);
  assert.equal(reportFor(summary).calendar[0].investable,8000);
});

test('January carries December summary across years and does not reuse last January',()=>{
  entry('income',10000,'2025-12');entry('expense',4000,'2025-12');entry('income',12345,'2025-01');
  const summary=store.lineCashflowForUser(user.id,'2026-01');
  assert.equal(summary.previousMonthSummary.month,'2025-12');
  assert.equal(summary.previousMonthSummary.remaining,6000);
  assert.equal(summary.monthlySummaries['2026-01'].income,42000);
  assert.equal(summary.monthlySummaries['2025-01'],undefined);
});

test('announced dividend events are separate from already recorded cash',()=>{
  const summary=store.lineCashflowForUser(user.id,'2026-01');
  const report=reportFor(summary,[{ticker:'0050',amount:10000,dividendYield:4,lots:[{amount:10000,price:100}]}],{distributions:[{ticker:'0050',payDate:'2026-01-20',amountPerUnit:2}]});
  assert.equal(report.calendar[0].dividend,200);
  assert.equal(report.calendar[0].investable,8000);
  assert.equal(report.stress.baseSurplus,8000);
});

test('changing personal settings keeps historical estimates without creating ledger entries',()=>{
  store.updateLineProfileForUser({userId:user.id,profile:{monthlyIncome:50000}});
  let summary=store.lineCashflowForUser(user.id,'2026-01');
  assert.equal(summary.financialSettings.monthlyCashflows[1].monthlyIncome,999999);
  store.saveFinancialSettings({userId:user.id,settings:{profile:{...profile,cashSavings:150000},holdings:[]}});
  summary=store.lineCashflowForUser(user.id,'2026-01');
  assert.equal(summary.financialSettings.monthlyCashflows[1].monthlyIncome,999999);
  assert.equal(summary.income,42000);
  assert.equal(reportFor(summary).calendar[1].income,null);
});

test('a recorded zero balance remains zero and malformed report months are rejected',()=>{
  entry('income',100,'2026-02');entry('expense',100,'2026-02');
  const summary=store.lineCashflowForUser(user.id,'2026-02');
  assert.equal(reportFor(summary).calendar[1].investable,0);
  assert.throws(()=>calculate({profile,holdings:[],cashflowMonth:'2026-13'}),/月份/);
});

test('retirement scenarios start at current holdings plus one quarter of cash, add year-end contributions, exclude booked dividends from the forward estimate',()=>{
  const month='2026-03';
  for (const [type,amount] of [['income',50000],['expense',25000],['investment',5000],['investment_income',420]]) entry(type,amount,month);
  const settings={profile:{...profile,retirementAge:63},holdings:[]};
  store.saveFinancialSettings({userId:user.id,settings});
  const summary=store.lineCashflowForUser(user.id,month);
  assert.equal(summary.financialSettings.profile.retirementAge,63);
  const r=reportFor(summary,[{ticker:'0050',amount:150000,dividendYield:3}]);
  assert.equal(r.cashflow.remaining,20420);
  assert.equal(r.planningStress.baseSurplus,20375);
  assert.equal(r.planningStress.cut50,20187.5);
  assert.equal(r.planningSeries[5000].length,50);
  for(const amount of [2000,5000,8000]){
    const year=30, multiplier=1.0325**year;
    const expected=180000*multiplier+amount*12*(multiplier-1)/.0325;
    assert.ok(Math.abs(r.planningSeries[amount][year-1].asset-expected)<0.01);
  }
  assert.equal(r.simulation.length,20);
  assert.equal(r.planningSeries[5000][19].asset,r.simulation[19].asset);
});

test.after(()=>store.close());
