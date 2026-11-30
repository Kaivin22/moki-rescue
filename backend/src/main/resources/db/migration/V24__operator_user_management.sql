-- Keep case/review references when an administrator removes an app account.
ALTER TABLE public.profiles ADD COLUMN deleted_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_deleted_inactive
  CHECK (deleted_at IS NULL OR NOT is_active);

-- Email/contact details remain private; only the backend can invoke this directory.
CREATE FUNCTION public.api_operator_users(viewer_id UUID)
RETURNS TABLE(user_id UUID, display_name TEXT, email TEXT, contact_phone TEXT,
  role TEXT, locale TEXT, account_active BOOLEAN, member_status TEXT,
  team_id UUID, team_name TEXT, team_status TEXT, vehicle_label TEXT,
  created_at TIMESTAMPTZ, last_sign_in_at TIMESTAMPTZ, version TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p
      WHERE p.id = viewer_id AND p.role = 'admin' AND p.is_active) THEN
    RAISE EXCEPTION 'ADMIN_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT p.id, p.display_name, u.email::TEXT,
    COALESCE(public.account_contact_phone(p.id), pm.contact_phone_e164),
    p.role, p.locale, p.is_active,
    CASE WHEN p.role = 'customer' THEN 'active' ELSE COALESCE(pm.status, 'unassigned') END,
    pm.team_id, t.name, t.status, pm.rescue_vehicle_label,
    p.created_at, u.last_sign_in_at,
    md5(p.updated_at::TEXT || COALESCE(u.updated_at::TEXT, '') || COALESCE(pm.updated_at::TEXT, ''))
  FROM public.profiles p JOIN auth.users u ON u.id = p.id
  LEFT JOIN public.provider_members pm ON pm.user_id = p.id
  LEFT JOIN public.rescue_teams t ON t.id = pm.team_id
  WHERE p.role IN ('customer', 'provider') AND p.deleted_at IS NULL AND u.deleted_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.api_operator_users(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_operator_users(UUID) TO motorescue_api;

-- Profile field grants are column-specific; do not give the runtime Auth table access.
GRANT UPDATE (display_name, locale, deleted_at) ON public.profiles TO motorescue_api;

-- Do not let a previously issued JWT keep using the API after Auth soft deletion,
-- including the rare case where a remote Auth write succeeded but DB commit failed.
CREATE FUNCTION public.api_account_enabled(account_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id = p.id
    WHERE p.id = account_id AND p.is_active AND p.deleted_at IS NULL AND u.deleted_at IS NULL);
$$;
REVOKE ALL ON FUNCTION public.api_account_enabled(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_account_enabled(UUID) TO motorescue_api;
