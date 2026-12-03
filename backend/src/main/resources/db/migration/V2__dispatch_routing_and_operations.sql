-- Consolidated migration V2 (formerly V2-V10): offer acceptance locking, dispatch recovery, push outbox, admin role merge, fair dispatch, route snapshots, Da Nang coverage, and shop-based dispatch.

-- ==========================================================================
-- Section: V2__prevent_offer_accept_deadlock.sql
-- ==========================================================================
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

  IF NOT FOUND OR selected_offer.status <> 'pending' OR selected_offer.expires_at <= NOW() THEN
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
-- Section: V3__durable_dispatch_recovery.sql
-- ==========================================================================
-- The request and its recovery job commit together, including retry/reassignment.
CREATE TABLE public.dispatch_recovery_jobs (
  request_id UUID PRIMARY KEY REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '30 seconds',
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_id UUID,
  last_error_type VARCHAR(100)
);
CREATE INDEX dispatch_recovery_due_idx ON public.dispatch_recovery_jobs(available_at);
ALTER TABLE public.dispatch_recovery_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dispatch_recovery_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dispatch_recovery_jobs TO motorescue_api;

CREATE FUNCTION public.sync_dispatch_recovery_job()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'searching' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status THEN
      INSERT INTO public.dispatch_recovery_jobs(request_id) VALUES (NEW.id)
      ON CONFLICT (request_id) DO UPDATE
      SET available_at = NOW() + INTERVAL '30 seconds', attempts = 0, lease_id = NULL,
          last_error_type = NULL;
    END IF;
  ELSE
    DELETE FROM public.dispatch_recovery_jobs WHERE request_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_dispatch_recovery_job() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER rescue_requests_dispatch_recovery
AFTER INSERT OR UPDATE OF status ON public.rescue_requests
FOR EACH ROW EXECUTE FUNCTION public.sync_dispatch_recovery_job();

-- Recover requests stranded before this migration was deployed as well.
INSERT INTO public.dispatch_recovery_jobs(request_id)
SELECT id FROM public.rescue_requests WHERE status = 'searching';

-- ==========================================================================
-- Section: V4__durable_push_outbox.sql
-- ==========================================================================
CREATE TABLE public.push_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL REFERENCES public.push_devices(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  request_version INTEGER NOT NULL,
  kind VARCHAR(40) NOT NULL,
  detail VARCHAR(100) NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'sent', 'failed', 'expired')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '15 minutes',
  lease_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(device_id, request_id, request_version, kind, detail)
);
CREATE INDEX push_outbox_due_idx ON public.push_outbox(available_at) WHERE state = 'pending';
CREATE INDEX push_outbox_retention_idx ON public.push_outbox(created_at);
ALTER TABLE public.push_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_outbox FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_outbox TO motorescue_api;
COMMENT ON TABLE public.push_outbox IS
  'Durable per-installation notification metadata only; never store tokens, coordinates or free-text notes here.';

-- ==========================================================================
-- Section: V5__merge_dispatcher_into_admin.sql
-- ==========================================================================
-- Hệ thống tự động điều phối ca; quản trị viên vận hành xử lý các trường hợp ngoại lệ.
-- Chuyển tài khoản điều phối viên cũ sang admin trước khi thu hẹp miền giá trị vai trò.
UPDATE public.profiles
SET role = 'admin', updated_at = NOW()
WHERE role = 'dispatcher';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('customer', 'provider', 'admin'));

CREATE OR REPLACE FUNCTION public.is_dispatch_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(public.current_profile_role() = 'admin', FALSE)
$$;

COMMENT ON FUNCTION public.is_dispatch_staff() IS
  'Tên hàm được giữ để tương thích lược đồ; chỉ vai trò admin được xem là nhân sự vận hành.';

-- ==========================================================================
-- Section: V6__index_provider_service_experience.sql
-- ==========================================================================
-- Matching counts completed requests for the same provider and service type.
-- Keep that lookup bounded as request history grows.
CREATE INDEX rescue_requests_provider_service_completed_idx
  ON public.rescue_requests(assigned_provider_id, service_code)
  WHERE status = 'completed' AND assigned_provider_id IS NOT NULL;

