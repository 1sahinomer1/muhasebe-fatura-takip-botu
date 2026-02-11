# Local çalışma ve deploy

## Veritabanı (Supabase – önerilen)

Faturalar ve kullanıcı verileri repoda değil, dışarıda tutulur. Ücretsiz Supabase kullanın:

1. [supabase.com](https://supabase.com) → New Project oluşturun.
2. Project Settings → API: **Project URL** ve **anon public** key’i kopyalayın.
3. `.env` dosyasına ekleyin:
   ```
   SUPABASE_URL=https://xxxx.supabase.co
   SUPABASE_ANON_KEY=eyJhbGc...
   ```
4. Supabase Dashboard → SQL Editor → `supabase-schema.sql` içeriğini yapıştırıp çalıştırın (tablolar oluşur).

Bundan sonra veri Supabase’e yazılır; local ve deploy aynı veritabanını kullanır. `SUPABASE_URL` / `SUPABASE_ANON_KEY` yoksa veri yine `data/*.json` dosyalarına gider (ve `data/` .gitignore’da olduğu için repoya eklenmez).

## Local değişikliklere bakmak (deploy etmeden)

- **Hangi dosyalar değişti:** `npm run status` veya `git status`
- **Satır satır ne değişti:** `npm run diff` veya `git diff`
- **Sadece bir dosya:** `git diff index.js`

Deploy etmek zorunda değilsin; local’de test edebilirsin.

## Local’de test

1. Bilgisayarında `npm start` çalıştır.
2. Telegram’da bota yaz; istekler bu makinedeki koda gider.
3. Aynı bot token’ı hem sunucuda hem local’de **aynı anda** çalışırsa cevaplar çakışır; ya sadece local çalışsın ya da sadece sunucu.

## Deploy sonrası

Sunucuya gönderdikten sonra (git push veya FTP vs.) sunucuda `npm start` veya `pm2 restart` ile yeniden başlat. Local’deki değişiklikleri görmek için yine `npm run status` / `npm run diff` kullan.
