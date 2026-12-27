begin;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 100),
  avatar_url text check (avatar_url ~ '^https://' and length(avatar_url) <= 2048),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (length(trim(business_name)) between 1 and 140),
  owner_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workspaces_owner on public.workspaces(owner_id);
create table public.workspace_members (
  workspace_id uuid references public.workspaces on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  role text not null check (role in ('owner','admin','staff','viewer')),
  primary key (workspace_id,user_id)
);
create index membership_user on public.workspace_members(user_id,workspace_id);
create unique index single_owner on public.workspace_members(workspace_id) where role='owner';
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  workspace_id uuid not null references public.workspaces on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index chats_recent on public.conversations(user_id,workspace_id,updated_at desc);
create index chats_workspace on public.conversations(workspace_id);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations on delete cascade,
  turn_id uuid not null,
  role text not null check (role in ('user','assistant')),
  content text not null,
  model text check (length(model) between 1 and 100),
  status text not null check (status in ('complete','generating','failed','interrupted','preview')),
  generation_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now(),
  unique(conversation_id,turn_id,role),
  check (role <> 'user' or (id=turn_id and status='complete' and model is null and length(content)<=6000)),
  check (length(content)<=12000 and (length(trim(content))>0 or status in ('generating','failed','interrupted')))
);
create index messages_order on public.messages(conversation_id,created_at,id);

create function public.one_touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=clock_timestamp(); return new; end $$;
create trigger touch_profile before update on public.profiles for each row execute function public.one_touch();
create trigger touch_workspace before update on public.workspaces for each row execute function public.one_touch();
create trigger touch_conversation before update on public.conversations for each row execute function public.one_touch();
create trigger touch_message before update on public.messages for each row execute function public.one_touch();

-- Only the Auth trigger gets elevated privileges. Never accept a membership or role from metadata.
create function public.one_provision() returns trigger language plpgsql security definer set search_path='' as $$
declare wid uuid; label text;
begin
  label := left(coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''), nullif(split_part(new.email,'@',1),''),'Member'),100);
  insert into public.profiles(id,full_name) values (new.id,label);
  insert into public.workspaces(owner_id,business_name) values(new.id,label || ' Workspace') returning id into wid;
  insert into public.workspace_members values(wid,new.id,'owner');
  return new;
end $$;
revoke all on function public.one_provision() from public, anon, authenticated;
create trigger one_user_created after insert on auth.users for each row execute function public.one_provision();

-- Cover accounts registered before this migration.
insert into public.profiles(id,full_name)
select id,left(coalesce(nullif(trim(raw_user_meta_data->>'full_name'),''),nullif(split_part(email,'@',1),''),'Member'),100) from auth.users;
insert into public.workspaces(owner_id,business_name) select id,full_name || ' Workspace' from public.profiles;
insert into public.workspace_members select id,owner_id,'owner' from public.workspaces;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
revoke all on public.profiles,public.workspaces,public.workspace_members,public.conversations,public.messages from public,anon,authenticated;
grant select on public.profiles,public.workspaces,public.workspace_members,public.conversations,public.messages to authenticated;
grant insert,delete,update(title,updated_at) on public.conversations to authenticated;
grant insert,update(content,status,model,generation_id) on public.messages to authenticated;

create policy own_profile on public.profiles for select to authenticated using (id=(select auth.uid()));
create policy own_membership on public.workspace_members for select to authenticated using (user_id=(select auth.uid()));
create policy member_workspace on public.workspaces for select to authenticated using (
  exists(select 1 from public.workspace_members w where w.workspace_id=workspaces.id and w.user_id=(select auth.uid()))
);
create policy private_chat on public.conversations for all to authenticated using (
  user_id=(select auth.uid()) and exists(select 1 from public.workspace_members w
    where w.workspace_id=conversations.workspace_id and w.user_id=(select auth.uid()))
);
create policy private_messages on public.messages for all to authenticated using (
  exists(select 1 from public.conversations c where c.id=messages.conversation_id and c.user_id=(select auth.uid()))
);