-- ==========================================================================
-- Section: V7__configurable_fair_dispatch.sql
-- ==========================================================================
-- Dispatch policy belongs to each service type so experiments can change
-- priorities without changing the matching flow or rebuilding the backend.
ALTER TABLE public.service_types
  ADD COLUMN matching_eta_window_seconds INTEGER NOT NULL DEFAULT 300
    CHECK (matching_eta_window_seconds BETWEEN 60 AND 3600),
  ADD COLUMN matching_eta_weight NUMERIC(6,5) NOT NULL DEFAULT 0.55
    CHECK (matching_eta_weight BETWEEN 0 AND 1),
  ADD COLUMN matching_experience_weight NUMERIC(6,5) NOT NULL DEFAULT 0.15
    CHECK (matching_experience_weight BETWEEN 0 AND 1),
  ADD COLUMN matching_waiting_weight NUMERIC(6,5) NOT NULL DEFAULT 0.15
    CHECK (matching_waiting_weight BETWEEN 0 AND 1),
  ADD COLUMN matching_recent_cases_weight NUMERIC(6,5) NOT NULL DEFAULT 0.15
    CHECK (matching_recent_cases_weight BETWEEN 0 AND 1),
  ADD COLUMN matching_experience_reference_cases INTEGER NOT NULL DEFAULT 50
    CHECK (matching_experience_reference_cases BETWEEN 1 AND 10000),
  ADD COLUMN matching_waiting_reference_seconds INTEGER NOT NULL DEFAULT 7200
    CHECK (matching_waiting_reference_seconds BETWEEN 60 AND 604800),
  ADD COLUMN matching_recent_window_days INTEGER NOT NULL DEFAULT 7
    CHECK (matching_recent_window_days BETWEEN 1 AND 90),
  ADD COLUMN matching_recent_reference_cases INTEGER NOT NULL DEFAULT 10
    CHECK (matching_recent_reference_cases BETWEEN 1 AND 1000),
  ADD COLUMN matching_starvation_skip_threshold INTEGER NOT NULL DEFAULT 3
    CHECK (matching_starvation_skip_threshold BETWEEN 1 AND 100),
  ADD COLUMN matching_offer_ttl_seconds INTEGER NOT NULL DEFAULT 45
    CHECK (matching_offer_ttl_seconds BETWEEN 20 AND 180),
  ADD CONSTRAINT service_types_matching_weight_check CHECK (
    matching_eta_weight + matching_experience_weight
      + matching_waiting_weight + matching_recent_cases_weight > 0
  );

-- Waiting starts when a provider becomes available, not when their account was created.
ALTER TABLE public.provider_members
  ADD COLUMN available_since TIMESTAMPTZ;

UPDATE public.provider_members
SET available_since = COALESCE(location_updated_at, updated_at, created_at)
WHERE is_available;

-- Starvation state is service-specific. A provider offered one service does not
-- lose their opportunity history for a different capability.
CREATE TABLE public.provider_dispatch_stats (
  provider_id UUID NOT NULL REFERENCES public.provider_members(user_id) ON DELETE CASCADE,
  service_code TEXT NOT NULL REFERENCES public.service_types(code) ON DELETE CASCADE,
  consecutive_skips INTEGER NOT NULL DEFAULT 0
    CHECK (consecutive_skips BETWEEN 0 AND 1000000),
  last_offered_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider_id, service_code)
);

CREATE INDEX provider_dispatch_stats_service_skips_idx
  ON public.provider_dispatch_stats(service_code, consecutive_skips DESC);
CREATE INDEX dispatch_offers_provider_accepted_recent_idx
  ON public.dispatch_offers(provider_id, responded_at DESC)
  WHERE status = 'accepted';

ALTER TABLE public.provider_dispatch_stats ENABLE ROW LEVEL SECURITY;
CREATE POLICY provider_dispatch_stats_no_client_access ON public.provider_dispatch_stats
  FOR ALL TO anon, authenticated USING (FALSE) WITH CHECK (FALSE);

REVOKE ALL ON public.provider_dispatch_stats FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_dispatch_stats TO motorescue_api;

-- ==========================================================================
-- Section: V8__assignment_route_snapshot.sql
-- ==========================================================================
-- A fixed position for the reference route, independent of later provider GPS.
ALTER TABLE public.rescue_requests
  ADD COLUMN assigned_provider_latitude DOUBLE PRECISION CHECK (assigned_provider_latitude BETWEEN -90 AND 90),
  ADD COLUMN assigned_provider_longitude DOUBLE PRECISION CHECK (assigned_provider_longitude BETWEEN -180 AND 180),
  ADD COLUMN assigned_provider_accuracy_m DOUBLE PRECISION CHECK (assigned_provider_accuracy_m >= 0),
  ADD COLUMN assigned_provider_position_at TIMESTAMPTZ;

