/**
 * jsdom has no layout engine, so every element reports a 0×0 bounding box.
 * The scanner intentionally skips fields that are not measurably on screen,
 * so DOM tests install a usable box for all elements first.
 */
export function installLayoutStubs(): void {
  const rect = {
    x: 10,
    y: 10,
    top: 10,
    left: 10,
    right: 210,
    bottom: 34,
    width: 200,
    height: 24,
    toJSON: () => ({}),
  } as DOMRect;

  HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect(): DOMRect {
    return rect;
  };
}

export function renderHtml(html: string): void {
  document.body.innerHTML = html;
}
