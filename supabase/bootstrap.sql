-- First create and confirm admin@users.khobap.invalid in Authentication > Users.
-- Use only the UUID of the account you personally created. Replace the placeholder below.
do $$
declare owner_id uuid := 'REPLACE_WITH_AUTH_USER_UUID';
begin
  if exists (select 1 from khobap.profiles) then raise exception 'Kho đã có tài khoản'; end if;
  if not exists (select 1 from auth.users where id=owner_id and email='admin@users.khobap.invalid' and email_confirmed_at is not null) then
    raise exception 'Kiểm tra UUID và trạng thái xác nhận của tài khoản quản trị';
  end if;
  insert into khobap.profiles(id,username,name,role) values(owner_id,'admin','Quản trị viên','admin');
end $$;
