-- DRAFT ONLY — do not apply to any live database without John's yes.
-- Brief 27: server-side paid pack balances, purchase-receipt idempotency,
-- and atomic debit/credit RPCs. Builds on pack_balances (009 / 013).
--
-- Users may read their own balances, ledger rows, and Play receipts.
-- Only service-role RPCs mutate balances. Staff keep SELECT for ops.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- pack_balances: memorable packs + daily / weekly spend (server authority)
-- ---------------------------------------------------------------------------

alter table public.pack_balances
  add column if not exists memorable_balance integer not null default 0;

alter table public.pack_balances
  drop constraint if exists pack_balances_memorable_balance_check;
alter table public.pack_balances
  add constraint pack_balances_memorable_balance_check
  check (memorable_balance >= 0);

alter table public.pack_balances
  add column if not exists text_daily_spent integer not null default 0;
alter table public.pack_balances
  add column if not exists text_daily_day text;
alter table public.pack_balances
  add column if not exists illustrated_daily_spent integer not null default 0;
alter table public.pack_balances
  add column if not exists illustrated_trial_remaining integer;
alter table public.pack_balances
  add column if not exists memorable_week_spent integer not null default 0;
alter table public.pack_balances
  add column if not exists memorable_week text;

comment on column public.pack_balances.memorable_balance is
  'Never-expire purchased memorable plates. Mutated only by credit/debit RPCs.';
comment on column public.pack_balances.text_daily_spent is
  'UTC-day subscription text turns spent. Reset when text_daily_day changes.';

-- Players read own row (017 already restricts SELECT). Drop client writes.
drop policy if exists "pack_balances_insert_staff" on public.pack_balances;
drop policy if exists "pack_balances_update_staff" on public.pack_balances;
drop policy if exists "pack_balances_upsert_authenticated" on public.pack_balances;
drop policy if exists "pack_balances_update_authenticated" on public.pack_balances;

-- ---------------------------------------------------------------------------
-- Append-only turn / pack ledger
-- ---------------------------------------------------------------------------

create table if not exists public.turn_balance_ledger (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('text', 'illustrated', 'memorable')),
  delta integer not null,
  reason text not null,
  source text not null,
  idempotency_key text not null,
  unique (idempotency_key)
);

create index if not exists turn_balance_ledger_user_id_idx
  on public.turn_balance_ledger (user_id, created_at desc);

alter table public.turn_balance_ledger enable row level security;

drop policy if exists "turn_balance_ledger_select_own_or_staff" on public.turn_balance_ledger;
create policy "turn_balance_ledger_select_own_or_staff"
  on public.turn_balance_ledger for select to authenticated
  using (user_id = auth.uid() or public.is_staff_email());

-- No client insert/update/delete.

-- ---------------------------------------------------------------------------
-- Google Play purchase receipts (idempotent credit)
-- ---------------------------------------------------------------------------