CREATE FUNCTION public.capture_assignment_position()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.assigned_provider_id IS NULL OR NEW.status IN ('completed', 'cancelled', 'needs_dispatch') THEN
    NEW.assigned_provider_latitude := NULL;
    NEW.assigned_provider_longitude := NULL;
    NEW.assigned_provider_accuracy_m := NULL;
    NEW.assigned_provider_position_at := NULL;
  ELSIF TG_OP = 'INSERT' OR NEW.assigned_provider_id IS DISTINCT FROM OLD.assigned_provider_id THEN
    SELECT pm.last_latitude, pm.last_longitude, pm.location_accuracy_m, pm.location_updated_at
    INTO NEW.assigned_provider_latitude, NEW.assigned_provider_longitude,
         NEW.assigned_provider_accuracy_m, NEW.assigned_provider_position_at
    FROM public.provider_members pm WHERE pm.user_id = NEW.assigned_provider_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.capture_assignment_position() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER rescue_requests_assignment_position
  BEFORE INSERT OR UPDATE OF assigned_provider_id, status ON public.rescue_requests
  FOR EACH ROW EXECUTE FUNCTION public.capture_assignment_position();

-- Existing cases stay without a snapshot: current GPS cannot be labelled as
-- historical assignment GPS. Availability GPS and status polling are unchanged.
-- Block GPS broadcast/read for older app versions as well as the new UI.
CREATE OR REPLACE FUNCTION public.can_access_realtime_topic(topic_name TEXT, wants_write BOOLEAN)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT FALSE;
$$;

UPDATE public.case_attention_flags
SET status = 'resolved', resolved_at = NOW(),
    resolution_note = 'Live GPS tracking retired; navigation handled by external map app.'
WHERE code = 'provider_gps_stale' AND status = 'open';

-- ==========================================================================
-- Section: V9__align_demo_service_coverage.sql
-- ==========================================================================
-- Routing dataset: routing/data/wsl-demo-20260909/map.osm (Overpass bbox).
-- This is a demo operating limit, NOT the administrative boundary of Da Nang.
-- Being inside this envelope does not guarantee a routable road segment.
UPDATE public.service_zones
SET boundary = extensions.ST_MakeEnvelope(108.05, 15.95, 108.34, 16.18, 4326)::extensions.geography
WHERE name = 'Da Nang launch zone';

-- Central policy shared by request creation, availability, matching and acceptance.
-- Geometry covers includes the border without geography's great-circle edge bulge.
CREATE OR REPLACE FUNCTION public.api_is_in_service_area(latitude DOUBLE PRECISION, longitude DOUBLE PRECISION)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE(
    latitude BETWEEN 15.95 AND 16.18 AND longitude BETWEEN 108.05 AND 108.34
    AND EXISTS (
      SELECT 1 FROM public.service_zones zone
      WHERE zone.is_active AND extensions.ST_Covers(
        zone.boundary::extensions.geometry,
        extensions.ST_SetSRID(extensions.ST_MakePoint(longitude, latitude), 4326)
      )
    ), FALSE);
$$;
REVOKE ALL ON FUNCTION public.api_is_in_service_area(DOUBLE PRECISION, DOUBLE PRECISION)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_is_in_service_area(DOUBLE PRECISION, DOUBLE PRECISION)
  TO motorescue_api;

-- Offers created before a GPS/coverage change cannot bypass the current policy.
-- The existing acceptance function locks request + provider rows before this trigger.
CREATE OR REPLACE FUNCTION public.enforce_assignment_service_area()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'assigned' AND (
    TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.assigned_provider_id IS DISTINCT FROM NEW.assigned_provider_id
  ) THEN
    IF NOT public.api_is_in_service_area(NEW.pickup_latitude, NEW.pickup_longitude)
      OR (NEW.destination_latitude IS NOT NULL AND NOT public.api_is_in_service_area(
        NEW.destination_latitude, NEW.destination_longitude))
      OR NOT EXISTS (
        SELECT 1 FROM public.provider_members pm
        WHERE pm.user_id = NEW.assigned_provider_id
          AND public.api_is_in_service_area(pm.last_latitude, pm.last_longitude)
      ) THEN
      RAISE EXCEPTION 'OFFER_OUTSIDE_SERVICE_AREA' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_assignment_service_area() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS rescue_requests_service_area ON public.rescue_requests;
