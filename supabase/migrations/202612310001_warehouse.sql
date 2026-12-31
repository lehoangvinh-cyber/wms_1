-- One shared warehouse per project. Only the Edge backend may invoke the RPCs.
begin;
create schema khobap;
revoke all on schema khobap from public, anon, authenticated;
create table khobap.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9][a-z0-9._-]{2,39}$'),
  name text not null check (length(trim(name)) between 1 and 150),
  role text not null check (role in ('admin','warehouse','delivery','viewer')),
  active boolean not null default true
);
create table khobap.state (
  singleton boolean primary key default true check(singleton), revision bigint not null default 0,
  updated_at timestamptz not null default now(), settings jsonb not null default '{}', drafts jsonb not null default '{}'
);
insert into khobap.state default values;
create table khobap.audit (id bigint generated always as identity primary key, actor text not null, action text not null, at timestamptz not null default now());
create table khobap.products (
  data jsonb not null, sku text generated always as (data->>'sku') stored primary key,
  opening bigint generated always as ((data->>'opening')::bigint) stored not null check(opening>=0)
);
create table khobap.branches (data jsonb not null, id text generated always as (data->>'id') stored primary key);
create table khobap.debts (
  data jsonb not null, id text generated always as (data->>'id') stored primary key,
  sku text generated always as (nullif(data->>'sku','')) stored references khobap.products,
  branch_id text generated always as (data->>'branchId') stored not null references khobap.branches
);
create table khobap.documents (
  data jsonb not null, id text generated always as (data->>'id') stored primary key,
  number text generated always as (data->>'number') stored not null unique,
  branch_id text generated always as (nullif(data->>'branchId','')) stored references khobap.branches
);
create table khobap.movements (
  data jsonb not null, id text generated always as (data->>'id') stored primary key,
  sku text generated always as (data->>'sku') stored not null references khobap.products,
  qty bigint generated always as ((data->>'qty')::bigint) stored not null check(qty>0),
  document_id text generated always as (data->>'documentId') stored not null references khobap.documents,
  debt_id text generated always as (nullif(data->>'debtId','')) stored references khobap.debts,
  unique(id,document_id,sku,qty), check (data->>'type' in ('in','out'))
);
create table khobap.document_lines (
  document_id text not null references khobap.documents, position int not null, data jsonb not null,
  movement_id text generated always as (data->>'movementId') stored primary key,
  sku text generated always as (data->>'sku') stored not null,
  qty bigint generated always as ((data->>'qty')::bigint) stored not null,
  foreign key(movement_id,document_id,sku,qty) references khobap.movements(id,document_id,sku,qty),
  unique(document_id,position)
);
create table khobap.deliveries (
  data jsonb not null, id text generated always as (data->>'id') stored primary key,
  branch_id text generated always as (data->>'branchId') stored not null references khobap.branches,
  document_id text generated always as (nullif(data->>'documentId','')) stored references khobap.documents
);
create unique index one_live_delivery on khobap.deliveries(document_id) where data->>'status'<>'cancelled';
create index movement_stock on khobap.movements(sku);
do $$ declare t text; begin
  foreach t in array array['state','audit','profiles','products','branches','documents','document_lines','debts','movements','deliveries'] loop
    execute format('alter table khobap.%I enable row level security',t);
  end loop;
end $$;

