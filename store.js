/**
 * Veri katmanı: SUPABASE_URL + SUPABASE_ANON_KEY varsa Supabase, yoksa data/*.json dosyaları kullanılır.
 * Supabase tabloları için SQL: supabase-schema.sql dosyasına bakın.
 */
import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";
import crypto from "crypto";

const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(process.cwd(), "data");
const FATURALAR_PATH = path.join(DATA_DIR, "faturalar.json");
const TOKENS_PATH = path.join(DATA_DIR, "link_tokens.json");
const AUTHORIZED_PATH = path.join(DATA_DIR, "authorized.json");

let supabase = null;
if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) {
  supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function rowToFatura(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    firma: row.firma,
    fatura_no: row.fatura_no,
    fatura_tarihi: row.fatura_tarihi,
    satıcı_firma: row.satici_firma,
    alıcı_firma: row.alici_firma,
    toplam_tutar: row.toplam_tutar,
    kdv_tutarı: row.kdv_tutari,
    para_birimi: row.para_birimi,
    raw: row.raw,
    created_at: row.created_at,
  };
}

// ================== FATURALAR ==================
export async function readFaturalar() {
  if (supabase) {
    const { data, error } = await supabase.from("faturalar").select("*").order("created_at", { ascending: true });
    if (error) throw error;
    return (data || []).map(rowToFatura);
  }
  ensureDataDir();
  if (!fs.existsSync(FATURALAR_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(FATURALAR_PATH, "utf8"));
  } catch {
    return [];
  }
}

export async function addFatura(entry) {
  if (supabase) {
    const row = {
      user_id: String(entry.userId),
      firma: entry.firma ?? null,
      fatura_no: entry.fatura_no ?? null,
      fatura_tarihi: entry.fatura_tarihi ?? null,
      satici_firma: entry.satıcı_firma ?? null,
      alici_firma: entry.alıcı_firma ?? null,
      toplam_tutar: entry.toplam_tutar ?? null,
      kdv_tutari: entry.kdv_tutarı ?? null,
      para_birimi: entry.para_birimi ?? null,
      raw: entry.raw ?? null,
    };
    const { error } = await supabase.from("faturalar").insert(row);
    if (error) throw error;
    return;
  }
  ensureDataDir();
  const arr = JSON.parse(fs.existsSync(FATURALAR_PATH) ? fs.readFileSync(FATURALAR_PATH, "utf8") : "[]");
  arr.push({ ...entry, id: arr.length + 1, created_at: new Date().toISOString() });
  fs.writeFileSync(FATURALAR_PATH, JSON.stringify(arr, null, 2), "utf8");
}

export async function getFaturalar(userId = null, limit = 200) {
  let arr = await readFaturalar();
  if (userId != null) arr = arr.filter((r) => String(r.userId ?? r.chatId) === String(userId));
  return arr.slice(-limit);
}

export async function getFirmalar(userId) {
  const rows = await getFaturalar(userId, 500);
  const set = new Set();
  rows.forEach((r) => { if (r.firma) set.add(r.firma); });
  return [...set].slice(-15);
}

export async function deleteFaturalarByMonth(userId, yyyyMm) {
  if (supabase) {
    const { data: rows } = await supabase
      .from("faturalar")
      .select("id, created_at")
      .eq("user_id", String(userId));
    const toDelete = (rows || []).filter((r) => (r.created_at || "").slice(0, 7) === yyyyMm);
    if (toDelete.length === 0) return 0;
    const { error } = await supabase.from("faturalar").delete().in("id", toDelete.map((r) => r.id));
    if (error) throw error;
    return toDelete.length;
  }
  ensureDataDir();
  const arr = JSON.parse(fs.existsSync(FATURALAR_PATH) ? fs.readFileSync(FATURALAR_PATH, "utf8") : "[]");
  const keep = arr.filter((r) => {
    const uid = r.userId ?? r.chatId;
    if (String(uid) !== String(userId)) return true;
    return (r.created_at || "").slice(0, 7) !== yyyyMm;
  });
  fs.writeFileSync(FATURALAR_PATH, JSON.stringify(keep, null, 2), "utf8");
  return arr.length - keep.length;
}

// ================== YETKİLİ ==================
export async function readAuthorized() {
  if (supabase) {
    const { data, error } = await supabase.from("authorized").select("user_id");
    if (error) throw error;
    return (data || []).map((r) => r.user_id);
  }
  ensureDataDir();
  if (!fs.existsSync(AUTHORIZED_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(AUTHORIZED_PATH, "utf8"));
  } catch {
    return [];
  }
}

export async function addAuthorized(userId) {
  const arr = await readAuthorized();
  if (arr.includes(String(userId))) return;
  if (supabase) {
    await supabase.from("authorized").upsert({ user_id: String(userId) }, { onConflict: "user_id" });
    return;
  }
  arr.push(String(userId));
  ensureDataDir();
  fs.writeFileSync(AUTHORIZED_PATH, JSON.stringify([...new Set(arr)], null, 2), "utf8");
}

export async function isAuthorized(userId, botPassword) {
  if (!botPassword) return true;
  const arr = await readAuthorized();
  return arr.includes(String(userId));
}

// ================== LİNK TOKENS ==================
export async function getOrCreateToken(userId) {
  if (supabase) {
    const { data: existing } = await supabase.from("link_tokens").select("token").eq("user_id", String(userId)).maybeSingle();
    if (existing?.token) return existing.token;
    const token = crypto.randomBytes(16).toString("hex");
    await supabase.from("link_tokens").insert({ token, user_id: String(userId) });
    return token;
  }
  ensureDataDir();
  const data = fs.existsSync(TOKENS_PATH) ? JSON.parse(fs.readFileSync(TOKENS_PATH, "utf8")) : { byToken: {}, byUserId: {} };
  if (data.byUserId[String(userId)]) return data.byUserId[String(userId)];
  const token = crypto.randomBytes(16).toString("hex");
  data.byToken[token] = String(userId);
  data.byUserId[String(userId)] = token;
  fs.writeFileSync(TOKENS_PATH, JSON.stringify(data, null, 2), "utf8");
  return token;
}

export async function getUserIdByToken(token) {
  if (supabase) {
    const { data } = await supabase.from("link_tokens").select("user_id").eq("token", token).maybeSingle();
    return data?.user_id ?? null;
  }
  const data = fs.existsSync(TOKENS_PATH) ? JSON.parse(fs.readFileSync(TOKENS_PATH, "utf8")) : { byToken: {} };
  return data.byToken[token] ?? null;
}
