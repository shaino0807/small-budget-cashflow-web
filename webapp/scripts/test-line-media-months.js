// Synthetic provider responses: this verifies integration, not speech/OCR accuracy.
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
Object.assign(process.env, {
  CUSTOMER_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'line-media-months-')),
  CUSTOMER_DATA_KEY: crypto.randomBytes(32).toString('base64'),
  ACCESS_CODE_PEPPER: crypto.randomBytes(32).toString('hex'),
  LINE_REPLY_DISABLED: '1', LINE_AI_PARSER_ENABLED: '0',
  LINE_VOICE_TRANSCRIPTION_ENABLED: '1', LINE_VOICE_PILOT_MODE: '0',
  LINE_VOICE_CONSENT_VERSION: 'v1', LINE_IMAGE_PARSER_ENABLED: '1',
  OPENAI_API_KEY: 'synthetic-only', LINE_CHANNEL_ACCESS_TOKEN: 'synthetic-only'
});
global.fetch = async () => { throw Error('Real external requests forbidden'); };
const store = require('../customer-store').createStore();
const { handleLineWebhook } = require('../line-bot');
const { calculate } = require('../member-report');
const profile = { monthlyIncome:999999, fixedExpense:88888, insuranceExpense:0, loanExpense:0,
  monthlyInvestment:5000, cashSavings:120000, age:35, retirementMonthlyNeed:30000 };
const dateKey = date => new Intl.DateTimeFormat('sv-SE', { timeZone:'Asia/Taipei' }).format(date);
let sequence = 0;
function send(lineUserId, message, fetchImpl) {
  return handleLineWebhook(JSON.stringify({ events:[{
    type:'message', webhookEventId:'event-' + message.id,
    source:{ type:'user', userId:lineUserId }, message
  }] }), {store, fetchImpl});
}
const text = (id, value) => send(id, {id:'text-' + ++sequence, type:'text', text:value});

test('same-millisecond edits invalidate an older LINE delete confirmation', () => {
  mock.timers.enable({ apis:['Date'], now:new Date('2026-12-15T04:00:00Z') });
  const lineId='U-stale-version';
  const member=store.findOrCreateUserByLineId(lineId);
  const entry=store.addLineLedgerEntryForUser({ userId:member.id, type:'expense', amount:120, note:'午餐' });
  const candidate=store.lineDeleteCandidates({ lineUserId:lineId, query:'午餐' }).candidates[0];
  store.updateLineLedgerEntryForUser({ userId:member.id, entryId:entry.id, patch:{amount:180} });
  const deleted=store.deleteSelectedLineLedgerEntry({ lineUserId:lineId, entryId:entry.id,
    expectedUpdatedAt:candidate.updatedAt, sourceMessageId:'stale-confirm' });
  assert.equal(deleted.reason,'stale');
  assert.equal(store.lineLedgerSummary(lineId,'2026-12').expense,180);
  const fresh=store.lineDeleteCandidates({ lineUserId:lineId, query:'午餐' }).candidates[0];
  const second=store.updateLineLedgerEntryForUser({userId:member.id,entryId:entry.id,patch:{note:'午餐修正'}});
  assert.ok(second.updatedAt > fresh.updatedAt, 'each edit has a new version even with a fixed clock');
});

for (const now of ['2026-12-01T00:01:00+08:00','2027-01-01T00:01:00+08:00','2026-12-31T23:59:59+08:00']) {
  test(`voice and receipt confirmation feed the correct report months at ${now}`, async () => {
    mock.timers.enable({ apis:['Date'], now:new Date(now) });
    const lineId='U-media-' + ++sequence;
    const member=store.findOrCreateUserByLineId(lineId);
    const today=dateKey(new Date());
    const yesterday=dateKey(new Date(Date.now()-86400000));
    const month=today.slice(0,7), previousMonth=yesterday.slice(0,7);
    const sameMonth=month===previousMonth;
    const audio={id:'audio-' + ++sequence,type:'audio',duration:5000,contentProvider:{type:'line'}};
    let audioCalls=0,imageCalls=0;
    const audioFetch=async url=>{
      audioCalls++;
      if(String(url).startsWith('https://api-data.line.me/')) return new Response(Buffer.from('synthetic-audio'),{headers:{'content-type':'audio/m4a'}});
      assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');
      return Response.json({text:'昨天晚餐三百五十元'});
    };
    await text(lineId,'啟用語音記帳');
    await text(lineId,'同意並啟用語音記帳');
    await send(lineId,audio,audioFetch);
    assert.equal(store.lineLedgerSummary(lineId,previousMonth).expense,0,'not posted before confirmation');
    assert.equal(dateKey(new Date(store.linePendingInput(lineId).payload.entry.occurredAt)),yesterday);
    await text(lineId,'確認語音記帳');
    await send(lineId,audio,audioFetch);
    assert.equal(audioCalls,2,'webhook replay does not download/transcribe again');
    assert.equal(store.lineLedgerSummary(lineId,previousMonth).expense,350);
    assert.equal(store.lineLedgerSummary(lineId,month).expense,sameMonth?350:0);

    await text(lineId,'啟用圖片記帳');
    await text(lineId,'同意並啟用圖片記帳');
    const image={id:'image-' + ++sequence,type:'image'};
    const imageFetch=async url=>{
      imageCalls++;
      if(String(url).startsWith('https://api-data.line.me/')) return new Response(Buffer.from([137,80,78,71,13,10,26,10,1,2,3]),{headers:{'content-type':'image/png'}});
      assert.equal(url,'https://api.openai.com/v1/responses');
      return Response.json({status:'completed',output_text:JSON.stringify({complete:true,warnings:[],rows:[{
        date:today,dateEvidence:today,amount:230,currency:'TWD',kind:'expense',description:'合成測試午餐'
      }]})});
    };
    await send(lineId,image,imageFetch);
    assert.equal(store.lineLedgerSummary(lineId,month).expense,sameMonth?350:0);
    await text(lineId,'確認記帳');
    await text(lineId,'確認記帳');
    assert.equal(imageCalls,2);
    assert.equal(store.lineLedgerSummary(lineId,month).expense,sameMonth?580:230,'confirmation is idempotent');
    store.addLineLedgerEntryForUser({userId:member.id,type:'income',amount:1000,occurredAt:today+'T12:00:00+08:00'});
    const verify = expected => {
      const summary=store.lineCashflowForUser(member.id,month);
      const report=calculate({profile,holdings:[],cashflowMonth:month,monthlySummaries:summary.monthlySummaries},{});
      assert.equal(summary.remaining,expected);
      assert.equal(report.cashflow.remaining,expected);
      assert.equal(report.calendar[Number(month.slice(5))-1].investable,expected);
      if(!sameMonth) assert.equal(summary.previousMonthSummary.expense,350);
      assert.equal(report.profile.monthlyIncome,1000,'legacy annual estimate never used');
    };
    verify(sameMonth?420:770);
    const receipt=store.lineLedgerEntries(lineId,month,20).find(e=>e.note==='合成測試午餐');
    assert.ok(receipt);
    store.updateLineLedgerEntryForUser({userId:member.id,entryId:receipt.id,patch:{amount:250}});
    verify(sameMonth?400:750);
    store.deleteLineLedgerEntryForUser({userId:member.id,entryId:receipt.id});
    verify(sameMonth?650:1000);
  });
}
test.afterEach(()=>mock.timers.reset());
test.after(()=>store.close());
