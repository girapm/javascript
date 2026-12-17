// @templateName NRW Holiday Calendar
// @templateName.de Feiertagskalender NRW
// @category Date and Time
// @category.de Datum und Zeit
// @author Jan Klee
// @version 2.0
// Berechnet die gesetzlichen Feiertage in Nordrhein-Westfalen.
// Liefert Feiertage heute und morgen sowie ein Tagesprofil.
// Aktualisiert sich alle 60 Sekunden; optionales Testdatum YYYY-MM-DD.
// @inputs 1
// @input1 Testdatum: string = "0"
// @outputs 7
// @output1 Feiertag_Heute: bool
// @output2 Feiertag_Morgen: bool
// @output3 Feiertagsname_Heute: string
// @output4 Feiertagsname_Morgen: string
// @output5 Tagesprofil: integer [0..2]
// @output6 Verwendetes_Datum: string
// @output7 Statusmeldung: string

if (node.trigger === 'startup') node.every(60000, 'calendar');

function pad2(n) { return String(n).padStart(2, '0'); }
function createDate(y, m, d) { return new Date(y, m - 1, d, 12, 0, 0, 0); }
function formatDate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function addDays(d, n) {
  const result = new Date(d.getTime());
  result.setDate(result.getDate() + n);
  return result;
}
function parseInputDate(value) {
  const text = String(value ?? '').trim();
  if (text === '' || text === '0') {
    const now = new Date();
    return createDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) throw new Error('Testdatum muss YYYY-MM-DD sein.');
  const y = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
  if (y < 1583 || y > 9999) throw new Error('Jahr muss zwischen 1583 und 9999 liegen.');
  const date = createDate(y, m, d);
  if (date.getFullYear() !== y || date.getMonth() + 1 !== m || date.getDate() !== d)
    throw new Error('Ungueltiges Datum.');
  return date;
}
function getEasterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return createDate(year, month, day);
}
function getHolidaysNRW(year) {
  const holidays = {};
  const easter = getEasterSunday(year);
  const add = (date, name) => { holidays[formatDate(date)] = name; };
  add(createDate(year, 1, 1), 'Neujahr');
  add(createDate(year, 5, 1), 'Tag der Arbeit');
  add(createDate(year, 10, 3), 'Tag der Deutschen Einheit');
  add(createDate(year, 11, 1), 'Allerheiligen');
  add(createDate(year, 12, 25), '1. Weihnachtstag');
  add(createDate(year, 12, 26), '2. Weihnachtstag');
  add(addDays(easter, -2), 'Karfreitag');
  add(addDays(easter, 1), 'Ostermontag');
  add(addDays(easter, 39), 'Christi Himmelfahrt');
  add(addDays(easter, 50), 'Pfingstmontag');
  add(addDays(easter, 60), 'Fronleichnam');
  return holidays;
}
function getHolidayName(date) {
  return getHolidaysNRW(date.getFullYear())[formatDate(date)] ?? '';
}
try {
  const today = parseInputDate(Testdatum);
  const tomorrow = addDays(today, 1);
  const nameToday = getHolidayName(today);
  const nameTomorrow = getHolidayName(tomorrow);
  const isToday = nameToday !== '';
  return {
    Feiertag_Heute: isToday,
    Feiertag_Morgen: nameTomorrow !== '',
    Feiertagsname_Heute: nameToday,
    Feiertagsname_Morgen: nameTomorrow,
    Tagesprofil: isToday ? 2 : (today.getDay() === 0 ? 1 : 0),
    Verwendetes_Datum: formatDate(today),
    Statusmeldung: 'OK'
  };
} catch (error) {
  console.error('Feiertagskalender NRW:', String(error));
  // Bei Fehler das letzte Tagesprofil und die übrigen Fachausgänge beibehalten.
  return { Statusmeldung: 'Fehler: ' + String(error.message ?? error) };
}
