-- جرس التحدي: نفّذ هذا الملف كاملاً في Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  winner_player_id uuid null,
  round_no integer not null default 1,
  created_at timestamptz not null default now()
);
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null,
  joined_at timestamptz not null default now()
);
alter table public.rooms enable row level security;
alter table public.players enable row level security;
drop policy if exists "rooms readable" on public.rooms;
drop policy if exists "players readable" on public.players;
create policy "rooms readable" on public.rooms for select to anon, authenticated using (true);
create policy "players readable" on public.players for select to anon, authenticated using (true);

create table if not exists public.room_hosts (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  host_token text not null
);
alter table public.room_hosts enable row level security;
revoke all on public.room_hosts from anon, authenticated;
revoke insert, update, delete on public.rooms from anon, authenticated;
revoke insert, update, delete on public.players from anon, authenticated;
grant select on public.rooms, public.players to anon, authenticated;

create or replace function public.create_buzzer_room(p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_room_id uuid; v_player_id uuid; v_code text; v_token text;
begin
  loop
    v_code := upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 6));
    exit when not exists(select 1 from rooms where code = v_code);
  end loop;
  insert into rooms(code) values(v_code) returning id into v_room_id;
  insert into players(room_id, name) values(v_room_id, left(coalesce(nullif(trim(p_name), ''), 'المتحكم'), 24)) returning id into v_player_id;
  v_token := encode(gen_random_bytes(24), 'hex');
  insert into room_hosts(room_id, host_token) values(v_room_id, v_token);
  return jsonb_build_object('room_id',v_room_id,'player_id',v_player_id,'code',v_code,'host_token',v_token);
end; $$;

create or replace function public.join_buzzer_room(p_code text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_room rooms%rowtype; v_player_id uuid; v_count integer;
begin
  select * into v_room from rooms where code = upper(trim(p_code)) for update;
  if not found then raise exception 'رمز الغرفة غير صحيح'; end if;
  select count(*) into v_count from players where room_id = v_room.id;
  if v_count >= 2 then raise exception 'الغرفة مكتملة؛ الحد الأقصى لاعبان'; end if;
  insert into players(room_id, name) values(v_room.id, left(coalesce(nullif(trim(p_name), ''), 'المتسابق'), 24)) returning id into v_player_id;
  return jsonb_build_object('room_id',v_room.id,'player_id',v_player_id,'winner_player_id',v_room.winner_player_id,'round_no',v_room.round_no);
end; $$;

create or replace function public.press_buzzer(p_room_id uuid, p_player_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_winner uuid;
begin
  perform 1 from rooms where id = p_room_id for update;
  if not found then raise exception 'الغرفة غير موجودة'; end if;
  if not exists(select 1 from players where id = p_player_id and room_id = p_room_id) then raise exception 'المتسابق غير موجود في هذه الغرفة'; end if;
  select winner_player_id into v_winner from rooms where id = p_room_id;
  if v_winner is null then
    update rooms set winner_player_id = p_player_id where id = p_room_id returning winner_player_id into v_winner;
  end if;
  return jsonb_build_object('winner_player_id',v_winner,'you_won',(v_winner = p_player_id));
end; $$;

create or replace function public.reset_buzzer_round(p_room_id uuid, p_host_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform 1 from rooms where id = p_room_id for update;
  if not exists(select 1 from room_hosts where room_id = p_room_id and host_token = p_host_token) then raise exception 'صلاحية المتحكم غير صحيحة'; end if;
  update rooms set winner_player_id = null, round_no = round_no + 1 where id = p_room_id;
  return jsonb_build_object('success',true);
end; $$;

grant execute on function public.create_buzzer_room(text) to anon, authenticated;
grant execute on function public.join_buzzer_room(text,text) to anon, authenticated;
grant execute on function public.press_buzzer(uuid,uuid) to anon, authenticated;
grant execute on function public.reset_buzzer_round(uuid,text) to anon, authenticated;

-- فعّل Realtime للجداول حتى تتزامن النتيجة فوراً بين اللاعبين.
alter publication supabase_realtime add table public.rooms;
alter publication supabase_realtime add table public.players;
