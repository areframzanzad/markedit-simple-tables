/*
 * MarkEdit Simple Tables
 *
 * Interactive Markdown tables for MarkEdit 1.20.x (macOS 13 Ventura).
 * Plain CommonJS, uses only the CodeMirror modules MarkEdit already ships.
 *
 * - Tables are shown as real tables while the cursor is outside them.
 * - Click a header's arrow to sort by that column (click again to reverse).
 * - Click a cell to edit it; Enter or clicking away saves, Tab moves to the
 *   next cell, Escape cancels.
 * - "Source" (or moving the cursor into the table with the keyboard) shows
 *   the Markdown text again.
 * - Extensions > Simple Tables > Toggle Interactive Tables turns it on/off.
 */

const { MarkEdit } = require('markedit-api');
const { EditorView, Decoration, WidgetType } = require('@codemirror/view');
const { StateField, StateEffect, RangeSetBuilder } = require('@codemirror/state');

// ---------- Markdown table parsing ----------

const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') { cur += '\\|'; i++; continue; }
    if (ch === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function isRow(line) {
  return line.includes('|') && line.trim() !== '';
}

/** Finds tables as [{ fromLine, toLine }] (1-based line numbers). */
function findTables(doc) {
  const tables = [];
  let inFence = false;
  for (let n = 1; n <= doc.lines; n++) {
    const text = doc.line(n).text;
    if (/^\s*(```|~~~)/.test(text)) { inFence = !inFence; continue; }
    if (inFence) continue;
    if (n < doc.lines && isRow(text) && DELIMITER.test(doc.line(n + 1).text) && text.trim().startsWith('|') ) {
      let end = n + 1;
      while (end < doc.lines && isRow(doc.line(end + 1).text) && !DELIMITER.test(doc.line(end + 1).text)) end++;
      tables.push({ fromLine: n, toLine: end });
      n = end;
    }
  }
  return tables;
}

function parseTable(text) {
  const lines = text.split('\n');
  const header = splitRow(lines[0]);
  const delimiter = splitRow(lines[1]);
  const align = delimiter.map(d => {
    const l = d.startsWith(':'), r = d.endsWith(':');
    return l && r ? 'center' : r ? 'right' : l ? 'left' : '';
  });
  const rows = lines.slice(2).map(splitRow);
  return { header, delimiterLine: lines[1], align, rows };
}

function escapeCell(text) {
  return text.replace(/\n/g, ' ').replace(/(^|[^\\])\|/g, '$1\\|').trim();
}

function serialize(table) {
  const width = Math.max(table.header.length, ...table.rows.map(r => r.length));
  const pad = r => { const c = r.slice(); while (c.length < width) c.push(''); return c; };
  const line = r => '| ' + pad(r).join(' | ') + ' |';
  return [line(table.header), table.delimiterLine, ...table.rows.map(line)].join('\n');
}

function compareCells(a, b) {
  const toNum = s => {
    const latin = s.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    const m = latin.replace(/[,\s*_]/g, '').match(/^-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : NaN;
  };
  const na = toNum(a), nb = toNum(b);
  if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
  return a.localeCompare(b, ['fa', 'en'], { numeric: true, sensitivity: 'base' });
}

// Plain-text view of a cell: drop the most common inline Markdown markers.
function displayText(md) {
  return md
    .replace(/\\\|/g, '|')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
}

// ---------- Widget ----------

const sortState = new Map(); // table start offset -> { col, dir }

class TableWidget extends WidgetType {
  constructor(text, from, to) {
    super();
    this.text = text;
    this.from = from;
    this.to = to;
  }

  eq(other) {
    return other.text === this.text && other.from === this.from;
  }

  toDOM(view) {
    const table = parseTable(this.text);
    const wrap = document.createElement('div');
    wrap.className = 'cm-simple-table';

    const bar = document.createElement('div');
    bar.className = 'cm-simple-table-bar';
    const source = document.createElement('button');
    source.textContent = 'Source';
    source.title = 'Show the Markdown source of this table';
    source.onmousedown = e => {
      e.preventDefault();
      view.dispatch({ selection: { anchor: this.from }, scrollIntoView: true });
      view.focus();
    };
    bar.appendChild(source);
    wrap.appendChild(bar);

    const el = document.createElement('table');
    const thead = el.createTHead().insertRow();
    table.header.forEach((h, c) => {
      const th = document.createElement('th');
      th.style.textAlign = table.align[c] || 'start';
      const label = this.editableCell(view, table, -1, c, h);
      const sort = document.createElement('span');
      const st = sortState.get(this.from);
      sort.className = 'cm-simple-table-sort';
      sort.textContent = st && st.col === c ? (st.dir > 0 ? '▲' : '▼') : '⇅';
      sort.title = 'Sort by this column';
      sort.onmousedown = e => {
        e.preventDefault();
        e.stopPropagation();
        const prev = sortState.get(this.from);
        const dir = prev && prev.col === c ? -prev.dir : 1;
        const sorted = { ...table, rows: table.rows.slice().sort((a, b) => dir * compareCells(a[c] || '', b[c] || '')) };
        sortState.set(this.from, { col: c, dir });
        this.commit(view, serialize(sorted));
      };
      th.appendChild(label);
      th.appendChild(sort);
      thead.appendChild(th);
    });

    const tbody = el.createTBody();
    const width = table.header.length;
    table.rows.forEach((row, r) => {
      const tr = tbody.insertRow();
      for (let c = 0; c < width; c++) {
        const td = tr.insertCell();
        td.style.textAlign = table.align[c] || 'start';
        td.appendChild(this.editableCell(view, table, r, c, row[c] || ''));
      }
    });

    wrap.appendChild(el);
    return wrap;
  }

  editableCell(view, table, r, c, md) {
    const span = document.createElement('span');
    span.className = 'cm-simple-table-cell';
    span.dir = 'auto';
    span.textContent = displayText(md);
    span.dataset.row = String(r);
    span.dataset.col = String(c);

    let editing = false;
    span.onmousedown = e => {
      e.stopPropagation();
      if (editing) return;
      e.preventDefault();
      editing = true;
      span.contentEditable = 'true';
      span.textContent = md.replace(/\\\|/g, '|'); // edit the raw Markdown
      span.focus();
      const range = document.createRange();
      range.selectNodeContents(span);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    };

    let cancelled = false;
    span.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); span.blur(); }
      else if (e.key === 'Escape') { e.preventDefault(); cancelled = true; span.blur(); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        const cells = Array.from(span.closest('table').querySelectorAll('.cm-simple-table-cell'));
        const next = cells[cells.indexOf(span) + (e.shiftKey ? -1 : 1)];
        this.pendingFocus = next ? { row: next.dataset.row, col: next.dataset.col } : null;
        span.blur();
      }
    };

    span.onblur = () => {
      if (!editing) return;
      editing = false;
      span.contentEditable = 'false';
      const value = escapeCell(span.textContent || '');
      const focus = this.pendingFocus;
      this.pendingFocus = null;
      if (cancelled || value === md) {
        cancelled = false;
        span.textContent = displayText(md);
        if (focus) this.focusCell(view, focus);
        return;
      }
      const next = {
        ...table,
        header: table.header.slice(),
        rows: table.rows.map(row => row.slice()),
      };
      if (r < 0) next.header[c] = value;
      else { while (next.rows[r].length <= c) next.rows[r].push(''); next.rows[r][c] = value; }
      this.commit(view, serialize(next));
      if (focus) setTimeout(() => this.focusCell(view, focus), 0);
    };

    return span;
  }

  focusCell(view, { row, col }) {
    const sel = `.cm-simple-table-cell[data-row="${row}"][data-col="${col}"]`;
    const dom = view.domAtPos(Math.min(this.from, view.state.doc.length)).node;
    const root = (dom.nodeType === 1 ? dom : dom.parentElement).closest('.cm-content') || view.contentDOM;
    const target = Array.from(root.querySelectorAll(sel)).find(Boolean);
    if (target) target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  }

  commit(view, insert) {
    view.dispatch({ changes: { from: this.from, to: this.to, insert } });
  }

  ignoreEvent() {
    return true;
  }
}

// ---------- State ----------

const toggleEffect = StateEffect.define();

const enabledField = StateField.define({
  create: () => true,
  update: (value, tr) => {
    for (const e of tr.effects) if (e.is(toggleEffect)) return !value;
    return value;
  },
});

function buildDecorations(state) {
  const builder = new RangeSetBuilder();
  if (!state.field(enabledField)) return builder.finish();
  const doc = state.doc;
  const head = state.selection.main.head;
  for (const t of findTables(doc)) {
    const from = doc.line(t.fromLine).from;
    const to = doc.line(t.toLine).to;
    if (head >= from && head <= to) continue; // editing source here
    const text = doc.sliceString(from, to);
    builder.add(from, to, Decoration.replace({ widget: new TableWidget(text, from, to), block: true }));
  }
  return builder.finish();
}

const tablesField = StateField.define({
  create: buildDecorations,
  update(value, tr) {
    if (tr.docChanged || tr.selection || tr.effects.some(e => e.is(toggleEffect))) {
      return buildDecorations(tr.state);
    }
    return value;
  },
  provide: f => EditorView.decorations.from(f),
});

const theme = EditorView.baseTheme({
  '.cm-simple-table': { padding: '4px 0', overflowX: 'auto' },
  '.cm-simple-table table': { borderCollapse: 'collapse', fontFamily: 'system-ui, -apple-system, sans-serif', fontSize: '0.95em' },
  '.cm-simple-table th, .cm-simple-table td': { border: '1px solid #8884', padding: '3px 8px', verticalAlign: 'top' },
  '.cm-simple-table th': { fontWeight: '600', whiteSpace: 'nowrap' },
  '&light .cm-simple-table th': { background: '#0000000a' },
  '&dark .cm-simple-table th': { background: '#ffffff12' },
  '.cm-simple-table-cell': { display: 'inline-block', minWidth: '1em', minHeight: '1.2em', outline: 'none', cursor: 'text' },
  '.cm-simple-table-cell[contenteditable=true]': { boxShadow: '0 0 0 2px #0a84ff', borderRadius: '2px' },
  '.cm-simple-table-sort': { marginInlineStart: '6px', opacity: '0.45', cursor: 'pointer', userSelect: 'none', fontSize: '0.8em' },
  '.cm-simple-table-sort:hover': { opacity: '1' },
  '.cm-simple-table-bar': { textAlign: 'end' },
  '.cm-simple-table-bar button': { font: 'inherit', fontSize: '0.75em', opacity: '0.5', border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', padding: '0 2px' },
  '.cm-simple-table-bar button:hover': { opacity: '1', textDecoration: 'underline' },
});

MarkEdit.addExtension([enabledField, tablesField, theme]);

MarkEdit.addMainMenuItem({
  title: 'Simple Tables',
  children: [
    {
      title: 'Toggle Interactive Tables',
      action: () => {
        const view = MarkEdit.editorView;
        view.dispatch({ effects: toggleEffect.of(null) });
      },
    },
  ],
});

// Exposed for tests.
if (typeof module !== 'undefined') {
  module.exports = { splitRow, findTables, parseTable, serialize, compareCells, escapeCell, buildDecorations, enabledField, tablesField };
}
