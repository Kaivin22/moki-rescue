-- Consolidated migration V4 (formerly V16-V25): streamlined rescue flow, customer case contact, personal history, email accounts, provider departure origin, live tracking, operator user management, support contact, and function notices.

-- ==========================================================================
-- Section: V16__simplify_rescue_flow.sql
-- ==========================================================================
-- Initial estimate is attached to an assignment, not a payment or final invoice.
ALTER TABLE public.rescue_requests ADD COLUMN base_price_vnd BIGINT
  CHECK (base_price_vnd BETWEEN 0 AND 100000000);
CREATE INDEX rescue_customer_cancelled_provider_idx
  ON public.rescue_requests(customer_id, assigned_provider_id, cancelled_at DESC)
  WHERE status = 'cancelled' AND cancelled_by = customer_id;

CREATE FUNCTION public.api_customer_provider_cooldown(customer UUID, provider UUID, at_time TIMESTAMPTZ)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.rescue_requests previous
    WHERE previous.customer_id = customer AND previous.assigned_provider_id = provider
      AND previous.status = 'cancelled' AND previous.cancelled_by = customer
      AND previous.cancelled_at > at_time - INTERVAL '15 minutes');
$$;
REVOKE ALL ON FUNCTION public.api_customer_provider_cooldown(UUID, UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_customer_provider_cooldown(UUID, UUID, TIMESTAMPTZ) TO motorescue_api;

-- Revalidate at display/accept time as well as before OSRM ranking.
CREATE OR REPLACE FUNCTION public.api_offer_is_receivable(target_offer UUID, at_time TIMESTAMPTZ)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.dispatch_offers offer
    JOIN public.provider_members pm ON pm.user_id = offer.provider_id AND pm.team_id = offer.team_id
    JOIN public.rescue_requests rr ON rr.id = offer.request_id
    WHERE offer.id = target_offer AND offer.status = 'pending' AND offer.expires_at > at_time
      AND offer.availability_started_at = pm.available_since
      AND public.api_provider_receiving_until(pm.user_id, at_time) IS NOT NULL
      AND NOT public.api_customer_provider_cooldown(rr.customer_id, pm.user_id, at_time)
  );
$$;

CREATE FUNCTION public.clear_assignment_base_price() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.assigned_provider_id IS DISTINCT FROM OLD.assigned_provider_id THEN
    NEW.base_price_vnd := NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER rescue_clear_assignment_base_price BEFORE UPDATE OF assigned_provider_id