create function public.kb_read(p_actor uuid, p_since bigint default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, khobap as $$
declare u profiles; s state; result jsonb;
begin
  select * into strict u from profiles where id=p_actor and active;
  select * into strict s from state;
  result := jsonb_build_object('user',to_jsonb(u),'revision',s.revision);
  if p_since=s.revision then return result; end if;
  return result || jsonb_build_object(
    'users',case when u.role='admin' then (select jsonb_agg(to_jsonb(p) order by username) from profiles p) else '[]'::jsonb end,
    'database', jsonb_build_object('schemaVersion',3,'revision',s.revision,'updatedAt',s.updated_at,
      'settings',s.settings,'drafts',case when u.role in ('admin','warehouse') then s.drafts else '{}'::jsonb end,
      'products',coalesce((select jsonb_agg(data order by sku) from products),'[]'),
      'branches',coalesce((select jsonb_agg(data order by id) from branches),'[]'),
      'documents',coalesce((select jsonb_agg(d.data || jsonb_build_object('lines',l.items) order by d.data->>'createdAt',d.id)
        from documents d join (select document_id,jsonb_agg(data order by position) items from document_lines group by document_id) l on d.id=l.document_id),'[]'),
      'movements',coalesce((select jsonb_agg(data order by data->>'createdAt',id) from movements),'[]'),
      'debts',coalesce((select jsonb_agg(data order by id) from debts),'[]'),
      'deliveries',coalesce((select jsonb_agg(data order by id) from deliveries),'[]'),
      'audit',case when u.role='admin' then coalesce((select jsonb_agg(to_jsonb(a) order by id) from (select * from audit order by id desc limit 5000) a),'[]') else '[]'::jsonb end
    ));
end $$;

create function public.kb_write(p_actor uuid, p_revision bigint, p_kind text, p_action text, p_data jsonb) returns bigint
language plpgsql security definer set search_path = pg_catalog, khobap as $$
declare u profiles; rev bigint; target profiles;
begin
  select revision into strict rev from state for update;
  select * into strict u from profiles where id=p_actor and active;
  if p_revision is distinct from rev then raise exception 'STALE_REVISION'; end if;
  if p_kind is null or not (u.role='admin' or (u.role='warehouse' and p_kind in ('manage','delivery')) or (u.role='delivery' and p_kind='delivery')) then
    raise exception 'FORBIDDEN';
  end if;
  if p_kind='profile' then
    target := jsonb_populate_record(null::profiles,p_data);
    if target.id=u.id and (not target.active or target.role<>'admin') then raise exception 'SELF_LOCK'; end if;
    insert into profiles values(target.*) on conflict (id) do update set name=excluded.name, role=excluded.role, active=excluded.active;
  elsif p_kind in ('restore','manage','delivery','settings') then
    if p_kind='restore' then
      delete from deliveries; delete from document_lines; delete from movements;
      delete from documents; delete from debts; delete from products; delete from branches;
    end if;
    if p_kind in ('restore','settings') then update state set settings=p_data->'settings'; end if;
    if p_kind in ('manage','restore') then
      update state set drafts=p_data->'drafts';
      insert into products(data) select value from jsonb_array_elements(p_data->'products')
        on conflict(sku) do update set data=excluded.data where products.data<>excluded.data;
      insert into branches(data) select value from jsonb_array_elements(p_data->'branches')
        on conflict(id) do update set data=excluded.data where branches.data<>excluded.data;
      delete from debts where not exists (select 1 from jsonb_array_elements(p_data->'debts') d where d->>'id'=debts.id);
      insert into debts(data) select value from jsonb_array_elements(p_data->'debts')
        on conflict(id) do update set data=excluded.data where debts.data<>excluded.data;
      insert into documents(data) select value-'lines' from jsonb_array_elements(p_data->'documents')
        on conflict(id) do update set data=excluded.data where documents.data<>excluded.data;
      insert into movements(data) select value from jsonb_array_elements(p_data->'movements')
        on conflict(id) do update set data=excluded.data where movements.data<>excluded.data;
      insert into document_lines(document_id,position,data)
        select d->>'id',l.ordinality,l.value from jsonb_array_elements(p_data->'documents') d,
          jsonb_array_elements(d->'lines') with ordinality l on conflict(movement_id) do nothing;
      if exists (select 1 from (select p.opening + sum(case m.data->>'type' when 'in' then qty else -qty end)
        over(partition by m.sku order by m.data->>'date',m.data->>'createdAt',m.id) balance
        from movements m join products p using(sku) where m.data->>'status'='active') b where balance<0)
        then raise exception 'NEGATIVE_STOCK'; end if;
    end if;
    if p_kind in ('delivery','manage','restore') then
      insert into deliveries(data) select value from jsonb_array_elements(p_data->'deliveries')
        on conflict(id) do update set data=excluded.data where deliveries.data<>excluded.data;
    end if;
  else raise exception 'UNKNOWN_OPERATION'; end if;
  insert into audit(actor,action) values(u.name||' ('||u.username||')',p_action);
  update state set revision=revision+1,updated_at=now() returning revision into rev;
  return rev;
end $$;
revoke all on function public.kb_read(uuid,bigint),public.kb_write(uuid,bigint,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.kb_read(uuid,bigint),public.kb_write(uuid,bigint,text,text,jsonb) to service_role;
commit;
