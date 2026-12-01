const assert = require('node:assert/strict');
const { checkSeats } = require('./check-arena.cjs');
const { checkMotion } = require('./check-motion.cjs');
const { existsSync } = require('node:fs');
const { homedir } = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

function loadPlaywright() {
  if (process.env.MEET_PW) return require(process.env.MEET_PW);
  for (const dependency of ['playwright-core', 'playwright']) {
    try { return require(require.resolve(dependency)); } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND') throw error;
    }
  }
  const bundled = path.join(homedir(), '.cache', 'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'node', 'node_modules', 'playwright-core');
  if (existsSync(bundled)) return require(bundled);
  throw new Error('Install playwright-core or set MEET_PW to an existing Playwright installation.');
}

const { chromium } = loadPlaywright();
const address = process.argv[2] || pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const viewports = [
  { width: 320, height: 568, mobile: true },
  { width: 390, height: 844, mobile: true },
  { width: 768, height: 1024, mobile: true },
  { width: 1440, height: 900, mobile: false },
  { width: 844, height: 390, mobile: true },
];

async function checkWidth(page, step) {
  const bounds = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: Math.max(document.body.scrollWidth, document.documentElement.scrollWidth),
    overflow: [...document.querySelectorAll('body *')].filter(element => {
      const rect = element.getBoundingClientRect();
      return rect.width && rect.right > document.documentElement.clientWidth + 1;
    }).slice(0, 6).map(element => element.tagName + '.' + element.className),
  }));
  assert.ok(bounds.content <= bounds.viewport + 1, `${step}: ${bounds.content}px content in ${bounds.viewport}px viewport (${bounds.overflow.join(', ')})`);
}

async function checkTab(page) {
  await page.keyboard.press('Tab');
  const focus = await page.evaluate(() => {
    const element = document.activeElement;
    const rect = element.getBoundingClientRect();
    return { tag: element.tagName, actionable: element.matches('button,a[href],input,select,textarea,summary,[tabindex="0"]'), width: rect.width, height: rect.height };
  });
  assert.ok(focus.actionable && focus.width && focus.height, `Tab failed to reach a visible control (${focus.tag}).`);
}

async function checkGameOnly(area, step) {
  const inside = await area.innerText();
  assert.doesNotMatch(inside, /选题|抽题|题面|观点|话题|挺谁|更认同谁|题库|Q\d{2,3}/, step + ' should show only game controls.');
  const topicControls = area.locator('[data-topic], [data-use], [data-cmd="story"], [data-action="draw-topic"], #topicSelect, #pickA, #pickB, [name="topic"], [name="versionA"], [name="versionB"]');
  assert.equal(await topicControls.count(), 0, step + ' still mounts topic controls.');
}

async function chooseBoard(page, id) {
  await page.locator('#homeContent [data-action=board]').click();
  const sheet = page.locator('#panel[open]');
  await sheet.locator(`[data-board="${id}"]`).click();
  await sheet.locator('[data-action=done]').click();
}

async function checkLineup(page, roles) {
  const rendered = await page.locator('#homeContent .lineup [data-lineup-role]').evaluateAll(items =>
    items.map(item => ({role: item.dataset.lineupRole, text: item.innerText, width: item.getBoundingClientRect().width})));
  assert.deepEqual(rendered.map(item => item.role).sort(), [...roles].sort(), 'The room must show its playable deck.');
  assert.ok(rendered.every(item => item.width > 0 && item.text.includes(item.role)), 'A role is missing from the visible lineup.');
}

async function checkBoards(page) {
  for (const size of [4, 5, 6, 7, 8]) {
    await page.locator(`[data-size="${size}"]`).click();
    const boards = await page.evaluate(count => window.WolfEngine.boards(count), size);
    for (const board of boards) {
      if (board.id !== 'standard') await chooseBoard(page, board.id);
      assert.equal(board.roles.length, size);
      await checkLineup(page, board.roles);
      await checkWidth(page, size + ' 人' + board.name);
    }
  }
}

