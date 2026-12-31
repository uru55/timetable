// 文面づくり関数の単体テスト（firebase-admin なしで実行できる）
//   node --test .github/scripts/send-notice-push.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  noticeMessage, todoMessage, eventMessage, changeMessage,
  personalMessage, dailyMessage, todayJST, daysBetween, NEW_JOBS,
} = require('./send-notice-push.js');

test('NEW_JOBS は [コレクション, 関数, 接頭辞] の3要素そろっている', () => {
  assert.deepEqual(NEW_JOBS.map((j) => j[0]), ['notices', 'sharedTodos', 'events', 'changes']);
  for (const job of NEW_JOBS) {
    assert.equal(job.length, 3);
    assert.equal(typeof job[1], 'function');
    assert.equal(typeof job[2], 'string');
    assert.ok(job[2].endsWith('-'));
  }
});

test('noticeMessage: 通常・重要・期限つき', () => {
  assert.deepEqual(noticeMessage({ title: '明日は短縮日課' }),
    { title: '新しいお知らせ', body: '明日は短縮日課' });
  assert.deepEqual(noticeMessage({ title: '休校', important: true }),
    { title: '【重要】新しいお知らせ', body: '休校' });
  assert.deepEqual(noticeMessage({ title: '申込受付中', pinned: true, expiresAt: '2027-01-20' }),
    { title: '新しいお知らせ', body: '申込受付中（1/20まで）' });
  assert.equal(noticeMessage({ title: 'あ'.repeat(200) }).body.length, 120);
});

test('todoMessage: 期限あり・なし・毎週・科目キーから補完', () => {
  assert.deepEqual(todoMessage({ subject: '応用数学Ｂ', text: '演習3', dueDate: '2027-01-15' }),
    { title: '新しい課題が追加されました', body: '応用数学Ｂ：演習3（期限 1/15）' });
  assert.deepEqual(todoMessage({ subjectKey: 'Tue_4', text: 'レポート' }),
    { title: '新しい課題が追加されました', body: '火曜4限：レポート' });
  const rep = todoMessage({ subject: '総合英語Ⅱ', text: '単語テスト', repeat: true });
  assert.equal(rep.title, '毎週の課題が登録されました');
  assert.match(rep.body, /総合英語Ⅱ：単語テスト/);
});

test('eventMessage', () => {
  assert.deepEqual(eventMessage({ date: '1/28-29', desc: '後期期末試験' }),
    { title: '年間予定が追加されました', body: '1/28-29 後期期末試験' });
});

test('changeMessage: 休講・授業変更・補講', () => {
  assert.deepEqual(changeMessage({ type: 'cancel', date: '2027-01-13', period: 2, subject: '応用数学Ｂ' }),
    { title: '休講のお知らせ', body: '1/13(水)2限 応用数学Ｂ 休講' });
  assert.deepEqual(changeMessage({ type: 'swap', date: '2027-01-13', period: 2, orig: '応用数学Ｂ', subject: '国語Ⅳ' }),
    { title: '授業変更のお知らせ', body: '1/13(水)2限 応用数学Ｂ 授業変更 → 国語Ⅳ' });
  assert.deepEqual(changeMessage({ type: 'makeup', date: '2027-01-16', period: 5, subject: '電子回路', room: '8-206' }),
    { title: '補講のお知らせ', body: '1/16(土)5限 電子回路 補講（教室 8-206）' });
});

test('changeMessage: 教室変更・遠隔・時間変更', () => {
  assert.deepEqual(changeMessage({ type: 'room', date: '2027-01-14', period: 3, subject: 'ICTシステム開発演習', orig: '8-401', room: '11-301' }),
    { title: '教室変更のお知らせ', body: '1/14(木)3限 ICTシステム開発演習 教室変更 8-401 → 11-301' });
  assert.deepEqual(changeMessage({ type: 'room', date: '2027-01-14', period: 3, subject: '化学特論', room: '2-202' }),
    { title: '教室変更のお知らせ', body: '1/14(木)3限 化学特論 教室変更 → 2-202' });
  assert.deepEqual(changeMessage({ type: 'remote', date: '2027-01-15', period: 1, subject: '化学特論' }),
    { title: '遠隔に変更のお知らせ', body: '1/15(金)1限 化学特論 遠隔に変更' });
  assert.deepEqual(changeMessage({ type: 'time', date: '2027-01-15', period: 1, subject: '化学特論', startTime: '10:30', endTime: '12:00' }),
    { title: '時間変更のお知らせ', body: '1/15(金)1限 化学特論 時間変更 10:30〜12:00' });
});

test('dailyMessage: 期限が近いものだけ・並び順・件数', () => {
  const today = '2027-01-10';
  const msg = dailyMessage([
    { subject: '国語Ⅳ', text: '漢字', dueDate: '2027-01-13' },
    { subject: '応用数学Ｂ', text: '演習', dueDate: '2027-01-10' },
    { subject: '化学特論', text: '実験レポート', dueDate: '2027-01-20' },
    { subject: '法学憲法', text: '過去の課題', dueDate: '2027-01-09' },
    { subject: '人文科学', text: '期限なし' },
  ], today);
  assert.equal(msg.title, '共有課題の期限が近づいています（2件）');
  assert.equal(msg.body, '応用数学Ｂ「演習」今日 / 国語Ⅳ「漢字」あと3日');
  assert.equal(dailyMessage([{ subject: '国語Ⅳ', text: 'x', dueDate: '2027-02-01' }], today), null);
  assert.equal(dailyMessage([], today), null);
});

test('personalMessage: 端末に預かった個人課題', () => {
  const msg = personalMessage([
    { s: '電子回路', t: '宿題', d: '2027-01-11' },
    { s: '国語Ⅳ', t: '遠い課題', d: '2027-03-01' },
  ], '2027-01-10');
  assert.equal(msg.title, 'あなたの課題の期限が近づいています（1件）');
  assert.equal(msg.body, '電子回路「宿題」明日');
  assert.equal(personalMessage(null, '2027-01-10'), null);
  assert.equal(personalMessage(undefined, '2027-01-10'), null);
});

test('todayJST / daysBetween', () => {
  // 2027-01-10T15:30Z = 日本時間 2027-01-11 00:30
  assert.equal(todayJST(Date.UTC(2027, 0, 10, 15, 30)), '2027-01-11');
  assert.equal(daysBetween('2027-01-10', '2027-01-13'), 3);
  assert.equal(daysBetween('2027-01-13', '2027-01-10'), -3);
});
