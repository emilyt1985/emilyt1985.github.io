// Which holiday theme is on today. Each theme in CONFIG.holidays has from/to dates
// (month-day, both included; a range can run over New Year). &theme=<name> in the link previews one.
export function activeHoliday(list = []) {
  const preview = new URLSearchParams(location.search).get('theme');
  if (preview) return list.find((h) => h.theme === preview) || null;
  const d = new Date(), md = String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return list.find((h) => (h.from <= h.to ? md >= h.from && md <= h.to : md >= h.from || md <= h.to)) || null;
}