async function checkRolePreviews(page, roles) {
  const home = page.locator('#homeContent');
  const panel = page.locator('#panel[open]');
  const portrait = role => home.locator(`[data-portrait="${role}"]`);
  const button = role => home.locator(`[data-preview-role="${role}"]`);
  const first = roles[0];
  const last = roles.at(-1);
  const ringStyle = role => portrait(role).evaluate(el => getComputedStyle(el).background);
  const unseenStyle = await ringStyle(first);
  assert.equal(await home.locator('[data-viewed=true]').count(), 0);
  await button(first).click();
  assert.equal(await panel.locator('#panelTitle').innerText(), first);
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
  assert.ok(await button(first).evaluate(el => el === document.activeElement), 'Closing the card should restore focus to its portrait.');
  assert.equal(await portrait(first).getAttribute('data-viewed'), 'true');
  assert.notEqual(await ringStyle(first), unseenStyle, 'The opened portrait ring must visibly change.');
  assert.equal(await ringStyle(last), unseenStyle, 'Opening one card changed a different portrait.');
  assert.equal(await home.locator('#nickname').inputValue(), '一桌朋友');

  await button(last).click();
  assert.equal(await panel.locator('#panelTitle').innerText(), last);
  for (const role of roles) {
    await panel.locator('[data-action=next-role]').click();
    assert.equal(await panel.locator('#panelTitle').innerText(), role, 'The preview should cycle through this board in dealing order.');
    const image = panel.locator('.role-detail img');
    assert.ok((await image.getAttribute('alt')).includes(role));
    await image.evaluate(img => img.decode());
  }
  await panel.locator('[data-action=prev-role]').click();
  assert.equal(await panel.locator('#panelTitle').innerText(), roles.at(-2));
  if (page.viewportSize().width === 390) {
    const image = await panel.locator('.role-detail img').boundingBox();
    const touch = await page.context().newCDPSession(page);
    const y = image.y + image.height / 2;
    try {
      for (const [from, to, expected] of [[0.8, 0.2, last], [0.2, 0.8, roles.at(-2)]]) {
        const start = image.x + image.width * from;
        const end = image.x + image.width * to;
        await touch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:start, y}]});
        await touch.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:end, y}]});
        await touch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        assert.equal(await panel.locator('#panelTitle').innerText(), expected, 'Swiping the card should move one place in the selected board.');
      }
    } finally { await touch.detach(); }
  }
  await panel.locator('#panelClose').click();
  await panel.waitFor({state:'hidden'});
  assert.equal(await home.locator('[data-viewed=true]').count(), roles.length);
  assert.equal(await home.locator('[data-size="5"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await home.locator('#nickname').inputValue(), '一桌朋友');
  await checkLineup(page, roles);
}

async function checkLibraryAccess(page) {
  const mast = page.locator('#appMast');
  const home = page.locator('#homeContent');
  const setup = home.locator('[data-action=setup]');
  const openSetup = async () => {
    await setup.click();
    await page.locator('#homeContent[data-page=setup]').waitFor();
  };
  const returnToLobby = async () => {
    await mast.locator('#libraryBack').click();
    await page.locator('#homeContent[data-page=lobby]').waitFor();
  };
  await checkGameOnly(home, '开局首页');
  const offline = page.url().startsWith('file:');
  const fresh = offline ? '本机试玩' : '创建房间';
  assert.ok(await home.getByRole('button', {name:fresh, exact:true}).isVisible());
  assert.equal(await home.locator('#nickname, [data-size], [data-preview-role]').count(), 0);
  assert.match(await setup.innerText(), /6\s*人\s*·\s*标准板/);
  const startButtons = home.getByRole('button');
  assert.equal(await startButtons.count(), offline ? 2 : 3, 'Only actionable entry choices belong on the home screen.');
  if (!offline) assert.ok(await home.getByRole('button', {name:'加入房间',exact:true}).isVisible());
  for (const button of await startButtons.all()) {
    const bounds = await button.boundingBox();
    const screen = page.viewportSize();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= screen.height + 1,
      `Opening control “${await button.innerText()}” at y=${bounds?.y} must fit in a ${screen.height}px viewport.`);
    assert.ok(bounds.width >= 44 && bounds.height >= 44, 'Home controls must have a finger-sized hit area.');
  }
  assert.equal(await page.locator('.bottom-tabs').count(), 0, 'The room setup should be the only primary screen.');
  const headerBox = await mast.boundingBox();
  const topicsBox = await mast.locator('[data-page=topics]').boundingBox();
  const rolesBox = await mast.locator('[data-page=roles]').boundingBox();
  assert.ok(topicsBox && rolesBox && topicsBox.x >= headerBox.x + headerBox.width / 2, 'Both references should be in the right side of the header.');
  assert.ok(rolesBox.x >= topicsBox.x + topicsBox.width - 1 && Math.abs(rolesBox.y - topicsBox.y) < 2, 'The two reference controls must be separate and on one row.');
  await openSetup();
  if (page.viewportSize().width === 320) await checkBoards(page);
  await home.locator('[data-size="5"]').click();
  await chooseBoard(page, 'chaos');
  const selectedRoles = await page.evaluate(() => window.WolfEngine.boards(5).find(board => board.id === 'chaos').roles);
  await home.locator('#nickname').fill('一桌朋友');
  await checkRolePreviews(page, selectedRoles);
  for (const [key, label] of [['topics', '题库'], ['roles', '图鉴']]) {
    await returnToLobby();
    assert.match(await setup.innerText(), /5\s*人\s*·\s*疯癫全技板/);
    const open = mast.locator(`[data-page="${key}"]`);
    await open.focus();
    await page.keyboard.press('Enter');
    assert.equal(await home.getAttribute('data-page'), key, label + ' did not open.');
    await checkWidth(page, label);
    if (key === 'topics') {
      const first = page.locator('#homeContent [data-topic]').first();
      const topic=page.viewportSize().width===390?home.locator('[data-topic]').nth(32):first;
      await topic.click();
      const detail = page.locator('#panel[open]');
      assert.equal(await detail.locator('[data-use], #startLocal, #startFriends').count(), 0);
      assert.doesNotMatch(await detail.innerText(), /开局|创建房间|进入试玩/);
      if(page.viewportSize().width===390){
        const question=await detail.locator('.topic-question').innerText();
        const scroll=await page.evaluate(()=>window.scrollY);
        await page.goBack();
        await detail.waitFor({state:'hidden'});
        assert.equal(await home.getAttribute('data-page'),'topics');
        assert.ok(Math.abs(await page.evaluate(()=>window.scrollY)-scroll)<3,'Closing the card moved the list.');
        await page.goForward();
        assert.equal(await detail.locator('.topic-question').innerText(),question);
      }
      await page.keyboard.press('Escape');
      await detail.waitFor({state:'hidden'});
    } else if (key === 'roles') {
      assert.equal(await home.locator(`[data-portrait="${selectedRoles[0]}"]`).getAttribute('data-viewed'), 'true', 'The catalogue should remember opened roles.');
      await page.locator('.role-grid button').first().click();
      const panel = page.locator('#panel[open]');
      await panel.locator('.role-detail').waitFor();
      const role = await panel.locator('#panelTitle').innerText();
      await checkMotion(panel.locator('.role-motion'), 'assets/role-motion/'+role+'.webp', 'assets/role-models/posters/'+role+'.png');
      assert.equal(await panel.locator('#panelTitle').innerText(),role,'Replay should leave the current role open.');
      await checkWidth(page, '角色详情');
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'hidden' });
    }
    await returnToLobby();
    await openSetup();
    assert.equal(await home.locator('[data-size="5"]').getAttribute('aria-pressed'), 'true', 'Browsing lost the selected room size.');
    assert.equal(await home.locator('#nickname').inputValue(), '一桌朋友', 'Browsing lost the entered nickname.');
    await checkLineup(page, selectedRoles);
  }
  if(page.viewportSize().width===390){
    await home.locator('[data-preview-role]').first().click();
    const roleName=await page.locator('#panelTitle').innerText();
    await page.reload();
    await page.locator('#panel[open] .role-detail img').evaluate(img=>img.decode());
    assert.equal(await page.locator('#panelTitle').innerText(),roleName);
    await page.goBack();
    await page.locator('#panel').waitFor({state:'hidden'});
    assert.equal(await home.locator('#nickname').inputValue(),'一桌朋友');
    assert.equal(await home.locator('[data-size="5"]').getAttribute('aria-pressed'),'true');
    await checkLineup(page,selectedRoles);
  }
  await home.locator('[data-size="6"]').click();
}

