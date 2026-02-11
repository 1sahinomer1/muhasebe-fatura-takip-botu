import TelegramBot from "node-telegram-bot-api";
import OpenAI from "openai";
import fs from "fs";
import path from "path";
import http from "http";
import dotenv from "dotenv";
import * as XLSX from "xlsx";
import * as store from "./store.js";

dotenv.config();

const BASE_URL = process.env.BASE_URL || "";
const WEB_PORT = parseInt(process.env.WEB_PORT || "3780", 10);
const BOT_PASSWORD = (process.env.BOT_PASSWORD || "").trim();

process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

const bot = new TelegramBot(process.env.TELEGRAM_BOT_TOKEN, {
  polling: {
    interval: 300,
    autoStart: true,
    params: {
      timeout: 10,
    },
  },
});

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// ================== PARSE AI JSON ==================
function parseInvoiceJson(text) {
  if (!text || typeof text !== "string") return null;
  let raw = text.trim();
  const codeMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeMatch) raw = codeMatch[1].trim();
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// ================== STATE ==================
const userState = {};

// ================== AI ANALYSIS ==================
async function analyzeInvoice(filePath) {
  const base64 = fs.readFileSync(filePath, { encoding: "base64" });

  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `
Bu bir fatura dosyasıdır.
Aşağıdaki alanları JSON olarak çıkar:

- fatura_no
- fatura_tarihi
- satıcı_firma
- alıcı_firma
- toplam_tutar
- kdv_tutarı
- para_birimi

Bulamazsan null yaz.
`,
          },
          {
            type: "image_url",
            image_url: { url: `data:image/jpeg;base64,${base64}` },
          },
        ],
      },
    ],
  });

  return response.choices?.[0]?.message?.content ?? "";
}

function getUserId(msg) {
  return msg.from?.id ?? msg.chat.id;
}

bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = getUserId(msg);
  if (!(await store.isAuthorized(userId, BOT_PASSWORD))) {
    await bot.sendMessage(chatId, "🔒 Erişim kısıtlı. Kullanmak için şifre ile giriş yapın:\n\n/giris ŞİFRENİZ");
    return;
  }
  const firmalar = await store.getFirmalar(userId);
  const faturalar = await store.getFaturalar(userId);
  let extra = "";
  if (firmalar.length > 0) {
    extra = `\n\n📌 *Daha önce kullandığınız firmalar:* ${firmalar.slice(-8).join(", ")}\nFatura eklemek için firma adı yazın veya yukarıdakilerden birini kullanın.`;
  }
  if (faturalar.length > 0) extra += `\n\n📊 Toplam ${faturalar.length} fatura kayıtlı.`;
  await bot.sendMessage(
    chatId,
    "👋 Merhaba" + extra + "\n\n• *Firma adı* yazın, ardından fatura fotoğrafı gönderin.\n• */liste* – son kayıtlar\n• */excel* – Excel indir\n• */temizlik YYYY-AA* – o ayın kayıtlarını siler (örn: /temizlik 2025-01)",
    { parse_mode: "Markdown" }
  );
});

bot.onText(/\/giris\s+(.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const userId = getUserId(msg);
  const sifre = (match[1] || "").trim();
  if (!BOT_PASSWORD) {
    await bot.sendMessage(chatId, "⚠️ Şifre tanımlı değil. .env içine BOT_PASSWORD=... ekleyin.");
    return;
  }
  if (sifre !== BOT_PASSWORD) {
    await bot.sendMessage(chatId, "❌ Yanlış şifre.");
    return;
  }
  await store.addAuthorized(userId);
  await bot.sendMessage(chatId, "✅ Giriş başarılı. Artık botu kullanabilirsiniz. /start yazın.");
});

