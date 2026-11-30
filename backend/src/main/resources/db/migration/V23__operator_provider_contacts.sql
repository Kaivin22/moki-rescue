-- Admin-only contact directory. Mobile database roles cannot read Auth contacts.
CREATE FUNCTION public.api_operator_provider_contacts(target_team UUID, viewer_id UUID)
RETURNS TABLE(user_id UUID, contact_phone TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p
                 WHERE p.id = viewer_id AND p.role = 'admin' AND p.is_active) THEN
    RAISE EXCEPTION 'ADMIN_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT pm.user_id, COALESCE(public.account_contact_phone(pm.user_id), pm.contact_phone_e164)
    FROM public.provider_members pm WHERE pm.team_id = target_team;
END;
$$;
REVOKE ALL ON FUNCTION public.api_operator_provider_contacts(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_operator_provider_contacts(UUID, UUID) TO motorescue_api;