async function enterRoom(page) {
  assert.ok(await page.locator('#homeContent[data-page=setup] #nickname').isVisible(), 'Practice should use the room settings.');
  const chosenName = await page.locator('#nickname').inputValue();
  await page.locator('#practicePlay').click();
  await page.locator('#roomView[data-phase="room"]').waitFor();
  assert.ok(chosenName && (await page.locator('.wr-seat.is-self').getAttribute('aria-label')).includes(chosenName), 'Practice should use the nickname shown on the room configuration.');
  assert.equal(await page.locator('#panel[open]').count(), 0, 'The first practice should enter immediately.');
}

async function resumeRoom(page) {
  if (!await page.locator('#roomView').isVisible()) {
    const lobby = page.locator('#homeContent[data-page=lobby]');
    if (await lobby.isVisible()) {
      const primary = page.url().startsWith('file:') ? '本机试玩' : '创建房间';
      assert.equal(await lobby.locator('.start-primary').innerText(), primary, 'A practice save must not change the opening action.');
      await lobby.locator('[data-action=setup]').click();
    }
    await page.locator('#homeContent[data-page=setup] #resumeGame').click();
  }
  await page.locator('#roomView[data-phase]').waitFor();
}

async function readRoomCode(page) {
  const room=page.locator('#roomView');
  await room.locator('[data-cmd="menu"]').click();
  const code=await room.getByRole('dialog').locator('.wr-header-code').textContent();
  await page.keyboard.press('Escape');
  return code;
}

