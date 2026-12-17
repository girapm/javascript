// @templateName FRITZ!Box Presence Detection
// @templateName.de FRITZ!Box Anwesenheitserkennung
// @category Network
// @category.de Netzwerk
// @author Jan Klee
// @version 2.1
//
// Überwacht bis zu sechs MAC-Adressen über eine FRITZ!Box.
// Erstellt eine Multi-Status-Anzeige mit Anwesenheit,
// Heizungsmodus, Gerätestatus und Ausführungsdauer.
// Aktualisierung automatisch alle 60 Sekunden.
//
// Anwesenheitsstatus:
// 0 = Anwesend
// 1 = Abwesend
// 2 = Unbekannt / Fehler

// @inputs 1
// @input1 Heizungsmodus: integer = 0 [0..4]

// @params 10
// @param1 FritzBox_IP_Adresse: string = "192.168.178.1"
// @param2 Benutzername: string
// @param3 Passwort: string
// @param4 Anzahl_MAC_Adressen: integer = 1 [1..6]
// @param5 MAC_Adresse_1: string
// @param6 MAC_Adresse_2: string
// @param7 MAC_Adresse_3: string
// @param8 MAC_Adresse_4: string
// @param9 MAC_Adresse_5: string
// @param10 MAC_Adresse_6: string

// @outputs 2
// @output1 Multi_Status_Ausgang
// @output2 Anwesenheitsstatus: integer [0..2]


// --------------------------------------------------
// INITIALISIERUNG
// --------------------------------------------------

if (node.trigger === "startup") {
    node.every(60000, "poll");
}

const startTime = node.now();
const groupId = `FritzWLAN-${node.id}`;


// --------------------------------------------------
// HILFSFUNKTIONEN
// --------------------------------------------------

function duration() {
    return Math.round(node.now() - startTime);
}

function entry(id, name, value, icon) {
    return {
        id,
        name,
        value: String(value),
        icon
    };
}

function multiStatus(values) {
    return JSON.stringify({
        group: {
            id: groupId,
            name: "FRITZ!Box WLAN",
            values
        },
        update: true
    });
}

function errorResult(message) {
    return {
        Multi_Status_Ausgang: multiStatus([
            entry(
                `${groupId}-ERR`,
                "Anwesenheitsstatus",
                "Unbekannt",
                97
            ),
            entry(
                `${groupId}-DETAIL`,
                "Fehler",
                message,
                97
            ),
            entry(
                `${groupId}-TIME`,
                "Ausführungsdauer",
                `${duration()} ms`,
                46
            )
        ]),
        Anwesenheitsstatus: 2
    };
}


// --------------------------------------------------
// MAC-ADRESSEN
// --------------------------------------------------

function normalizeMAC(mac) {
    return String(mac ?? "")
        .replace(/[^0-9a-fA-F]/g, "")
        .toUpperCase();
}

function formatMAC(mac) {
    const normalized = normalizeMAC(mac);

    if (normalized.length !== 12) {
        return String(mac ?? "");
    }

    return normalized.match(/.{2}/g).join(":");
}


// --------------------------------------------------
// XML
// --------------------------------------------------

function extractXML(xml, tag) {
    const match = xml.match(
        new RegExp(`<${tag}>([^<]*)</${tag}>`)
    );

    return match ? match[1] : null;
}


// --------------------------------------------------
// ONLINE-STATUS
// --------------------------------------------------

function isOnline(value) {
    return (
        value === true ||
        value === 1 ||
        String(value).toLowerCase() === "true" ||
        String(value) === "1"
    );
}


// --------------------------------------------------
// FRITZ!BOX AUTHENTIFIZIERUNG
// --------------------------------------------------

