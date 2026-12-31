'use strict';
// timetable.html 内の休業日・祝日判定ロジック（OFF-DAYS-LOGIC マーカー間）を
// そのまま取り出して検証する。ブラウザ側とテスト側で実装がずれないようにするため。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'timetable.html'), 'utf8');
const m = html.match(/\/\/ OFF-DAYS-LOGIC-START([\s\S]*?)\/\/ OFF-DAYS-LOGIC-END/);
assert.ok(m, 'OFF-DAYS-LOGIC markers not found in timetable.html');
const { parseEventDateRange, eventDateRange, buildOffDays } =
    new Function(m[1] + '\nreturn { parseEventDateRange, eventDateRange, buildOffDays };')();

const CONFIG = { weekFirst: '2026-10-05', weekLastIso: '2027-02-17' };

// 実際の年間予定（後期）から関係する部分を写したもの
const ANNUAL = [
    { date: '10/12(月)', desc: 'スポーツの日', type: 'holiday' },
    { date: '11/2(月)', desc: '学生休業日', type: 'off' },
    { date: '11/3(火)', desc: '文化の日', type: 'holiday' },
    { date: '11/10-13', desc: '研修旅行', type: 'event' },
    { date: '11/25-27', desc: '後期中間試験', type: 'exam' },
    { date: '12/24(木)', desc: '冬季休業開始', type: 'off' },
    { date: '12/29-31', desc: '年末年始休業', type: 'off' },
    { date: '1/1(金)', desc: '元日', type: 'holiday' },
    { date: '1/2-3', desc: '年末年始休業', type: 'off' },
    { date: '1/6(水)', desc: '授業再開', type: 'event' },
    { date: '1/11(月)', desc: '成人の日', type: 'holiday' },
    { date: '2/18(木)', desc: '学年末・春季休業開始', type: 'off' },
    { date: '3/1-31', desc: '春季休業', type: 'off' },
];

test('日付文字列の形式を解析できる', () => {
    assert.deepStrictEqual(parseEventDateRange('12/24(木)', CONFIG),
        { start: '2026-12-24', end: '2026-12-24' });
    assert.deepStrictEqual(parseEventDateRange('12/29-31', CONFIG),
        { start: '2026-12-29', end: '2026-12-31' });
    assert.deepStrictEqual(parseEventDateRange('1/2-3', CONFIG),
        { start: '2027-01-02', end: '2027-01-03' });
    assert.deepStrictEqual(parseEventDateRange('3/1-31', CONFIG),
        { start: '2027-03-01', end: '2027-03-31' });
    assert.deepStrictEqual(parseEventDateRange('11/10-13', CONFIG),
        { start: '2026-11-10', end: '2026-11-13' });
    assert.deepStrictEqual(parseEventDateRange('12/30-1/2', CONFIG),
        { start: '2026-12-30', end: '2027-01-02' });
    assert.strictEqual(parseEventDateRange('', CONFIG), null);
    assert.strictEqual(parseEventDateRange('未定', CONFIG), null);
});

test('年度の年付け: 10〜12月は2026年、1〜3月は2027年', () => {
    assert.strictEqual(parseEventDateRange('10/12(月)', CONFIG).start, '2026-10-12');
    assert.strictEqual(parseEventDateRange('1/11(月)', CONFIG).start, '2027-01-11');
});

test('冬季休業: 12/24〜1/5が全部休みで、1/6授業再開は休みでない', () => {
    const off = buildOffDays(ANNUAL, CONFIG);
    const days = [];
    for (let d = new Date(Date.UTC(2026, 11, 24)); d <= new Date(Date.UTC(2027, 0, 5)); d.setUTCDate(d.getUTCDate() + 1)) {
        days.push(d.toISOString().slice(0, 10));
    }
    assert.strictEqual(days.length, 13);
    days.forEach(iso => assert.ok(off.has(iso), iso + ' should be off'));
    assert.ok(!off.has('2026-12-23'), '12/23 is a school day');
    assert.ok(!off.has('2027-01-06'), '1/6 classes resume');
    assert.ok(!off.has('2027-01-07'));
    // 理由: 個別イベントが優先され、それ以外は冬季休業
    assert.strictEqual(off.get('2026-12-24').desc, '冬季休業');
    assert.strictEqual(off.get('2026-12-31').desc, '年末年始休業');
    assert.strictEqual(off.get('2027-01-01').desc, '元日');
    assert.strictEqual(off.get('2027-01-04').desc, '冬季休業');
    assert.strictEqual(off.get('2027-01-05').desc, '冬季休業');
});

test('祝日・休業日は休み、行事・試験は休みでない', () => {
    const off = buildOffDays(ANNUAL, CONFIG);
    assert.strictEqual(off.get('2026-10-12').desc, 'スポーツの日');
    assert.strictEqual(off.get('2026-11-02').desc, '学生休業日');
    assert.strictEqual(off.get('2026-11-03').desc, '文化の日');
    assert.strictEqual(off.get('2027-01-11').desc, '成人の日');
    assert.ok(!off.has('2026-11-10'), '研修旅行は休み扱いしない');
    assert.ok(!off.has('2026-11-25'), '試験期間は休み扱いしない');
    assert.ok(!off.has('2026-12-22'), '通常日');
});

test('春季休業: 授業再開が無ければ年度末3/31まで', () => {
    const off = buildOffDays(ANNUAL, CONFIG);
    assert.ok(off.has('2027-02-18'));
    assert.ok(off.has('2027-02-28'));
    assert.ok(off.has('2027-03-31'));
    assert.ok(!off.has('2027-04-01'));
    assert.strictEqual(off.get('2027-02-18').desc, '学年末・春季休業');
});

test('Firestore events: sortDate と date ラベルの範囲を使う', () => {
    // 管理者が追加した単日の休業
    assert.deepStrictEqual(
        eventDateRange({ sortDate: '2027-01-20', date: '1/20(水)', desc: '臨時休業', type: 'off' }, CONFIG),
        { start: '2027-01-20', end: '2027-01-20' });
    // 月またぎの範囲（fmtEventDate の '12/30-1/2' 形式）
    assert.deepStrictEqual(
        eventDateRange({ sortDate: '2026-12-30', date: '12/30-1/2', desc: '休業', type: 'off' }, CONFIG),
        { start: '2026-12-30', end: '2027-01-02' });
    // sortDate が無い古いキャッシュはラベルから解析
    assert.deepStrictEqual(
        eventDateRange({ date: '1/20(水)', desc: '臨時休業', type: 'off' }, CONFIG),
        { start: '2027-01-20', end: '2027-01-20' });

    const off = buildOffDays(ANNUAL.concat([
        { sortDate: '2027-01-20', date: '1/20(水)', desc: '臨時休業', type: 'off' },
        { sortDate: '2027-01-21', date: '1/21(木)', desc: '学校行事', type: 'event' },
    ]), CONFIG);
    assert.strictEqual(off.get('2027-01-20').desc, '臨時休業');
    assert.ok(!off.has('2027-01-21'));
});