async function playGame(page) {
  await enterRoom(page);
  const room = page.locator('#roomView');
  const cmd = name => room.locator(`[data-cmd="${name}"]`);
  const sheet = room.getByRole('dialog');
  const roomCode = await readRoomCode(page);
  await checkWidth(page, '准备室');
  await checkGameOnly(room, '准备室');
  await checkSeats(page);

  await cmd('menu').click();
  await cmd('rules').focus();
  await page.keyboard.press('Enter');
  await sheet.waitFor();
  await checkGameOnly(sheet, '本局规则');
  await checkWidth(page, '规则弹层');
  await page.keyboard.press('Tab');
  assert.ok(await sheet.evaluate(element => element.contains(document.activeElement)), 'Focus escaped the open dialog.');
  await page.keyboard.press('Escape');
  assert.ok(await cmd('menu').evaluate(element => element === document.activeElement), 'Closing the rules must return focus to the toolbar.');

  for (const count of [4, 5, 7, 8]) {
    await cmd('menu').click();
    await cmd('settings').click();
    await checkGameOnly(sheet, '房间设置');
    await sheet.locator('[name=count]').selectOption(String(count));
    await sheet.getByRole('button', { name: '保存设置' }).click();
    await checkSeats(page, count);
    assert.equal(await readRoomCode(page), roomCode, 'Changing a board should retain the room number.');
    await checkWidth(page, `${count} 人准备室`);
  }
  await cmd('menu').click();
  await cmd('settings').click();
  await sheet.locator('[name=count]').selectOption('6');
  await sheet.locator('[name=board]').selectOption('standard');
  await sheet.locator('[name=A]').selectOption('2');
  await sheet.locator('[name=B]').selectOption('3');
  await sheet.getByRole('button', { name: '保存设置' }).click();
  await cmd('move').click();

  assert.equal(await room.getAttribute('data-phase'), 'stance', 'Start should go directly to A/B selection.');
  await checkMotion(room.locator('.wr-table-art'), 'assets/table-motion/choose.svg', 'assets/table-motion/still/choose.png');
  await checkGameOnly(room, '选择分组');
  assert.equal(await cmd('choice').count(), 2);
  assert.match(await cmd('choice').first().innerText(), /A\s*组/);
  assert.match(await cmd('choice').last().innerText(), /B\s*组/);
  assert.ok(await cmd('move').isDisabled(), 'Choosing a side is required.');
  await cmd('choice').first().focus();
  await page.keyboard.press('Space');
  assert.equal(await cmd('choice').first().getAttribute('aria-pressed'), 'true');
  await checkWidth(page, '暗投立场');
  await cmd('move').click();
  assert.equal(await sheet.count(),0,'The card should start face down.');
  assert.equal(await room.locator('[data-replay-image*="role-motion"]').count(),0);
  await cmd('flip').click();
  const face=sheet.locator('.wr-private.is-flipped');
  const privateLabel = await face.locator('strong').innerText();
  const privateRole = ['狼美人','狼人','预言家','女巫','守卫','猎人','禁言长老','白痴'].find(name => privateLabel.includes(name));
  assert.ok(privateRole, 'The revealed card must identify this player’s role.');
  const savedBeforeReplay = await page.evaluate(() => localStorage.getItem('houhui.wolf.room.v1'));
  await checkMotion(face.locator('.wr-role-motion'), 'assets/role-motion/'+privateRole+'.webp', 'assets/role-models/posters/'+privateRole+'.png');
  assert.equal(await face.locator('.wr-card-face [data-replay-image]').count(),1);
  assert.match(await face.locator('.wr-face-art img').getAttribute('src'),/role-cards/);
  assert.equal(await page.evaluate(() => localStorage.getItem('houhui.wolf.room.v1')),savedBeforeReplay,'Replaying a private illustration must not submit a turn.');
  for (const seat of await room.locator('.wr-seat').all()) {
    const seatId = Number(await seat.getAttribute('data-seat'));
    const label = await seat.getAttribute('aria-label');
    if (seatId === 2 || seatId === 3) {
      assert.match(label, seatId === 2 ? /A\s*组代表/ : /B\s*组代表/);
    } else {
      assert.doesNotMatch(label, /[AB]\s*组/, 'The table exposed a private affiliation.');
    }
  }
  const motion = await face.evaluate(element => ({
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    animated: getComputedStyle(element).animationName !== 'none',
  }));
  assert.equal(motion.animated, !motion.reduced, 'Card reveal should respect reduced-motion preferences.');
  assert.ok(!(await room.locator('.wr-table').innerText()).includes(privateRole), 'Private card appeared on the public table.');

  await page.reload();
  await resumeRoom(page);
  assert.equal(await readRoomCode(page), roomCode, 'Refresh opened a different room.');
  assert.equal(await room.getAttribute('data-phase'), 'reveal', 'Refresh lost the current phase.');
  assert.equal(await sheet.count(),0, 'The private card should close after reopening.');
  await cmd('flip').click();
  assert.equal(await face.locator('strong').innerText(), privateLabel, 'Refresh changed the assigned role.');
  await cmd('move').click();

  const phases = new Set();
  let nightAction = false;
  let daytimeVote = false;
  for (let step = 0; step < 100; step++) {
    const phase = await room.getAttribute('data-phase');
    if (phase === 'result') break;
    phases.add(phase);
    await checkWidth(page, phase);
    await checkGameOnly(room, phase);
    await checkSeats(page);
    if (await cmd('choice').count()) {
      const art=await room.locator('.wr-table-art').elementHandles();
      await cmd('choice').first().click();
      if(art.length)assert.ok(await art[0].evaluate(el=>el.isConnected),'Choosing a target should keep the current animation on screen.');
      assert.equal(await cmd('choice').first().getAttribute('aria-pressed'), 'true');
      if (phase === 'vote') daytimeVote = true;
      if (phase === 'night' || phase === 'potion') nightAction = true;
    }
    await cmd('move').click();
  }
  assert.equal(await room.getAttribute('data-phase'), 'result', 'The session did not finish.');
  await checkMotion(room.locator('.wr-result-art .wr-table-art'), 'assets/table-motion/result.svg', 'assets/table-motion/still/result.png');
  assert.ok(nightAction && daytimeVote && phases.has('debate'), `Missing action coverage: ${[...phases]}`);
  await checkGameOnly(room, '复盘');
  assert.equal(await room.locator('.wr-roster li').count(), 6);
  const details = room.locator('.wr-detail');
  await details.locator('summary').focus();
  await page.keyboard.press('Enter');
  assert.ok(await details.locator('li').first().isVisible(), 'Round history must expand by keyboard.');
  await checkWidth(page, '复盘');
  if (page.viewportSize().width === 390) {
    await page.evaluate(() => {
      window.recordedRecapLines = [];
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (line, ...args) {
        window.recordedRecapLines.push(String(line));
        return original.call(this, line, ...args);
      };
    });
    await cmd('poster').click();
    await sheet.locator('img').waitFor();
    const lines = await page.evaluate(() => window.recordedRecapLines.join('\n'));
    assert.ok(lines.trim(), 'No text was rendered to the recap image.');
    assert.match(lines, /A\s*组/);
    assert.match(lines, /B\s*组/);
    assert.doesNotMatch(lines, /题面|观点|挺谁|话题/);
    await page.keyboard.press('Escape');
    await room.locator('.wr-action [data-cmd=leave]').click();
    const lobby = page.locator('#homeContent[data-page=lobby]');
    assert.equal(await lobby.locator('#resumeGame').count(), 0, 'A finished practice should yield the primary action to a fresh game.');
    await lobby.locator('[data-action=setup]').click();
    await page.locator('#homeContent[data-page=setup]').getByRole('button', {name:'查看上局复盘'}).click();
    assert.equal(await room.getAttribute('data-phase'), 'result', 'The prior recap should remain accessible from settings.');
  }
  await cmd('replay').click();
  assert.equal(await room.getAttribute('data-phase'), 'room');
  const savedCode = await readRoomCode(page);
  await cmd('leave').click();
  await resumeRoom(page);
  assert.equal(await readRoomCode(page), savedCode, 'Resuming from settings should reopen the same practice.');
  await cmd('leave').click();
  await page.locator('[data-action=setup]').click();
  await page.locator('#practicePlay').click();
  const confirm = page.locator('#panel[open]');
  assert.ok(await confirm.locator('#startLocal').isVisible(), 'Replacing an existing game should need confirmation.');
  await confirm.locator('[data-action=resume-local]').click();
  assert.equal(await readRoomCode(page), savedCode);
}