async function login(base, user, password) {

    const challengeResponse = await fetch(
        `${base}/login_sid.lua?version=2`,
        { timeout: 10 }
    );

    if (!challengeResponse.ok) {
        throw new Error(
            `Login-Challenge HTTP ${challengeResponse.status}`
        );
    }

    const xml = await challengeResponse.text();

    const challenge = extractXML(xml, "Challenge");

    if (!challenge) {
        throw new Error("Keine Login-Challenge");
    }

    const parts = challenge.split("$");

    if (parts.length !== 5 || parts[0] !== "2") {
        throw new Error("Challenge nicht Version 2");
    }

    const iter1 = Number(parts[1]);
    const salt1 = parts[2];
    const iter2 = Number(parts[3]);
    const salt2 = parts[4];

    if (
        !Number.isSafeInteger(iter1) ||
        !Number.isSafeInteger(iter2) ||
        iter1 <= 0 ||
        iter2 <= 0 ||
        !/^(?:[0-9a-fA-F]{2})+$/.test(salt1) ||
        !/^(?:[0-9a-fA-F]{2})+$/.test(salt2)
    ) {
        throw new Error("Ungueltige Login-Challenge");
    }

    // PBKDF2 Stufe 1

    const hash1 = crypto.pbkdf2(
        password,
        salt1,
        iter1,
        32,
        {
            hash: "sha256",
            salt: "hex",
            output: "hex"
        }
    );

    // PBKDF2 Stufe 2

    const hash2 = crypto.pbkdf2(
        hash1,
        salt2,
        iter2,
        32,
        {
            hash: "sha256",
            input: "hex",
            salt: "hex",
            output: "hex"
        }
    );

    const response = `${salt2}$${hash2}`;

    const url =
        `${base}/login_sid.lua?version=2` +
        `&username=${encodeURIComponent(user)}` +
        `&response=${encodeURIComponent(response)}`;

    const loginResponse = await fetch(
        url,
        { timeout: 10 }
    );

    if (!loginResponse.ok) {
        throw new Error(
            `Login HTTP ${loginResponse.status}`
        );
    }

    const loginXML = await loginResponse.text();

    const sid = extractXML(loginXML, "SID");

    if (!sid || sid === "0000000000000000") {
        throw new Error("Login fehlgeschlagen");
    }

    return sid;
}


// --------------------------------------------------
// FRITZ!BOX GERÄTELISTE
// --------------------------------------------------

async function getDevices(base, sid) {

    const url =
        `${base}/query.lua?sid=${encodeURIComponent(sid)}` +
        `&network=landevice:settings/landevice/` +
        `list(name,ip,mac,active,iface)`;

    const response = await fetch(
        url,
        { timeout: 10 }
    );

    if (!response.ok) {
        throw new Error(
            `Hostliste HTTP ${response.status}`
        );
    }

    let data;

    try {
        data = await response.json();
    } catch {
        throw new Error("Hostdaten nicht lesbar");
    }

    if (!data || !Array.isArray(data.network)) {
        throw new Error("Ungueltige Hostdaten");
    }

    return data.network;
}


// --------------------------------------------------
// HAUPTPROGRAMM
// --------------------------------------------------

