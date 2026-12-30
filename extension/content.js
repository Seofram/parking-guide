// 아이파킹 멤버스 화면 위에 등록 순서 그리드와 차량번호 키패드를 띄운다.
// 손님이 키패드와 차량 선택 창을 누르면 원래 화면의 검색, 차량 항목, [차량 선택], [홈으로]를 대신 누른다.
// 할인 적용과 취소는 대신 누르지 않는다. 항상 사람이 원래 화면의 버튼을 눌러야 한다.
(() => {
  'use strict';
  if (window.__parkingGuide || document.getElementById('parking-guide')) return; // 두 버전이 함께 켜져 있어도 하나만 띄운다
  window.__parkingGuide = true;

  // ---------- 안내 문구 (여기만 고치면 문구가 바뀝니다) ----------
  const STEPS = ['번호 입력', '차량 선택', '할인 적용', '등록 완료'];
  const TEXT = {
    enterNumber: '차량번호 뒤 4자리를 입력하세요',
    pressSearch: '[검색]을 누르세요',
    loading: '확인하고 있습니다. 잠시만 기다려 주세요',
    noCar: '차량을 찾지 못했습니다. 번호를 다시 확인해 주세요',
    similarCars: '똑같은 번호가 없습니다. 비슷한 번호 중 내 차를 누르세요',
    chooseCar: '내 차를 고르고 [차량 선택]을 누르세요',
    confirmCar: '내 차가 맞으면 [차량 선택]을 누르세요',
    checkCar: '내 차가 맞는지 번호를 확인하세요',
    pickFirst: '내 차를 먼저 누르세요',
    choose: (plate) => `${plate} 선택`,
    pickCar: '내 차를 누르세요',
    sameCars: (n) => `뒷자리가 같은 차가 ${n}대 있습니다. 내 차를 누르세요`,
    manyCars: '내 차를 누르세요. 목록에 없으면 직원에게 문의해 주세요',
    carDisabled: '선택할 수 없는 차량입니다. 직원에게 문의해 주세요',
    pressApply: '[적용]을 누르세요',
    chooseTicket: '할인권을 고르고 [적용]을 누르세요',
    noTicket: '적용할 수 있는 할인권이 없습니다. 직원에게 문의해 주세요',
    confirmApply: '[확인]을 누르면 주차 할인이 적용됩니다',
    applyResult: '결과를 확인하고 [확인]을 누르세요',
    applyFailed: '할인이 적용되지 않았습니다. 직원에게 문의해 주세요',
    cancelTicket: '할인을 취소하는 화면입니다. 그대로 두려면 [취소]를 누르세요',
    otherDialog: '안내 내용을 확인해 주세요',
    done: '할인이 적용되어 있습니다. [홈으로]를 누르세요',
    retry: '번호 다시 입력',
    turnOff: '안내 끄기',
    turnOn: '안내 켜기',
    isOff: '화면 안내가 꺼져 있습니다',
  };
  // 안내를 끈 뒤 이 시간 동안 아무도 화면을 만지지 않으면 다음 손님을 위해 저절로 켜진다.
  const AUTO_ON_MS = 3 * 60 * 1000;

  // ---------- 원래 화면에서 요소 찾기 ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const visible = (el) => !!el && el.getClientRects().length > 0;
  const label = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  const buttons = (text, root = document) =>
    $$('button', root).filter((b) => label(b) === text && visible(b));

  const plateInput = () => $('section[aria-label="차량번호 검색"] input');
  const searchButton = () => buttons('검색', $('section[aria-label="차량번호 검색"]') || document)[0];

  // 차량 목록에 들어온 뒤의 상태: 검색한 뒤 4자리(asked)와 손님이 직접 고른 차(picked).
  // 사이트는 같은 번호가 여러 대여도 첫 차를 미리 골라 두므로, 손님이 고른 것과 구분해야 한다.
  let visit = null;
  const MAX_CARS = 10; // 사이트가 한 번에 불러오는 차량 수. 이만큼 나오면 목록에 없는 차가 더 있을 수 있다.
  const plateOf = (radio) => {
    const name = radio.closest('label')?.querySelector('span');
    return name ? label(name) : '';
  };

  function readCars(radios) {
    const plates = radios.map(plateOf);
    if (!visit) {
      const checked = radios.findIndex((r) => r.checked);
      const asked = label($('main')).match(/'\s*(\d{4})\s*'/)?.[1] ?? plates[checked]?.slice(-4) ?? '';
      visit = { asked, picked: null };
    }
    if (!radios.includes(visit.picked)) visit.picked = radios.length === 1 && radios[0].checked ? radios[0] : null;
    const same = visit.asked ? plates.filter((p) => p.endsWith(visit.asked)).length : 0;
    const ask = radios.length >= MAX_CARS ? TEXT.manyCars
      : same > 1 ? TEXT.sameCars(same) : same === 1 ? TEXT.pickCar : TEXT.similarCars;
    return { plates, ask };
  }

  // 지금 화면이 몇 단계인지, 무엇을 강조할지 정한다. 등록과 관계없는 화면이면 null.
  function readPage() {
    const path = location.pathname.replace(/\/$/, '');
    const page = { '/views/home': 'home', '/views/car-search-list': 'cars', '/views/discount-ticket-apply': 'apply' }[path];
    if (page !== 'cars') visit = null;
    if (!page) return null;

    const applied = page === 'apply' && $$('section[aria-label="우리 매장 할인 내역"] li').length > 0;
    const baseStep = { home: 1, cars: 2, apply: applied ? 4 : 3 }[page];

    const dialog = $$('[role="dialog"]').filter(visible).pop();
    if (dialog) return { step: baseStep, ...readDialog(dialog, page) };
    if ($('.spinner')) return { step: baseStep, text: TEXT.loading, targets: [] };

    if (page === 'home') {
      const input = plateInput();
      if (!visible(input)) return null;
      return input.value.length < 4
        ? { step: 1, text: TEXT.enterNumber, targets: [input] }
        : { step: 1, text: TEXT.pressSearch, targets: [searchButton()] };
    }

    if (page === 'cars') {
      const radios = $$('main li input[type="radio"]');
      if (!radios.length) {
        const empty = label($('main') || document.body).includes('검색 결과가 없습니다');
        return empty
          ? { step: 2, text: TEXT.noCar, targets: [], retry: true }
          : { step: 2, text: TEXT.loading, targets: [] };
      }
      const usable = radios.filter((r) => !r.disabled);
      if (!usable.length) return { step: 2, text: TEXT.carDisabled, targets: [], retry: true };
      const list = radios[0].closest('ul');
      const { plates, ask } = readCars(radios);
      const select = buttons('차량 선택')[0];
      if (plates.every(Boolean) && select) {
        return { step: 2, text: visit.picked ? TEXT.checkCar : ask, targets: [], cars: { radios, plates, select }, retry: true };
      }
      // 번호를 읽지 못하면 창을 띄우지 않고 원래 목록을 그대로 쓰게 한다.
      const clear = $$('main img[alt="차량 이미지"]');
      return { step: 2, text: TEXT.chooseCar, targets: [list, select], clear, retry: true };
    }

    if (applied) return { step: 4, text: TEXT.done, targets: [buttons('홈으로')[0]] };
    const tickets = $('section[aria-label="보유 할인권"]');
    if (!tickets) return { step: 3, text: TEXT.loading, targets: [] };
    const apply = buttons('적용', tickets).filter((b) => !b.disabled);
    if (!apply.length) return { step: 3, text: TEXT.noTicket, targets: [] };
    return { step: 3, text: apply.length === 1 ? TEXT.pressApply : TEXT.chooseTicket, targets: apply };
  }

  function readDialog(dialog, page) {
    const text = label(dialog);
    const ok = buttons('확인', dialog)[0];
    if (page === 'apply') {
      if (text.includes('적용하시겠습니까')) return { text: TEXT.confirmApply, targets: [ok] };
      if (text.includes('취소하시겠습니까')) return { text: TEXT.cancelTicket, targets: [buttons('취소', dialog)[0]] };
      if (text.startsWith('할인 불가')) return { text: TEXT.applyFailed, targets: [ok] };
      if (text.startsWith('할인 적용')) return { text: TEXT.applyResult, targets: [ok] };
    }
    return { text: TEXT.otherDialog, targets: [ok] };
  }

  // ---------- 화면 위에 그릴 것 ----------
  const host = document.createElement('div');
  host.id = 'parking-guide';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; position: fixed; top: 0; left: 0; z-index: 2147483647; }
      * { box-sizing: border-box; margin: 0; }
      [hidden] { display: none !important; }
      .root {
        --asphalt: #23272b; --line: #ffc61a; --paper: #fff; --ink: #16191c; --rule: #d5d9dd;
        font-family: Pretendard, "Malgun Gothic", system-ui, sans-serif; color: var(--ink);
        word-break: keep-all;
      }
      button { font: inherit; color: inherit; border: 0; cursor: pointer; touch-action: manipulation;
               -webkit-tap-highlight-color: transparent; user-select: none; }
      button:focus-visible { outline: 4px solid #1769e0; outline-offset: 2px; }

      .dim { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1; }
      .dim .dark { fill: rgba(18, 22, 25, .5); }
      .ring { position: fixed; pointer-events: none; z-index: 2; border-radius: 16px;
              border: 6px solid var(--line); box-shadow: 0 0 0 2px var(--ink), inset 0 0 0 2px var(--ink);
              animation: pulse 1.4s ease-in-out infinite; }
      @keyframes pulse { 50% { transform: scale(var(--grow, 1.02)); } }

      .bar { position: fixed; inset: 0 0 auto 0; z-index: 4; height: var(--bar); background: var(--asphalt);
             color: #fff; display: grid; grid-template-rows: 44px 1fr; }
      .bar.off { grid-template-rows: 1fr; }
      .top { display: grid; grid-template-columns: 1fr auto; min-width: 0; }
      .off .top, .off .say { display: none; }
      .turn-off { padding: 0 18px; background: none; color: #dfe3e6; font-size: 16px; font-weight: 600;
                  text-decoration: underline; text-underline-offset: 4px; white-space: nowrap; border-bottom: 2px solid #4a5157; }
      .is-off { display: none; align-items: center; justify-content: center; gap: 16px; font-size: 18px; font-weight: 600; }
      .off .is-off { display: flex; }
      .turn-on { height: 44px; padding: 0 22px; border-radius: 10px; background: var(--line); color: var(--ink);
                 font-size: 18px; font-weight: 800; white-space: nowrap; }
      .steps { display: grid; grid-template-columns: repeat(4, 1fr); list-style: none; padding: 0; min-width: 0; }
      .steps li { display: flex; align-items: center; justify-content: center; gap: 8px; white-space: nowrap;
                  font-size: 18px; font-weight: 600; color: #b9c0c6; border-bottom: 2px solid #4a5157; }
      .steps li + li { border-left: 2px solid #4a5157; }
      .steps li.past { color: #fff; }
      .steps li.now { background: var(--line); color: var(--ink); font-weight: 800; border-bottom-color: var(--line); }
      .say { display: flex; align-items: center; justify-content: center; gap: 20px; padding: 0 16px; }
      .say p { font-size: 28px; line-height: 1.25; font-weight: 800; text-align: center; text-wrap: balance; }
      .retry { flex: none; height: 48px; padding: 0 18px; border-radius: 10px; background: #fff; color: var(--ink);
               font-size: 18px; font-weight: 800; }

      .shade { position: fixed; inset: var(--bar) 0 0 0; z-index: 3; background: rgba(18, 22, 25, .6);
               display: grid; place-items: center; padding: 12px; }
      .pad { --key: clamp(40px, calc((100vh - var(--bar) - 372px) / 4), 84px);
             width: min(440px, 100%); background: var(--paper); border-radius: 20px; padding: 20px; }
      .head { display: flex; align-items: center; justify-content: space-between; }
      .head h2 { font-size: 22px; font-weight: 800; }
      .close { height: 44px; padding: 0 14px; border-radius: 10px; background: #eceff1; font-size: 17px; font-weight: 700; }
      .slots { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 14px 0; }
      .slots span { height: 72px; display: grid; place-items: center; border-radius: 12px; border: 2px solid var(--rule);
                    font-size: 44px; font-weight: 800; font-variant-numeric: tabular-nums; }
      .slots span.next { border: 4px solid var(--ink); }
      .keys { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .keys button { height: var(--key); padding: 0; line-height: 1; white-space: nowrap; border-radius: 12px;
                     background: #eceff1; font-size: min(34px, calc(var(--key) * .6)); font-weight: 800; }
      .keys button.word { font-size: 18px; }
      .keys button:active, .close:active { background: #cfd5da; }
      .go { width: 100%; height: 64px; margin-top: 12px; border-radius: 12px; background: var(--line);
            font-size: 26px; font-weight: 800; }
      .go:disabled { background: #eceff1; color: #6c757d; cursor: default; }

      .pick { width: min(680px, 100%); max-height: calc(100vh - var(--bar) - 24px); display: flex; flex-direction: column;
              background: var(--paper); border-radius: 20px; padding: 20px; }
      .list { display: grid; gap: 12px; overflow: auto; min-height: 0; overscroll-behavior: contain; }
      .car { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 104px; padding: 10px 20px; text-align: left;
             background: #fff; border: 2px solid var(--rule); border-radius: 14px; }
      .car.on { border: 5px solid var(--ink); padding: 7px 17px; background: #fff6d9; }
      .car:disabled { background: #eceff1; color: #596066; cursor: default; }
      .no { display: block; font-size: 40px; line-height: 1.2; font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
      .no b { background: var(--line); border-radius: 8px; padding: 0 8px; margin-left: 6px; }
      .car:disabled .no b { background: none; padding: 0; margin: 0; }
      .time { font-size: 17px; font-weight: 600; color: #4a5157; }
      .car img { flex: none; margin-left: auto; width: 150px; height: 76px; object-fit: cover; border-radius: 8px; }
      .choose { flex: none; }
      .choose.wait { background: #eceff1; color: #596066; }
      @media (max-height: 720px) {
        .car { min-height: 84px; padding-block: 6px; }
        .car.on { padding-block: 3px; }
        .no { font-size: 32px; }
        .car img { height: 64px; }
      }

      @media (max-width: 600px) {
        .no { font-size: 28px; }
        .car { padding-inline: 12px; gap: 8px; }
        .car.on { padding-inline: 9px; }
        .car img { width: 84px; height: 56px; }
        .steps li { font-size: 13px; gap: 3px; }
        .turn-off { width: 46px; padding: 0; font-size: 13px; line-height: 1.2; white-space: normal; }
        .is-off { font-size: 16px; }
        .say { gap: 10px; }
        .say p { font-size: 20px; }
        .retry { font-size: 15px; padding: 0 12px; }
      }
      @media (prefers-reduced-motion: reduce) { .ring { animation: none; } }
    </style>
    <div class="root" hidden>
      <svg class="dim" aria-hidden="true">
        <mask id="holes"><rect width="100%" height="100%" fill="#fff"/><path fill="#000"/></mask>
        <rect class="dark" width="100%" height="100%" mask="url(#holes)"/>
      </svg>
      <div class="rings" aria-hidden="true"></div>
      <div class="shade" hidden>
        <div class="pad" role="dialog" aria-modal="true" aria-label="차량번호 입력">
          <div class="head"><h2>차량번호 뒤 4자리</h2><button class="close" type="button">닫기</button></div>
          <div class="slots" aria-live="polite"><span></span><span></span><span></span><span></span></div>
          <div class="keys"></div>
          <button class="go" type="button">검색</button>
        </div>
      </div>
      <div class="shade cars" hidden>
        <div class="pick" role="dialog" aria-modal="true" aria-label="차량 선택">
          <div class="list"></div>
          <button class="go choose" type="button"></button>
        </div>
      </div>
      <div class="bar">
        <div class="top">
          <ol class="steps">${STEPS.map((s, i) => `<li><span class="mark">${i + 1}</span>${s}</li>`).join('')}</ol>
          <button class="turn-off" type="button">${TEXT.turnOff}</button>
        </div>
        <div class="is-off">${TEXT.isOff}<button class="turn-on" type="button">${TEXT.turnOn}</button></div>
        <div class="say"><p role="status"></p><button class="retry" type="button" hidden>${TEXT.retry}</button></div>
      </div>
    </div>`;
  const ui = (sel) => shadow.querySelector(sel);
  const root = ui('.root');
  const shade = ui('.shade');
  const slots = [...shadow.querySelectorAll('.slots span')];
  const stepItems = [...shadow.querySelectorAll('.steps li')];

  // 순서 그리드가 원래 화면을 가리지 않도록 그 높이만큼 화면을 내린다.
  const BAR = 124;
  const BAR_OFF = 56; // 안내를 껐을 때는 [안내 켜기]만 있는 얇은 줄
  const pageStyle = document.createElement('style');
  pageStyle.textContent = `
    html.parking-guide-on { padding-top: var(--parking-guide-bar); }
    html.parking-guide-on header.sticky { top: var(--parking-guide-bar) !important; }
    html.parking-guide-on #app .min-h-screen { min-height: calc(100vh - var(--parking-guide-bar)); }`;
  document.head.append(pageStyle);
  document.documentElement.append(host);

  // ---------- 키패드 ----------
  const keypadOpen = () => !shade.hidden;

  function openKeypad() {
    shade.hidden = false;
    schedule();
  }

  function closeKeypad() {
    shade.hidden = true;
    schedule();
  }

  // 사이트가 사람이 입력한 것과 똑같이 받아들이도록 input 이벤트를 함께 보낸다.
  function setPlate(value) {
    const input = plateInput();
    if (!input) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    schedule();
  }

  function submitPlate() {
    const button = searchButton();
    if (!button || plateInput().value.length !== 4) return;
    closeKeypad();
    button.click();
  }

  for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '전체 지움', '0', '지움']) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = key;
    if (key.length > 1) b.className = 'word';
    b.addEventListener('click', () => {
      const now = plateInput()?.value ?? '';
      if (key === '전체 지움') setPlate('');
      else if (key === '지움') setPlate(now.slice(0, -1));
      else if (now.length < 4) setPlate(now + key);
    });
    ui('.keys').append(b);
  }
  // 입력 칸이 포커스를 유지해야 물리 키패드도 함께 쓸 수 있다.
  ui('.pad').addEventListener('mousedown', (e) => e.preventDefault());
  ui('.close').addEventListener('click', closeKeypad);
  ui('.go').addEventListener('click', submitPlate);
  shade.addEventListener('click', (e) => { if (e.target === shade) closeKeypad(); });
  ui('.retry').addEventListener('click', () => $('header button[aria-label="홈으로"]')?.click());

  // ---------- 차량 선택 창 ----------
  let shownCars = '';

  function drawCars(cars) {
    ui('.cars').hidden = !cars;
    if (!cars) { shownCars = ''; return; }
    const { radios, plates } = cars;
    const photo = $('main img[alt="차량 이미지"]')?.src ?? '';
    const now = JSON.stringify([plates, visit.asked, radios.indexOf(visit.picked), radios.map((r) => r.disabled), photo]);
    if (now === shownCars) return;
    shownCars = now;
    const list = ui('.list');
    const scrolled = list.scrollTop;
    list.replaceChildren(...radios.map((radio, i) => carCard(radio, plates[i], photo)));
    list.scrollTop = scrolled;
    const button = ui('.choose');
    button.textContent = visit.picked ? TEXT.choose(plateOf(visit.picked)) : TEXT.pickFirst;
    button.classList.toggle('wait', !visit.picked);
  }

  function carCard(radio, plate, photo) {
    const make = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
    const picked = radio === visit.picked;
    const card = make('button', picked ? 'car on' : 'car');
    card.type = 'button';
    card.disabled = radio.disabled;
    card.setAttribute('aria-pressed', String(picked));
    const same = !!visit.asked && plate.endsWith(visit.asked);
    const no = make('span', 'no', same ? plate.slice(0, -4) : plate);
    if (same) no.append(make('b', '', plate.slice(-4)));
    // 번호 다음에 있는 글자: '무료' 표시와 입차일시
    const notes = $$('span', radio.closest('label')).slice(1).map(label)
      .map((t) => t.replace(/^입차일시 \d{4}\.(\d{2})\.(\d{2}) (\d{2}:\d{2})$/, (_, m, d, time) => `입차 ${+m}월 ${+d}일 ${time}`));
    const words = make('span', '');
    words.append(no, make('span', 'time', notes.join(' · ')));
    card.append(words);
    if (picked && photo) card.append(Object.assign(make('img', ''), { src: photo, alt: '입차 사진' }));
    card.addEventListener('click', () => {
      visit.picked = radio;
      if (!radio.checked) radio.click();
      schedule();
    });
    return card;
  }

  ui('.choose').addEventListener('click', () => {
    if (visit?.picked?.checked) buttons('차량 선택')[0]?.click();
  });

  function setEnabled(on) {
    enabled = on;
    lastUse = Date.now();
    schedule();
  }
  ui('.turn-off').addEventListener('click', () => setEnabled(false));
  ui('.turn-on').addEventListener('click', () => setEnabled(true));

  document.addEventListener('click', (e) => {
    if (enabled && e.target === plateInput()) openKeypad();
  }, true);

  // ---------- 그리기 ----------
  let enabled = true;
  let lastUse = Date.now();
  let queued = false;
  let lastTarget = null;
  let lastDrawing = '';

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
  }

  function render() {
    const page = readPage();
    const state = enabled ? page : null;
    const bar = enabled ? BAR : BAR_OFF;
    root.hidden = !page;
    root.style.setProperty('--bar', `${bar}px`);
    ui('.bar').classList.toggle('off', !enabled);
    const html = document.documentElement;
    html.classList.toggle('parking-guide-on', !!page);
    if (html.style.getPropertyValue('--parking-guide-bar') !== `${bar}px`) html.style.setProperty('--parking-guide-bar', `${bar}px`);
    if (!state || state.step !== 1 || $$('[role="dialog"]').some(visible)) shade.hidden = true;

    const input = plateInput();
    // Windows 화면 키보드가 키패드와 겹쳐 뜨지 않게 한다. 안내를 끄면 원래대로 돌린다.
    const mode = enabled ? 'none' : 'numeric';
    if (input && input.getAttribute('inputmode') !== mode) input.setAttribute('inputmode', mode);
    if (!state) { lastTarget = null; drawRings([], []); drawCars(null); return; }

    stepItems.forEach((li, i) => {
      const n = i + 1;
      li.className = n < state.step ? 'past' : n === state.step ? 'now' : '';
      if (n === state.step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      setText(li.firstElementChild, n < state.step ? '✓' : String(n));
    });
    setText(ui('.say p'), state.text);
    ui('.retry').hidden = !state.retry;

    if (keypadOpen()) {
      const digits = input.value;
      slots.forEach((s, i) => {
        setText(s, digits[i] ?? '');
        s.className = i === digits.length ? 'next' : '';
      });
      ui('.go').disabled = digits.length !== 4;
    }

    drawCars(state.cars);

    const targets = keypadOpen() ? [] : state.targets.filter(visible);
    if (targets[0] && targets[0] !== lastTarget) scrollToTarget(targets[0]);
    lastTarget = targets[0] ?? null;
    drawRings(targets, keypadOpen() ? [] : (state.clear ?? []).filter(visible));
  }

  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function scrollToTarget(el) {
    const r = el.getBoundingClientRect();
    if (r.top < BAR + 60 || r.bottom > innerHeight) el.scrollIntoView({ block: 'center' });
  }

  // 요소를 조금 여유 있게 감싸는 상자. 순서 그리드 아래로만 그린다.
  function boxOf(el) {
    const r = el.getBoundingClientRect();
    const top = Math.max(r.top - 8, BAR + 4);
    return { x: r.left - 8, y: top, w: r.width + 16, h: Math.max(0, r.bottom + 8 - top) };
  }

  function roundedHole({ x, y, w, h }) {
    const r = Math.min(16, w / 2, h / 2);
    const arc = (dx, dy) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
    return `M${x + r} ${y}h${w - 2 * r}${arc(r, r)}v${h - 2 * r}${arc(-r, r)}h${2 * r - w}${arc(-r, -r)}v${2 * r - h}${arc(r, -r)}z`;
  }

  function drawRings(targets, clear) {
    const inDialog = targets.some((t) => t.closest('[role="dialog"]'));
    const boxes = targets.map(boxOf);
    const clearBoxes = clear.map(boxOf);
    const drawing = JSON.stringify([boxes, clearBoxes, inDialog, innerWidth, innerHeight]);
    if (drawing === lastDrawing) return;
    lastDrawing = drawing;

    const holes = [...boxes, ...clearBoxes].map(roundedHole).join('');
    // 팝업은 사이트가 이미 배경을 어둡게 하므로 겹쳐 어둡게 하지 않는다.
    const dim = boxes.length && !inDialog;
    ui('.dim path').setAttribute('d', holes);
    ui('.dark').style.display = dim ? '' : 'none';

    const rings = ui('.rings');
    while (rings.children.length < boxes.length) rings.append(Object.assign(document.createElement('div'), { className: 'ring' }));
    while (rings.children.length > boxes.length) rings.lastChild.remove();
    boxes.forEach((b, i) => {
      const s = rings.children[i].style;
      s.left = `${b.x}px`; s.top = `${b.y}px`; s.width = `${b.w}px`; s.height = `${b.h}px`;
      s.setProperty('--grow', String(1 + 8 / Math.max(b.w, 80)));
    });
  }

  // ---------- 화면 변화 감지 ----------
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
  for (const type of ['input', 'change', 'click', 'transitionend']) document.addEventListener(type, schedule, true);
  addEventListener('scroll', schedule, true);
  addEventListener('resize', schedule);
  addEventListener('popstate', schedule);
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => { lastUse = Date.now(); }, true);
  setInterval(() => {
    if (!enabled && Date.now() - lastUse > AUTO_ON_MS) setEnabled(true);
    schedule();
  }, 500);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && keypadOpen()) closeKeypad();
    // 키보드가 있을 때는 Alt+G로도 끄고 켤 수 있다.
    if (e.altKey && e.code === 'KeyG') { e.preventDefault(); setEnabled(!enabled); }
  }, true);

  schedule();
})();
