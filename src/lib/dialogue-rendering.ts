import { EpubCFI } from 'epubjs';
import { detectSpeech, type Evidence } from './smart-dialogue';

type Segment = { node: Text; start: number; end: number };
type Point = { node: Node; offset: number };
export interface DialogueLocations {
  toSource(cfi: string): string;
  toRendered(cfi: string): string;
}

const BLOCKS = 'p, div, li, blockquote';
const EXCLUDED = 'head, h1, h2, h3, h4, h5, h6, pre, code, script, style, svg, math, textarea, button, select, iframe, [hidden], [aria-hidden="true"], .chapter-title, .chapterTitle, .chapter-heading, .chapterHeading, .chapter_name, .chapterName, .chap-title, .taiyou-chapter-heading';
const installed = new WeakMap<Document, DialogueLocations>();
const inspected = new WeakSet<Document>();

/** The reader's source CFIs must never include presentation-only span nodes.
 * epub.js 0.3.93 ignores ignoreClass in its location mapping, so translate
 * both directions using the original DOM and exact text-node offsets instead.
 * The detached source clone is never inserted into a document or persisted. */
export function decorateDialogue(doc: Document): DialogueLocations | undefined {
  if (inspected.has(doc)) return installed.get(doc);
  inspected.add(doc);
  if (!doc.body) return;
  const blocks = Array.from(doc.body.querySelectorAll(BLOCKS)).filter(el =>
    !el.closest(EXCLUDED) && !el.querySelector(BLOCKS) &&
    !/^(?:chap(?:ter)?\.?|ch\.)\s*(?:\d+|[IVXLCDM]+)\b|^第.{1,20}[章节回]|^(?:prologue|epilogue)\b/i.test((el.textContent || '').trim()),
  );
  // Bound pathological EPUBs rather than making reading depend on decoration.
  if (blocks.length > 5000) return;
  const entries = blocks.map(block => {
    const walker = doc.createTreeWalker(block, 4);
    const nodes: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      if (!(node.parentElement?.closest(EXCLUDED))) nodes.push(node as Text);
    return { nodes, text: nodes.map(node => node.data).join(''), explicitSpeech: block.matches('.dialogue, .direct-speech, [data-dialogue="true"]'), listItem: !!block.closest('li') };
  });
  if (entries.reduce((sum, item) => sum + item.text.length, 0) > 300000) return;
  const ranges = detectSpeech(entries);
  if (!ranges.some(spans => spans.length)) return;

  // Prepare all replacement nodes before changing anything in the live DOM.
  // Retain one clone of the unmodified document, not a second displayed EPUB.
  const source = doc.cloneNode(true) as Document;
  const sourceByLive = new WeakMap<Node, Node>();
  const liveBySource = new WeakMap<Node, Node>();
  const stack: Array<[Node, Node]> = [[doc, source]];
  while (stack.length) {
    const [live, original] = stack.pop()!;
    sourceByLive.set(live, original);
    liveBySource.set(original, live);
    if (live.childNodes.length !== original.childNodes.length) return;
    for (let i = 0; i < live.childNodes.length; i++) stack.push([live.childNodes[i], original.childNodes[i]]);
  }

  const piecesBySource = new WeakMap<Node, Segment[]>();
  const sourcePiece = new WeakMap<Node, { node: Node; start: number }>();
  const replacements: Array<{ old: Text; replacement: Node[] }> = [];
  for (let b = 0; b < entries.length; b++) {
    const { nodes } = entries[b];
    const spans = ranges[b];
    if (!spans.length) continue;
    let offset = 0, spanIndex = 0;
    for (const node of nodes) {
      const length = node.length;
      while (spanIndex < spans.length && spans[spanIndex].end <= offset) spanIndex++;
      const local = [];
      for (let j = spanIndex; j < spans.length && spans[j].start < offset + length; j++) {
        local.push({ start: Math.max(0, spans[j].start - offset), end: Math.min(length, spans[j].end - offset), evidence: spans[j].evidence });
      }
      offset += length;
      if (!local.length || !length) continue;
      const original = sourceByLive.get(node);
      if (!original) return;
      const pieces: Segment[] = [], replacement: Node[] = [];
      function append(start: number, end: number, evidence?: Evidence) {
        if (end <= start) return;
        const text = doc.createTextNode(node.data.slice(start, end));
        pieces.push({ node: text, start, end });
        sourcePiece.set(text, { node: original!, start });
        if (evidence) {
          const span = doc.createElementNS('http://www.w3.org/1999/xhtml', 'span');
          span.setAttribute('data-taiyou-dialogue', evidence);
          span.appendChild(text);
          replacement.push(span);
        } else replacement.push(text);
      }
      let cursor = 0;
      for (const range of local) {
        append(cursor, range.start);
        append(range.start, range.end, range.evidence);
        cursor = range.end;
      }
      append(cursor, length);
      piecesBySource.set(original, pieces);
      replacements.push({ old: node, replacement });
    }
  }
  if (!replacements.length) return;
  for (const { old, replacement } of replacements) old.replaceWith(...replacement);

  function sourcePoint(node: Node, offset: number): Point {
    const piece = sourcePiece.get(node);
    if (piece) return { node: piece.node, offset: piece.start + offset };
    const original = sourceByLive.get(node);
    if (!original) throw Error('Unmapped rendered EPUB location');
    if (node.nodeType === 3) return { node: original, offset };
    // EPUB.js element CFIs identify an element rather than a child offset.
    if (offset === 0) return { node: original, offset: 0 };
    throw Error('Unsupported rendered element offset');
  }
  function livePoint(node: Node, offset: number): Point {
    const pieces = piecesBySource.get(node);
    if (pieces?.length) {
      const segment = pieces.find(piece => offset < piece.end) || pieces.at(-1)!;
      if (offset < segment.start || offset > segment.end) throw Error('Invalid source text offset');
      return { node: segment.node, offset: offset - segment.start };
    }
    const live = liveBySource.get(node);
    if (!live || !doc.contains(live)) throw Error('Unmapped source EPUB location');
    if (node.nodeType === 3 || offset === 0) return { node: live, offset };
    throw Error('Unsupported source element offset');
  }
  function translate(cfi: string, from: Document, to: Document, point: (node: Node, offset: number) => Point): string {
    const parsed = new EpubCFI(cfi);
    const range = parsed.toRange(from);
    if (!range) throw Error('Unresolved EPUB location');
    const start = point(range.startContainer, range.startOffset);
    if (!parsed.range && start.node.nodeType !== 3) return new EpubCFI(start.node, parsed.base).toString();
    const mapped = to.createRange();
    mapped.setStart(start.node, start.offset);
    if (parsed.range) {
      const end = point(range.endContainer, range.endOffset);
      mapped.setEnd(end.node, end.offset);
    } else mapped.collapse(true);
    return new EpubCFI(mapped, parsed.base).toString();
  }
  const adapter = {
    toSource: (cfi: string) => translate(cfi, doc, source, sourcePoint),
    toRendered: (cfi: string) => translate(cfi, source, doc, livePoint),
  };
  installed.set(doc, adapter);
  return adapter;
}