ON public.rescue_requests FOR EACH ROW EXECUTE FUNCTION public.clear_assignment_base_price();
REVOKE ALL ON FUNCTION public.clear_assignment_base_price() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_request_state_machine()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  allowed BOOLEAN := FALSE;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  allowed := CASE OLD.status
    WHEN 'searching' THEN NEW.status IN ('offered', 'no_provider', 'cancelled')
    WHEN 'offered' THEN NEW.status IN ('assigned', 'searching', 'no_provider', 'cancelled')
    WHEN 'assigned' THEN NEW.status IN ('en_route', 'searching', 'needs_dispatch', 'cancelled')
    WHEN 'en_route' THEN NEW.status IN ('awaiting_arrival_confirmation', 'searching', 'needs_dispatch', 'cancelled')
    WHEN 'awaiting_arrival_confirmation' THEN NEW.status IN ('diagnosing', 'arrived', 'en_route', 'searching', 'needs_dispatch', 'cancelled')
    WHEN 'arrived' THEN NEW.status IN ('diagnosing', 'needs_dispatch', 'cancelled')
    WHEN 'diagnosing' THEN NEW.status IN ('awaiting_quote', 'repairing', 'transporting', 'needs_dispatch', 'cancelled')
    WHEN 'awaiting_quote' THEN NEW.status IN ('repairing', 'transporting', 'diagnosing', 'quote_approved', 'needs_dispatch', 'cancelled')
    WHEN 'quote_approved' THEN NEW.status IN ('repairing', 'transporting', 'needs_dispatch', 'cancelled')
    WHEN 'repairing' THEN NEW.status IN ('awaiting_completion', 'needs_dispatch', 'cancelled')
    WHEN 'transporting' THEN NEW.status IN ('awaiting_completion', 'needs_dispatch', 'cancelled')
    WHEN 'awaiting_completion' THEN
      NEW.status = 'completed'
      OR (OLD.work_type = 'repair' AND NEW.status = 'repairing')
      OR (OLD.work_type = 'transport' AND NEW.status = 'transporting')
      OR NEW.status = 'needs_dispatch'
      OR NEW.status = 'cancelled'
    WHEN 'no_provider' THEN NEW.status IN ('searching', 'cancelled')
    WHEN 'needs_dispatch' THEN NEW.status IN ('searching', 'cancelled')
    ELSE FALSE
  END;

  IF NOT allowed THEN
    RAISE EXCEPTION 'INVALID_REQUEST_TRANSITION_%_TO_%', OLD.status, NEW.status
      USING ERRCODE = '23514';
  END IF;

  NEW.version := OLD.version + 1;
  IF NEW.status = 'offered' THEN NEW.offered_at := COALESCE(NEW.offered_at, NOW()); END IF;
  IF NEW.status = 'assigned' THEN NEW.accepted_at := COALESCE(NEW.accepted_at, NOW()); END IF;
  IF NEW.status = 'arrived' OR (OLD.status = 'awaiting_arrival_confirmation' AND NEW.status = 'diagnosing') THEN NEW.arrived_at := COALESCE(NEW.arrived_at, NOW()); END IF;
  IF NEW.status = 'completed' THEN NEW.completed_at := COALESCE(NEW.completed_at, NOW()); END IF;
  IF NEW.status = 'cancelled' THEN NEW.cancelled_at := COALESCE(NEW.cancelled_at, NOW()); END IF;
  RETURN NEW;
END;
$$;

-- ==========================================================================
-- Section: V17__streamline_case_experience.sql
-- ==========================================================================
-- Provider records arrival and completion; customer quote consent remains required.
CREATE OR REPLACE FUNCTION public.enforce_request_state_machine()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  allowed BOOLEAN := FALSE;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  allowed := CASE OLD.status
    WHEN 'searching' THEN NEW.status IN ('offered', 'no_provider', 'cancelled')
    WHEN 'offered' THEN NEW.status IN ('assigned', 'searching', 'no_provider', 'cancelled')
    WHEN 'assigned' THEN NEW.status IN ('en_route', 'searching', 'needs_dispatch', 'cancelled')
    WHEN 'en_route' THEN NEW.status IN ('diagnosing', 'awaiting_arrival_confirmation', 'searching', 'needs_dispatch', 'cancelled')
    WHEN 'awaiting_arrival_confirmation' THEN NEW.status IN ('diagnosing', 'arrived', 'en_route', 'searching', 'needs_dispatch', 'cancelled')
    WHEN 'arrived' THEN NEW.status IN ('diagnosing', 'needs_dispatch', 'cancelled')
    WHEN 'diagnosing' THEN NEW.status IN ('completed', 'en_route', 'awaiting_quote', 'repairing', 'transporting', 'needs_dispatch', 'cancelled')
    WHEN 'awaiting_quote' THEN NEW.status IN ('repairing', 'transporting', 'diagnosing', 'quote_approved', 'needs_dispatch', 'cancelled')
    WHEN 'quote_approved' THEN NEW.status IN ('repairing', 'transporting', 'needs_dispatch', 'cancelled')
    WHEN 'repairing' THEN NEW.status IN ('completed', 'awaiting_completion', 'needs_dispatch', 'cancelled')
    WHEN 'transporting' THEN NEW.status IN ('completed', 'awaiting_completion', 'needs_dispatch', 'cancelled')
    WHEN 'awaiting_completion' THEN
      NEW.status = 'completed'
      OR (OLD.work_type = 'repair' AND NEW.status = 'repairing')
      OR (OLD.work_type = 'transport' AND NEW.status = 'transporting')
      OR NEW.status = 'needs_dispatch'
      OR NEW.status = 'cancelled'
    WHEN 'no_provider' THEN NEW.status IN ('searching', 'cancelled')
    WHEN 'needs_dispatch' THEN NEW.status IN ('searching', 'cancelled')
    ELSE FALSE
  END;

  IF NOT allowed THEN
    RAISE EXCEPTION 'INVALID_REQUEST_TRANSITION_%_TO_%', OLD.status, NEW.status
      USING ERRCODE = '23514';
  END IF;

  NEW.version := OLD.version + 1;
  IF NEW.status = 'offered' THEN NEW.offered_at := COALESCE(NEW.offered_at, NOW()); END IF;
  IF NEW.status = 'assigned' THEN NEW.accepted_at := COALESCE(NEW.accepted_at, NOW()); END IF;
  IF NEW.status = 'arrived' OR (OLD.status IN ('en_route', 'awaiting_arrival_confirmation') AND NEW.status = 'diagnosing') THEN NEW.arrived_at := COALESCE(NEW.arrived_at, NOW()); END IF;
  IF NEW.status = 'completed' THEN NEW.completed_at := COALESCE(NEW.completed_at, NOW()); END IF;
  IF NEW.status = 'cancelled' THEN NEW.cancelled_at := COALESCE(NEW.cancelled_at, NOW()); END IF;
  RETURN NEW;
