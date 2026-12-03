-- Consolidated migration V3 (formerly V11-V15): notification inbox & support tickets, shop address, gasoline-only scope, shop working hours, and partner enrollment.

-- ==========================================================================
-- Section: V11__notification_inbox_and_support.sql
-- ==========================================================================
-- In-app delivery is persistent and independent of device push registration.
CREATE TABLE public.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  target_type TEXT NOT NULL CHECK (target_type IN ('rescue', 'support', 'announcement')),
  target_id UUID NOT NULL,
  event_key TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, event_key)
);
CREATE INDEX user_notifications_history_idx ON public.user_notifications(user_id, created_at DESC, id DESC);
CREATE INDEX user_notifications_unread_idx ON public.user_notifications(user_id) WHERE read_at IS NULL;

CREATE TABLE public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  incident_id UUID UNIQUE REFERENCES public.incident_reports(id) ON DELETE CASCADE,
  subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 5 AND 160),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 10 AND 4000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting_user', 'resolved', 'dismissed')),
  version BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX support_tickets_owner_idx ON public.support_tickets(owner_id, created_at DESC, id DESC);
CREATE INDEX support_tickets_queue_idx ON public.support_tickets(status, created_at DESC, id DESC);
CREATE TABLE public.support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  author_role TEXT NOT NULL CHECK (author_role IN ('customer', 'provider', 'admin', 'system')),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (NOT internal OR author_role = 'admin')
);
CREATE INDEX support_messages_thread_idx ON public.support_messages(ticket_id, created_at DESC, id DESC);
CREATE INDEX support_messages_rate_idx ON public.support_messages(author_id, created_at DESC);

CREATE TABLE public.announcements (
  id UUID PRIMARY KEY,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  audience TEXT NOT NULL CHECK (audience IN ('all', 'customer', 'provider', 'admin')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 5 AND 160),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 10 AND 4000),
  recipient_count INTEGER NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX announcements_history_idx ON public.announcements(created_at DESC, id DESC);

-- Existing complaints are linked once, not copied into an unrelated complaint workflow.
INSERT INTO public.support_tickets(incident_id, owner_id, subject, description, status, created_at, updated_at)
SELECT id, customer_id, 'Khiếu nại ca cứu hộ', description, status, created_at, COALESCE(resolved_at, created_at)
FROM public.incident_reports;
INSERT INTO public.support_messages(ticket_id, author_id, author_role, body, created_at)
SELECT ticket.id, incident.resolved_by, 'system', incident.resolution_note, incident.resolved_at
FROM public.support_tickets ticket JOIN public.incident_reports incident ON incident.id = ticket.incident_id
WHERE incident.resolution_note IS NOT NULL AND incident.resolved_at IS NOT NULL;

CREATE FUNCTION public.sync_incident_support_ticket()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE ticket_id UUID;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.support_tickets(incident_id, owner_id, subject, description, status)
    VALUES (NEW.id, NEW.customer_id, 'Khiếu nại ca cứu hộ', NEW.description, NEW.status)
    RETURNING id INTO ticket_id;
    INSERT INTO public.user_notifications(user_id, kind, title, body, target_type, target_id, event_key)
    SELECT id, 'support', 'Khiếu nại mới', 'Có khiếu nại cần kiểm tra và phản hồi.', 'support', ticket_id,
      'incident-new:' || NEW.id FROM public.profiles WHERE role = 'admin' AND is_active;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE public.support_tickets SET status = NEW.status, updated_at = NOW(), version = version + 1
    WHERE incident_id = NEW.id RETURNING id INTO ticket_id;
    IF ticket_id IS NOT NULL THEN
      INSERT INTO public.support_messages(ticket_id, author_id, author_role, body)
      VALUES (ticket_id, NEW.resolved_by, 'system', COALESCE(NEW.resolution_note, 'Trạng thái khiếu nại đã thay đổi.'));
      INSERT INTO public.user_notifications(user_id, kind, title, body, target_type, target_id, event_key)
      VALUES (NEW.customer_id, 'support', 'Khiếu nại đã có kết quả',
        'Mở phiếu hỗ trợ để xem phản hồi của quản trị viên.', 'support', ticket_id,
        'incident-status:' || NEW.id || ':' || NEW.status) ON CONFLICT (user_id, event_key) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER incident_support_ticket AFTER INSERT OR UPDATE OF status ON public.incident_reports