CREATE TRIGGER rescue_requests_service_area
BEFORE INSERT OR UPDATE OF status, assigned_provider_id ON public.rescue_requests
FOR EACH ROW EXECUTE FUNCTION public.enforce_assignment_service_area();

-- Stop stale availability only; do not cancel, reassign or alter accepted jobs.
UPDATE public.provider_members
SET is_available = FALSE, available_since = NULL,
    last_latitude = NULL, last_longitude = NULL, location_accuracy_m = NULL
WHERE is_available AND NOT public.api_is_in_service_area(last_latitude, last_longitude);

-- ==========================================================================
-- Section: V10__shop_dispatch_and_provider_approval.sql
-- ==========================================================================
-- Keep approved members approved. Only newly enrolled members await a decision.
ALTER TABLE public.provider_members DROP CONSTRAINT provider_members_status_check;
ALTER TABLE public.provider_members ADD CONSTRAINT provider_members_status_check
  CHECK (status IN ('pending', 'active', 'rejected', 'suspended', 'left'));
ALTER TABLE public.provider_members ALTER COLUMN status SET DEFAULT 'pending';

-- Historical snapshots remain unchanged. New assignments use the registered shop,
-- never a provider's live GPS. NULL accuracy means a stored point, not a GPS fix.
CREATE OR REPLACE FUNCTION public.capture_assignment_position()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.assigned_provider_id IS NULL OR NEW.status IN ('completed', 'cancelled', 'needs_dispatch') THEN
    NEW.assigned_provider_latitude := NULL;
    NEW.assigned_provider_longitude := NULL;
    NEW.assigned_provider_accuracy_m := NULL;
    NEW.assigned_provider_position_at := NULL;
  ELSIF TG_OP = 'INSERT' OR NEW.assigned_provider_id IS DISTINCT FROM OLD.assigned_provider_id THEN
    SELECT team.base_latitude, team.base_longitude, NULL::DOUBLE PRECISION, NOW()
    INTO NEW.assigned_provider_latitude, NEW.assigned_provider_longitude,
         NEW.assigned_provider_accuracy_m, NEW.assigned_provider_position_at
    FROM public.provider_members pm JOIN public.rescue_teams team ON team.id = pm.team_id
    WHERE pm.user_id = NEW.assigned_provider_id AND team.id = NEW.assigned_team_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.capture_assignment_position() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_assignment_service_area()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'assigned' AND (
    TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.assigned_provider_id IS DISTINCT FROM NEW.assigned_provider_id
  ) THEN
    IF NOT public.api_is_in_service_area(NEW.pickup_latitude, NEW.pickup_longitude)
      OR (NEW.destination_latitude IS NOT NULL AND NOT public.api_is_in_service_area(
        NEW.destination_latitude, NEW.destination_longitude))
      OR NOT EXISTS (
        SELECT 1 FROM public.provider_members pm
        JOIN public.rescue_teams team ON team.id = pm.team_id
        WHERE pm.user_id = NEW.assigned_provider_id
          AND public.api_is_in_service_area(team.base_latitude, team.base_longitude)
      ) THEN
      RAISE EXCEPTION 'OFFER_OUTSIDE_SERVICE_AREA' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_assignment_service_area() FROM PUBLIC, anon, authenticated;

-- A fresh shift is required to acknowledge departure from the shop after upgrade.
-- Do not cancel/reassign accepted jobs or fabricate their historic coordinates.
UPDATE public.provider_members
SET is_available = FALSE, available_since = NULL,
    last_latitude = NULL, last_longitude = NULL, location_accuracy_m = NULL;
-- Do not leave requests waiting forever on withdrawn pre-upgrade offers.
UPDATE public.rescue_requests rr SET status = 'no_provider', routing_status = 'pending'
WHERE rr.status = 'offered' AND EXISTS (
  SELECT 1 FROM public.dispatch_offers offer WHERE offer.request_id = rr.id AND offer.status = 'pending'
);
UPDATE public.dispatch_offers SET status = 'withdrawn'
WHERE status = 'pending';