// ================== BOT ==================
bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const userId = getUserId(msg);

  if (!(await store.isAuthorized(userId, BOT_PASSWORD))) {
    if (msg.text && msg.text.startsWith("/giris ")) return;
    await bot.sendMessage(chatId, "🔒 Erişim kısıtlı. Kullanmak için şifre ile giriş yapın:\n\n/giris ŞİFRENİZ");
    return;
  }

  // Komutlar sadece onText ile işlensin, çift yanıt olmasın
  if (msg.text && msg.text.startsWith("/")) return;

  // 🟢 Excel için firma adı bekleniyorsa
  if (msg.text && userState[userId]?.waitingForExcelFirma) {
    delete userState[userId].waitingForExcelFirma;
    const firmaAdi = msg.text.trim();
    const tumFaturalar = await store.getFaturalar(userId);
    const rows = tumFaturalar.filter((r) => (r.firma || "").trim().toLowerCase() === firmaAdi.toLowerCase());
    if (rows.length === 0) {
      await bot.sendMessage(chatId, `📭 "${firmaAdi}" firmasına ait fatura bulunamadı. Firma adını kontrol edin.`);
      return;
    }
    const headers = ["Firma", "Fatura No", "Fatura Tarihi", "Satıcı", "Alıcı", "Toplam Tutar", "KDV", "Para Birimi", "Kayıt Tarihi"];
    const data = rows.map((r) => [
      r.firma ?? "",
      r.fatura_no ?? "",
      r.fatura_tarihi ?? "",
      r.satıcı_firma ?? "",
      r.alıcı_firma ?? "",
      r.toplam_tutar ?? "",
      r.kdv_tutarı ?? "",
      r.para_birimi ?? "",
      r.created_at ? r.created_at.slice(0, 10) : "",
    ]);
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, ...data]);
    XLSX.utils.book_append_sheet(wb, ws, "Faturalar");
    const tmpDir = path.join(process.cwd(), "tmp");
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    const outPath = path.join(tmpDir, `faturalar_${userId}_${Date.now()}.xlsx`);
    XLSX.writeFile(wb, outPath);
    try {
      await bot.sendDocument(chatId, outPath, { caption: `📊 ${firmaAdi} – ${rows.length} fatura` });
    } finally {
      try { fs.unlinkSync(outPath); } catch (_) {}
    }
    return;
  }

  // 🟢 Firma adı girildi (fatura eklemek için)
  if (msg.text) {
    userState[userId] = {
      ...userState[userId],
      currentCompany: msg.text.trim(),
    };

    await bot.sendMessage(
      chatId,
      `✅ Firma set edildi:\n*${msg.text}*\n\n📎 Şimdi fatura gönder.`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // 🟢 Fotoğraf
  if (msg.photo) {
    if (!userState[userId]?.currentCompany) {
      await bot.sendMessage(chatId, "❗ Önce firma adını yaz.");
      return;
    }

    let localPath;
    try {
      const photo = msg.photo[msg.photo.length - 1];
      const tmpDir = path.join(process.cwd(), "tmp");
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      localPath = await bot.downloadFile(photo.file_id, tmpDir);

      const analizMsg = await bot.sendMessage(chatId, "📄 Fatura analiz ediliyor...");
      const result = await analyzeInvoice(localPath);
      try { await bot.deleteMessage(chatId, analizMsg.message_id); } catch (_) {}
      const firma = userState[userId].currentCompany;
      const parsed = parseInvoiceJson(result) || {};
      await store.addFatura({
        userId,
        firma,
        fatura_no: parsed.fatura_no ?? null,
        fatura_tarihi: parsed.fatura_tarihi ?? null,
        satıcı_firma: parsed.satıcı_firma ?? null,
        alıcı_firma: parsed.alıcı_firma ?? null,
        toplam_tutar: parsed.toplam_tutar ?? null,
        kdv_tutarı: parsed.kdv_tutarı ?? null,
        para_birimi: parsed.para_birimi ?? null,
        raw: result,
      });

      await bot.sendMessage(
        chatId,
        `🏢 Firma: ${firma}\n\n📄 Analiz:\n${result}\n\n✅ Kaydedildi. /liste ile listele, /excel ile indir.`
      );
    } catch (e) {
      console.error(e);
      await bot.sendMessage(chatId, "❌ Fatura analiz edilirken hata oluştu.");
    } finally {
      if (localPath) try { fs.unlinkSync(localPath); } catch (_) {}
    }
  }

  // 🟢 PDF
  if (msg.document) {
    if (!userState[userId]?.currentCompany) {
      await bot.sendMessage(chatId, "❗ Önce firma adını yaz.");
      return;
    }

    let localPath;
    try {
      const tmpDir = path.join(process.cwd(), "tmp");
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      localPath = await bot.downloadFile(msg.document.file_id, tmpDir);

      const analizMsg = await bot.sendMessage(chatId, "📄 Fatura analiz ediliyor...");
      const result = await analyzeInvoice(localPath);
      try { await bot.deleteMessage(chatId, analizMsg.message_id); } catch (_) {}
      const firma = userState[userId].currentCompany;
      const parsed = parseInvoiceJson(result) || {};
      await store.addFatura({
        userId,
        firma,
        fatura_no: parsed.fatura_no ?? null,
        fatura_tarihi: parsed.fatura_tarihi ?? null,
        satıcı_firma: parsed.satıcı_firma ?? null,
        alıcı_firma: parsed.alıcı_firma ?? null,
        toplam_tutar: parsed.toplam_tutar ?? null,
        kdv_tutarı: parsed.kdv_tutarı ?? null,
        para_birimi: parsed.para_birimi ?? null,
        raw: result,
      });

      await bot.sendMessage(
        chatId,
        `🏢 Firma: ${firma}\n\n📄 Analiz:\n${result}\n\n✅ Kaydedildi. /liste ile listele, /excel ile indir.`
      );
    } catch (e) {
      console.error(e);
      await bot.sendMessage(chatId, "❌ Fatura analiz edilirken hata oluştu.");
    } finally {
      if (localPath) try { fs.unlinkSync(localPath); } catch (_) {}
    }
  }
});