FOR EACH ROW EXECUTE FUNCTION public.sync_incident_support_ticket();
REVOKE ALL ON FUNCTION public.sync_incident_support_ticket() FROM PUBLIC, anon, authenticated, motorescue_api;

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
-- API-only tables. Actor ownership, admin role and private-note checks are server-side.
REVOKE ALL ON public.user_notifications, public.support_tickets, public.support_messages, public.announcements
FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_notifications, public.support_tickets,
public.support_messages, public.announcements TO motorescue_api;

-- ==========================================================================
-- Section: V12__shop_address.sql
-- ==========================================================================
-- Human-readable shop address is separate from the routing coordinate.
-- Existing coordinates, assignments and dispatch state are deliberately untouched.
ALTER TABLE public.rescue_teams
  ADD COLUMN base_address TEXT CHECK (base_address IS NULL OR char_length(btrim(base_address)) BETWEEN 5 AND 300);
COMMENT ON COLUMN public.rescue_teams.base_address IS
  'Operator-confirmed display address. OSRM continues using base_latitude/base_longitude; editing the text never geocodes or moves the pin automatically.';
NOTIFY pgrst, 'reload schema';

-- ==========================================================================
-- Section: V13__gasoline_rescue_scope.sql
-- ==========================================================================
-- Retire electric-motorcycle services without deleting catalog/history records.
-- Existing assigned cases remain readable and can be completed/cancelled normally.
UPDATE public.service_types SET is_active = FALSE WHERE code = 'electric_battery';
UPDATE public.team_capabilities SET is_active = FALSE WHERE service_code = 'electric_battery';

ALTER TABLE public.service_types ADD CONSTRAINT service_types_gasoline_scope
  CHECK (code <> 'electric_battery' OR NOT is_active);
ALTER TABLE public.team_capabilities ADD CONSTRAINT team_capabilities_gasoline_scope
  CHECK (service_code <> 'electric_battery' OR NOT is_active);

NOTIFY pgrst, 'reload schema';

-- ==========================================================================
-- Section: V14__shop_working_hours.sql
-- ==========================================================================
-- Shop receiving hours, in Vietnam time. Empty schedule means closed.
ALTER TABLE public.rescue_teams
  ADD COLUMN receiving_paused BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN working_hours_version BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.provider_members ADD COLUMN availability_until TIMESTAMPTZ;
ALTER TABLE public.dispatch_offers ADD COLUMN availability_started_at TIMESTAMPTZ;

