const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const { cards } = JSON.parse(read('初始题库.json'));
const editions = [
  { key: 'light', prefix: 'Q', file: '轻松版题库.md' },
  { key: 'serious', prefix: 'S', file: '严肃版题库.md' },
];

test('each edition has its own 100 distinct questions with two fixed choices each', () => {
  assert.equal(cards.length, 200);
  assert.equal(new Set(cards.map(card => card.id)).size, cards.length);
  assert.equal(new Set(cards.map(card => card.question)).size, cards.length);
  for (const { key, prefix } of editions) {
    const deck = cards.filter(card => card.edition === key);
    assert.equal(deck.length, 100, key);
    const ids = new Set(deck.map(card => card.id));
    for (let n = 1; n <= 100; n++) {
      assert.ok(ids.has(prefix + String(n).padStart(2, '0')), key + n);
    }
  }
  for (const card of cards) {
    assert.ok(card.question.trim() && card.category.trim(), card.id);
    assert.equal(card.options.length, 2, card.id);
    const [a, b] = card.options.map(option => option.trim());
    assert.ok(a && b && a !== b, card.id);
  }
});

test('every card identifies its source and explains the adaptation', () => {
  for (const card of cards) {
    assert.ok(card.source, card.id);
    for (const field of ['label', 'url', 'kind', 'note']) {
      assert.equal(typeof card.source[field], 'string', card.id + ' ' + field);
      assert.ok(card.source[field].trim(), card.id + ' ' + field);
    }
    const url = new URL(card.source.url);
    assert.ok(['https:', 'http:'].includes(url.protocol) && url.hostname, card.id);
  }
});

test('the standalone library and printable editions agree with the JSON bank', () => {
  const context = { window: {} };
  vm.runInNewContext(read('assets/topics.js'), context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.window.WolfTopics)), cards);

  const index = read('初始题库.md');
  for (const { key, file } of editions) {
    assert.ok(index.includes(`(${file})`), file);
    const document = read(file);
    const rows = document.split(/\r?\n/).filter(line => /^\| [QS]\d+ \|/.test(line));
    const deck = cards.filter(card => card.edition === key);
    assert.equal(rows.length, deck.length, file);
    const rowSet = new Set(rows);
    for (const { id, question, options: [a, b], followUp, source } of deck) {
      const reference = ` [${source.label}](${source.url}) · ${source.kind}。${source.note} |`;
      assert.ok(rowSet.has(`| ${id} | ${question} | ${a} | ${b} |${reference}`), id);
      if (followUp) assert.ok(document.includes(`**${id} 追问**　${followUp}`), id);
    }
  }
});
