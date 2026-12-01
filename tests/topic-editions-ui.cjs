const assert = require('node:assert/strict');
const path = require('node:path');
const { homedir } = require('node:os');
const { pathToFileURL } = require('node:url');
const { createAppServer } = require('../server.cjs');

const playwright = process.env.MEET_PW || ['playwright-core', 'playwright'].find(pkg => {
  try { return !!require.resolve(pkg); } catch { return false; }
}) || path.join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core');

async function checkSource(page, panel, card, openLink = false) {
  const details = panel.locator('details.topic-source');
  const {label, url, kind, note} = card.source;
  assert.equal(await details.locator('summary').textContent(), '题目出处');
  assert.equal(await details.evaluate(node => node.open), false);
  const link = details.getByRole('link', {name: label, exact: true});
  await details.locator('summary').click();
  assert.ok(await link.isVisible());
  assert.equal(await link.getAttribute('href'), url);
  assert.equal(await link.getAttribute('target'), '_blank');
  assert.ok((await details.innerText()).includes(kind + '。' + note));
  if (openLink) {
    const reference = new URL(url);
    const sourceHost = requestUrl => requestUrl.origin === reference.origin;
    const context = page.context();
    // Exercise actual new-tab navigation without depending on external servers.
    await context.route(sourceHost, route => route.fulfill({status: 200, contentType: 'text/plain', body: 'Reference'}));
    try {
      const [tab] = await Promise.all([context.waitForEvent('page'), link.click()]);
      await tab.waitForLoadState('domcontentloaded');
      assert.equal(tab.url(), reference.href);
      await tab.close();
      assert.equal(await panel.locator('.topic-question').textContent(), card.question);
    } finally { await context.unroute(sourceHost); }
  }
}

async function checkLibrary(page) {
  const topicsButton = page.locator('#appMast [data-page=topics]');
  const home = page.locator('#homeContent');
  const panel = page.locator('#panel[open]');
  const questionButtons = home.locator('[data-topic]');
  await topicsButton.click();
  await questionButtons.first().waitFor();
  const cards = await page.evaluate(() => window.WolfTopics);
  const editions = [...new Set(cards.map(card => card.edition || 'light'))];
  assert.deepEqual(editions.sort(), ['light','serious']);
  assert.equal(await home.locator('[data-edition=light]').getAttribute('aria-pressed'), 'true');
  for (const edition of editions) {
    const active = cards.filter(card => (card.edition || 'light') === edition);
    assert.equal(active.length, 100, edition + ' edition must show the complete deck.');
    const toggle = home.locator('[data-edition="' + edition + '"]');
    if (editions.length > 1) await toggle.click();
    const rows = () => questionButtons.evaluateAll(items => items.map(item => item.dataset.topic));
    assert.deepEqual((await rows()).sort(), active.map(card => card.id).sort());
    const category = active[0].category;
    const filter = home.locator('#topicCategory');
    await filter.selectOption(category);
    const subset = active.filter(card => card.category === category);
    assert.deepEqual((await rows()).sort(), subset.map(card => card.id).sort());
    const chosen = subset.at(-1);
    await home.locator('[data-topic="' + chosen.id + '"]').click();
    const detail = await panel.innerText();
    assert.equal(await panel.locator('.topic-question').textContent(), chosen.question);
    assert.deepEqual(await panel.locator('.topic-options li span').allTextContents(), chosen.options);
    assert.doesNotMatch(detail, /开局|创建房间|进房|入座|选择立场/);
    assert.equal(await panel.locator('[data-use], #startLocal, #startFriends').count(), 0);
    await checkSource(page, panel, chosen, true);
    let previous=chosen;
    for(let i=0;i<5;i++){
      await panel.locator('[data-action=draw-topic]').click();
      const question=await panel.locator('.topic-question').textContent();
      const next=subset.find(card=>card.question===question);
      assert.ok(next, 'A category draw should stay in the selected category and edition.');
      assert.notEqual(next.id,previous.id, 'Redrawing should change the card.');
      assert.deepEqual(await panel.locator('.topic-options li span').allTextContents(), next.options);
      await checkSource(page, panel, next);
      previous=next;
    }
    await page.keyboard.press('Escape');
    await filter.selectOption('全部');
    await home.locator('[data-action=draw-topic]').click();
    const random = await panel.innerText();
    assert.ok(active.some(card => random.includes(card.question)));
    await page.keyboard.press('Escape');
  }
  await page.locator('#libraryBack').click();
  await page.locator('#homeContent[data-page=lobby]').waitFor();
  assert.ok(await topicsButton.evaluate(button => button === document.activeElement), 'Returning should restore focus to the reference button.');
  await topicsButton.click();
  await page.goBack();
  await page.locator('#homeContent[data-page=lobby]').waitFor();
  assert.ok(await topicsButton.evaluate(button => button === document.activeElement), 'Browser back should return to the same room configuration.');
  assert.doesNotMatch(await home.innerText(), /话题|题面|观点|换一题/);
  return cards;
}