// ================== LİSTE & EXCEL ==================
bot.onText(/\/liste(?:\s+(\d+))?/, async (msg, match) => {
  const chatId = msg.chat.id;
  const userId = getUserId(msg);
  const limit = Math.min(parseInt(match[1], 10) || 30, 100);
  const rows = await store.getFaturalar(userId, limit);
  if (rows.length === 0) {
    await bot.sendMessage(chatId, "📭 Henüz kayıtlı fatura yok.");
    return;
  }
  const lines = rows.map((r, i) => {
    const n = rows.length - i;
    return `${n}. ${r.firma} | ${r.fatura_no ?? "-"} | ${r.fatura_tarihi ?? "-"} | ${r.toplam_tutar ?? "-"} ${r.para_birimi ?? ""}`;
  });
  const text = "📋 *Son kayıtlar (Firma | Fatura No | Tarih | Tutar)*\n\n" + lines.join("\n");
  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
});

bot.onText(/\/excel/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = getUserId(msg);
  const firmalar = await store.getFirmalar(userId);
  const tumFaturalar = await store.getFaturalar(userId);
  if (tumFaturalar.length === 0) {
    await bot.sendMessage(chatId, "📭 Kayıtlı fatura yok.");
    return;
  }
  userState[userId] = { ...userState[userId], waitingForExcelFirma: true };
  const firmaListesi = firmalar.length > 0 ? `\n\n📌 Firmalarınız: ${firmalar.join(", ")}` : "";
  await bot.sendMessage(chatId, `📊 Hangi firma için Excel istiyorsunuz? Firma adını yazın.${firmaListesi}`);
});

bot.onText(/\/link/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = getUserId(msg);
  const token = await store.getOrCreateToken(userId);
  const url = BASE_URL ? `${BASE_URL.replace(/\/$/, "")}/liste?k=${token}` : null;
  if (!url) {
    await bot.sendMessage(
      chatId,
      "⚠️ Link için sunucuda BASE_URL tanımlı değil. .env dosyasına BASE_URL=https://... ve WEB_PORT=3780 ekleyip sunucuyu dışarıya açın (ngrok vb.)."
    );
    return;
  }
  await bot.sendMessage(
    chatId,
    `🔗 Fatura listesini bu linkten gösterebilirsiniz (sadece sizin kayıtlarınız):\n\n${url}\n\nBu linki müşterinize/ekip üyenize verebilirsiniz.`
  );
});

