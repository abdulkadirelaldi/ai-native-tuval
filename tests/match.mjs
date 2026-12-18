// Golden karşılaştırması: normalize edilmiş kutu beklenen kritik alanlarla uyuşuyor mu?
const lc = (s) => String(s).toLocaleLowerCase("tr").trim();

export function matches(widget, expect) {
  if (expect.type === null) return widget === null;
  if (!widget || widget.type !== expect.type) return false;
  const p = widget.props;
  if (expect.target && p.target !== expect.target) return false;
  if (expect.show_progress !== undefined && p.show_progress !== expect.show_progress) return false;
  if (expect.city && lc(p.city) !== lc(expect.city)) return false;
  if (expect.timezone && p.timezone !== expect.timezone) return false;
  if (expect.chart_kind && p.kind !== expect.chart_kind) return false;
  if (expect.values && JSON.stringify(p.values) !== JSON.stringify(expect.values)) return false;
  if (expect.items && JSON.stringify(p.items.map((i) => lc(i.text))) !== JSON.stringify(expect.items.map(lc))) return false;
  if (expect.urls && JSON.stringify(p.links.map((l) => l.url).sort()) !== JSON.stringify([...expect.urls].sort())) return false;
  return true;
}
