// @templateName Reolink Webhook Receiver
// @templateName.de Reolink Webhook Empfaenger
// @category Cameras
// @category.de Kameras
// @version 1.1-preview
//
// Empfaengt Reolink-POST-Webhooks und zeigt Status/Fehler in der
// Multi-Status-Anzeige. Keine Ausgabe von Token oder Request-Inhalten.
// @inputs 0
// @params 2
// @param1 Geheimnis: string
// @param2 Impulsdauer_ms: integer = 1000 [50..60000]
// @outputs 5
// @output1 Ereignis: bool
// @output2 Ereignistyp: string
// @output3 Letztes_Ereignis: string
// @output4 Anzahl_Ereignisse: integer
// @output5 Multi_Status_Ausgang: string
// @webhook reolink

const s = node.state;
const groupId = `reolink-${node.id}`;
function statusJson() {
  const rows = [
    ['STATUS', 'Status', s.status ?? 'Bereit', s.httpStatus >= 400 ? 97 : 14],
    ['HTTP', 'Letzter HTTP-Code', s.httpStatus == null ? 'Noch keine Anfrage' : String(s.httpStatus), 46],
    ['DETAIL', 'Hinweis / Fehler', s.detail ?? 'Warte auf Webhook', s.httpStatus >= 400 ? 97 : 46],
    ['TYPE', 'Ereignistyp', s.type ?? 'Noch kein Ereignis', 46],
    ['TIME', 'Letztes Ereignis (UTC)', s.last ?? 'Noch keines', 46],
    ['COUNT', 'Gueltige Ereignisse', String(s.count ?? 0), 14]
  ];
  return JSON.stringify({
    group: {
      id: groupId,
      name: 'Reolink Webhook',
      values: rows.map(([id, name, value, icon]) => ({
        id: `${groupId}-${id}`, name, value, icon
      }))
    },
    update: true
  });
}
function report(code, detail, status) {
  s.httpStatus = code;
  s.detail = detail;
  s.status = status;
  return { Multi_Status_Ausgang: statusJson() };
}

if (node.trigger === 'startup') {
  s.count = 0;
  s.httpStatus = null;
  s.status = 'Bereit';
  s.detail = 'Warte auf Webhook';
  s.type = 'Noch kein Ereignis';
  s.last = 'Noch keines';
  return {
    Ereignis: false,
    Anzahl_Ereignisse: 0,
    Multi_Status_Ausgang: statusJson()
  };
}
if (node.trigger === 'timer' && node.timer === 'impuls_aus') {
  return { Ereignis: false };
}
if (node.trigger !== 'request') return;

if (node.request.method !== 'POST') {
  node.respond('Method Not Allowed', { status: 405 });
  return report(405, 'Nur POST erlaubt', 'Anfrage abgewiesen');
}
const secret = String(Geheimnis ?? '');
if (secret.length < 16) {
  node.respond('Webhook not configured', { status: 503 });
  return report(503, 'Geheimnis fehlt oder ist zu kurz', 'Konfigurationsfehler');
}
if (String(node.request.query?.token ?? '') !== secret) {
  node.respond('Forbidden', { status: 403 });
  return report(403, 'Token fehlt oder stimmt nicht', 'Anfrage abgewiesen');
}

let eventType = 'Reolink-Ereignis';
try {
  const body = await node.request.text();
  if (body) {
    try {
      const data = JSON.parse(body);
      if (data && typeof data === 'object') {
        const type = data.eventType ?? data.event ?? data.type ?? data.alarm?.type;
        if (typeof type === 'string' && type.length > 0) {
          eventType = type.slice(0, 100);
        }
      }
    } catch {
      // Unbekanntes Textformat: als generisches Ereignis behandeln.
    }
  }
} catch (e) {
  node.respond('Invalid body', { status: 400 });
  return report(400, 'Request-Inhalt konnte nicht gelesen werden', 'Anfrage abgewiesen');
}
s.count = (s.count ?? 0) + 1;
s.type = eventType;
s.last = new Date(node.now()).toISOString();
s.httpStatus = 200;
s.status = 'Ereignis empfangen';
s.detail = 'POST erfolgreich verarbeitet';
node.after(Impulsdauer_ms, 'impuls_aus');
node.respond({ ok: true });
return {
  Ereignis: true,
  Ereignistyp: eventType,
  Letztes_Ereignis: s.last,
  Anzahl_Ereignisse: s.count,
  Multi_Status_Ausgang: statusJson()
};
