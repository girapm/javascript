// @templateName Mini Alarm Control
// @templateName.de Mini-Meldeanlage
// @category Security
// @category.de Sicherheit
// @author Jan Klee
// @version 0.1-preview
//
// Kleine lokale Komfort-Meldeanlage: Tür (verzögert), Fenster (sofort),
// Bewegung (nur extern scharf) und Rauch (24 h, separat).
// Keine zertifizierte Einbruchmeldeanlage. Nur für Tests.
// @inputs 8
// @input1 Extern_scharf: bool = false
// @input2 Intern_scharf: bool = false
// @input3 Unscharf_autorisiert: bool = false
// @input4 Quittieren_autorisiert: bool = false
// @input5 Eingangstuer_offen: bool = false
// @input6 Fenster_offen: bool = false
// @input7 Bewegung: bool = false
// @input8 Rauchalarm: bool = false
// @params 3
// @param1 Ausgangszeit_s: integer = 30 [1..300]
// @param2 Eingangszeit_s: integer = 20 [1..300]
// @param3 Sirenendauer_s: integer = 180 [1..180]
// @outputs 7
// @output1 Zustand: integer [0..9]
// @output2 Scharf: bool
// @output3 Innensirene: bool
// @output4 Aussensirene: bool
// @output5 Alarm_technisch: bool
// @output6 Alarmursache: string
// @output7 Restzeit_s: integer [0..300]

// Zustände: 0 unscharf, 1 Ausgangsverzögerung, 2 extern scharf,
// 3 intern scharf, 4 Eingangsverzögerung, 5 Alarm,
// 6 Alarm-Nachlauf, 9 Scharfschaltung verweigert.
// Die Befehle Unscharf und Quittieren MÜSSEN bereits außerhalb
// dieses Bausteins zuverlässig autorisiert sein (kein PIN im Skript).

const s = node.state;
const now = node.now();
if (node.trigger === 'startup' || s.mode === undefined) {
  // Bewusst keine Wiederherstellung des Scharfzustands nach Neustart.
  s.mode = 0;
  s.deadline = 0;
  s.sirenUntil = 0;
  s.cause = 'Neustart: unscharf, Anlage prüfen';
  s.technical = false;
  s.previous = {};
  node.every(1000, 'tick');
}

const inputs = {
  Extern_scharf, Intern_scharf, Unscharf_autorisiert,
  Quittieren_autorisiert, Eingangstuer_offen, Fenster_offen,
  Bewegung, Rauchalarm
};
const changed = node.trigger === 'input' ? node.changed : [];
function rising(name) {
  return changed.includes(name) && inputs[name] === true &&
    s.previous[name] === false;
}
function alarm(cause) {
  s.mode = 5;
  s.cause = cause;
  s.deadline = 0;
  s.sirenUntil = now + Sirenendauer_s * 1000;
}

// Rauch ist eine unabhängige 24h-Meldung, auch im unscharfen Zustand.
if (Rauchalarm === true) s.technical = true;

if (node.trigger !== 'startup') {
  if (rising('Unscharf_autorisiert')) {
    s.mode = 0;
    s.deadline = 0;
    s.sirenUntil = 0;
    s.cause = 'Autorisiert unscharf';
  } else if (rising('Quittieren_autorisiert')) {
    if (Rauchalarm !== true) s.technical = false;
    if (s.mode === 9) {
      s.mode = 0;
      s.cause = 'Störung quittiert';
    }
    // Einbruchalarm nur durch autorisiertes Unscharfschalten beenden.
  } else if (s.mode === 0 || s.mode === 9) {
    if (rising('Extern_scharf') || rising('Intern_scharf')) {
      const external = rising('Extern_scharf');
      if (Fenster_offen || Eingangstuer_offen) {
        s.mode = 9;
        s.cause = 'Scharfschaltung verweigert: Tür/Fenster offen';
      } else if (external) {
        s.mode = 1;
        s.deadline = now + Ausgangszeit_s * 1000;
        s.cause = 'Ausgangsverzögerung';
      } else {
        s.mode = 3;
        s.cause = 'Intern scharf';
      }
    }
  }

  // Countdown nur bei Timerablauf oder Sensorereignis weiterführen.
  if (s.mode === 1 && now >= s.deadline) {
    if (Fenster_offen || Eingangstuer_offen) {
      s.mode = 9;
      s.cause = 'Scharfschaltung verweigert: Tür/Fenster offen';
    } else {
      s.mode = 2;
      s.cause = 'Extern scharf';
    }
    s.deadline = 0;
  }
  if (s.mode === 4 && now >= s.deadline) alarm('Eingangszeit abgelaufen');

  if (s.mode === 2 || s.mode === 3 || s.mode === 4) {
    // Fenster ist sofort, auch während einer Eingangsverzögerung.
    if (Fenster_offen) alarm('Fenster geöffnet');
    else if (s.mode === 2 && Bewegung) alarm('Bewegung erkannt');
    else if ((s.mode === 2 || s.mode === 3) && Eingangstuer_offen) {
      s.mode = 4;
      s.deadline = now + Eingangszeit_s * 1000;
      s.cause = 'Eingangstür: Eingangsverzögerung';
    }
  }
  if (s.mode === 5 && now >= s.sirenUntil) s.mode = 6;
}

// Flankenstand nach jedem Durchlauf aktualisieren.
for (const [key, value] of Object.entries(inputs)) {
  s.previous[key] = value;
}
const rest = (s.mode === 1 || s.mode === 4)
  ? Math.max(0, Math.ceil((s.deadline - now) / 1000)) : 0;
return {
  Zustand: s.mode,
  Scharf: [1, 2, 3, 4, 5, 6].includes(s.mode),
  Innensirene: s.mode === 5,
  Aussensirene: s.mode === 5,
  Alarm_technisch: s.technical,
  Alarmursache: s.technical ? `Rauchalarm${s.cause ? ' | ' + s.cause : ''}` : s.cause,
  Restzeit_s: rest
};