END;
$$;


-- Remove display-only test prefixes; preserve accounts, roles and fixture identifiers.
UPDATE public.profiles SET display_name = COALESCE(NULLIF(btrim(replace(display_name, '[TEST]', '')), ''), 'Người dùng') WHERE display_name LIKE '%[TEST]%';
UPDATE public.provider_members SET display_name=btrim(replace(display_name, '[TEST]', '')),
 rescue_vehicle_label=replace(rescue_vehicle_label, '[TEST] ', '') WHERE display_name LIKE '%[TEST]%' OR rescue_vehicle_label LIKE '%[TEST]%';
UPDATE public.rescue_teams SET name=btrim(replace(name, '[TEST]', '')), base_address=replace(base_address, '[TEST] ', '') WHERE name LIKE '%[TEST]%' OR base_address LIKE '%[TEST]%';
UPDATE auth.users SET raw_user_meta_data=jsonb_set(raw_user_meta_data, '{display_name}', to_jsonb(btrim(replace(raw_user_meta_data->>'display_name', '[TEST]', '')))) WHERE raw_user_meta_data->>'display_name' LIKE '%[TEST]%';
UPDATE public.team_verification_checks SET note=replace(note,'[TEST] ','') WHERE note LIKE '%[TEST]%';
UPDATE public.user_notifications SET title=replace(title,'[TEST] ',''), body=replace(body,'[TEST] ','')
WHERE title LIKE '%[TEST]%' OR body LIKE '%[TEST]%';

-- A support ticket linked to an incident belongs to that rescue case.
CREATE FUNCTION public.notification_rescue_id(target_kind TEXT, target UUID) RETURNS UUID
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE WHEN target_kind='rescue' THEN target WHEN target_kind='support' THEN
   (SELECT i.request_id FROM public.support_tickets t JOIN public.incident_reports i ON i.id=t.incident_id WHERE t.id=target)
 ELSE NULL END;