CREATE TABLE public.team_working_hours (
  team_id UUID NOT NULL REFERENCES public.rescue_teams(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  opens_minute INTEGER NOT NULL CHECK (opens_minute BETWEEN 0 AND 1439),
  closes_minute INTEGER NOT NULL CHECK (closes_minute BETWEEN 1 AND 1440),
  PRIMARY KEY (team_id, day_of_week),
  CHECK (opens_minute <> closes_minute)
);
COMMENT ON TABLE public.team_working_hours IS
  'ISO weekday of shift START, Asia/Ho_Chi_Minh. End < start is overnight; 0..1440 is all day.';
ALTER TABLE public.team_working_hours ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_working_hours FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_working_hours TO motorescue_api;
-- Server-only fixture setup also works after upgrading an existing test database.
GRANT SELECT, INSERT ON public.team_working_hours TO service_role;

CREATE FUNCTION public.api_team_receiving_until(target_team UUID, at_time TIMESTAMPTZ)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH dates AS (
    SELECT (at_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE - offset_days AS shift_date
    FROM generate_series(0, 1) AS offsets(offset_days)
  ), periods AS (
    SELECT (dates.shift_date + hours.opens_minute * INTERVAL '1 minute')
             AT TIME ZONE 'Asia/Ho_Chi_Minh' AS starts_at,
           (dates.shift_date + hours.closes_minute * INTERVAL '1 minute'
             + CASE WHEN hours.closes_minute < hours.opens_minute THEN INTERVAL '1 day' ELSE INTERVAL '0 day' END)
             AT TIME ZONE 'Asia/Ho_Chi_Minh' AS ends_at
    FROM dates
    JOIN public.team_working_hours hours
      ON hours.team_id = target_team
     AND hours.day_of_week = EXTRACT(ISODOW FROM dates.shift_date)::INTEGER
    JOIN public.rescue_teams team ON team.id = hours.team_id
    WHERE NOT team.receiving_paused AND team.status = 'verified'
  )
  SELECT MAX(ends_at) FROM periods WHERE at_time >= starts_at AND at_time < ends_at;
$$;

CREATE FUNCTION public.api_provider_receiving_until(target_provider UUID, at_time TIMESTAMPTZ)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT LEAST(pm.availability_until, hours.ends_at)
  FROM public.provider_members pm
  JOIN public.profiles profile ON profile.id = pm.user_id
  CROSS JOIN LATERAL (
    SELECT public.api_team_receiving_until(pm.team_id, at_time) AS ends_at
  ) hours
  WHERE pm.user_id = target_provider AND pm.is_available AND pm.status = 'active'
    AND profile.is_active AND profile.role = 'provider'
    AND pm.availability_until > at_time AND hours.ends_at > at_time;
$$;

CREATE FUNCTION public.api_offer_is_receivable(target_offer UUID, at_time TIMESTAMPTZ)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.dispatch_offers offer
    JOIN public.provider_members pm ON pm.user_id = offer.provider_id AND pm.team_id = offer.team_id
    WHERE offer.id = target_offer AND offer.status = 'pending' AND offer.expires_at > at_time
      AND offer.availability_started_at = pm.available_since
      AND public.api_provider_receiving_until(pm.user_id, at_time) IS NOT NULL
  );
$$;

-- Only an explicit availability write can begin a new readiness session.
-- A stale TRUE left by a stopped scheduler cannot carry over into tomorrow.
CREATE FUNCTION public.bound_provider_availability()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE period_end TIMESTAMPTZ; current_time_value TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF NOT NEW.is_available THEN
    NEW.availability_until := NULL;
    NEW.available_since := NULL;
    RETURN NEW;
  END IF;
  period_end := public.api_team_receiving_until(NEW.team_id, current_time_value);
  IF period_end IS NULL THEN
    RAISE EXCEPTION 'WORKING_HOURS_CLOSED' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.availability_until := period_end;
    NEW.available_since := current_time_value;
  ELSIF NOT OLD.is_available OR OLD.availability_until IS NULL
      OR OLD.availability_until <= current_time_value OR OLD.team_id <> NEW.team_id THEN
    NEW.availability_until := period_end;
    NEW.available_since := current_time_value;
  ELSE
    NEW.availability_until := LEAST(OLD.availability_until, period_end);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER provider_availability_hours
BEFORE INSERT OR UPDATE OF is_available, team_id ON public.provider_members
FOR EACH ROW EXECUTE FUNCTION public.bound_provider_availability();

-- All callers, including database acceptance, share this session boundary.
CREATE FUNCTION public.bound_dispatch_offer_hours()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE period_end TIMESTAMPTZ;
BEGIN
  IF NEW.status = 'pending' THEN
    period_end := public.api_provider_receiving_until(NEW.provider_id, clock_timestamp());
    IF period_end IS NULL THEN
      RAISE EXCEPTION 'OFFER_OUTSIDE_WORKING_HOURS' USING ERRCODE = 'P0001';
    END IF;
    NEW.expires_at := LEAST(NEW.expires_at, period_end);
    SELECT available_since INTO NEW.availability_started_at
    FROM public.provider_members WHERE user_id = NEW.provider_id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER dispatch_offer_hours
BEFORE INSERT OR UPDATE OF status, expires_at ON public.dispatch_offers
FOR EACH ROW EXECUTE FUNCTION public.bound_dispatch_offer_hours();

-- Existing shops must configure their real hours; do not invent 24/7 availability.
-- Only pending invitations are retired; assigned/in-progress cases are untouched.
UPDATE public.provider_members SET is_available = FALSE WHERE is_available;
UPDATE public.dispatch_offers SET status = 'withdrawn', responded_at = NOW() WHERE status = 'pending';
UPDATE public.rescue_requests SET status = 'searching', routing_status = 'pending' WHERE status = 'offered';

REVOKE ALL ON FUNCTION public.api_team_receiving_until(UUID, TIMESTAMPTZ),
  public.api_provider_receiving_until(UUID, TIMESTAMPTZ),
  public.api_offer_is_receivable(UUID, TIMESTAMPTZ),
  public.bound_provider_availability(), public.bound_dispatch_offer_hours()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bound_provider_availability(), public.bound_dispatch_offer_hours()
  FROM motorescue_api;
GRANT EXECUTE ON FUNCTION public.api_team_receiving_until(UUID, TIMESTAMPTZ),
  public.api_provider_receiving_until(UUID, TIMESTAMPTZ),
  public.api_offer_is_receivable(UUID, TIMESTAMPTZ) TO motorescue_api;

-- Every accept transaction for the same rescue request must lock rows in the
-- same order. Locking each provider's offer first can deadlock when both later
-- update the shared request and all pending offers.
CREATE OR REPLACE FUNCTION public.api_accept_dispatch_offer(
  actor_id UUID,
  offer_id UUID,
  expected_request_version INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_request_id UUID;
  selected_offer public.dispatch_offers%ROWTYPE;
  selected_request public.rescue_requests%ROWTYPE;
  locked_provider UUID;
BEGIN
  -- Resolve the shared request without retaining an offer row lock. Every
  -- contender then serializes on the same request row before locking its offer.
  SELECT request_id INTO target_request_id
  FROM public.dispatch_offers
  WHERE id = offer_id AND provider_id = actor_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OFFER_NOT_AVAILABLE' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO selected_request
  FROM public.rescue_requests
  WHERE id = target_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OFFER_NOT_AVAILABLE' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO selected_offer
  FROM public.dispatch_offers
  WHERE id = offer_id AND provider_id = actor_id
  FOR UPDATE;

  IF NOT FOUND OR selected_offer.status <> 'pending' OR selected_offer.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'OFFER_NOT_AVAILABLE' USING ERRCODE = 'P0002';
  END IF;

  IF selected_request.status <> 'offered'
    OR selected_request.version <> expected_request_version THEN
    RAISE EXCEPTION 'REQUEST_ALREADY_CHANGED' USING ERRCODE = '40001';
  END IF;

  SELECT pm.user_id INTO locked_provider
  FROM public.provider_members pm
  JOIN public.profiles p ON p.id = pm.user_id
  JOIN public.rescue_teams rt ON rt.id = pm.team_id
  JOIN public.team_capabilities capability
    ON capability.team_id = pm.team_id
   AND capability.service_code = selected_request.service_code
   AND capability.is_active
  WHERE pm.user_id = actor_id
    AND pm.team_id = selected_offer.team_id
    AND p.role = 'provider'
    AND p.is_active
    AND pm.status = 'active'
    AND pm.is_available
    AND rt.status = 'verified'
  FOR UPDATE OF pm;

  IF locked_provider IS NULL THEN
    RAISE EXCEPTION 'PROVIDER_NOT_ELIGIBLE' USING ERRCODE = '42501';
  END IF;

  -- Recheck after the provider lock: the shop may have closed while we waited.
  IF NOT public.api_offer_is_receivable(offer_id, clock_timestamp()) THEN
    RAISE EXCEPTION 'OFFER_OUTSIDE_WORKING_HOURS' USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.actor_id', actor_id::TEXT, TRUE);

  UPDATE public.rescue_requests
  SET status = 'assigned',
      assigned_team_id = selected_offer.team_id,
      assigned_provider_id = selected_offer.provider_id,
      road_distance_m = selected_offer.road_distance_m,
      eta_minutes = CEIL(selected_offer.eta_seconds / 60.0)::INTEGER,
      routing_status = 'road'
  WHERE id = selected_offer.request_id;

  UPDATE public.dispatch_offers
  SET status = CASE WHEN id = selected_offer.id THEN 'accepted' ELSE 'withdrawn' END,
      responded_at = CASE WHEN id = selected_offer.id THEN NOW() ELSE responded_at END
  WHERE request_id = selected_offer.request_id AND status = 'pending';

  UPDATE public.provider_members SET is_available = FALSE WHERE user_id = actor_id;
  RETURN selected_offer.request_id;
END;
$$;

-- ==========================================================================
-- Section: V15__partner_enrollment.sql
-- ==========================================================================
-- Representative authority is separate from the global customer/provider/admin role.
CREATE TABLE public.shop_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  address TEXT NOT NULL CHECK (char_length(address) BETWEEN 5 AND 300),
  contact_phone TEXT NOT NULL CHECK (contact_phone ~ '^\+84[0-9]{9}$'),
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  service_codes TEXT[] NOT NULL CHECK (cardinality(service_codes) BETWEEN 1 AND 10),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  team_id UUID REFERENCES public.rescue_teams(id),
  review_note TEXT,
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'approved') = (team_id IS NOT NULL))
);
CREATE UNIQUE INDEX shop_applications_live_user ON public.shop_applications(applicant_id)
  WHERE status IN ('pending','approved');
