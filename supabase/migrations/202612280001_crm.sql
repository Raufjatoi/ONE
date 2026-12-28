-- ONE Phase 4. Apply once after 202612270001_one.sql. No sample rows.
begin;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  email text check (length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  phone text check (length(phone)<=40 and length(regexp_replace(phone,'[^0-9]','','g')) between 5 and 20),
  company text check (length(company)<=140),
  address text check (length(address)<=500),
  status text not null default 'Active' check(status in ('Active','Archived')),
  notes text check (length(notes)<=4000),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(workspace_id,id)
);
create unique index crm_email on public.customers(workspace_id,lower(trim(email))) where email is not null;
create unique index crm_phone on public.customers(workspace_id,regexp_replace(phone,'[^0-9]','','g')) where phone is not null;
create unique index crm_identity on public.customers(workspace_id,lower(trim(full_name)),lower(trim(coalesce(company,'')))) where email is null and phone is null;
create index crm_customer_names on public.customers(workspace_id,status,full_name);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  name text not null check(length(trim(name)) between 1 and 120),
  email text check (length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  phone text check (length(phone)<=40 and length(regexp_replace(phone,'[^0-9]','','g')) between 5 and 20),
  company text check(length(company)<=140), source text check(length(source)<=100),
  estimated_value numeric(14,2) not null default 0 check(estimated_value between 0 and 999999999999.99),
  assigned_user uuid,
  stage text not null default 'New' check(stage in ('New','Contacted','Qualified','Won','Lost')),
  customer_id uuid,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(workspace_id,id),
  foreign key(workspace_id,assigned_user) references public.workspace_members(workspace_id,user_id) on delete set null (assigned_user),
  foreign key(workspace_id,customer_id) references public.customers(workspace_id,id),
  check(customer_id is null or stage='Won')
);
create index crm_pipeline on public.leads(workspace_id,stage,updated_at desc);
create index crm_lead_owner on public.leads(workspace_id,assigned_user);
create index crm_lead_customer on public.leads(workspace_id,customer_id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  customer_id uuid not null,
  order_number text not null default ('ORD-' || upper(left(gen_random_uuid()::text,8))) check(length(trim(order_number)) between 1 and 40),
  status text not null default 'Pending' check(status in ('Pending','Processing','Completed','Cancelled')),
  total_amount numeric(16,2) not null check(total_amount between 0 and 99999999999999.99),
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  notes text check(length(notes)<=4000),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(workspace_id,id), unique(workspace_id,order_number),
  foreign key(workspace_id,customer_id) references public.customers(workspace_id,id)
);
create index crm_order_history on public.orders(workspace_id,customer_id,created_at desc);
create index crm_order_status on public.orders(workspace_id,status,currency);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  order_id uuid not null,
  product_name text not null check(length(trim(product_name)) between 1 and 180),
  sku text not null check(length(trim(sku)) between 1 and 64),
  quantity integer not null check(quantity between 1 and 10000),
  unit_price numeric(12,2) not null check(unit_price between 0 and 999999999.99),
  subtotal numeric(16,2) generated always as (quantity * unit_price) stored,
  foreign key(workspace_id,order_id) references public.orders(workspace_id,id) on delete cascade
);
create index crm_order_lines on public.order_items(workspace_id,order_id);
create index crm_skus on public.order_items(workspace_id,sku);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  customer_id uuid, lead_id uuid,
  title text not null check(length(trim(title)) between 1 and 160),
  description text check(length(description)<=4000),
  assigned_user uuid, due_date date,
  priority text not null default 'Normal' check(priority in ('Low','Normal','High')),
  status text not null default 'Pending' check(status in ('Pending','Completed')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check(num_nonnulls(customer_id,lead_id)<=1),
  foreign key(workspace_id,customer_id) references public.customers(workspace_id,id),
  foreign key(workspace_id,lead_id) references public.leads(workspace_id,id),
  foreign key(workspace_id,assigned_user) references public.workspace_members(workspace_id,user_id) on delete set null (assigned_user)
);
create index crm_due on public.tasks(workspace_id,status,due_date);
create index crm_task_customer on public.tasks(workspace_id,customer_id);
create index crm_task_lead on public.tasks(workspace_id,lead_id);
create index crm_task_owner on public.tasks(workspace_id,assigned_user);

