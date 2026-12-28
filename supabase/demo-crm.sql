-- OPTIONAL, for a test workspace only. Replace the UUID placeholder below.
-- Run from SQL Editor after the migration. Stable IDs keep repeat runs additive.
do $$
declare
  wid uuid := 'REPLACE_WITH_WORKSPACE_UUID';
  first_names text[] := array['Mira','Elias','Nadia','Kai','Layla','Jonas','Hana','Samir','Noor','Theo','Yara','Asha','Rafi','Iris','Omar','Ada','Finn','Aria','Ezra','Lina'];
  surnames text[] := array['Hale','Bennett','Rahman','Sato','Chen','Foster','Aziz','Khan','Dale','Kaur'];
  products text[] := array['Linen binder','Oak desk tray','Graph notebook','Aluminium stand','Archive box'];
  cid uuid; oid uuid; person text; price numeric; qty int; prefix text;
begin
  if not exists(select 1 from public.workspaces where id=wid) then raise foreign_key_violation; end if;

  prefix:=wid::text||'/one-demo-v1/';
  for i in 1..20 loop
    person:=first_names[i]||' '||surnames[1+(i-1)%10];
    insert into public.customers(id,workspace_id,full_name,email,company,notes,is_demo,created_at)
      values(md5(prefix||'customer'||i)::uuid,wid,person,'demo.customer.'||i||'@example.invalid',
        first_names[i]||' '||(array['Studio','Supply','Works','Trading'])[1+i%4],'Demonstration data',true,now()-i*interval '3 days')
      on conflict(id) do nothing;
  end loop;
  for i in 1..15 loop
    person:=first_names[21-i]||' '||surnames[1+i%10];
    insert into public.leads(id,workspace_id,name,email,company,source,assigned_user,estimated_value,stage,is_demo)
      values(md5(prefix||'lead'||i)::uuid,wid,person,'demo.lead.'||i||'@example.invalid',
        surnames[1+i%10]||' Design','Demo referral',null,275+i*145,
        (array['New','Contacted','Qualified','Won','Lost'])[1+(i-1)%5],true) on conflict(id) do nothing;
    insert into public.tasks(id,workspace_id,title,customer_id,lead_id,due_date,assigned_user,priority,status,is_demo)
      values(md5(prefix||'task'||i)::uuid,wid,'Follow up with '||case when i%2=0 then person else first_names[i] end,
        case when i%2=1 then md5(prefix||'customer'||i)::uuid end,
        case when i%2=0 then md5(prefix||'lead'||i)::uuid end,current_date+i-6,null,
        (array['Low','Normal','High'])[1+i%3],case when i%4=0 then 'Completed' else 'Pending' end,true)
      on conflict(id) do nothing;
  end loop;
  for i in 1..30 loop
    cid:=md5(prefix||'customer'||(1+(i-1)%20))::uuid;
    qty:=1+i%8;
    price:=12.50+(i%5)*4;
    insert into public.orders(id,workspace_id,customer_id,order_number,status,total_amount,currency,notes,is_demo,created_at)
      values(md5(prefix||'order'||i)::uuid,wid,cid,'DEMO-'||(1000+i),
        (array['Pending','Completed','Processing','Completed','Cancelled'])[1+i%5],
        price*qty,case when i%3=0 then 'EUR' else 'USD' end,'Demonstration data',true,now()-i*interval '1 day')
      on conflict(id) do nothing returning id into oid;
    if found then
      insert into public.order_items(workspace_id,order_id,product_name,sku,quantity,unit_price)
      values(wid,oid,products[1+i%5],'DEMO-SKU-'||(1+i%5),qty,price);
    end if;
  end loop;
end $$;
