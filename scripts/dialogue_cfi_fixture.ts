import { EpubCFI } from 'epubjs';
import { decorateDialogue, installDialogueLocations } from '../src/lib/dialogue-rendering';

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
const BASE = '/6/2[fixture]';
function pointCfi(doc: Document, node: Node, offset: number) {
  const range = doc.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  return new EpubCFI(range, BASE).toString();
}
function textNodes(doc: Document): Text[] {
  const walker = doc.createTreeWalker(doc.body, 4);
  const result: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) result.push(node as Text);
  return result;
}
export function runDialogueCfiChecks() {
  const markup = '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Fixture</title></head><body>' +
    '<h2>Chapter 1</h2><p id="mixed">She said, “Wait <em>here</em>, please.” He didn’t move. "All right."</p>' +
    '<p>“Another paragraph,</p><p>“continues here.” Then she left.</p>' +
    '<p>‘Hello,’ he said. <strong>Unchanged</strong> after the quote.</p>' +
    '<p>Are you leaving?</p><p>Yes, I have to.</p><p>– Stay here.</p><p>– I cannot.</p>' +
    '<pre>“Not prose”</pre><p>Unmatched “quote</p></body></html>';
  for (const mime of ['application/xhtml+xml', 'text/html'] as const) {
    const doc = new DOMParser().parseFromString(markup, mime);
    const original = doc.cloneNode(true) as Document;
    const anchors = textNodes(doc).flatMap(node =>
      Array.from({ length: node.length + 1 }, (_, offset) =>
        ({ cfi: pointCfi(doc, node, offset), expected: node.data.slice(offset) })));
    const adapter = decorateDialogue(doc);
    assert(adapter, 'Dialogue decoration was not installed');
    assert(decorateDialogue(doc) === adapter, 'Repeated decoration changed adapter');
    assert(doc.body.textContent === original.body.textContent, 'Original text changed');
    assert(doc.querySelector('em')?.textContent === 'here', 'Inline emphasis changed');
    assert(!doc.querySelector('pre [data-taiyou-dialogue]'), 'Code was decorated');
    assert(!doc.querySelector('p:last-child [data-taiyou-dialogue]'), 'Unmatched quotation was decorated');
    for (const { cfi, expected } of anchors) {
      const rendered = adapter.toRendered(cfi);
      assert(adapter.toSource(rendered) === cfi, 'Original CFI round trip changed');
      const range = new EpubCFI(rendered).toRange(doc);
      assert(range, 'Rendered CFI did not resolve');
      const remaining = range.startContainer.textContent?.slice(range.startOffset) || '';
      assert(expected.startsWith(remaining), 'Rendered location moved within original text');
    }
    for (const node of textNodes(doc)) {
      for (let offset = 0; offset < node.length; offset++) {
        const rendered = pointCfi(doc, node, offset);
        const canonical = adapter.toSource(rendered);
        const sourceRange = new EpubCFI(canonical).toRange(original);
        assert(sourceRange?.startContainer.textContent?.[sourceRange.startOffset] === node.data[offset], 'Rendered location does not resolve on original EPUB');
      }
    }
    const raw = original.getElementById('mixed')!;
    const selection = original.createRange();
    selection.setStart(raw.firstChild!, 10);
    selection.setEnd(raw.lastChild!, 9);
    const cfi = new EpubCFI(selection, BASE).toString();
    const decoratedSelection = new EpubCFI(adapter.toRendered(cfi)).toRange(doc);
    assert(decoratedSelection?.toString() === selection.toString(), 'Cross-markup selection changed');
    assert(adapter.toSource(adapter.toRendered(cfi)) === cfi, 'Range CFI round trip changed');
  }

  // Characterise the actual rendition adapter contract independently of layout.
  const doc = new DOMParser().parseFromString(markup, 'application/xhtml+xml');
  const rawCfi = pointCfi(doc, doc.getElementById('mixed')!.firstChild!, 12);
  let hook: ((view: unknown) => void) | undefined;
  let displayed = '';
  const contents = { document: doc, sectionIndex: 0, locationOf(target: string) { displayed = target; return { top: 1, left: 0 }; } };
  const renderer = {
    hooks: { render: { register(fn: (view: unknown) => void) { hook = fn; } } },
    getContents: () => [contents],
    located: (items: unknown[]) => items,
  };
  installDialogueLocations(renderer);
  assert(hook, 'Render hook not registered');
  hook({ contents });
  contents.locationOf(rawCfi);
  assert(displayed !== rawCfi, 'Source CFI not mapped to decorated text');
  const result = renderer.located([{ index: 0, mapping: { start: displayed, end: displayed } }]) as Array<{ mapping: { start: string; end: string } }>;
  assert(result[0]?.mapping.start === rawCfi && result[0]?.mapping.end === rawCfi, 'Rendition published a noncanonical location');
  return 'Dialogue CFI round trips passed for XHTML, HTML, mixed inline text and selection ranges.';
}
