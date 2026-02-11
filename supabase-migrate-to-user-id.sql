-- Daha önce chat_id ile tablolar oluşturduysanız bu dosyayı SQL Editor'da çalıştırın.
-- chat_id -> user_id geçişi (özel sohbette chat_id = user id olduğu için veri korunur).

-- faturalar
alter table faturalar add column if not exists user_id text;
update faturalar set user_id = chat_id where user_id is null;
create index if not exists idx_faturalar_user_id on faturalar(user_id);

-- authorized: yeni tablo user_id ile
create table if not exists authorized_new (user_id text primary key);
insert into authorized_new (user_id) select chat_id from authorized on conflict do nothing;
drop table if exists authorized;
alter table authorized_new rename to authorized;

-- link_tokens: yeni tablo user_id ile
create table if not exists link_tokens_new (token text primary key, user_id text not null unique);
insert into link_tokens_new (token, user_id) select token, chat_id from link_tokens on conflict do nothing;
drop table if exists link_tokens;
alter table link_tokens_new rename to link_tokens;
create index if not exists idx_link_tokens_user_id on link_tokens(user_id);

-- faturalar: chat_id kolonunu kaldır (isteğe bağlı)
-- alter table faturalar drop column if exists chat_id;
