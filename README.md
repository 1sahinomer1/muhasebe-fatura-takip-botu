## Muhasebe Fatura Botu (Telegram + OpenAI + Supabase)

Telegram üzerinden gönderilen fatura fotoğraflarını/PDF’lerini **OpenAI** ile okuyup, alanlarını çıkaran ve **Supabase** üzerinde saklayan basit bir muhasebe yardımcısı bottur.  
Amaç, özellikle ay sonlarında tekrar eden fatura/fiş veri girişi işini otomatikleştirip, muhasebecinin işini “okumak” yerine “kontrol etmek” seviyesine indirmektir.

### Özellikler

- **Telegram bot** arayüzü (alıştığınız mesajlaşma deneyimi üzerinden)
- Fatura fotoğrafı veya PDF’inden:
  - `fatura_no`
  - `fatura_tarihi`
  - `satıcı_firma`
  - `alıcı_firma`
  - `toplam_tutar`
  - `kdv_tutarı`
  - `para_birimi`
  alanlarını AI ile otomatik çıkarma
- Verileri **Supabase Postgres** üzerinde saklama
- `/liste` ile son kayıtları Telegram’da görüntüleme
- `/excel` ile seçilen firma için Excel çıktısı indirme
- `/link` komutu ile sadece ilgili kullanıcıya ait faturaları listeleyen basit web sayfası linki üretme
- `/temizlik YYYY-AA` ile belirli bir ayın kayıtlarını topluca silme

---

### Teknolojiler

- Node.js (ESM)
- `node-telegram-bot-api`
- `openai` (gpt-4o – görsel destekli)
- `@supabase/supabase-js`
- `xlsx`
- Basit HTTP sunucusu (`http` modülü) ile HTML listeleme

---

### Kurulum

1. **Depoyu klonla ve bağımlılıkları kur**

```bash
npm install
```

2. **Supabase şemasını hazırla**

- Supabase Dashboard > SQL Editor’a gir.
- Projedeki `supabase-schema.sql` dosyasının içeriğini kopyalayıp çalıştır.
- Bu script şu tabloları oluşturur:
  - `faturalar`
  - `authorized`
  - `link_tokens`

3. **.env dosyasını ayarla**

Proje kökünde `.env` dosyası oluştur (örnek):

```env
TELEGRAM_BOT_TOKEN=xxx
OPENAI_API_KEY=xxx
BOT_PASSWORD=çok-gizli-bir-şifre

SUPABASE_URL=https://xxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=xxx

BASE_URL=https://senin-domainin.com   # Opsiyonel, /link için public URL
WEB_PORT=3780                         # HTTP liste sayfası portu
```

> Not: Buradaki Supabase değişken adları proje içindeki `store.js` ile uyumlu olmalıdır. Kendi Supabase projen için URL ve key’leri Dashboard’dan al.

4. **Botu çalıştır**

```bash
npm start
```

Konsolda:

- `🤖 Telegram bot çalışıyor...`
- `🌐 Liste sayfası: http://localhost:3780/liste?k=...`

benzeri log’ları görmelisin.

---

### Telegram Üzerinde Kullanım

- **Giriş**
  - `/giris ŞİFRE`
  - Şifre `.env` içindeki `BOT_PASSWORD` ile eşleşmelidir.

- **Başlangıç**
  - `/start`
  - Daha önce kullandığın firma isimlerini ve toplam fatura sayısını gösterir; komutların kısa özetini verir.

- **Firma seçimi**
  - Normal mesaj olarak firma adını yaz: örn. `ABC Yazılım AŞ`
  - Bot bu firmayı “aktif firma” yapar ve senden fatura bekler.

- **Fatura ekleme**
  - Seçili firma varken, fatura **fotoğrafı** veya **PDF** gönder.
  - Bot dosyayı indirir, OpenAI ile analiz eder, veritabanına kaydeder ve sana analiz sonucunu gösterir.

- **Kayıtları listeleme**
  - `/liste` veya `/liste 50`
  - Son faturaları `Firma | Fatura No | Tarih | Tutar` formatında listeler.

- **Excel indirme**
  - `/excel` komutunu gönder.
  - Bot, hangi firma için Excel istediğini sorar.
  - Firma adını yazınca, o firmaya ait tüm faturaları Excel dosyası olarak gönderir.

- **Paylaşılabilir link**
  - `/link`
  - Kullanıcıya özel bir token üretir ve `BASE_URL` üzerinden çalışan `/liste?k=TOKEN` URL’sini döner.
  - Bu linki müşterinle veya ekip arkadaşlarınla paylaşabilirsin (sadece senin faturaların görünür).

- **Temizlik**
  - `/temizlik` → Aylara göre kaç kayıt olduğunu gösterir.
  - `/temizlik 2025-01` → `2025-01` ayına ait faturaları topluca siler.

---

### Geliştirme Notları

- Fatura analiz akışı, `index.js` içindeki `analyzeInvoice` fonksiyonunda OpenAI API’si ile yapılır.
- AI’den gelen cevap JSON formatında beklenir; gerekirse ```json ... ``` bloklarından arındırılır ve parse edilir.
- Veritabanı erişimi ve Supabase ile ilgili tüm işlemler `store.js` içinde soyutlanmıştır.
- Supabase tarafında `faturalar` tablosunun `created_at` alanı, `/temizlik` komutunda ay bazlı silme için kullanılır.

---

### Uyarılar

- Bu proje bir **kişisel yardımcı araç** olarak tasarlanmıştır; gerçek üretim ortamında:
  - OpenAI maliyetleri,
  - Fatura gizliliği ve KVKK/GDPR gereklilikleri,
  - Supabase güvenlik ayarları (RLS, access policy’ler),
  mutlaka detaylı şekilde ele alınmalıdır.

