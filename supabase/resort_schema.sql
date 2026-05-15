-- ============================================================
-- Resort Demo — Resort Admin Schema
-- Cole tudo isso no Supabase → SQL Editor → Run
-- ============================================================

-- ── Extensions ────────────────────────────────────────────────────────────────
create extension if not exists "uuid-ossp";


-- ── hospedes ──────────────────────────────────────────────────────────────────
-- Criados automaticamente pelo n8n quando um número contacta via WhatsApp.

create table if not exists hospedes (
  id                bigserial primary key,
  nome              text not null default '',
  telefone          text unique,
  email             text,
  cpf               text,
  trava             boolean not null default false,
  tags              text,
  chat_fixed        boolean not null default false,
  chat_last_read_id bigint not null default 0,
  notas             text,
  origem            text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_hospedes_telefone on hospedes (telefone);


-- ── quartos ───────────────────────────────────────────────────────────────────

create table if not exists quartos (
  id             bigserial primary key,
  nome           text not null,
  tipo           text not null default 'casal',
  capacidade     integer not null default 2,
  camas_casal    integer not null default 0,
  camas_solteiro integer not null default 0,
  descricao      text,
  comodidades    text[],
  ativo          boolean not null default true,
  foto_url       text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);


-- ── tarifas ───────────────────────────────────────────────────────────────────

create table if not exists tarifas (
  id           bigserial primary key,
  quarto_id    bigint not null references quartos (id) on delete cascade,
  tipo         text not null default 'periodo',
  nome         text,
  valor_diaria numeric(10, 2) not null,
  data_inicio  date not null,
  data_fim     date not null,
  dias_semana  integer[],
  descricao    text,
  ativo        boolean not null default true,
  created_at   timestamptz not null default now(),
  constraint tarifas_datas_check check (data_fim >= data_inicio)
);

-- Idempotent column additions for existing deployments
do $$ begin alter table tarifas add column tipo text not null default 'periodo'; exception when duplicate_column then null; end $$;
do $$ begin alter table tarifas add column nome text; exception when duplicate_column then null; end $$;
do $$ begin alter table tarifas add column dias_semana integer[]; exception when duplicate_column then null; end $$;

create index if not exists idx_tarifas_quarto on tarifas (quarto_id, data_inicio, data_fim);


-- ── reservas ──────────────────────────────────────────────────────────────────

create table if not exists reservas (
  id               bigserial primary key,
  num_reserva      text unique not null,
  hospede_id       bigint references hospedes (id) on delete set null,
  quarto_id        bigint references quartos (id) on delete set null,
  nome_hospede     text not null,
  telefone_hospede text,
  quarto_nome      text,
  check_in         date not null,
  check_out        date not null,
  num_noites       integer not null generated always as (check_out - check_in) stored,
  num_pessoas      integer not null default 1,
  valor_diaria     numeric(10, 2) not null default 0,
  valor_total      numeric(10, 2) not null default 0,
  valor_entrada    numeric(10, 2) not null default 0,
  valor_restante   numeric(10, 2) not null default 0,
  status           text not null default 'pendente',
  pix_confirmado   boolean not null default false,
  observacoes      text,
  trava            boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint reservas_datas_check check (check_out > check_in)
);

-- Idempotent column additions for existing deployments
do $$ begin alter table reservas add column valor_entrada numeric(10,2) not null default 0; exception when duplicate_column then null; end $$;
do $$ begin alter table reservas add column valor_restante numeric(10,2) not null default 0; exception when duplicate_column then null; end $$;

create index if not exists idx_reservas_hospede on reservas (hospede_id);
create index if not exists idx_reservas_quarto  on reservas (quarto_id);
create index if not exists idx_reservas_checkin on reservas (check_in);
create index if not exists idx_reservas_status  on reservas (status);


-- ── pagamentos ────────────────────────────────────────────────────────────────

create table if not exists pagamentos (
  id              bigserial primary key,
  reserva_id      bigint references reservas (id) on delete set null,
  hospede_id      bigint references hospedes (id) on delete set null,
  nome            text,
  telefone        text,
  tipo            text not null default 'outros',
  metodo          text,
  valor           numeric(10, 2) not null,
  status          text not null default 'pago',
  data_pagamento  date not null default current_date,
  observacoes     text,
  num_reserva     text,
  comprovante_url text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Idempotent column additions for existing deployments
do $$ begin alter table pagamentos add column nome text; exception when duplicate_column then null; end $$;
do $$ begin alter table pagamentos add column telefone text; exception when duplicate_column then null; end $$;
do $$ begin alter table pagamentos add column observacoes text; exception when duplicate_column then null; end $$;
do $$ begin alter table pagamentos add column num_reserva text; exception when duplicate_column then null; end $$;
do $$ begin alter table pagamentos add column comprovante_url text; exception when duplicate_column then null; end $$;
do $$ begin alter table pagamentos add column updated_at timestamptz not null default now(); exception when duplicate_column then null; end $$;
-- metodo: remove NOT NULL if it was set
do $$ begin alter table pagamentos alter column metodo drop not null; exception when others then null; end $$;

create index if not exists idx_pagamentos_reserva on pagamentos (reserva_id);
create index if not exists idx_pagamentos_hospede on pagamentos (hospede_id);
create index if not exists idx_pagamentos_data    on pagamentos (data_pagamento);


-- ── day_use ───────────────────────────────────────────────────────────────────

create table if not exists day_use (
  id          bigserial primary key,
  hospede_id  bigint references hospedes (id) on delete set null,
  nome        text not null,
  telefone    text,
  data        date not null default current_date,
  num_pessoas integer not null default 1,
  valor_total numeric(10, 2) not null default 0,
  metodo      text not null default 'pix',
  status      text not null default 'pago',
  observacoes text,
  created_at  timestamptz not null default now()
);


-- ── n8n_chat_histories ────────────────────────────────────────────────────────
-- Tabela gerenciada pelo n8n. Não altere a estrutura.

create table if not exists n8n_chat_histories (
  id         bigserial primary key,
  session_id text not null,
  message    jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_n8n_chat_session on n8n_chat_histories (session_id);
create index if not exists idx_n8n_chat_created on n8n_chat_histories (created_at desc);


-- ── user_profiles ─────────────────────────────────────────────────────────────

create table if not exists user_profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  nome       text,
  role       text not null default 'funcionario',
  ativo      boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


-- ── resort_settings ───────────────────────────────────────────────────────────

create table if not exists resort_settings (
  id                    integer primary key default 1,
  nome_resort           text not null default 'Resort Demo',
  descricao             text,
  endereco              text,
  telefone_whatsapp     text,
  pix_chave             text,
  pix_titular           text,
  check_in_hora         text not null default '14:00',
  check_out_hora        text not null default '12:00',
  politica_cancelamento text,
  updated_at            timestamptz not null default now(),
  constraint resort_settings_singleton check (id = 1)
);

insert into resort_settings (id) values (1) on conflict (id) do nothing;


-- ── message_templates ─────────────────────────────────────────────────────────

create table if not exists message_templates (
  id         bigserial primary key,
  nome       text not null,
  conteudo   text not null,
  canal      text not null default 'whatsapp',
  ativo      boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


-- ── resort_faqs ───────────────────────────────────────────────────────────────
create table if not exists resort_faqs (
  id          bigserial primary key,
  pergunta    text not null,
  resposta    text not null,
  sort_order  integer not null default 0,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ── resort_knowledge_base ─────────────────────────────────────────────────────
create table if not exists resort_knowledge_base (
  id         integer primary key default 1,
  conteudo   text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  constraint resort_kb_singleton check (id = 1)
);
insert into resort_knowledge_base (id) values (1) on conflict (id) do nothing;

-- ── Automation settings (add to resort_settings) ──────────────────────────────
do $$ begin alter table resort_settings add column followup_enabled boolean not null default true; exception when duplicate_column then null; end $$;
do $$ begin alter table resort_settings add column followup_max_count integer not null default 3; exception when duplicate_column then null; end $$;
do $$ begin alter table resort_settings add column followup_template text; exception when duplicate_column then null; end $$;
do $$ begin alter table resort_settings add column quiet_hours_start integer not null default 0; exception when duplicate_column then null; end $$;
do $$ begin alter table resort_settings add column quiet_hours_end integer not null default 6; exception when duplicate_column then null; end $$;

-- ── hospedes extras ───────────────────────────────────────────────────────────
do $$ begin alter table hospedes add column interessado boolean not null default false; exception when duplicate_column then null; end $$;

-- ── opt_outs ──────────────────────────────────────────────────────────────────
create table if not exists opt_outs (
  id          bigserial primary key,
  hospede_id  bigint not null references hospedes(id) on delete cascade,
  motivo      text,
  created_at  timestamptz not null default now(),
  constraint opt_outs_hospede_unique unique (hospede_id)
);

-- ── audit_log ─────────────────────────────────────────────────────────────────
create table if not exists audit_log (
  id            bigserial primary key,
  at            timestamptz not null default now(),
  actor_id      uuid references auth.users(id) on delete set null,
  actor_email   text,
  action        text not null,
  resource_type text,
  resource_id   text,
  ip            text,
  user_agent    text,
  details       jsonb
);
create index if not exists idx_audit_log_at on audit_log (at desc);
create index if not exists idx_audit_log_action on audit_log (action);


-- ── Realtime ──────────────────────────────────────────────────────────────────

do $$ begin
  alter publication supabase_realtime add table n8n_chat_histories;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter publication supabase_realtime add table hospedes;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter publication supabase_realtime add table reservas;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter publication supabase_realtime add table opt_outs;
exception when duplicate_object then null;
end $$;


-- ── Row Level Security ────────────────────────────────────────────────────────

alter table hospedes           enable row level security;
alter table quartos            enable row level security;
alter table tarifas            enable row level security;
alter table reservas           enable row level security;
alter table pagamentos         enable row level security;
alter table day_use            enable row level security;
alter table n8n_chat_histories enable row level security;
alter table user_profiles      enable row level security;
alter table resort_settings    enable row level security;
alter table message_templates  enable row level security;


-- Políticas: usuários autenticados têm acesso total (painel interno)

do $$ begin create policy "acesso_hospedes"    on hospedes           for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_quartos"     on quartos            for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_tarifas"     on tarifas            for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_reservas"    on reservas           for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_pagamentos"  on pagamentos         for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_day_use"     on day_use            for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_chat"        on n8n_chat_histories for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_profiles"    on user_profiles      for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_settings"    on resort_settings    for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_templates"   on message_templates  for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;

alter table resort_faqs enable row level security;
alter table resort_knowledge_base enable row level security;
alter table opt_outs enable row level security;
alter table audit_log enable row level security;
do $$ begin create policy "acesso_faqs"      on resort_faqs           for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_kb"        on resort_knowledge_base for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_opt_outs"  on opt_outs              for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;
do $$ begin create policy "acesso_audit_log" on audit_log             for all using (auth.uid() is not null); exception when duplicate_object then null; end $$;


-- ── Trigger: cria user_profile automaticamente no signup ──────────────────────

create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.user_profiles (id, email, nome, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'funcionario'
  ) on conflict (id) do nothing;
  return new;
end;
$$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure handle_new_user();


-- ── Bootstrap: promover admin@resortdemo.com para admin ─────────────────────
-- Rode este bloco SEPARADO após criar o usuário admin no Supabase Auth:
--
--   update user_profiles
--   set role = 'admin'
--   where email = 'admin@resortdemo.com';