async function checkOldOpening(page) {
  const oldCode = await page.evaluate(() => {
    const key = 'houhui.wolf.room.v1';
    const saved = JSON.parse(localStorage.getItem(key));
    const oldVersion = { topic:'旧话题测试，不应随房间回来', versions:{ A:'旧观点A', B:'旧观点B' } };
    Object.assign(saved.state, oldVersion, {phase:'storyB', deadline:Date.now()+60000});
    Object.assign(saved.options, oldVersion, {topicOptions:['旧观点A','旧观点B']});
    localStorage.setItem(key, JSON.stringify(saved));
    return saved.state.roomCode;
  });
  await page.reload();
  await resumeRoom(page);
  const room = page.locator('#roomView');
  assert.equal(await room.getAttribute('data-phase'), 'stance');
  assert.ok((await readRoomCode(page)).includes(oldCode));
  await checkGameOnly(room, '原有房间恢复');
  const saved = await page.evaluate(() => localStorage.getItem('houhui.wolf.room.v1'));
  assert.doesNotMatch(saved, /旧话题测试|旧观点[AB]/);
}

async function main() {
  const browser = await chromium.launch({ channel: process.env.UI_BROWSER || 'msedge', headless: true });
  const failures = [];
  try {
    for (const { width, height, mobile } of viewports) {
      const context = await browser.newContext({
        viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: width === 390 ? 'no-preference' : 'reduce', locale: 'zh-CN',
      });
      const errors = [];
      try {
        // Fix only the seed so every screen size exercises the same legal night action and day vote.
        await context.addInitScript(() => {
          Math.random = () => 8 / 4294967296;
        });
        const page = await context.newPage();
        page.on('pageerror', error => errors.push(error.message));
        page.setDefaultTimeout(5000);
        await page.goto(address);
        await checkWidth(page, '大厅');
        await checkTab(page);
        await checkLibraryAccess(page);
        await playGame(page);
        if (width === 390) await checkOldOpening(page);
        assert.deepEqual(errors, [], 'Unexpected application errors');
        console.log(`PASS ${width}×${height}`);
      } catch (error) {
        failures.push(new Error(`${width}×${height}: ${error.message}`, { cause: error }));
        console.error('FAIL', width + '×' + height, error.stack, ...errors);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  if (failures.length) throw new AggregateError(failures, 'Mobile UI checks failed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
