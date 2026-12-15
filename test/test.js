// Run: npm install && npm test
const assert = require('assert');
const path = require('path');
const Module = require('module');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
Object.assign(global, {
  window: dom.window, document: dom.window.document, MutationObserver: dom.window.MutationObserver,
  getComputedStyle: dom.window.getComputedStyle, MouseEvent: dom.window.MouseEvent,
  KeyboardEvent: dom.window.KeyboardEvent, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement,
});

// Stub for MarkEdit's built-in 'markedit-api' module.
const calls = { ext: [], menu: [] };
const stub = { MarkEdit: { addExtension: e => calls.ext.push(e), addMainMenuItem: m => calls.menu.push(m) } };
const resolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) {
  return req === 'markedit-api' ? 'markedit-api' : resolve.call(this, req, ...rest);
};
require.cache['markedit-api'] = { id: 'markedit-api', filename: 'markedit-api', loaded: true, exports: stub };

const t = require('../markedit-simple-tables.js');
const { EditorState } = require('@codemirror/state');
const { EditorView } = require('@codemirror/view');
const md = require('fs').readFileSync(path.join(__dirname, 'sample.md'), 'utf8');

// Parsing
const doc = EditorState.create({ doc: md }).doc;
const tables = t.findTables(doc);
assert.strictEqual(tables.length, 1, 'one table, the fenced one is ignored');
assert.deepStrictEqual(t.splitRow('| a \\| b | c |'), ['a \\| b', 'c']);
assert.strictEqual(t.escapeCell('a|b'), 'a\\|b');
assert.deepStrictEqual(['10', '2', '1.5', '۳'].sort(t.compareCells), ['1.5', '2', '۳', '10']);
const p = t.parseTable(doc.sliceString(doc.line(tables[0].fromLine).from, doc.line(tables[0].toLine).to));
assert.deepStrictEqual(p.align, ['', 'right', 'center', '']);
assert.deepStrictEqual(t.parseTable(t.serialize(p)).rows, p.rows, 'serialize round-trips');

// Rendering in an editor
const view = new EditorView({
  state: EditorState.create({ doc: md, extensions: calls.ext[0], selection: { anchor: 0 } }),
  parent: document.body,
});
const widget = () => document.querySelector('.cm-simple-table');
assert.ok(widget(), 'table is rendered');
assert.strictEqual(widget().querySelectorAll('tbody tr').length, 5);

// Sort by Price, descending on second click
const sortBtn = () => widget().querySelectorAll('th')[1].querySelector('.cm-simple-table-sort');
sortBtn().dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
sortBtn().dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
const firstRow = view.state.doc.toString().split('\n').find(l => l.startsWith('| ') && !l.startsWith('| Item') && !l.includes('---'));
assert.ok(firstRow.startsWith('| Cherry'), 'highest price first: ' + firstRow);

// Edit a cell
const cell = widget().querySelector('td .cm-simple-table-cell[data-col="3"]');
cell.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
cell.textContent = 'edited | value';
cell.dispatchEvent(new window.FocusEvent('blur'));
assert.ok(view.state.doc.toString().includes('edited \\| value'), 'edit is written back');

// Cursor inside the table shows the source
const tableStart = view.state.doc.toString().indexOf('| Item');
view.dispatch({ selection: { anchor: tableStart + 2 } });
assert.strictEqual(widget(), null, 'source shown while editing');

// Menu toggle
view.dispatch({ selection: { anchor: 0 } });
stub.MarkEdit.editorView = view;
calls.menu[0].children[0].action();
assert.strictEqual(widget(), null, 'toggled off');
calls.menu[0].children[0].action();
assert.ok(widget(), 'toggled back on');

console.log('All tests passed');
view.destroy();
process.exit(0);
