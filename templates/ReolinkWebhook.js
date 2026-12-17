// @templateName Reolink Webhook Receiver
// @templateName.de Reolink Webhook Empfänger
// @category Cameras
// @category.de Kameras
// @version 1.0-preview
//
// Empfängt HTTP-POST-Ereignisse einer Reolink-Kamera.
// Ein Geheimnis im URL-Parameter token ist erforderlich.
// @inputs 0
// @params 2
// @param1 Geheimnis: string
// @param2 Impulsdauer_ms: integer = 1000 [50..60000]
// @outputs 4
// @output1 Ereignis: bool
// @output2 Ereignistyp: string
// @output3 Letztes_Ereignis: string
// @output4 Anzahl_Ereignisse: integer
// @webhook reolink

if (node.trigger === 'startup') {
  node.state.count = 0;
  return { Ereignis: false, Anzahl_Ereignisse: 0 };
}
if (node.trigger === 'timer' && node.timer === 'impuls_aus') {
  return { Ereignis: false };
}
if (node.trigger !== 'request') return;

if (node.request.method !== 'POST') {
  node.respond('Method Not Allowed', { status: 405 });
  return;
}
const secret = String(Geheimnis ?? '');
if (secret.length < 16) {
  node.respond('Webhook not configured', { status: 503 });
  return;
}
if (String(node.request.query?.token ?? '') !== secret) {
  node.respond('Forbidden', { status: 403 });
  return;
}

let eventType = 'Reolink-Ereignis';
try {
  const body = await node.request.text();
  if (body) {
    try {
      const data = JSON.parse(body);
      if (data && typeof data === 'object') {
        const type = data.eventType ?? data.event ?? data.type ?? data.alarm?.type;
        if (typeof type === 'string' && type.length > 0) eventType = type.slice(0, 100);
      }
    } catch {
      // Unbekanntes Textformat: Webhook trotzdem als Ereignis behandeln.
    }
  }
} catch (e) {
  node.respond('Invalid body', { status: 400 });
  return;
}
node.state.count = (node.state.count ?? 0) + 1;
node.after(Impulsdauer_ms, 'impuls_aus');
node.respond({ ok: true });
return {
  Ereignis: true,
  Ereignistyp: eventType,
  Letztes_Ereignis: new Date(node.now()).toISOString(),
  Anzahl_Ereignisse: node.state.count
};
