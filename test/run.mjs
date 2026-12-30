// 실제 Edge에 확장 프로그램을 설치해 전체 절차를 시험한다. 사이트로 가는 요청은 모두 가로채 모의 화면으로 답한다.
// 실행: node test/run.mjs [스크린샷 폴더] [--part=1/3]   (--part는 시험을 나눠 동시에 돌릴 때)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, cpSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '../../cgv-guro-gift-display/package.json'));
const { chromium } = require('@playwright/test');
const args = process.argv.slice(2);
const shots = args.find((a) => !a.startsWith('--'));
const [part, parts] = (args.find((a) => a.startsWith('--part='))?.slice(7) ?? '1/1').split('/').map(Number);
let index = 0;
if (shots) mkdirSync(shots, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'parking-guide-'));
// 확장 사본을 쓰고, 저절로 켜지는 시간만 3분에서 3초로 줄인다.
const ext = mkdtempSync(join(tmpdir(), 'parking-guide-ext-'));
cpSync(join(here, '../extension'), ext, { recursive: true });
const source = readFileSync(join(ext, 'content.js'), 'utf8');
assert.ok(source.includes('AUTO_ON_MS = 3 * 60 * 1000'));
writeFileSync(join(ext, 'content.js'), source.replace('AUTO_ON_MS = 3 * 60 * 1000', 'AUTO_ON_MS = 3000'));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: 'msedge', headless: false, hasTouch: true, viewport: { width: 1280, height: 900 },
  ignoreDefaultArgs: ['--disable-extensions'],
  args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const html = readFileSync(join(here, 'mock.html'), 'utf8');
await ctx.route('**/*', (r) => new URL(r.request().url()).hostname === 'imembers.iparking.co.kr'
  ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.abort());