/** Bind to the pinned EPUB.js renderer only. Canonicalise location reports
 * before EPUB.js stores them (including its resize/resume behaviour). */
export function installDialogueLocations(renderer: any): void {
  if (typeof renderer.located !== 'function') return;
  const locations = new WeakMap<object, DialogueLocations>();
  const originalLocated = renderer.located.bind(renderer);
  renderer.hooks.render.register((view: any) => {
    const contents = view?.contents;
    if (!contents?.document || typeof contents.locationOf !== 'function' || locations.has(contents)) return;
    const adapter = decorateDialogue(contents.document);
    if (!adapter) return;
    locations.set(contents, adapter);
    const locationOf = contents.locationOf.bind(contents);
    contents.locationOf = (target: string, ...args: unknown[]) =>
      locationOf(typeof target === 'string' && target.startsWith('epubcfi(') ? adapter.toRendered(target) : target, ...args);
  });
  renderer.located = (reported: any[]) => {
    try {
      return originalLocated(reported.map(item => {
        const contents = renderer.getContents().find((entry: any) => entry.sectionIndex === item.index);
        const adapter = contents && locations.get(contents);
        if (!adapter) return item;
        return { ...item, mapping: { ...item.mapping,
          start: adapter.toSource(item.mapping.start), end: adapter.toSource(item.mapping.end) } };
      }));
    } catch {
      // Never publish an unverified presentation-specific CFI as progress.
      return {};
    }
  };
}