CREATE TABLE public.team_representatives (
  team_id UUID PRIMARY KEY REFERENCES public.rescue_teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE public.team_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.rescue_teams(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES public.profiles(id),
  invitee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  contact_phone TEXT NOT NULL CHECK (contact_phone ~ '^\+84[0-9]{9}$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','revoked','expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '7 days',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  answered_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX team_invitations_one_pending ON public.team_invitations(team_id, invitee_id) WHERE status = 'pending';
CREATE INDEX team_invitations_inbox ON public.team_invitations(invitee_id, created_at DESC);
ALTER TABLE public.user_notifications DROP CONSTRAINT user_notifications_target_type_check;
ALTER TABLE public.user_notifications ADD CONSTRAINT user_notifications_target_type_check
  CHECK (target_type IN ('rescue','support','announcement','shop_application','team_invitation','shop'));
ALTER TABLE public.shop_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_representatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_applications, public.team_representatives, public.team_invitations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.shop_applications, public.team_representatives, public.team_invitations TO motorescue_api;

-- Accept the same exact international number with or without the stored leading +.
-- Do not search substrings or return a customer directory.
CREATE OR REPLACE FUNCTION public.api_lookup_account_by_phone(search_phone TEXT)
RETURNS TABLE(user_id UUID, display_name TEXT, role TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF search_phone IS NULL OR search_phone !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_PHONE' USING ERRCODE = '22023';
  END IF;
  IF (SELECT COUNT(*) FROM auth.users u JOIN public.profiles p ON p.id = u.id
      WHERE ltrim(u.phone, '+') = ltrim(search_phone, '+') AND p.is_active) > 1 THEN
    RAISE EXCEPTION 'ACCOUNT_PHONE_NOT_UNIQUE' USING ERRCODE = '23505';
  END IF;
  RETURN QUERY SELECT p.id, p.display_name, p.role
    FROM auth.users u JOIN public.profiles p ON p.id = u.id
    WHERE ltrim(u.phone, '+') = ltrim(search_phone, '+') AND p.is_active;
END $$;