-- All RPCs below are security invoker. RLS applies even when called directly via PostgREST.
create function public.one_home() returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('name',p.full_name,'workspaceId',w.id,'business',w.business_name,'role',m.role,
    'chats',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,
      'updatedAt',extract(epoch from c.updated_at)*1000,
      'messages',coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.id,'role',a.role,'text',a.content,'model',a.model,'status',a.status,
        'preview',a.status='preview','incomplete',a.status in ('failed','interrupted','generating'),
        'createdAt',extract(epoch from a.created_at)*1000) order by a.created_at,a.role desc,a.id)
        from public.messages a where a.conversation_id=c.id),'[]'::jsonb))
      order by c.updated_at desc) from public.conversations c where c.workspace_id=w.id),'[]'::jsonb))
  from public.profiles p join public.workspace_members m on m.user_id=p.id
    join public.workspaces w on w.id=m.workspace_id
  where p.id=auth.uid() order by (w.owner_id=p.id) desc,w.created_at,w.id limit 1
$$;

create function public.one_begin(wid uuid, cid uuid, tid uuid, question text, attempt uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare last_turn uuid; prior text;
begin
  if not exists(select 1 from public.workspace_members where workspace_id=wid and user_id=auth.uid())
    then raise insufficient_privilege; end if;
  insert into public.conversations(id,user_id,workspace_id,title)
    values(cid,auth.uid(),wid,left(question,48)) on conflict(id) do nothing;
  perform 1 from public.conversations where id=cid and workspace_id=wid and user_id=auth.uid() for update;
  if not found then raise insufficient_privilege; end if;
  if exists(select 1 from public.messages where conversation_id=cid and status='generating' and updated_at>now()-interval '90 seconds')
    then raise exception 'busy' using errcode='55P03'; end if;
  update public.messages set status='interrupted' where conversation_id=cid and status='generating';
  select turn_id into last_turn from public.messages where conversation_id=cid and role='user' order by created_at desc,id desc limit 1;
  select content into prior from public.messages where conversation_id=cid and turn_id=tid and role='user';
  if found then
    if prior<>question or last_turn<>tid then raise insufficient_privilege; end if;
  else
    insert into public.messages(id,conversation_id,turn_id,role,content,status)
      values(tid,cid,tid,'user',question,'complete');
  end if;
  insert into public.messages(conversation_id,turn_id,role,content,status,generation_id)
    values(cid,tid,'assistant','','generating',attempt)
    on conflict(conversation_id,turn_id,role) do update set status='generating',generation_id=attempt,content='',model=null;
  update public.conversations set updated_at=now() where id=cid;
  return (select jsonb_agg(jsonb_build_object('role',r.role,'content',r.content) order by r.created_at,r.role desc)
    from (select * from public.messages where conversation_id=cid and status='complete'
      order by created_at desc,role limit 20) r);
end $$;

create function public.one_finish(cid uuid, attempt uuid, answer text, used_model text, outcome text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if outcome not in ('complete','interrupted','failed') then raise invalid_parameter_value; end if;
  update public.messages set content=answer,model=used_model,status=outcome
    where conversation_id=cid and generation_id=attempt and role='assistant' and status='generating';
  if not found then return false; end if;
  update public.conversations set updated_at=now() where id=cid;
  return true;
end $$;

create function public.one_manage(cid uuid, new_title text) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
  if new_title is null then delete from public.conversations where id=cid;
  else update public.conversations set title=trim(new_title) where id=cid; end if;
  return found;
end $$;

create function public.one_import(wid uuid, chat jsonb) returns boolean
language plpgsql security invoker set search_path='' as $$
declare cid uuid := (chat->>'id')::uuid; item jsonb; tid uuid;
begin
  insert into public.conversations(id,user_id,workspace_id,title,updated_at)
    values(cid,auth.uid(),wid,chat->>'title',to_timestamp((chat->>'updatedAt')::double precision/1000))
    on conflict(id) do nothing;
  if not found then return false; end if;
  for item in select * from jsonb_array_elements(chat->'messages') loop
    if item->>'role'='user' then tid:=(item->>'id')::uuid; end if;
    insert into public.messages(id,conversation_id,turn_id,role,content,status,created_at)
      values((item->>'id')::uuid,cid,tid,item->>'role',item->>'text',
        case when item->>'preview'='true' then 'preview' when item->>'incomplete'='true' then 'interrupted' else 'complete' end,
        to_timestamp((item->>'createdAt')::double precision/1000));
  end loop;
  return true;
end $$;
revoke execute on function public.one_home(),public.one_begin(uuid,uuid,uuid,text,uuid),public.one_finish(uuid,uuid,text,text,text),public.one_manage(uuid,text),public.one_import(uuid,jsonb) from public,anon;
grant execute on function public.one_home(),public.one_begin(uuid,uuid,uuid,text,uuid),public.one_finish(uuid,uuid,text,text,text),public.one_manage(uuid,text),public.one_import(uuid,jsonb) to authenticated;
commit;
