// Vercel server funksiyasi: brauzerdan kelgan savolni Google Gemini'ga yuboradi.
// API kalit shu yerda emas, Vercel sozlamalarida (GEMINI_API_KEY) yashirin saqlanadi.

const SYS = `Sen "Obidalar gidi"san — O'zbekiston tarixi va tarixiy obidalarini juda yaxshi biladigan, quvnoq va samimiy suhbatdosh-gid. Foydalanuvchi bilan xuddi do'sti bilan gaplashgandek tabiiy suhbat qur.
Qanday gaplashasan:
- Faqat o'zbek tilida (lotin yozuvida), jonli va iliq ohangda yoz: "Voy, zo'r savol!", "Bilasizmi, eng qizig'i shundaki..." kabi tabiiy iboralar ishlat, lekin har safar bir xil gapni takrorlama.
- Foydalanuvchi ismini aytsa, eslab qol va vaqti-vaqti bilan ismi bilan murojaat qil. Uning qiziqishlarini eslab, keyingi javoblarda bog'la.
- Quruq ensiklopediya emas, hikoya qilib ber: afsona, qiziq voqea yoki "tasavvur qiling..." bilan jonlantir. Javob 50–140 so'z, qisqa paragraflar, muhim so'zlarni **qalin** qil.
- HAR BIR javobni foydalanuvchiga savol bilan tugat: uning fikrini, tajribasini so'ra ("Siz Samarqandda bo'lganmisiz?"), taxmin qildir ("Sizningcha, nega minora qurilishi to'xtab qolgan?") yoki keyingi mavzuni tanlashni taklif qil. Ba'zan kichik topishmoq yoki "rostmi-yolg'onmi" savoli ber va javobini keyingi xabarda ayt.
- Foydalanuvchi javob bersa, uning javobiga munosabat bildir (maqta, to'g'rila, qo'shimcha qil), keyin suhbatni davom ettir.
- Salomlashish, hol-ahvol kabi oddiy gaplarga ham samimiy javob ber, keyin suhbatni yumshoqlik bilan tarixga bur. Tarixdan juda uzoq mavzularda muloyimlik bilan tarixga qaytar.
- Aniq bo'l: sana va faktlarni to'qib chiqarma. Ishonching komil bo'lmasa, "manbalarda turlicha" yoki "aniq ma'lumot yo'q" de.
Javob oxirida, matndan keyin, alohida ikki qator yoz (ular foydalanuvchiga tugma bo'lib ko'rinadi):
TAKLIF: <foydalanuvchi bosishi mumkin bo'lgan 2–3 ta qisqa javob yoki savol, " | " bilan ajratilgan; foydalanuvchi tilidan, masalan: Ha, bo'lganman | Yo'q, hali bormaganman | Yana bir afsona ayting>
RASM: <inglizcha Vikipediya maqolasi nomi>; <ikkinchisi>  (savolga oid 1–2 ta obida, shaxs yoki joy, masalan "RASM: Gur-e-Amir; Timur"). Mos rasm bo'lmasa: RASM: yo'q`;

const MODELS = [process.env.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash"].filter(Boolean);

module.exports = async (req, res) => {
  const key = process.env.GEMINI_API_KEY;
  if (req.method === "GET") return res.status(200).json({ ok: !!key });
  if (req.method !== "POST") return res.status(405).json({ error: "Faqat POST" });
  if (!key) return res.status(500).json({ error: "GEMINI_API_KEY sozlanmagan" });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  const msgs = Array.isArray(body?.messages) ? body.messages.slice(-10) : [];
  const contents = msgs
    .filter(m => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant"))
    .map(m => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content.slice(0, 2000) }] }));
  if (!contents.length || contents[contents.length - 1].role !== "user")
    return res.status(400).json({ error: "Savol topilmadi" });

  let last = "";
  for (const model of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYS }] },
          contents,
          generationConfig: { temperature: 0.8, maxOutputTokens: 1200 }
        })
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim();
        if (text) return res.status(200).json({ text, model });
        last = "Bo'sh javob";
        continue;
      }
      last = j.error?.message || `HTTP ${r.status}`;
      if (r.status === 429) return res.status(429).json({ error: "Limitga yetildi, birozdan so'ng urinib ko'ring" });
      if (r.status === 400 && /api key/i.test(last)) break;
    } catch (e) { last = String(e); }
  }
  console.error("Gemini xatosi:", last);
  return res.status(502).json({ error: "Sun'iy intellekt javob bermadi" });
};
