-- Supabase SQL Editor'da çalıştırın (Dashboard > SQL Editor).
-- Veritabanı: faturalar, authorized, link_tokens (user_id ile – sohbet yenilense de aynı kullanıcı aynı listeyi görür)

create table if not exists faturalar (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  firma text,
  fatura_no text,
  fatura_tarihi text,
  satici_firma text,
  alici_firma text,
  toplam_tutar text,
  kdv_tutari text,
  para_birimi text,
  raw text,
  created_at timestamptz default now()
);

create index if not exists idx_faturalar_user_id on faturalar(user_id);
create index if not exists idx_faturalar_created_at on faturalar(created_at);

create table if not exists authorized (
  user_id text primary key
);

create table if not exists link_tokens (
  token text primary key,
  user_id text not null unique
);

create index if not exists idx_link_tokens_user_id on link_tokens(user_id);
