// @templateName FRITZ!Box Anwesenheit
// @category Netzwerk
// @author Jan Klee
// @version 1.0
//
// Prüft bis zu sechs MAC-Adressen über die FRITZ!Box.
// Zeigt den Status jedes Geräts und den Gesamtstatus.
// Aktualisierung alle 60 Sekunden.

// @inputs 0

// @params 10
// @param1 fritzboxIP: string = "192.168.178.1"
// @param2 benutzername: string
// @param3 passwort: string
// @param4 anzahlMAC: integer = 1 [1..6]
// @param5 mac1: string = ""
// @param6 mac2: string = ""
// @param7 mac3: string = ""
// @param8 mac4: string = ""
// @param9 mac5: string = ""
// @param10 mac6: string = ""

// @outputs 2
// @output1 multiStatus: string
// @output2 praesenz: integer

// ---------------------------------------------
// TIMER
// ---------------------------------------------

if (node.trigger === "startup") {
    node.every(60000, "poll");
}

const groupId = `FritzWLAN-${node.id}`;

// ---------------------------------------------
// HILFSFUNKTIONEN
// ---------------------------------------------

function normalizeMAC(mac) {
    return String(mac ?? "")
        .replace(/[^0-9a-fA-F]/g, "")
        .toUpperCase();
}

function formatMAC(mac) {
    const value = normalizeMAC(mac);

    if (value.length !== 12) {
        return String(mac ?? "");
    }

    return value.match(/.{2}/g).join(":");
}

function entry(id, name, value, icon) {
    return {
        id,
        name,
        value,
        icon
    };
}

function createMultiStatus(values) {
    return JSON.stringify({
        group: {
            id: groupId,
            name: "FRITZ!Box Anwesenheit",
            values
        },
        update: true
    });
}

function extractXML(xml, tag) {
    const match = xml.match(
        new RegExp(`<${tag}>([^<]*)</${tag}>`)
    );

    return match ? match[1] : null;
}

function isOnline(value) {
    return (
        value === true ||
        value === 1 ||
        String(value).toLowerCase() === "true" ||
        String(value) === "1"
    );
}

// ---------------------------------------------
// FRITZ!BOX LOGIN
// ---------------------------------------------

async function login(base, user, password) {

    const response = await fetch(
        `${base}/login_sid.lua?version=2`,
        { timeout: 10 }
    );

    if (!response.ok) {
        throw new Error(
            `Login HTTP ${response.status}`
        );
    }

    const xml = await response.text();

    const challenge = extractXML(
        xml,
        "Challenge"
    );

    if (!challenge) {
        throw new Error("Keine Login-Challenge");
    }

    const parts = challenge.split("$");

    if (parts.length !== 5 || parts[0] !== "2") {
        throw new Error("Challenge Version 2 erwartet");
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

    const loginResponse = await fetch(
        `${base}/login_sid.lua?version=2` +
        `&username=${encodeURIComponent(user)}` +
        `&response=${encodeURIComponent(salt2 + "$" + hash2)}`,
        { timeout: 10 }
    );

    if (!loginResponse.ok) {
        throw new Error(
            `Anmeldung HTTP ${loginResponse.status}`
        );
    }

    const loginXML = await loginResponse.text();

    const sid = extractXML(loginXML, "SID");

    if (!sid || sid === "0000000000000000") {
        throw new Error("Anmeldung fehlgeschlagen");
    }

    return sid;
}

// ---------------------------------------------
// GERÄTELISTE ABFRAGEN
// ---------------------------------------------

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
            `Geräteliste HTTP ${response.status}`
        );
    }

    const data = await response.json();

    if (!data || !Array.isArray(data.network)) {
        throw new Error("Ungültige Geräteliste");
    }

    return data.network;
}

// ---------------------------------------------
// HAUPTPROGRAMM
// ---------------------------------------------

try {

    const host = String(fritzboxIP ?? "")
        .trim()
        .replace(/^https?:\/\//i, "")
        .replace(/\/+$/, "");

    const user = String(benutzername ?? "");
    const password = String(passwort ?? "");

    const count = Number(anzahlMAC);

    const macAddresses = [
        mac1,
        mac2,
        mac3,
        mac4,
        mac5,
        mac6
    ].slice(0, count);

    if (!host || !user || !password) {
        throw new Error(
            "FRITZ!Box Zugangsdaten fehlen"
        );
    }

    if (
        !Number.isInteger(count) ||
        count < 1 ||
        count > 6
    ) {
        throw new Error(
            "Ungültige Anzahl MAC-Adressen"
        );
    }

    const base = `http://${host}`;

    const sid = await login(
        base,
        user,
        password
    );

    const devices = await getDevices(
        base,
        sid
    );

    // -----------------------------------------
    // MAC-ADRESSEN PRÜFEN
    // -----------------------------------------

    const values = [];
    let anyOnline = false;
    let invalidMAC = false;

    for (let i = 0; i < macAddresses.length; i++) {

        const mac = formatMAC(macAddresses[i]);
        const normalized = normalizeMAC(mac);

        const id = `${groupId}-MAC${i + 1}`;

        if (!/^[0-9A-F]{12}$/.test(normalized)) {

            invalidMAC = true;

            values.push(
                entry(
                    id,
                    `MAC ${i + 1}`,
                    "Ungültige MAC-Adresse",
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

            values.push(
                entry(
                    id,
                    mac,
                    "Nicht gefunden",
                    10
                )
            );

            continue;
        }

        const online = isOnline(device.active);

        if (online) {
            anyOnline = true;
        }

        values.push(
            entry(
                id,
                String(device.name || mac),
                online ? "Anwesend" : "Abwesend",
                online ? 14 : 10
            )
        );
    }

    // -----------------------------------------
    // GESAMTSTATUS
    // -----------------------------------------

    let status;
    let statusText;
    let statusIcon;

    if (anyOnline) {

        status = 0;
        statusText = "Anwesend";
        statusIcon = 14;

    } else if (invalidMAC) {

        status = 2;
        statusText = "Unbekannt";
        statusIcon = 97;

    } else {

        status = 1;
        statusText = "Abwesend";
        statusIcon = 10;
    }

    values.unshift(
        entry(
            `${groupId}-HOME`,
            "Gesamtstatus",
            statusText,
            statusIcon
        )
    );

    return {
        multiStatus: createMultiStatus(values),
        praesenz: status
    };

} catch (error) {

    console.error(
        "FRITZ!Box Anwesenheit:",
        String(error)
    );

    return {
        multiStatus: createMultiStatus([
            entry(
                `${groupId}-HOME`,
                "Gesamtstatus",
                "Unbekannt",
                97
            ),
            entry(
                `${groupId}-ERROR`,
                "Fehler",
                String(error.message ?? error),
                97
            )
        ]),
        praesenz: 2
    };
}