$$;
REVOKE ALL ON FUNCTION public.notification_rescue_id(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notification_rescue_id(TEXT, UUID) TO motorescue_api;

-- Keep the newest entry, preserving unread status if any merged entry was unread.
WITH grouped AS (
 SELECT n.id, row_number() OVER (PARTITION BY n.user_id, public.notification_rescue_id(n.target_type,n.target_id) ORDER BY n.created_at DESC,n.id DESC) AS rn,
 bool_or(n.read_at IS NULL) OVER (PARTITION BY n.user_id, public.notification_rescue_id(n.target_type,n.target_id)) AS unread
 FROM public.user_notifications n JOIN public.profiles p ON p.id=n.user_id AND p.role='admin'
 WHERE public.notification_rescue_id(n.target_type,n.target_id) IS NOT NULL
)
UPDATE public.user_notifications n SET read_at=NULL FROM grouped g WHERE n.id=g.id AND g.rn=1 AND g.unread;
WITH duplicates AS (
 SELECT n.id, row_number() OVER (PARTITION BY n.user_id, public.notification_rescue_id(n.target_type,n.target_id) ORDER BY n.created_at DESC,n.id DESC) AS rn
 FROM public.user_notifications n JOIN public.profiles p ON p.id=n.user_id AND p.role='admin'
 WHERE public.notification_rescue_id(n.target_type,n.target_id) IS NOT NULL
)
DELETE FROM public.user_notifications n USING duplicates d WHERE n.id=d.id AND d.rn>1;
UPDATE public.user_notifications n SET event_key='admin-rescue:' || public.notification_rescue_id(n.target_type,n.target_id),
 target_id=public.notification_rescue_id(n.target_type,n.target_id), target_type='rescue'
FROM public.profiles p WHERE p.id=n.user_id AND p.role='admin' AND public.notification_rescue_id(n.target_type,n.target_id) IS NOT NULL;

CREATE FUNCTION public.group_admin_rescue_notification() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rescue_id UUID;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=NEW.user_id AND role='admin') THEN RETURN NEW; END IF;
 rescue_id := public.notification_rescue_id(NEW.target_type, NEW.target_id);
 IF rescue_id IS NULL THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('admin-rescue:' || NEW.user_id || ':' || rescue_id,0));
 NEW.event_key := 'admin-rescue:' || rescue_id;
 IF EXISTS (SELECT 1 FROM public.user_notifications WHERE user_id=NEW.user_id AND event_key=NEW.event_key) THEN RETURN NULL; END IF;
 NEW.target_type := 'rescue'; NEW.target_id := rescue_id;
 NEW.title := CASE WHEN (SELECT locale FROM public.profiles WHERE id=NEW.user_id)='en' THEN 'Rescue case needs attention' ELSE 'Ca cứu hộ cần hỗ trợ' END;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.group_admin_rescue_notification() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER group_admin_rescue_notification BEFORE INSERT ON public.user_notifications
FOR EACH ROW EXECUTE FUNCTION public.group_admin_rescue_notification();