bot.onText(/\/temizlik(?:\s+(\d{4}-\d{2}))?/, async (msg, match) => {
  const chatId = msg.chat.id;
  const userId = getUserId(msg);
  const yyyyMm = match[1];
  if (!yyyyMm) {
    const rows = await store.getFaturalar(userId);
    const aylar = {};
    rows.forEach((r) => {
      const ay = (r.created_at || "").slice(0, 7);
      if (ay) aylar[ay] = (aylar[ay] || 0) + 1;
    });
    const list = Object.entries(aylar).map(([ay, n]) => `${ay}: ${n} fatura`).join("\n");
    await bot.sendMessage(
      chatId,
      list ? `📅 *Aylık kayıtlarınız*\n\n${list}\n\nBelirli bir ayı silmek için:\n/temizlik YYYY-AA\n(örn: /temizlik 2025-01)` : "📭 Kayıtlı fatura yok."
    , { parse_mode: "Markdown" });
    return;
  }
  const silinen = await store.deleteFaturalarByMonth(userId, yyyyMm);
  await bot.sendMessage(chatId, silinen > 0 ? `🗑 ${yyyyMm} ayına ait ${silinen} fatura silindi.` : `📭 ${yyyyMm} için silinecek kayıt yok.`);
});

// ================== WEB (LİSTE LİNKİ) ==================
function htmlListe(rows) {
  const trs = rows
    .map(
      (r) => `
    <tr>
      <td>${escapeHtml(r.firma ?? "-")}</td>
      <td>${escapeHtml(String(r.fatura_no ?? "-"))}</td>
      <td>${escapeHtml(String(r.fatura_tarihi ?? "-"))}</td>
      <td>${escapeHtml(String(r.satıcı_firma ?? "-"))}</td>
      <td>${escapeHtml(String(r.alıcı_firma ?? "-"))}</td>
      <td>${escapeHtml(String(r.toplam_tutar ?? "-"))}</td>
      <td>${escapeHtml(String(r.kdv_tutarı ?? "-"))}</td>
      <td>${escapeHtml(String(r.para_birimi ?? "-"))}</td>
      <td>${escapeHtml((r.created_at || "").slice(0, 10))}</td>
    </tr>`
    )
    .join("");
  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Fatura listesi</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 1rem; background: #f5f5f5; }
    h1 { font-size: 1.25rem; }
    table { border-collapse: collapse; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.1); }
    th, td { border: 1px solid #ddd; padding: 0.5rem 0.75rem; text-align: left; }
    th { background: #2563eb; color: #fff; }
    tr:nth-child(even) { background: #f9fafb; }
  </style>
</head>
<body>
  <h1>📋 Fatura listesi</h1>
  <table>
    <thead><tr>
      <th>Firma</th><th>Fatura No</th><th>Fatura Tarihi</th><th>Satıcı</th><th>Alıcı</th>
      <th>Toplam</th><th>KDV</th><th>Birim</th><th>Kayıt</th>
    </tr></thead>
    <tbody>${trs}</tbody>
  </table>
</body>
</html>`;
}
function escapeHtml(s) {
  const m = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
  return String(s).replace(/[&<>"]/g, (c) => m[c]);
}

const webServer = http.createServer(async (req, res) => {
  const u = new URL(req.url || "/", `http://localhost`);
  if (u.pathname !== "/liste" || req.method !== "GET") {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  const token = u.searchParams.get("k");
  if (!token) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Link geçersiz (k parametresi yok).");
    return;
  }
  const userId = await store.getUserIdByToken(token);
  if (!userId) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Link geçersiz veya süresi dolmuş.");
    return;
  }
  const rows = await store.getFaturalar(userId);
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(htmlListe(rows));
});

webServer.listen(WEB_PORT, () => {
  console.log(`🌐 Liste sayfası: http://localhost:${WEB_PORT}/liste?k=...`);
});

console.log("🤖 Telegram bot çalışıyor...");