-- The previous membership and profile policies only expose the caller. This narrow
-- directory returns eligible IDs and display names only to current co-members.
create function public.crm_people(wid uuid) returns table(id uuid,name text)
language sql stable security definer set search_path='' as $$
  select p.id,p.full_name from public.workspace_members m join public.profiles p on p.id=m.user_id
  where m.workspace_id=wid and m.role in ('owner','admin','staff')
    and exists(select 1 from public.workspace_members me where me.workspace_id=wid and me.user_id=auth.uid())
$$;
create function public.crm_validate_assignment() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.assigned_user is not null and not exists(select 1 from public.crm_people(new.workspace_id) p where p.id=new.assigned_user)
    then raise foreign_key_violation; end if;
  return new;
end $$;
create trigger assign_lead before insert or update of assigned_user on public.leads for each row execute function public.crm_validate_assignment();
create trigger assign_task before insert or update of assigned_user on public.tasks for each row execute function public.crm_validate_assignment();

-- All CRUD runs with the calling user's permissions. No delete or workspace reassignment grants.
do $$
declare t text;
begin
  foreach t in array array['customers','leads','orders','order_items','tasks'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy crm_read on public.%I for select to authenticated using
      (workspace_id in (select m.workspace_id from public.workspace_members m where m.user_id=(select auth.uid())))',t);
    execute format('create policy crm_write on public.%I for all to authenticated using
      (workspace_id in (select m.workspace_id from public.workspace_members m where m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'',''staff'')))',t);
    if t<>'order_items' then
      execute format('create trigger crm_touch before update on public.%I for each row execute function public.one_touch()',t);
    end if;
  end loop;
end $$;
grant insert(workspace_id,full_name,email,phone,company,address,status,notes),
  update(full_name,email,phone,company,address,status,notes) on public.customers to authenticated;
grant insert(workspace_id,name,email,phone,company,source,estimated_value,assigned_user,stage),
  update(name,email,phone,company,source,estimated_value,assigned_user,stage,customer_id) on public.leads to authenticated;
grant insert(workspace_id,customer_id,total_amount,currency,notes), update(status) on public.orders to authenticated;
grant insert(workspace_id,order_id,product_name,sku,quantity,unit_price) on public.order_items to authenticated;
grant insert(workspace_id,title,description,assigned_user,customer_id,lead_id,due_date,priority,status),
  update(title,description,assigned_user,customer_id,lead_id,due_date,priority,status) on public.tasks to authenticated;

-- Reject inconsistent totals even if a caller skips the API and writes directly.
create function public.crm_check_total() returns trigger language plpgsql security invoker set search_path='' as $$
declare oid_to_check uuid; expected numeric; actual numeric; lines int;
begin
  if tg_table_name='orders' then oid_to_check:=new.id; else oid_to_check:=new.order_id; end if;
  select total_amount into expected from public.orders where id=oid_to_check and workspace_id=new.workspace_id;
  select sum(subtotal),count(*) into actual,lines from public.order_items where order_id=oid_to_check and workspace_id=new.workspace_id;
  if expected is null or lines not between 1 and 50 or actual<>expected then raise check_violation; end if;
  return null;
end $$;
create constraint trigger verify_order after insert on public.orders deferrable initially deferred for each row execute function public.crm_check_total();
create constraint trigger verify_item after insert on public.order_items deferrable initially deferred for each row execute function public.crm_check_total();

create function public.crm_snapshot(wid uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare access_role text;
begin
  select role into access_role from public.workspace_members where workspace_id=wid and user_id=auth.uid();
  if not found then raise insufficient_privilege; end if;
  return jsonb_build_object(
    'role',access_role,
    'workspaces',(select jsonb_agg(jsonb_build_object('id',w.id,'name',w.business_name) order by w.business_name)
      from public.workspaces w),
    'members',coalesce((select jsonb_agg(p order by name) from public.crm_people(wid) p),'[]'),
    'customers',coalesce((select jsonb_agg(c order by updated_at desc) from public.customers c where workspace_id=wid),'[]'),
    'leads',coalesce((select jsonb_agg(l order by updated_at desc) from public.leads l where workspace_id=wid),'[]'),
    'orders',coalesce((select jsonb_agg(to_jsonb(o)||jsonb_build_object('items',
      (select jsonb_agg(i order by i.id) from public.order_items i where i.workspace_id=wid and i.order_id=o.id))
      order by o.created_at desc) from public.orders o where o.workspace_id=wid),'[]'),
    'tasks',coalesce((select jsonb_agg(t order by updated_at desc) from public.tasks t where workspace_id=wid),'[]'));
end $$;

-- One PostgREST call = one transaction. Never accept totals or authorizations from a form.
create function public.crm_save(wid uuid, change jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare
  target uuid := (change->>'id')::uuid;
  person uuid := (change->>'assigned_user')::uuid;
  customer uuid := (change->>'customer_id')::uuid;
  mail text := nullif(lower(trim(change->>'email')),'');
  tel text := nullif(trim(change->>'phone'),'');
  company_name text := nullif(trim(change->>'company'),'');
  state text := change->>'status';
  deal public.leads%rowtype;
  amount numeric;
begin
  if not exists(select 1 from public.workspace_members where workspace_id=wid and user_id=auth.uid()
    and role in ('owner','admin','staff')) then raise insufficient_privilege; end if;
  case change->>'action'
  when 'customer' then
    if target is null then
      insert into public.customers(workspace_id,full_name,email,phone,company,address,status,notes)
      values(wid,trim(change->>'full_name'),mail,tel,company_name,change->>'address',state,change->>'notes') returning id into target;
    else
      update public.customers set full_name=trim(change->>'full_name'),email=mail,phone=tel,company=company_name,
        address=change->>'address',status=state,notes=change->>'notes' where workspace_id=wid and id=target returning id into target;
    end if;
  when 'lead' then
    if target is null then
      insert into public.leads(workspace_id,name,email,phone,company,source,estimated_value,assigned_user,stage)
      values(wid,trim(change->>'name'),mail,tel,company_name,change->>'source',(change->>'estimated_value')::numeric,person,change->>'stage') returning id into target;
    else
      update public.leads set name=trim(change->>'name'),email=mail,phone=tel,company=company_name,source=change->>'source',
        estimated_value=(change->>'estimated_value')::numeric,assigned_user=person,stage=change->>'stage'
        where workspace_id=wid and id=target returning id into target;
    end if;
  when 'stage' then
    update public.leads set stage=change->>'stage' where workspace_id=wid and id=target and customer_id is null returning id into target;
  when 'convert' then
    select * into deal from public.leads where workspace_id=wid and id=target for update;
    if not found or deal.stage<>'Qualified' or deal.customer_id is not null then raise check_violation; end if;
    insert into public.customers(workspace_id,full_name,email,phone,company)
      values(wid,deal.name,deal.email,deal.phone,deal.company) returning id into customer;
    update public.leads set customer_id=customer,stage='Won' where workspace_id=wid and id=target;
    target:=customer;
  when 'order' then
    if not exists(select 1 from public.customers where workspace_id=wid and id=customer and status='Active' for share)
      then raise foreign_key_violation; end if;
    if jsonb_typeof(change->'items') is distinct from 'array' or jsonb_array_length(change->'items') not between 1 and 50 then raise check_violation; end if;
    select sum(quantity * unit_price) into amount from jsonb_to_recordset(change->'items') i(quantity int,unit_price numeric);
    insert into public.orders(workspace_id,customer_id,total_amount,currency,notes)
      values(wid,customer,amount,change->>'currency',change->>'notes') returning id into target;
    insert into public.order_items(workspace_id,order_id,product_name,sku,quantity,unit_price)
      select wid,target,trim(product_name),upper(trim(sku)),quantity,unit_price
      from jsonb_to_recordset(change->'items') i(product_name text,sku text,quantity int,unit_price numeric);
  when 'order_status' then
    update public.orders set status=state where workspace_id=wid and id=target returning id into target;
  when 'task' then
    if target is null then
      insert into public.tasks(workspace_id,title,description,assigned_user,customer_id,lead_id,due_date,priority,status)
      values(wid,trim(change->>'title'),change->>'description',person,customer,(change->>'lead_id')::uuid,
        (change->>'due_date')::date,change->>'priority',state) returning id into target;
    else
      update public.tasks set title=trim(change->>'title'),description=change->>'description',assigned_user=person,
        customer_id=customer,lead_id=(change->>'lead_id')::uuid,due_date=(change->>'due_date')::date,
        priority=change->>'priority',status=state where workspace_id=wid and id=target returning id into target;
    end if;
  when 'task_status' then
    update public.tasks set status=state where workspace_id=wid and id=target returning id into target;
  else raise invalid_parameter_value;
  end case;
  if target is null then raise insufficient_privilege; end if;
  return target;
end $$;

revoke execute on function public.crm_people(uuid),public.crm_snapshot(uuid),public.crm_save(uuid,jsonb) from public,anon;
grant execute on function public.crm_people(uuid),public.crm_snapshot(uuid),public.crm_save(uuid,jsonb) to authenticated;
commit;