-- ==========================================================================
-- Section: V18__customer_case_contact.sql
-- ==========================================================================
-- Share a customer's login phone only with the assigned provider or an operator
-- during an active assignment. Runtime still has no general auth.users access.
CREATE FUNCTION public.api_customer_case_phone(request_id UUID, viewer_id UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN ltrim(account.phone, '+') ~ '^[1-9][0-9]{7,14}$'
              THEN '+' || ltrim(account.phone, '+') ELSE NULL END
  FROM public.rescue_requests request
  JOIN public.profiles viewer ON viewer.id = viewer_id AND viewer.is_active
  JOIN auth.users account ON account.id = request.customer_id
  WHERE request.id = request_id
    AND request.assigned_provider_id IS NOT NULL
    AND request.status IN ('assigned', 'en_route', 'awaiting_arrival_confirmation',
      'arrived', 'diagnosing', 'awaiting_quote', 'quote_approved', 'repairing',
      'transporting', 'awaiting_completion')
    AND (viewer.role = 'admin' OR
      (viewer.role = 'provider' AND viewer.id = request.assigned_provider_id));
$$;
REVOKE ALL ON FUNCTION public.api_customer_case_phone(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_customer_case_phone(UUID, UUID) TO motorescue_api;

-- ==========================================================================
-- Section: V19__personal_history_and_admin_edits.sql
-- ==========================================================================
ALTER TABLE public.user_notifications ADD COLUMN deleted_at TIMESTAMPTZ;
GRANT INSERT ON public.service_types TO motorescue_api;
CREATE INDEX user_notifications_visible_idx ON public.user_notifications(user_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;
ALTER TABLE public.announcements ADD COLUMN withdrawn_at TIMESTAMPTZ,
  ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0);

CREATE TABLE public.hidden_request_history (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  hidden_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, request_id)
);
ALTER TABLE public.hidden_request_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hidden_request_history FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.hidden_request_history TO motorescue_api;

-- ==========================================================================
-- Section: V20__email_accounts_contact_phone.sql
-- ==========================================================================
-- Contact details are supplied after email/Google sign-in. They are NOT verified
-- identities and must never grant roles, ownership, or authorize membership.
-- Keep contact data in private auth metadata, not public provider directories.
CREATE FUNCTION public.account_contact_phone(account_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN u.raw_user_meta_data->>'contact_phone' ~ '^\+84[0-9]{9,10}$'
      THEN u.raw_user_meta_data->>'contact_phone'
    WHEN ltrim(u.phone, '+') ~ '^84[0-9]{9,10}$' THEN '+' || ltrim(u.phone, '+')
    ELSE NULL END
  FROM auth.users u WHERE u.id = account_id;
$$;
REVOKE ALL ON FUNCTION public.account_contact_phone(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.api_customer_case_phone(request_id UUID, viewer_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.account_contact_phone(request.customer_id)
  FROM public.rescue_requests request
  JOIN public.profiles viewer ON viewer.id = viewer_id AND viewer.is_active
  WHERE request.id = request_id AND request.assigned_provider_id IS NOT NULL
    AND request.status IN ('assigned', 'en_route', 'awaiting_arrival_confirmation',
      'arrived', 'diagnosing', 'awaiting_quote', 'quote_approved', 'repairing',
      'transporting', 'awaiting_completion')
    AND (viewer.role = 'admin' OR (viewer.role = 'provider' AND viewer.id = request.assigned_provider_id));
$$;

CREATE OR REPLACE FUNCTION public.api_lookup_account_by_phone(search_phone TEXT)
RETURNS TABLE(user_id UUID, display_name TEXT, role TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF search_phone IS NULL OR search_phone !~ '^\+84[0-9]{9,10}$' THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_PHONE' USING ERRCODE = '22023';
  END IF;
  IF (SELECT COUNT(*) FROM public.profiles p WHERE p.is_active
      AND public.account_contact_phone(p.id) = search_phone) > 1 THEN
    RAISE EXCEPTION 'ACCOUNT_PHONE_NOT_UNIQUE' USING ERRCODE = '23505';
  END IF;
  RETURN QUERY SELECT p.id, p.display_name, p.role FROM public.profiles p
    WHERE p.is_active AND public.account_contact_phone(p.id) = search_phone;
END $$;

CREATE FUNCTION public.require_customer_contact_phone()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.account_contact_phone(NEW.customer_id) IS NULL THEN
    RAISE EXCEPTION 'CUSTOMER_CONTACT_PHONE_REQUIRED' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.require_customer_contact_phone() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER rescue_require_customer_contact BEFORE INSERT ON public.rescue_requests
FOR EACH ROW EXECUTE FUNCTION public.require_customer_contact_phone();

-- ==========================================================================
-- Section: V21__provider_departure_origin.sql
-- ==========================================================================
-- Only an explicit GPS selection has an expiry. Legacy coordinates without one
-- do not opt a shop-based provider into location sharing.
ALTER TABLE public.provider_members ADD COLUMN departure_expires_at TIMESTAMPTZ;
ALTER TABLE public.dispatch_offers
  ADD COLUMN origin_latitude DOUBLE PRECISION CHECK (origin_latitude BETWEEN -90 AND 90),
  ADD COLUMN origin_longitude DOUBLE PRECISION CHECK (origin_longitude BETWEEN -180 AND 180),
  ADD COLUMN origin_accuracy_m DOUBLE PRECISION CHECK (origin_accuracy_m BETWEEN 0 AND 1000),
  ADD CHECK ((origin_latitude IS NULL) = (origin_longitude IS NULL));

CREATE OR REPLACE FUNCTION public.api_provider_receiving_until(target_provider UUID, at_time TIMESTAMPTZ)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT LEAST(pm.availability_until, hours.ends_at, pm.departure_expires_at)
  FROM public.provider_members pm
  JOIN public.profiles profile ON profile.id = pm.user_id
  CROSS JOIN LATERAL (SELECT public.api_team_receiving_until(pm.team_id, at_time) AS ends_at) hours
  WHERE pm.user_id = target_provider AND pm.is_available AND pm.status = 'active'
    AND profile.is_active AND profile.role = 'provider'
    AND pm.availability_until > at_time AND hours.ends_at > at_time
    AND (pm.departure_expires_at IS NULL OR (pm.departure_expires_at > at_time
      AND public.api_is_in_service_area(pm.last_latitude, pm.last_longitude)));
$$;

CREATE FUNCTION public.clear_readiness_gps() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.departure_expires_at IS NOT NULL AND (NOT NEW.is_available OR NEW.team_id <> OLD.team_id) THEN
    NEW.last_latitude := NULL;
    NEW.last_longitude := NULL;
    NEW.location_accuracy_m := NULL;
    NEW.last_location := NULL;
    NEW.location_updated_at := NULL;
    IF NEW.team_id <> OLD.team_id OR OLD.departure_expires_at > statement_timestamp() THEN
      NEW.departure_expires_at := NULL;
      NEW.is_available := FALSE;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clear_readiness_gps BEFORE UPDATE OF is_available, team_id ON public.provider_members
  FOR EACH ROW EXECUTE FUNCTION public.clear_readiness_gps();

-- Acceptance changes the request before marking the invitation accepted.
-- Pre-upgrade offers and direct (non-offer) assignments use the registered shop.
CREATE OR REPLACE FUNCTION public.capture_assignment_position()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.assigned_provider_id IS NULL OR NEW.status IN ('completed', 'cancelled', 'needs_dispatch') THEN
    NEW.assigned_provider_latitude := NULL;
    NEW.assigned_provider_longitude := NULL;
    NEW.assigned_provider_accuracy_m := NULL;
    NEW.assigned_provider_position_at := NULL;
  ELSIF TG_OP = 'INSERT' OR NEW.assigned_provider_id IS DISTINCT FROM OLD.assigned_provider_id THEN
    SELECT COALESCE(offer.origin_latitude, team.base_latitude), COALESCE(offer.origin_longitude, team.base_longitude),
           offer.origin_accuracy_m, COALESCE(offer.offered_at, statement_timestamp())
    INTO NEW.assigned_provider_latitude, NEW.assigned_provider_longitude,
         NEW.assigned_provider_accuracy_m, NEW.assigned_provider_position_at
    FROM public.rescue_teams team LEFT JOIN public.dispatch_offers offer
      ON offer.team_id = team.id AND offer.request_id = NEW.id AND offer.provider_id = NEW.assigned_provider_id
      AND offer.status = 'pending'
    WHERE team.id = NEW.assigned_team_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.clear_resolved_offer_origin() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.origin_latitude := NULL;
  NEW.origin_longitude := NULL;
  NEW.origin_accuracy_m := NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clear_resolved_offer_origin BEFORE UPDATE OF status ON public.dispatch_offers
  FOR EACH ROW WHEN (NEW.status <> 'pending') EXECUTE FUNCTION public.clear_resolved_offer_origin();
REVOKE ALL ON FUNCTION public.clear_readiness_gps(), public.clear_resolved_offer_origin()
  FROM PUBLIC, anon, authenticated, motorescue_api;

-- ==========================================================================
-- Section: V22__live_provider_tracking.sql
-- ==========================================================================
-- One current point per case; road origins and dispatch ranking stay independent.
CREATE TABLE public.provider_live_locations (
  request_id UUID PRIMARY KEY REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.provider_members(user_id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m DOUBLE PRECISION NOT NULL CHECK (accuracy_m BETWEEN 0 AND 150),
  recorded_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE public.provider_live_locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.provider_live_locations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_live_locations TO motorescue_api;

CREATE FUNCTION public.clear_provider_live_location()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status <> 'en_route'
     OR OLD.status IS DISTINCT FROM NEW.status
     OR OLD.assigned_provider_id IS DISTINCT FROM NEW.assigned_provider_id THEN
    DELETE FROM public.provider_live_locations WHERE request_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_provider_live_location() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER rescue_clear_live_location
AFTER UPDATE OF status, assigned_provider_id ON public.rescue_requests
FOR EACH ROW EXECUTE FUNCTION public.clear_provider_live_location();

-- ==========================================================================
-- Section: V23__operator_provider_contacts.sql
-- ==========================================================================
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

-- ==========================================================================
-- Section: V24__operator_user_management.sql
-- ==========================================================================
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

-- ==========================================================================
-- Section: V25__operator_contact_and_function_notices.sql
-- ==========================================================================
-- A public support contact is explicitly published by an administrator.
CREATE TABLE public.support_contact_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  phone TEXT CHECK (phone IS NULL OR phone ~ '^\+84[0-9]{9,10}$'),
  hours TEXT NOT NULL DEFAULT '' CHECK (length(hours) <= 120),
  version INTEGER NOT NULL DEFAULT 0,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.support_contact_settings(singleton) VALUES (TRUE);
ALTER TABLE public.support_contact_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_contact_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.support_contact_settings TO motorescue_api;

-- Visiting a function acknowledges its badge without suppressing important inbox dialogs.
CREATE TABLE public.notification_section_reads (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('accounts','applications','teams','support','incidents',
    'reviews','quality','dispatch','attention','announcements','cases','shop','inbox')),
  seen_through TIMESTAMPTZ NOT NULL,
  PRIMARY KEY(user_id, section)
);
ALTER TABLE public.notification_section_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_section_reads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.notification_section_reads TO motorescue_api;

ALTER TABLE public.user_notifications ADD COLUMN attention_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
UPDATE public.user_notifications SET attention_at = created_at;
CREATE FUNCTION public.notification_attention_time() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (NEW.title,NEW.body) IS DISTINCT FROM (OLD.title,OLD.body)
     OR (OLD.read_at IS NOT NULL AND NEW.read_at IS NULL) THEN
    NEW.attention_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notification_attention_time() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notification_attention_time BEFORE UPDATE ON public.user_notifications
FOR EACH ROW EXECUTE FUNCTION public.notification_attention_time();

CREATE OR REPLACE FUNCTION public.api_operator_users(viewer_id UUID)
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
    CASE WHEN p.role IN ('customer','admin') THEN 'active' ELSE COALESCE(pm.status, 'unassigned') END,
    pm.team_id, t.name, t.status, pm.rescue_vehicle_label,
    p.created_at, u.last_sign_in_at,
    md5(p.updated_at::TEXT || COALESCE(u.updated_at::TEXT, '') || COALESCE(pm.updated_at::TEXT, ''))
  FROM public.profiles p JOIN auth.users u ON u.id = p.id
  LEFT JOIN public.provider_members pm ON pm.user_id = p.id
  LEFT JOIN public.rescue_teams t ON t.id = pm.team_id
  WHERE p.role IN ('customer','provider','admin') AND p.deleted_at IS NULL AND u.deleted_at IS NULL;
END $$;
