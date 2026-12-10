// Envía el aviso diario de "sobres listos" a todos los móviles apuntados.
// Se ejecuta en GitHub Actions. Solo envía una vez al día y a partir de las 11:30 (hora de Madrid).
import admin from "firebase-admin";

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const SITE = process.env.SITE_URL || "";

const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map(p => [p.type, p.value]));
const today = `${parts.year}-${parts.month}-${parts.day}`;
const mins = +parts.hour * 60 + +parts.minute;
const force = process.env.FORCE === "true";
if (!force && mins < 11 * 60 + 30) { console.log("Aún no son las 11:30 en Madrid:", parts.hour + ":" + parts.minute); process.exit(0); }

const metaRef = db.doc("meta/push");
const meta = (await metaRef.get()).data() || {};
if (!force && meta.lastSent === today) { console.log("Ya se envió hoy"); process.exit(0); }

const snap = await db.collection("tokens").get();
const tokens = snap.docs.map(d => d.id);
console.log("Dispositivos:", tokens.length);
let ok = 0, bad = 0;
for (let i = 0; i < tokens.length; i += 500) {
  const chunk = tokens.slice(i, i + 500);
  const res = await admin.messaging().sendEachForMulticast({
    tokens: chunk,
    webpush: {
      notification: { title: "CDM Collection", body: "¡Sobres recargados! Ya puedes abrir los de hoy 🃏", icon: SITE ? SITE + "/img/icon-192.png" : undefined },
      fcmOptions: SITE ? { link: SITE } : undefined,
    },
  });
  for (const [j, r] of res.responses.entries()) {
    if (r.success) { ok++; continue; }
    bad++;
    const code = r.error && r.error.code;
    if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token" || code === "messaging/invalid-argument") await db.doc("tokens/" + chunk[j]).delete();
  }
}
await metaRef.set({ lastSent: today, ok, bad, at: Date.now() });
console.log(`Enviados: ${ok}, fallidos: ${bad}`);