create table if not exists public.play_purchase_receipts (
  purchase_token text primary key,
  created_at timestamptz not null default now(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id text not null,
  order_id text,
  acknowledged boolean not null default false,
  granted boolean not null default false,
  payload jsonb not null default '{}'::jsonb
);

create index if not exists play_purchase_receipts_user_id_idx
  on public.play_purchase_receipts (user_id);

alter table public.play_purchase_receipts enable row level security;

drop policy if exists "play_purchase_receipts_select_own_or_staff" on public.play_purchase_receipts;
create policy "play_purchase_receipts_select_own_or_staff"
  on public.play_purchase_receipts for select to authenticated
  using (user_id = auth.uid() or public.is_staff_email());

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.ensure_pack_balance_row(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.pack_balances (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;
end;
$$;

create or replace function public.utc_day(p_now timestamptz default now())
returns text
language sql
immutable
as $$
  select to_char(p_now at time zone 'utc', 'YYYY-MM-DD');
$$;

create or replace function public.utc_iso_week(p_now timestamptz default now())
returns text
language sql
immutable
as $$
  select to_char(p_now at time zone 'utc', 'IYYY-"W"IW');
$$;

-- ---------------------------------------------------------------------------
-- Atomic debit: daily/weekly allowance first, then never-expire packs
-- ---------------------------------------------------------------------------

create or replace function public.debit_turn_capacity(
  p_user_id uuid,
  p_kind text,
  p_amount integer,
  p_daily_cap integer,
  p_week_cap integer,
  p_trial_cap integer,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.pack_balances%rowtype;
  v_day text := public.utc_day();
  v_week text := public.utc_iso_week();
  v_left integer := p_amount;
  v_from_daily integer := 0;
  v_from_pack integer := 0;
  v_daily_left integer := 0;
  v_existing uuid;
begin
  if p_user_id is null or p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;
  if p_kind not in ('text', 'illustrated', 'memorable') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_kind');
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_idempotency_key');
  end if;

  select id into v_existing
  from public.turn_balance_ledger
  where idempotency_key = p_idempotency_key;
  if v_existing is not null then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  perform public.ensure_pack_balance_row(p_user_id);

  select * into v_row
  from public.pack_balances
  where user_id = p_user_id
  for update;

  if v_row.text_daily_day is distinct from v_day then
    v_row.text_daily_spent := 0;
    v_row.illustrated_daily_spent := 0;
    v_row.text_daily_day := v_day;
  end if;
  if v_row.memorable_week is distinct from v_week then
    v_row.memorable_week_spent := 0;
    v_row.memorable_week := v_week;
  end if;
  if v_row.illustrated_trial_remaining is null then
    v_row.illustrated_trial_remaining := greatest(0, coalesce(p_trial_cap, 0));
  end if;

  if p_kind = 'text' then
    v_daily_left := greatest(0, coalesce(p_daily_cap, 0) - v_row.text_daily_spent);
    v_from_daily := least(v_left, v_daily_left);
    v_left := v_left - v_from_daily;
    if v_left > v_row.text_balance then
      return jsonb_build_object('ok', false, 'reason', 'insufficient_balance');
    end if;
    v_from_pack := v_left;
    v_row.text_daily_spent := v_row.text_daily_spent + v_from_daily;
    v_row.text_balance := v_row.text_balance - v_from_pack;
  elsif p_kind = 'illustrated' then
    if coalesce(p_daily_cap, 0) <= 0 then
      v_daily_left := greatest(0, v_row.illustrated_trial_remaining);
      v_from_daily := least(v_left, v_daily_left);
      v_left := v_left - v_from_daily;
      v_row.illustrated_trial_remaining := v_row.illustrated_trial_remaining - v_from_daily;
    else
      v_daily_left := greatest(0, p_daily_cap - v_row.illustrated_daily_spent);
      v_from_daily := least(v_left, v_daily_left);
      v_left := v_left - v_from_daily;
      v_row.illustrated_daily_spent := v_row.illustrated_daily_spent + v_from_daily;
    end if;
    if v_left > v_row.illustrated_balance then
      return jsonb_build_object('ok', false, 'reason', 'insufficient_balance');
    end if;
    v_from_pack := v_left;
    v_row.illustrated_balance := v_row.illustrated_balance - v_from_pack;
  else
    v_daily_left := greatest(0, coalesce(p_week_cap, 0) - v_row.memorable_week_spent);
    v_from_daily := least(v_left, v_daily_left);
    v_left := v_left - v_from_daily;
    if v_left > v_row.memorable_balance then
      return jsonb_build_object('ok', false, 'reason', 'insufficient_balance');
    end if;
    v_from_pack := v_left;
    v_row.memorable_week_spent := v_row.memorable_week_spent + v_from_daily;
    v_row.memorable_balance := v_row.memorable_balance - v_from_pack;
  end if;

  update public.pack_balances set
    text_balance = v_row.text_balance,
    illustrated_balance = v_row.illustrated_balance,
    memorable_balance = v_row.memorable_balance,
    text_daily_spent = v_row.text_daily_spent,
    text_daily_day = v_row.text_daily_day,
    illustrated_daily_spent = v_row.illustrated_daily_spent,
    illustrated_trial_remaining = v_row.illustrated_trial_remaining,
    memorable_week_spent = v_row.memorable_week_spent,
    memorable_week = v_row.memorable_week,
    updated_at = now()
  where user_id = p_user_id;

  insert into public.turn_balance_ledger (
    user_id, kind, delta, reason, source, idempotency_key
  ) values (
    p_user_id, p_kind, -p_amount, 'spend', 'gm-turn', p_idempotency_key
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'from_pack', v_from_pack > 0,
    'text_balance', v_row.text_balance,
    'illustrated_balance', v_row.illustrated_balance,
    'memorable_balance', v_row.memorable_balance
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Atomic credit (purchases / refunds). Idempotent on p_idempotency_key.
-- ---------------------------------------------------------------------------

create or replace function public.credit_pack_capacity(
  p_user_id uuid,
  p_text integer,
  p_illustrated integer,
  p_memorable integer,
  p_reason text,
  p_source text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.pack_balances%rowtype;
  v_existing uuid;
  v_text integer := greatest(0, coalesce(p_text, 0));
  v_illus integer := greatest(0, coalesce(p_illustrated, 0));
  v_mem integer := greatest(0, coalesce(p_memorable, 0));
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_idempotency_key');
  end if;

  select id into v_existing
  from public.turn_balance_ledger
  where idempotency_key = p_idempotency_key;
  if v_existing is not null then
    select * into v_row from public.pack_balances where user_id = p_user_id;
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'text_balance', coalesce(v_row.text_balance, 0),
      'illustrated_balance', coalesce(v_row.illustrated_balance, 0),
      'memorable_balance', coalesce(v_row.memorable_balance, 0)
    );
  end if;

  perform public.ensure_pack_balance_row(p_user_id);

  update public.pack_balances set
    text_balance = text_balance + v_text,
    illustrated_balance = illustrated_balance + v_illus,
    memorable_balance = memorable_balance + v_mem,
    updated_at = now()
  where user_id = p_user_id
  returning * into v_row;

  insert into public.turn_balance_ledger (
    user_id, kind, delta, reason, source, idempotency_key
  ) values (
    p_user_id,
    case
      when v_text > 0 then 'text'
      when v_mem > 0 then 'memorable'
      else 'illustrated'
    end,
    v_text + v_illus + v_mem,
    coalesce(p_reason, 'credit'),
    coalesce(p_source, 'manual'),
    p_idempotency_key
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'text_balance', v_row.text_balance,
    'illustrated_balance', v_row.illustrated_balance,
    'memorable_balance', v_row.memorable_balance
  );
end;
$$;

-- Refund a gm-turn debit (model failed after spend). Restores pack first.
create or replace function public.refund_turn_capacity(
  p_user_id uuid,
  p_kind text,
  p_amount integer,
  p_from_pack boolean,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.pack_balances%rowtype;
  v_existing uuid;
begin
  if p_user_id is null or p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  select id into v_existing
  from public.turn_balance_ledger
  where idempotency_key = p_idempotency_key;
  if v_existing is not null then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  perform public.ensure_pack_balance_row(p_user_id);
  select * into v_row from public.pack_balances where user_id = p_user_id for update;

  if p_kind = 'text' then
    if p_from_pack then
      v_row.text_balance := v_row.text_balance + p_amount;
    else
      v_row.text_daily_spent := greatest(0, v_row.text_daily_spent - p_amount);
    end if;
  elsif p_kind = 'illustrated' then
    if p_from_pack then
      v_row.illustrated_balance := v_row.illustrated_balance + p_amount;
    else
      v_row.illustrated_daily_spent := greatest(0, v_row.illustrated_daily_spent - p_amount);
    end if;
  else
    if p_from_pack then
      v_row.memorable_balance := v_row.memorable_balance + p_amount;
    else
      v_row.memorable_week_spent := greatest(0, v_row.memorable_week_spent - p_amount);
    end if;
  end if;

  update public.pack_balances set
    text_balance = v_row.text_balance,
    illustrated_balance = v_row.illustrated_balance,
    memorable_balance = v_row.memorable_balance,
    text_daily_spent = v_row.text_daily_spent,
    illustrated_daily_spent = v_row.illustrated_daily_spent,
    memorable_week_spent = v_row.memorable_week_spent,
    updated_at = now()
  where user_id = p_user_id;

  insert into public.turn_balance_ledger (
    user_id, kind, delta, reason, source, idempotency_key
  ) values (
    p_user_id, p_kind, p_amount, 'refund', 'gm-turn', p_idempotency_key
  );

  return jsonb_build_object('ok', true, 'duplicate', false);
end;
$$;

-- Record a verified Play receipt and credit once.
create or replace function public.grant_play_purchase(
  p_user_id uuid,
  p_purchase_token text,
  p_product_id text,
  p_order_id text,
  p_text integer,
  p_illustrated integer,
  p_memorable integer,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_receipt public.play_purchase_receipts%rowtype;
  v_credit jsonb;
begin
  if p_user_id is null or p_purchase_token is null or length(p_purchase_token) < 8 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  insert into public.play_purchase_receipts (
    purchase_token, user_id, product_id, order_id, payload
  ) values (
    p_purchase_token, p_user_id, p_product_id, p_order_id, coalesce(p_payload, '{}'::jsonb)
  )
  on conflict (purchase_token) do nothing;

  select * into v_receipt
  from public.play_purchase_receipts
  where purchase_token = p_purchase_token
  for update;

  if v_receipt.user_id is distinct from p_user_id then
    return jsonb_build_object('ok', false, 'reason', 'receipt_owned_by_other_user');
  end if;

  if v_receipt.granted then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  v_credit := public.credit_pack_capacity(
    p_user_id,
    p_text,
    p_illustrated,
    p_memorable,
    'purchase',
    'google',
    'play:' || p_purchase_token
  );

  if coalesce((v_credit->>'ok')::boolean, false) is not true then
    return v_credit;
  end if;

  update public.play_purchase_receipts
  set granted = true
  where purchase_token = p_purchase_token;

  return v_credit || jsonb_build_object('duplicate', coalesce((v_credit->>'duplicate')::boolean, false));
end;
$$;

create or replace function public.mark_play_purchase_acknowledged(p_purchase_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.play_purchase_receipts
  set acknowledged = true
  where purchase_token = p_purchase_token;
end;
$$;

revoke all on function public.ensure_pack_balance_row(uuid) from public;
revoke all on function public.debit_turn_capacity(uuid, text, integer, integer, integer, integer, text) from public;
revoke all on function public.credit_pack_capacity(uuid, integer, integer, integer, text, text, text) from public;
revoke all on function public.refund_turn_capacity(uuid, text, integer, boolean, text) from public;
revoke all on function public.grant_play_purchase(uuid, text, text, text, integer, integer, integer, jsonb) from public;
revoke all on function public.mark_play_purchase_acknowledged(text) from public;

grant execute on function public.debit_turn_capacity(uuid, text, integer, integer, integer, integer, text) to service_role;
grant execute on function public.credit_pack_capacity(uuid, integer, integer, integer, text, text, text) to service_role;
grant execute on function public.refund_turn_capacity(uuid, text, integer, boolean, text) to service_role;
grant execute on function public.grant_play_purchase(uuid, text, text, text, integer, integer, integer, jsonb) to service_role;
grant execute on function public.mark_play_purchase_acknowledged(text) to service_role;
