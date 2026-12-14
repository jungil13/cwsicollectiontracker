-- CWSI Collection & Cash Accountability Tracker
-- Migration 004: Role Grants, Auto-Profile Trigger & Backfill, and Settings Policies

-- 1. Grant schema, table, and function permissions to authenticated users
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- Ensure future tables/functions also grant to authenticated
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated;

-- 2. Ensure system_settings has row id=1 and complete RLS policies
INSERT INTO public.system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Authorized update system_settings" ON public.system_settings;
CREATE POLICY "Authorized update system_settings" ON public.system_settings
  FOR UPDATE
  USING (public.is_authorized_user())
  WITH CHECK (public.is_authorized_user());

CREATE POLICY "Authorized insert system_settings" ON public.system_settings
  FOR INSERT
  WITH CHECK (public.is_authorized_user());

-- 3. Auto-create profile when a user is created in Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, is_active)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'cashier'), '@', 1)),
    'cashier',
    true
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- 4. Backfill profiles for any existing auth.users who do not have a profile row yet
INSERT INTO public.profiles (id, email, full_name, role, is_active)
SELECT
  u.id,
  COALESCE(u.email, ''),
  COALESCE(u.raw_user_meta_data->>'full_name', split_part(COALESCE(u.email, 'cashier'), '@', 1)),
  'cashier',
  true
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL;