let failed = 0;
try {
  const page = ctx.pages()[0] ?? await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const HOME = 'https://imembers.iparking.co.kr/views/home';
  const say = (t) => page.locator('#parking-guide .say p').filter({ hasText: t }).waitFor({ timeout: 4000 });
  const now = () => page.locator('#parking-guide .steps li.now').innerText();
  const pad = page.locator('#parking-guide .pad');
  const key = (k) => pad.getByRole('button', { name: k, exact: true }).click();
  const plate = page.locator('input[type=tel]');
  const cards = page.locator('#parking-guide .car');
  const choose = page.locator('#parking-guide .choose');
  const calls = () => page.evaluate(() => window.calls);
  const shot = async (n) => { if (shots) { await page.waitForTimeout(150); await page.screenshot({ path: join(shots, n + '.png') }); } };
  const search = async (n) => { await page.goto(HOME); await plate.click(); for (const d of n) await key(d); await key('검색'); };
  const test = async (name, fn) => {
    if (index++ % parts !== part - 1) return;
    try { await fn(); console.log('통과', name); } catch (e) { failed++; console.log('실패', name, '\n  ', e.message.split('\n').slice(0, 6).join('\n   ')); }
  };

  await test('전체 절차: 키패드 → 차량 선택 → 적용 → 완료 → 홈', async () => {
    await page.goto(HOME); await say('뒤 4자리를 입력'); await shot('1-home');
    assert.equal(await pad.isVisible(), false);
    await plate.click(); await pad.waitFor();
    await key('3'); await key('4'); await shot('2-keypad');
    assert.equal(await pad.getByRole('button', { name: '검색' }).isDisabled(), true);
    await key('9'); await key('지움'); await key('5'); await key('6'); await key('7');
    assert.equal(await plate.inputValue(), '3456');
    await shot('3-keypad-full'); await key('검색');
    await say('뒷자리가 같은 차가 2대'); assert.match(await now(), /차량 선택/); await shot('4-cars');
    await choose.click(); assert.deepEqual(await calls(), ['search 3456'], '고르기 전에는 넘어가지 않음');
    await cards.nth(1).click(); await say('내 차가 맞는지'); await page.locator('#parking-guide .car.on img').waitFor(); await shot('4-cars-picked');
    assert.match(decodeURIComponent(await page.locator('#parking-guide .car.on img').getAttribute('src')), /34나3456/, '고른 차의 사진');
    assert.equal(await choose.innerText(), '34나3456 선택'); await choose.click();
    await say('[적용]을 누르세요'); await shot('5-apply');
    assert.deepEqual(await calls(), ['search 3456', 'select 34나3456']);
    await page.getByRole('button', { name: '적용', exact: true }).click();
    await say('[확인]을 누르면'); await shot('6-confirm');
    assert.equal(await page.evaluate(() => document.elementFromPoint(640, 60).id), 'parking-guide', '팝업 위에 안내가 보여야 함');
    assert.equal(await page.locator('#parking-guide .ring').count(), 1);
    assert.equal((await calls()).includes('apply'), false);
    await page.getByRole('button', { name: '확인' }).click();
    await say('결과를 확인'); await page.getByRole('button', { name: '확인' }).click();
    await say('할인이 적용되어 있습니다'); assert.match(await now(), /등록 완료/); await shot('7-done');
    await page.locator('.h').click(); await say('뒤 4자리를 입력');
    assert.equal((await calls()).filter((c) => c === 'apply').length, 1);
  });
  await test('물리 키패드: 키패드 창이 열려 있어도 숫자와 Enter가 동작', async () => {
    await page.goto(HOME); await plate.click(); await key('7'); await page.keyboard.type('77'); await key('7');
    assert.equal(await plate.inputValue(), '7777', '입력 칸의 실제 값');
    await page.waitForFunction(() => document.querySelector('#parking-guide').shadowRoot
      .querySelector('.slots').textContent === '7777', null, { timeout: 1000 });
    await page.keyboard.press('Enter'); await say('내 차가 맞는지'); assert.equal(await pad.isVisible(), false);
  });
  await test('전체 지움, 닫기, Esc', async () => {
    await page.goto(HOME); await plate.click(); await key('1'); await key('2'); await key('전체 지움');
    assert.equal(await plate.inputValue(), ''); await key('닫기'); assert.equal(await pad.isVisible(), false);
    await plate.click(); await pad.waitFor(); await page.keyboard.press('Escape'); await pad.waitFor({ state: 'hidden' });
  });
  await test('검색 결과 없음 → 번호 다시 입력', async () => {
    await search('0000'); await say('차량을 찾지 못했습니다'); await shot('8-none');
    await page.locator('#parking-guide .retry').click(); await say('뒤 4자리를 입력');
  });
  await test('비슷한 번호만 있음 → 직접 골라야 넘어감', async () => {
    await search('8888'); await say('똑같은 번호가 없습니다'); assert.equal(await page.locator('#parking-guide .no b').count(), 0);
    await choose.click(); await cards.nth(0).click(); await say('내 차가 맞는지'); await choose.click(); await say('[적용]을 누르세요');
    assert.deepEqual(await calls(), ['search 8888', 'select 78라8880']);
  });
  await test('한 대만 있음 → 자동으로 넘기지 않고 확인', async () => {
    await search('7777'); await say('내 차가 맞는지'); await page.waitForTimeout(700); assert.deepEqual(await calls(), ['search 7777']);
    await choose.click(); await say('[적용]을 누르세요'); assert.deepEqual(await calls(), ['search 7777', 'select 56다7777']);
  });
  await test('무료 차량이 섞여 있으면 고를 수 있는 차만 눌림', async () => {
    await search('2222'); await say('뒷자리가 같은 차가 2대'); assert.equal(await cards.nth(0).isDisabled(), true);
    assert.match(await cards.nth(0).innerText(), /무료/); assert.match(await cards.nth(1).innerText(), /입차 12월 30일 11:24/); await shot('11-free');
    await cards.nth(1).click(); await choose.click(); await say('[적용]을 누르세요'); assert.deepEqual(await calls(), ['search 2222', 'select 22나2222']);
  });
  await test('고른 뒤 나갔다 다시 오면 처음부터 고름', async () => {
    await search('3456'); await cards.nth(1).click(); await say('내 차가 맞는지'); await page.locator('#parking-guide .retry').click(); await say('뒤 4자리');
    assert.equal(await cards.first().isVisible(), false);
    await plate.click(); for (const d of '3456') await key(d); await key('검색'); await say('뒷자리가 같은 차가 2대');
    await choose.click(); assert.equal((await calls()).some((c) => c.startsWith('select')), false);
  });
  await test('안내를 끄면 차량 선택 창도 사라지고 원래 화면을 씀', async () => {
    await search('3456'); await cards.first().waitFor(); await page.locator('#parking-guide .turn-off').tap(); await cards.first().waitFor({ state: 'hidden' });
    await page.locator('.c').click(); await page.waitForFunction(() => window.calls.length === 2);
  });
  await test('번호를 읽지 못하면 창을 띄우지 않고 원래 목록을 안내', async () => {
    await search('4444'); await say('내 차를 고르고'); assert.equal(await cards.first().isVisible(), false);
    assert.equal(await page.locator('#parking-guide .ring').count(), 2);
  });
  await test('차량 선택 창도 가만히 있을 때 다시 그리지 않음', async () => {
    await search('3456'); await cards.nth(1).click(); await say('내 차가 맞는지'); await page.waitForTimeout(300);
    const n = await page.evaluate(async () => { let c = 0; const o = new MutationObserver((m) => { c += m.length; });
      for (const t of [document.documentElement, document.querySelector('#parking-guide').shadowRoot.querySelector('.list')]) o.observe(t, { subtree: true, attributes: true, childList: true });
      await new Promise((r) => setTimeout(r, 1500)); return c; });
    assert.equal(n, 0);
  });
  await test('선택할 수 없는 차량', async () => { await search('5555'); await say('선택할 수 없는 차량'); });
  await test('적용 실패와 취소 팝업 안내', async () => {
    await search('7777'); await choose.click(); await page.evaluate(() => { window.fail = true; });
    await page.locator('.a').click(); await page.getByRole('button', { name: '확인' }).click(); await say('적용되지 않았습니다');
    await page.getByRole('button', { name: '확인' }).click(); await page.evaluate(() => { window.fail = false; });
    await page.locator('.a').click(); await page.getByRole('button', { name: '확인' }).click(); await page.getByRole('button', { name: '확인' }).click();
    await page.locator('.x').click(); await say('할인을 취소하는 화면');
  });
  await test('다른 화면에서는 숨고, Alt+G로 끄고 켬', async () => {
    await page.goto('https://imembers.iparking.co.kr/views/setting'); await page.waitForTimeout(700);
    assert.equal(await page.locator('#parking-guide .bar').isVisible(), false);
    await page.goto(HOME); await say('뒤 4자리'); await page.keyboard.press('Alt+g');
    await page.locator('#parking-guide .turn-on').waitFor();
    assert.equal(await page.locator('#parking-guide .steps').isVisible(), false);
    assert.equal(await plate.getAttribute('inputmode'), 'numeric');
    await page.keyboard.press('Alt+g'); await say('뒤 4자리');
  });
  await test('터치만으로 등록하고, 안내를 끄고 켬', async () => {
    const tapKey = (k) => pad.getByRole('button', { name: k, exact: true }).tap();
    const off = page.locator('#parking-guide .turn-off'); const on = page.locator('#parking-guide .turn-on');
    await page.goto(HOME); await say('뒤 4자리'); await plate.tap(); await pad.waitFor();
    await off.tap(); await on.waitFor(); await shot('10-off');
    assert.equal(await pad.isVisible(), false); assert.equal(await page.locator('#parking-guide .ring').count(), 0);
    await plate.tap(); await page.waitForTimeout(200); assert.equal(await pad.isVisible(), false, '꺼져 있으면 키패드도 뜨지 않음');
    for (const el of [off, on]) if (await el.isVisible()) assert.ok((await el.boundingBox()).height >= 44, '손가락으로 누를 크기');
    await on.tap(); await say('뒤 4자리'); assert.ok((await off.boundingBox()).height >= 44);
    await plate.tap(); for (const d of '7777') await tapKey(d); await tapKey('검색'); await say('내 차가 맞는지'); await choose.tap(); await say('[적용]을 누르세요');
  });
  await test('안내를 끄고 아무도 만지지 않으면 저절로 켜짐', async () => {
    await page.goto(HOME); await page.locator('#parking-guide .turn-off').tap(); await page.locator('#parking-guide .turn-on').waitFor();
    await page.waitForTimeout(1800); await page.locator('h2').first().tap(); await page.waitForTimeout(1800);
    assert.equal(await page.locator('#parking-guide .turn-on').isVisible(), true, '사용 중에는 켜지지 않음');
    await say('뒤 4자리'); assert.equal(await page.locator('#parking-guide .turn-on').isVisible(), false);
  });
  await test('가만히 있을 때 화면을 계속 다시 그리지 않음', async () => {
    await page.goto(HOME); await say('뒤 4자리');
    const n = await page.evaluate(async () => { let c = 0; const o = new MutationObserver((m) => { c += m.length; });
      o.observe(document.documentElement, { subtree: true, attributes: true, childList: true }); await new Promise((r) => setTimeout(r, 1500)); return c; });
    assert.equal(n, 0);
  });
  for (const [w, h] of [[1920, 950], [1366, 650], [1024, 768], [375, 667]]) {
    await test(`차량 선택 창 ${w}x${h}: 번호와 버튼이 잘리지 않음`, async () => {
      await page.setViewportSize({ width: w, height: h });
      for (const n of ['7777', '3456', '1234', '9999']) {
        await search(n); await cards.first().waitFor(); await cards.last().scrollIntoViewIfNeeded(); await cards.last().click();
        await page.locator('#parking-guide .car.on img').waitFor(); await shot(`12-${w}-${n}`);
        const r = await page.evaluate(() => { const s = document.querySelector('#parking-guide').shadowRoot; const box = (q) => s.querySelector(q).getBoundingClientRect();
          return { pick: box('.pick'), go: box('.choose'), list: box('.list'), on: box('.car.on'),
            cut: [...s.querySelectorAll('.car, .say')].filter((e) => e.scrollWidth > e.clientWidth).length }; });
        assert.ok(r.pick.top >= 124 && r.go.bottom <= h && r.go.height >= 44, n + JSON.stringify(r));
        assert.ok(r.on.top >= r.list.top - 1 && r.on.bottom <= r.list.bottom + 1, '고른 차가 보임 ' + n); assert.equal(r.cut, 0, '글자 잘림 ' + n);
      }
    });
  }
  for (const [w, h] of [[1920, 1080], [1024, 768], [659, 820], [375, 667]]) {
    await test(`화면 크기 ${w}x${h}: 키패드와 순서 표시가 잘리지 않음`, async () => {
      await page.setViewportSize({ width: w, height: h }); await page.goto(HOME); await plate.click(); await pad.waitFor(); await key('1');
      const b = await pad.boundingBox(); assert.ok(b.y >= 124 && b.y + b.height <= h, JSON.stringify(b));
      assert.ok(await page.evaluate(() => { const r = document.querySelector('#parking-guide').shadowRoot;
        return [...r.querySelectorAll('.steps li, .say, .turn-off')].every((e) => e.scrollWidth <= e.clientWidth); }));
      await shot(`9-${w}`);
    });
  }
  assert.deepEqual(errors, []);
} finally { await ctx.close(); for (const d of [profile, ext]) rmSync(d, { recursive: true, force: true }); }
console.log(failed ? `${failed}개 실패` : '모두 통과'); process.exit(failed ? 1 : 0);