async function checkDetachedGame(page, base, cards, nickname) {
  const panel = page.locator('#panel[open]');
  const home = page.locator('#homeContent');
  assert.equal(await home.locator('#topicSelect,#customQuestion,#pickA,#pickB,[data-edition],[data-use]').count(), 0);
  let displayedRoles;
  if (nickname) {
    await home.locator('[data-action=setup]').click();
    await home.locator('[data-size="7"]').click();
    await home.locator('[data-action=board]').click();
    await panel.locator('[data-board="double"]').click();
    await panel.locator('[data-action=done]').click();
    await home.locator('#nickname').fill(nickname);
    displayedRoles = await home.locator('.lineup [data-lineup-role]').evaluateAll(items => items.map(item => item.dataset.lineupRole));
    await page.locator('#libraryBack').click();
    await home.locator('[data-action=join]').click();
    assert.equal(await panel.locator('#joinName').inputValue(), nickname, 'Joining should reuse the configured nickname.');
    await panel.locator('#panelClose').click();
    await panel.waitFor({state:'hidden'});
  } else {
    assert.equal(await home.locator('#nickname, [data-size], [data-lineup-role]').count(), 0);
    displayedRoles = await page.evaluate(() => window.WolfEngine.boards(6).find(board => board.id === 'standard').roles);
  }
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === base + '/api/rooms' && r.request().method() === 'POST'),
    home.locator('#heroPlay').click(),
  ]);
  assert.equal(response.status(), 201);
  const payload = response.request().postDataJSON();
  for (const key of ['topic','topicId','topicOptions','question','versions','edition']) {
    assert.ok(!Object.hasOwn(payload,key), 'Room creation submitted unnecessary ' + key);
  }
  const id = await response.json();
  await panel.locator('#friendWaiting').waitFor();
  const info = await page.request.get(base + '/api/rooms/' + id.code, {headers: {Authorization: 'Bearer ' + id.token}});
  const { view,roster } = await info.json();
  assert.equal(roster[0].name, nickname || '房主');
  assert.equal(view.board.id, nickname ? 'double' : 'standard');
  assert.equal(displayedRoles.length, nickname ? 7 : 6);
  assert.deepEqual([...view.board.roles].sort(), displayedRoles.sort(), 'Room creation changed the displayed roles.');
  assert.ok(!view.topic && !view.versions?.A && !view.versions?.B, 'A hosted room retained a topic.');
  assert.ok(!cards.some(card => JSON.stringify(view).includes(card.question)));
}

async function main() {
  const server = createAppServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await require(playwright).chromium.launch({channel: process.env.UI_BROWSER || 'msedge', headless: true});
    const errors = [];
    const opts = {viewport: {width:320,height:640}, reducedMotion:'reduce'};
    for (const address of [base, pathToFileURL(path.join(__dirname, '..', 'index.html')).href]) {
      const page = await browser.newPage(opts);
      page.setDefaultTimeout(5000);
      page.on('pageerror', error => errors.push(error.message));
      const requests = [];
      page.on('request', req => { if(new URL(req.url()).pathname.endsWith('/assets/topics.js')) requests.push(req.url()); });
      await page.goto(address);
      await page.locator('#homeContent[data-page=lobby] [data-action=setup]').waitFor();
      assert.equal(requests.length, 0, 'The game homepage unexpectedly loaded the question bank.');
      const cards = await checkLibrary(page);
      assert.equal(requests.length, 1, 'Opening the library should load the question bank once.');
      if (address === base) await checkDetachedGame(page, base, cards, '云朵');
      else {
        await page.getByRole('button', {name:'本机试玩', exact:true}).click();
        await page.locator('#roomView[data-phase=room]').waitFor();
        assert.equal(await page.locator('#panel[open]').count(), 0);
      }
      await page.close();
    }
    const quick = await browser.newPage(opts);
    await quick.goto(base);
    await checkDetachedGame(quick, base, []);
    assert.equal(await quick.evaluate(() => typeof window.WolfTopics), 'undefined', 'Room creation must work without loading the library.');
    await quick.close();
    assert.deepEqual(errors, []);
    console.log('PASS: HTTP/offline topic editions, filtered draws, fixed choices, collapsible source links opening in new tabs, and topic-free hosted room.');
  } finally {
    await browser?.close();
    await new Promise(resolve => {server.close(resolve); server.closeAllConnections();});
  }
}

main().catch(error => {console.error(error); process.exitCode=1;});