try {

    let host = String(
        FritzBox_IP_Adresse ?? ""
    ).trim();

    const user = String(
        Benutzername ?? ""
    );

    const password = String(
        Passwort ?? ""
    );

    const count = Number(
        Anzahl_MAC_Adressen
    );

    const macParams = [
        MAC_Adresse_1,
        MAC_Adresse_2,
        MAC_Adresse_3,
        MAC_Adresse_4,
        MAC_Adresse_5,
        MAC_Adresse_6
    ];


    // ----------------------------------------------
    // PARAMETER PRÜFEN
    // ----------------------------------------------

    if (!host) {
        return errorResult("Keine FRITZ!Box IP");
    }

    if (!user) {
        return errorResult("Kein Benutzername");
    }

    if (!password) {
        return errorResult("Kein Passwort");
    }

    if (
        !Number.isInteger(count) ||
        count < 1 ||
        count > 6
    ) {
        return errorResult(
            "Anzahl MAC-Adressen ungueltig"
        );
    }

    host = host
        .replace(/^https?:\/\//i, "")
        .replace(/\/+$/, "");

    const base = `http://${host}`;


    // ----------------------------------------------
    // FRITZ!BOX ABFRAGEN
    // ----------------------------------------------

    const sid = await login(
        base,
        user,
        password
    );

    const devices = await getDevices(
        base,
        sid
    );


    // ----------------------------------------------
    // MAC-ADRESSEN AUSWERTEN
    // ----------------------------------------------

    const macValues = [];

    let anyOnline = false;
    let invalidMAC = false;

    for (let i = 0; i < count; i++) {

        const mac = formatMAC(macParams[i]);
        const normalized = normalizeMAC(mac);

        const id = `${groupId}-MAC${i + 1}`;

        if (normalized.length !== 12) {

            invalidMAC = true;

            macValues.push(
                entry(
                    id,
                    `MAC ${i + 1}`,
                    "ungueltig",
                    97
                )
            );

            continue;
        }

        const device = devices.find(
            d => d &&
                normalizeMAC(d.mac) === normalized
        );

        if (!device) {

            macValues.push(
                entry(
                    id,
                    mac,
                    "nicht gefunden",
                    10
                )
            );

            continue;
        }

        const name = String(
            device.name || mac
        );

        const ip = String(
            device.ip ?? "n/a"
        );

        const iface = String(
            device.iface ?? "n/a"
        );

        const online = isOnline(
            device.active
        );

        if (online) {
            anyOnline = true;
        }

        macValues.push(
            entry(
                id,
                name,
                `${online ? "Online" : "Offline"} | ${ip} | ${iface}`,
                online ? 14 : 10
            )
        );
    }


    // ----------------------------------------------
    // ANWESENHEITSSTATUS
    // ----------------------------------------------

    let presenceStatus;

    if (anyOnline) {
        presenceStatus = 0;
    } else if (invalidMAC) {
        presenceStatus = 2;
    } else {
        presenceStatus = 1;
    }


    // ----------------------------------------------
    // HAUSSTATUS
    // ----------------------------------------------

    const values = [];

    let homeText;
    let homeIcon;

    if (presenceStatus === 0) {
        homeText = "Jemand zu Hause";
        homeIcon = 14;
    } else if (presenceStatus === 1) {
        homeText = "Niemand zu Hause";
        homeIcon = 10;
    } else {
        homeText = "Anwesenheit unbekannt";
        homeIcon = 97;
    }

    values.push(
        entry(
            `${groupId}-HOME`,
            "Hausstatus",
            homeText,
            homeIcon
        )
    );


    // ----------------------------------------------
    // HEIZUNGSMODUS
    // ----------------------------------------------

    const heatModes = {
        0: ["Automatik", 46],
        1: ["Komfort", 14],
        2: ["Standby", 10],
        3: ["Nacht", 44],
        4: ["Frost-/Hitzeschutz", 97]
    };

    const heat = heatModes[
        Number(Heizungsmodus)
    ] ?? ["Unbekannt", 46];

    values.push(
        entry(
            `${groupId}-HEAT`,
            "Heizungsmodus",
            heat[0],
            heat[1]
        )
    );


    // ----------------------------------------------
    // GERÄTE HINZUFÜGEN
    // ----------------------------------------------

    values.push(...macValues);


    // ----------------------------------------------
    // AUSFÜHRUNGSDAUER
    // ----------------------------------------------

    values.push(
        entry(
            `${groupId}-TIME`,
            "Ausführungsdauer",
            `${duration()} ms`,
            46
        )
    );


    // ----------------------------------------------
    // AUSGÄNGE
    // ----------------------------------------------

    return {
        Multi_Status_Ausgang: multiStatus(values),
        Anwesenheitsstatus: presenceStatus
    };

} catch (error) {

    console.error(
        "FRITZ!Box Anwesenheit:",
        String(error)
    );

    return errorResult(
        String(error.message ?? error)
    );
}
