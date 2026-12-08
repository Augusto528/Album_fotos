-- Estrutura do álbum no Supabase. Rode uma vez no SQL Editor do projeto
-- (painel do Supabase → SQL Editor → New query → cole tudo → Run).
-- Pode rodar de novo sem problema: nada é apagado.

-- 1. Tabela com os dados de cada foto.
create table if not exists public.fotos (
  id         uuid primary key,
  nome       text not null default '',
  largura    integer not null check (largura > 0),
  altura     integer not null check (altura > 0),
  cor        jsonb not null default '{"h":30,"s":0.1,"l":0.4}',
  tamanho    bigint not null default 0,
  hash       text not null unique,
  data_foto  timestamptz,
  criada_em  timestamptz not null default now()
);

create index if not exists fotos_criada_em_idx on public.fotos (criada_em desc);

-- Só o servidor do site (com a chave secreta) lê e grava a tabela.
-- Com RLS ligado e nenhuma regra, as chaves públicas não acessam nada.
alter table public.fotos enable row level security;

-- Desde 2026 o Supabase não expõe tabelas novas na Data API automaticamente:
-- é preciso dar permissão explícita. Só o servidor (service_role) recebe acesso;
-- as chaves públicas (anon/authenticated) ficam sem nenhum.
grant select, insert, delete on table public.fotos to service_role;
revoke all on table public.fotos from anon, authenticated;

-- 2. Bucket "fotos": leitura pública (o mural mostra as fotos), escrita só pelo servidor,
--    por endereços assinados. Limite de 50 MB por arquivo (máximo do plano gratuito).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 52428800, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
