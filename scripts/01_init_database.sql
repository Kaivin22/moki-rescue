-- FILE TỰ SINH: node scripts/build-init-sql.cjs; không sửa riêng.
-- CÀI MỚI + KIỂM TRA schema/quyền/RLS đến V5 trong CÙNG transaction.
-- Dán TOÀN BỘ file vào Supabase SQL Editor và Run MỘT LẦN trên public trống.
-- Kiểm tra thất bại thì transaction không commit; không bỏ qua guard để ép chạy.
-- Không cần chạy migration backend hoặc file verify riêng.
-- Đã gồm mọi sửa lỗi đến V5 và quyền tạo tài khoản test; không chạy SQL vá lẻ.
-- Không seed demo/reset/Auth settings/mật khẩu; tùy chọn 02_seed_demo_teams.sql sau đó.
-- Database đang có dữ liệu: KHÔNG chạy lại init; đọc scripts/README.md.
-- SHA256 tính trên SQL được nhúng, UTF-8 chuẩn hóa CRLF thành LF.
-- B1 chỉ điều chỉnh nhánh role đã tồn tại: kiểm tra/dùng lại, không ALTER ROLE.
-- ORIGINAL SHA256 ở B1 là checksum migration gốc, không sửa lịch sử Flyway.

BEGIN;
SELECT pg_advisory_xact_lock(225122, 274);

DO $init_guard$
BEGIN
  IF to_regclass('auth.users') IS NULL OR to_regclass('realtime.messages') IS NULL
    OR to_regnamespace('extensions') IS NULL THEN
    RAISE EXCEPTION 'SUPABASE_PREREQUISITES_MISSING';
  END IF;
  IF to_regclass('public.flyway_schema_history') IS NOT NULL THEN
    RAISE EXCEPTION 'DATABASE_ALREADY_MANAGED_BY_FLYWAY';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
  ) THEN
    RAISE EXCEPTION 'PUBLIC_NOT_EMPTY_DO_NOT_RUN_CLEAN_INSTALL';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND NOT EXISTS (
      SELECT 1 FROM pg_depend d
      WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e'
    )
  ) THEN
    RAISE EXCEPTION 'PUBLIC_HAS_CUSTOM_FUNCTIONS_REVIEW_BEFORE_INSTALL';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname IN ('postgis', 'pgcrypto') AND n.nspname <> 'extensions'
  ) THEN
    RAISE EXCEPTION 'EXTENSION_SCHEMA_MISMATCH_REVIEW_BEFORE_INSTALL';
  END IF;
END;
$init_guard$;

-- BEGIN SOURCE: B1__initial_schema.sql
-- ORIGINAL SHA256: d46826f0c04851b1dff576c6c7f53adf38d95eae17a6a1d9762ab61d14e925b2
-- SHA256: 4552ac3cef5fb854282f9d7b04cdd8efba7597fb99cbe56c07f8678b623e6728
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;

-- Dedicated login for the Spring API. The installer must set its password
-- separately; rerunning this schema never overwrites an existing password.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'motorescue_api') THEN
    CREATE ROLE motorescue_api
      LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;
  -- BEGIN INSTALL ADAPTATION: reuse a safe existing runtime role without ALTER ROLE.
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'motorescue_api'
      AND rolcanlogin AND NOT rolinherit AND NOT rolsuper
      AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND rolbypassrls
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_API_ROLE_UNSAFE'
      USING HINT = 'Review existing role attributes with an authorized administrator; do not drop the role or disable security checks.';
  -- END INSTALL ADAPTATION
  END IF;
END;
$$;

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'Người dùng' CHECK (char_length(display_name) BETWEEN 1 AND 80),
  avatar_path TEXT CHECK (avatar_path IS NULL OR char_length(avatar_path) <= 500),
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'provider', 'dispatcher', 'admin')),
  locale TEXT NOT NULL DEFAULT 'vi' CHECK (locale IN ('vi', 'en')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  terms_version TEXT CHECK (terms_version IS NULL OR char_length(terms_version) BETWEEN 1 AND 30),
  terms_accepted_at TIMESTAMPTZ,
  deletion_requested_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((terms_version IS NULL) = (terms_accepted_at IS NULL))
);

COMMENT ON TABLE public.profiles IS
  'Hồ sơ tối thiểu. Email/số điện thoại và danh tính xác thực chỉ nằm trong auth.users.';

CREATE TABLE public.rescue_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 2 AND 120),
  partner_reference TEXT NOT NULL UNIQUE CHECK (
    partner_reference = UPPER(partner_reference)
    AND partner_reference ~ '^[A-Z0-9][A-Z0-9._/-]{3,79}$'
  ),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'suspended')),
  hotline TEXT NOT NULL CHECK (hotline ~ '^\+[1-9][0-9]{7,14}$'),
  base_latitude DOUBLE PRECISION CHECK (base_latitude IS NULL OR base_latitude BETWEEN -90 AND 90),
  base_longitude DOUBLE PRECISION CHECK (base_longitude IS NULL OR base_longitude BETWEEN -180 AND 180),
  service_radius_km NUMERIC(5,2) NOT NULL DEFAULT 15 CHECK (service_radius_km > 0 AND service_radius_km <= 100),
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((base_latitude IS NULL) = (base_longitude IS NULL)),
  CHECK (status <> 'verified' OR verified_at IS NOT NULL)
);

COMMENT ON COLUMN public.rescue_teams.partner_reference IS
  'Mã hồ sơ đối tác nội bộ dùng để đối soát quy trình phê duyệt ngoại tuyến; không chứa số giấy tờ định danh.';
COMMENT ON COLUMN public.rescue_teams.verified_by IS
  'Admin chịu trách nhiệm cho lần xác minh đang có hiệu lực; có thể rỗng nếu tài khoản admin đã bị xóa.';

CREATE TABLE public.team_verification_requirements (
  code TEXT PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{2,39}$'),
  label_vi TEXT NOT NULL CHECK (char_length(label_vi) BETWEEN 2 AND 100),
  description_vi TEXT NOT NULL CHECK (char_length(description_vi) BETWEEN 2 AND 300),
  label_en TEXT NOT NULL CHECK (char_length(label_en) BETWEEN 2 AND 100),
  description_en TEXT NOT NULL CHECK (char_length(description_en) BETWEEN 2 AND 300),
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order SMALLINT NOT NULL CHECK (sort_order BETWEEN 0 AND 1000)
);

INSERT INTO public.team_verification_requirements
  (code, label_vi, description_vi, label_en, description_en, sort_order)
VALUES
  ('partnership_verified', 'Quan hệ đối tác đã xác minh', 'Admin đã xác minh đơn vị được phép tham gia mạng lưới qua quy trình ngoại tuyến; ứng dụng không quản lý hồ sơ pháp lý.', 'Partnership verified', 'An admin verified offline that the unit may join the partner network; the app does not manage legal documents.', 10),
  ('representative_contact', 'Đầu mối đại diện', 'Đã xác nhận đầu mối chịu trách nhiệm và kênh liên hệ công việc của đơn vị.', 'Authorized contact', 'The responsible contact and the unit work channel were confirmed.', 20),
  ('service_hotline', 'Hotline vận hành', 'Đã gọi thử và xác nhận hotline có thể tiếp nhận liên hệ trong thời gian hoạt động.', 'Operations hotline', 'The hotline was tested and can receive calls during operating hours.', 30),
  ('service_area', 'Khu vực phục vụ', 'Đã thống nhất tâm hoạt động và bán kính nhận ca thực tế của đội.', 'Service area', 'The operating base and practical service radius were agreed.', 40),
  ('capability_equipment', 'Năng lực và thiết bị', 'Đã đối chiếu loại sự cố đội nhận xử lý với phương tiện, dụng cụ hiện có.', 'Capability and equipment', 'Supported incident types were checked against available vehicles and equipment.', 50),
  ('provider_roster', 'Danh sách cứu hộ viên', 'Đã đối chiếu danh sách tài khoản cứu hộ viên do đơn vị xác nhận; không lưu bản sao giấy tờ cá nhân.', 'Provider roster', 'Provider accounts confirmed by the unit were checked; no identity-document copies are stored.', 60);

CREATE TABLE public.team_verification_checks (
  team_id UUID NOT NULL REFERENCES public.rescue_teams(id) ON DELETE CASCADE,
  requirement_code TEXT NOT NULL REFERENCES public.team_verification_requirements(code) ON DELETE RESTRICT,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT CHECK (note IS NULL OR char_length(note) BETWEEN 5 AND 300),
  checked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  checked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id, requirement_code),
  CHECK (completed = (checked_at IS NOT NULL))
);

COMMENT ON TABLE public.team_verification_checks IS
  'Chỉ lưu kết quả checklist và ghi chú tối thiểu; không lưu tài liệu pháp lý hoặc giấy tờ nhận dạng.';

CREATE TABLE public.service_types (
  code TEXT PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{2,39}$'),
  label_vi TEXT NOT NULL CHECK (char_length(label_vi) BETWEEN 2 AND 80),
  description_vi TEXT NOT NULL CHECK (char_length(description_vi) BETWEEN 2 AND 300),
  label_en TEXT NOT NULL CHECK (char_length(label_en) BETWEEN 2 AND 80),
  description_en TEXT NOT NULL CHECK (char_length(description_en) BETWEEN 2 AND 300),
  icon_name TEXT NOT NULL CHECK (icon_name IN (
    'construct-outline', 'battery-dead-outline', 'flash-outline',
    'water-outline', 'build-outline', 'trail-sign-outline'
  )),
  requires_quote BOOLEAN NOT NULL DEFAULT FALSE,
  requires_destination BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order SMALLINT NOT NULL CHECK (sort_order BETWEEN 0 AND 1000),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.service_types
  (code, label_vi, description_vi, label_en, description_en, icon_name,
   requires_quote, requires_destination, sort_order)
VALUES
  ('flat_tire', 'Vá hoặc thay lốp', 'Lốp thủng, xì hơi hoặc cần thay săm/lốp tại chỗ.', 'Flat tire repair', 'Repair a puncture or replace a tube/tire at the pickup point.', 'construct-outline', FALSE, FALSE, 10),
  ('dead_battery', 'Hết ắc quy', 'Kích bình hoặc hỗ trợ kiểm tra ắc quy cho xe xăng.', 'Dead battery', 'Jump-start or inspect the battery of a gasoline motorcycle.', 'battery-dead-outline', FALSE, FALSE, 20),
  ('electric_battery', 'Xe điện hết pin', 'Hỗ trợ vận chuyển xe điện đến điểm sạc hoặc địa điểm phù hợp.', 'Electric bike out of charge', 'Transport an electric motorcycle to a suitable charging point.', 'flash-outline', TRUE, TRUE, 30),
  ('out_of_fuel', 'Hết xăng', 'Mang lượng nhiên liệu khẩn cấp đến vị trí xe gặp sự cố.', 'Out of fuel', 'Deliver a small emergency fuel supply to the pickup point.', 'water-outline', FALSE, FALSE, 40),
  ('minor_repair', 'Sửa chữa nhẹ', 'Kiểm tra và xử lý lỗi nhẹ có thể khắc phục an toàn tại chỗ.', 'Minor roadside repair', 'Inspect and handle a minor issue that can be repaired safely on site.', 'build-outline', TRUE, FALSE, 50),
  ('motorbike_transport', 'Chở xe cứu hộ', 'Vận chuyển xe máy đến cửa hàng hoặc địa điểm do khách chọn.', 'Motorcycle transport', 'Transport the motorcycle to a shop or another customer-selected location.', 'trail-sign-outline', TRUE, TRUE, 60);

CREATE TABLE public.service_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 2 AND 120),
  boundary extensions.geography(POLYGON, 4326) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Initial operational coverage for the Da Nang launch. This polygon is business
-- configuration, not a UI constant; replace/refine it before a real deployment.
INSERT INTO public.service_zones(name, boundary)
VALUES (
  'Da Nang launch zone',
  extensions.ST_GeogFromText(
    'SRID=4326;POLYGON((107.8000 16.0500,107.8400 16.2000,108.0000 16.2800,108.1800 16.2200,108.3500 16.1200,108.3100 15.9600,108.2000 15.8400,108.0300 15.8700,107.8800 15.9400,107.8000 16.0500))'
  )
);

CREATE TABLE public.provider_members (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.rescue_teams(id) ON DELETE RESTRICT,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 80),
  contact_phone_e164 TEXT NOT NULL CHECK (contact_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'left')),
  is_available BOOLEAN NOT NULL DEFAULT FALSE,
  rescue_vehicle_label TEXT CHECK (rescue_vehicle_label IS NULL OR char_length(rescue_vehicle_label) <= 80),
  last_latitude DOUBLE PRECISION CHECK (last_latitude IS NULL OR last_latitude BETWEEN -90 AND 90),
  last_longitude DOUBLE PRECISION CHECK (last_longitude IS NULL OR last_longitude BETWEEN -180 AND 180),
  last_location extensions.geography(POINT, 4326),
  location_accuracy_m NUMERIC(8,2) CHECK (location_accuracy_m IS NULL OR location_accuracy_m BETWEEN 0 AND 1000),
  location_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((last_latitude IS NULL) = (last_longitude IS NULL)),
  CHECK ((last_latitude IS NULL) = (location_accuracy_m IS NULL))
);

COMMENT ON TABLE public.provider_members IS
  'Chỉ lưu kết quả xác minh và trạng thái vận hành; giấy tờ gốc được xác minh ngoại tuyến.';
COMMENT ON COLUMN public.provider_members.contact_phone_e164 IS
  'Số liên hệ công việc do đơn vị vận hành xác minh; chỉ backend được trả về trong ca đang hoạt động.';

CREATE TABLE public.team_capabilities (
  team_id UUID NOT NULL REFERENCES public.rescue_teams(id) ON DELETE CASCADE,
  service_code TEXT NOT NULL REFERENCES public.service_types(code) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id, service_code)
);

CREATE TABLE public.rescue_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  service_code TEXT NOT NULL REFERENCES public.service_types(code) ON DELETE RESTRICT,
  idempotency_key UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'searching' CHECK (status IN (
    'searching', 'offered', 'assigned', 'en_route', 'awaiting_arrival_confirmation',
    'arrived', 'diagnosing', 'awaiting_quote', 'quote_approved', 'repairing', 'transporting',
    'awaiting_completion', 'needs_dispatch', 'completed', 'cancelled', 'no_provider'
  )),
  vehicle_power_type TEXT NOT NULL CHECK (vehicle_power_type IN ('gasoline', 'electric', 'unknown')),
  vehicle_description TEXT CHECK (vehicle_description IS NULL OR char_length(vehicle_description) <= 160),
  pickup_area_label TEXT NOT NULL CHECK (char_length(pickup_area_label) BETWEEN 2 AND 160),
  pickup_note TEXT CHECK (pickup_note IS NULL OR char_length(pickup_note) <= 500),
  pickup_latitude DOUBLE PRECISION NOT NULL CHECK (pickup_latitude BETWEEN -90 AND 90),
  pickup_longitude DOUBLE PRECISION NOT NULL CHECK (pickup_longitude BETWEEN -180 AND 180),
  pickup_source TEXT NOT NULL CHECK (pickup_source IN ('gps', 'manual', 'geocoded')),
  pickup_accuracy_m NUMERIC(8,2) CHECK (pickup_accuracy_m IS NULL OR pickup_accuracy_m BETWEEN 0 AND 1000),
  pickup_location extensions.geography(POINT, 4326) NOT NULL,
  destination_area_label TEXT CHECK (
    destination_area_label IS NULL OR char_length(destination_area_label) BETWEEN 2 AND 160
  ),
  destination_note TEXT CHECK (destination_note IS NULL OR char_length(destination_note) <= 500),
  destination_latitude DOUBLE PRECISION CHECK (destination_latitude IS NULL OR destination_latitude BETWEEN -90 AND 90),
  destination_longitude DOUBLE PRECISION CHECK (destination_longitude IS NULL OR destination_longitude BETWEEN -180 AND 180),
  destination_location extensions.geography(POINT, 4326),
  safety_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_team_id UUID REFERENCES public.rescue_teams(id) ON DELETE RESTRICT,
  assigned_provider_id UUID REFERENCES public.provider_members(user_id) ON DELETE RESTRICT,
  road_distance_m INTEGER CHECK (road_distance_m IS NULL OR road_distance_m >= 0),
  eta_minutes INTEGER CHECK (eta_minutes IS NULL OR eta_minutes BETWEEN 0 AND 1440),
  routing_status TEXT NOT NULL DEFAULT 'pending' CHECK (routing_status IN ('pending', 'road', 'unavailable')),
  location_precision TEXT NOT NULL DEFAULT 'exact' CHECK (location_precision IN ('exact', 'approximate')),
  cancellation_code TEXT CHECK (cancellation_code IS NULL OR cancellation_code IN (
    'issue_resolved', 'changed_mind', 'wrong_location', 'duplicate_request',
    'provider_not_present', 'provider_unavailable', 'safety_issue',
    'customer_unreachable', 'duplicate_or_fraud', 'other'
  )),
  cancellation_stage TEXT CHECK (cancellation_stage IS NULL OR cancellation_stage IN (
    'pre_dispatch', 'assigned', 'en_route', 'arrival_disputed', 'reassignment', 'operational'
  )),
  cancellation_reason TEXT CHECK (cancellation_reason IS NULL OR char_length(cancellation_reason) <= 300),
  is_late_cancellation BOOLEAN NOT NULL DEFAULT FALSE,
  provider_near_pickup_on_cancel BOOLEAN,
  cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  work_type TEXT CHECK (work_type IS NULL OR work_type IN ('repair', 'transport')),
  customer_retry_count SMALLINT NOT NULL DEFAULT 0 CHECK (customer_retry_count BETWEEN 0 AND 10),
  last_customer_retry_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  offered_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  arrived_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_id, idempotency_key),
  CHECK ((assigned_team_id IS NULL) = (assigned_provider_id IS NULL)),
  CHECK (
    status NOT IN ('assigned', 'en_route', 'awaiting_arrival_confirmation', 'arrived', 'diagnosing',
      'awaiting_quote', 'quote_approved', 'repairing', 'transporting', 'awaiting_completion', 'completed')
    OR (assigned_team_id IS NOT NULL AND assigned_provider_id IS NOT NULL)
  ),
  CHECK (safety_acknowledged),
  CHECK (pickup_source <> 'gps' OR pickup_accuracy_m IS NOT NULL),
  CHECK (status <> 'repairing' OR work_type = 'repair'),
  CHECK (status <> 'transporting' OR work_type = 'transport'),
  CHECK (status NOT IN ('awaiting_completion', 'completed') OR work_type IS NOT NULL),
  CHECK (
    (destination_area_label IS NULL AND destination_latitude IS NULL
      AND destination_longitude IS NULL AND destination_location IS NULL)
    OR
    (destination_area_label IS NOT NULL AND destination_latitude IS NOT NULL
      AND destination_longitude IS NOT NULL AND destination_location IS NOT NULL)
  ),
  CHECK (work_type IS DISTINCT FROM 'transport' OR destination_location IS NOT NULL),
  CHECK (
    status = 'cancelled'
    OR (
      cancellation_code IS NULL AND cancellation_stage IS NULL AND cancellation_reason IS NULL
      AND NOT is_late_cancellation AND provider_near_pickup_on_cancel IS NULL AND cancelled_by IS NULL
    )
  ),
  CHECK (NOT is_late_cancellation OR cancellation_stage IN ('en_route', 'arrival_disputed')),
  CHECK (provider_near_pickup_on_cancel IS NULL OR cancellation_stage IN ('en_route', 'arrival_disputed'))
);

COMMENT ON TABLE public.rescue_requests IS
  'Vị trí chính xác chỉ hiển thị cho khách, cứu hộ viên được phân công và điều phối viên khi ca đang hoạt động.';

CREATE TABLE public.dispatch_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.provider_members(user_id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.rescue_teams(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'withdrawn')),
  road_distance_m INTEGER NOT NULL CHECK (road_distance_m >= 0),
  eta_seconds INTEGER NOT NULL CHECK (eta_seconds >= 0),
  offered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  UNIQUE (request_id, provider_id),
  CHECK (expires_at > offered_at)
);

CREATE TABLE public.quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.provider_members(user_id) ON DELETE RESTRICT,
  version SMALLINT NOT NULL CHECK (version > 0),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 2 AND 500),
  amount_vnd NUMERIC(12,0) NOT NULL CHECK (amount_vnd >= 0 AND amount_vnd <= 100000000),
  work_type TEXT NOT NULL CHECK (work_type IN ('repair', 'transport')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'superseded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ,
  UNIQUE (request_id, version)
);

CREATE TABLE public.request_status_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id UUID NOT NULL REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  note TEXT CHECK (note IS NULL OR char_length(note) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.case_attention_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (code IN (
    'provider_start_timeout', 'provider_gps_stale', 'arrival_confirmation_overdue',
    'quote_decision_overdue', 'completion_confirmation_overdue', 'work_progress_overdue',
    'provider_withdrew', 'arrival_dispute', 'completion_dispute', 'customer_support_requested',
    'approved_work_start_overdue', 'customer_incident_reported'
  )),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  context_note TEXT CHECK (context_note IS NULL OR char_length(context_note) BETWEEN 5 AND 300),
  resolution_note TEXT CHECK (resolution_note IS NULL OR char_length(resolution_note) BETWEEN 5 AND 500),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  CHECK (
    (status = 'open' AND resolved_at IS NULL AND resolution_note IS NULL)
    OR (status = 'resolved' AND resolved_at IS NOT NULL AND resolution_note IS NOT NULL)
  )
);

CREATE TABLE public.request_feedback_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('reject_arrival', 'reject_repair', 'reject_transport')),
  reason_code TEXT NOT NULL CHECK (reason_code IN (
    'provider_not_visible', 'wrong_meeting_point', 'cannot_contact_provider',
    'issue_persists', 'work_not_as_agreed', 'destination_not_reached', 'other'
  )),
  note TEXT CHECK (note IS NULL OR char_length(note) BETWEEN 5 AND 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (reason_code <> 'other' OR note IS NOT NULL),
  CHECK (
    (action = 'reject_arrival' AND reason_code IN (
      'provider_not_visible', 'wrong_meeting_point', 'cannot_contact_provider', 'other'))
    OR
    (action IN ('reject_repair', 'reject_transport') AND reason_code IN (
      'issue_persists', 'work_not_as_agreed', 'destination_not_reached', 'other'))
  )
);

CREATE TABLE public.provider_location_checkpoints (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id UUID NOT NULL REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.provider_members(user_id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m NUMERIC(8,2) NOT NULL CHECK (accuracy_m BETWEEN 0 AND 1000),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.provider_location_checkpoints IS
  'Dữ liệu tạm thời phục vụ ca đang hoạt động; phải xóa tự động sau thời hạn lưu trữ.';

CREATE TABLE public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL UNIQUE REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  team_id UUID NOT NULL REFERENCES public.rescue_teams(id) ON DELETE RESTRICT,
  provider_id UUID NOT NULL REFERENCES public.provider_members(user_id) ON DELETE RESTRICT,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT CHECK (comment IS NULL OR char_length(comment) <= 1000),
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  moderation_note TEXT CHECK (moderation_note IS NULL OR char_length(moderation_note) BETWEEN 5 AND 500),
  moderated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  moderated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((moderated_by IS NULL) = (moderated_at IS NULL)),
  CHECK (NOT is_hidden OR (moderation_note IS NOT NULL AND moderated_at IS NOT NULL))
);

CREATE TABLE public.incident_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.rescue_requests(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  team_id UUID NOT NULL REFERENCES public.rescue_teams(id) ON DELETE RESTRICT,
  provider_id UUID NOT NULL REFERENCES public.provider_members(user_id) ON DELETE RESTRICT,
  category TEXT NOT NULL CHECK (category IN (
    'provider_conduct', 'service_quality', 'safety', 'property_damage', 'other'
  )),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 10 AND 1000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  resolution_note TEXT CHECK (resolution_note IS NULL OR char_length(resolution_note) BETWEEN 5 AND 500),
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  UNIQUE (request_id, customer_id, category),
  CHECK (
    (status = 'open' AND resolved_at IS NULL AND resolution_note IS NULL)
    OR (status <> 'open' AND resolved_at IS NOT NULL AND resolution_note IS NOT NULL)
  )
);

CREATE TABLE public.team_quality_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.rescue_teams(id) ON DELETE RESTRICT,
  severity TEXT NOT NULL CHECK (severity IN ('warning', 'critical')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'warned', 'resolved')),
  average_rating NUMERIC(3,2) NOT NULL CHECK (average_rating BETWEEN 1 AND 5),
  rating_count INTEGER NOT NULL CHECK (rating_count > 0),
  review_count_checkpoint INTEGER NOT NULL CHECK (review_count_checkpoint > 0),
  warning_number SMALLINT CHECK (warning_number IS NULL OR warning_number BETWEEN 1 AND 100),
  action_note TEXT CHECK (action_note IS NULL OR char_length(action_note) BETWEEN 5 AND 500),
  actioned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actioned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'open' AND actioned_at IS NULL) OR (status <> 'open' AND actioned_at IS NOT NULL)),
  CHECK (status <> 'warned' OR warning_number IS NOT NULL)
);

COMMENT ON TABLE public.team_quality_alerts IS
  'Tin hieu chat luong tu danh gia that. He thong tao co canh bao; admin xac minh va quyet dinh canh bao hoac dinh chi, khong tu dong khoa theo diem sao.';

CREATE TABLE public.push_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  installation_id UUID NOT NULL UNIQUE,
  expo_push_token TEXT NOT NULL UNIQUE CHECK (char_length(expo_push_token) BETWEEN 10 AND 300),
  platform TEXT NOT NULL CHECK (platform IN ('ios', 'android')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.push_delivery_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  push_device_id UUID NOT NULL REFERENCES public.push_devices(id) ON DELETE CASCADE,
  expo_ticket_id TEXT NOT NULL UNIQUE CHECK (char_length(expo_ticket_id) BETWEEN 8 AND 100),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed', 'expired')),
  attempt_count SMALLINT NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 20),
  next_check_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '15 minutes'),
  last_error_code TEXT CHECK (
    last_error_code IS NULL OR last_error_code ~ '^[A-Za-z][A-Za-z0-9_]{1,79}$'
  ),
  checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (status = 'pending' AND checked_at IS NULL)
    OR (status <> 'pending' AND checked_at IS NOT NULL)
  ),
  CHECK (status <> 'delivered' OR last_error_code IS NULL)
);

COMMENT ON TABLE public.push_delivery_receipts IS
  'Chỉ lưu ticket và trạng thái giao nhận tối thiểu; không lưu nội dung thông báo, token bản sao hoặc dữ liệu ca.';

CREATE TABLE public.audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action ~ '^[a-z][a-z0-9_.-]{2,79}$'),
  entity_type TEXT NOT NULL CHECK (char_length(entity_type) BETWEEN 2 AND 50),
  entity_id TEXT CHECK (entity_id IS NULL OR char_length(entity_id) <= 100),
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.assistant_usage_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.api_rate_limit_windows (
  subject_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('mutation', 'location', 'assistant')),
  window_start TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count BETWEEN 1 AND 10000),
  PRIMARY KEY (subject_id, category, window_start)
);

COMMENT ON TABLE public.assistant_usage_events IS
  'Chi luu moc thoi gian de gioi han quota tro ly; khong luu cau hoi, cau tra loi hay lich su hoi thoai.';

COMMENT ON TABLE public.audit_logs IS
  'Không ghi token, số điện thoại, tọa độ chính xác hoặc giấy tờ nhận dạng vào metadata.';

CREATE INDEX rescue_requests_customer_recent_idx ON public.rescue_requests(customer_id, requested_at DESC);
CREATE UNIQUE INDEX rescue_requests_one_active_customer_idx ON public.rescue_requests(customer_id)
  WHERE status NOT IN ('completed', 'cancelled');
CREATE UNIQUE INDEX rescue_requests_one_active_provider_idx ON public.rescue_requests(assigned_provider_id)
  WHERE assigned_provider_id IS NOT NULL AND status NOT IN ('completed', 'cancelled');
CREATE INDEX rescue_requests_active_idx ON public.rescue_requests(status, requested_at DESC)
  WHERE status NOT IN ('completed', 'cancelled');
CREATE INDEX service_zones_boundary_gix ON public.service_zones USING GIST(boundary)
  WHERE is_active;
CREATE INDEX rescue_requests_pickup_gix ON public.rescue_requests USING GIST(pickup_location);
CREATE INDEX rescue_requests_destination_gix ON public.rescue_requests USING GIST(destination_location)
  WHERE destination_location IS NOT NULL;
CREATE INDEX provider_members_available_idx ON public.provider_members(team_id, location_updated_at DESC)
  WHERE status = 'active' AND is_available;
CREATE INDEX provider_members_location_gix ON public.provider_members USING GIST(last_location);
CREATE INDEX dispatch_offers_provider_pending_idx ON public.dispatch_offers(provider_id, expires_at)
  WHERE status = 'pending';
CREATE INDEX request_status_events_request_idx ON public.request_status_events(request_id, created_at);
CREATE UNIQUE INDEX case_attention_flags_one_open_idx
  ON public.case_attention_flags(request_id, code) WHERE status = 'open';
CREATE INDEX case_attention_flags_open_idx
  ON public.case_attention_flags(detected_at, request_id) WHERE status = 'open';
CREATE INDEX request_feedback_events_request_idx
  ON public.request_feedback_events(request_id, created_at DESC);
CREATE INDEX provider_location_checkpoints_request_idx ON public.provider_location_checkpoints(request_id, recorded_at DESC);
CREATE INDEX reviews_provider_visible_idx ON public.reviews(provider_id) WHERE NOT is_hidden;
CREATE INDEX reviews_team_visible_idx ON public.reviews(team_id) WHERE NOT is_hidden;
CREATE INDEX incident_reports_open_idx ON public.incident_reports(created_at, request_id)
  WHERE status = 'open';
CREATE INDEX team_quality_alerts_team_recent_idx
  ON public.team_quality_alerts(team_id, created_at DESC);
CREATE UNIQUE INDEX team_quality_alerts_one_open_idx
  ON public.team_quality_alerts(team_id) WHERE status = 'open';
CREATE INDEX push_delivery_receipts_pending_idx
  ON public.push_delivery_receipts(next_check_at, id) WHERE status = 'pending';
CREATE INDEX audit_logs_entity_idx ON public.audit_logs(entity_type, entity_id, created_at DESC);
CREATE INDEX assistant_usage_events_user_time_idx
  ON public.assistant_usage_events(user_id, created_at DESC);
CREATE INDEX api_rate_limit_windows_expiry_idx ON public.api_rate_limit_windows(window_start);

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_touch_updated_at BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER rescue_teams_touch_updated_at BEFORE UPDATE ON public.rescue_teams
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER team_verification_checks_touch_updated_at BEFORE UPDATE ON public.team_verification_checks
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER service_types_touch_updated_at BEFORE UPDATE ON public.service_types
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER service_zones_touch_updated_at BEFORE UPDATE ON public.service_zones
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER provider_members_touch_updated_at BEFORE UPDATE ON public.provider_members
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER rescue_requests_touch_updated_at BEFORE UPDATE ON public.rescue_requests
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER reviews_touch_updated_at BEFORE UPDATE ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.sync_provider_location()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.last_latitude IS NULL THEN
    NEW.last_location := NULL;
    NEW.location_updated_at := NULL;
  ELSIF TG_OP = 'INSERT'
    OR NEW.last_latitude IS DISTINCT FROM OLD.last_latitude
    OR NEW.last_longitude IS DISTINCT FROM OLD.last_longitude THEN
    NEW.last_location := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.last_longitude, NEW.last_latitude), 4326
    )::extensions.geography;
    NEW.location_updated_at := NOW();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER provider_members_sync_location
BEFORE INSERT OR UPDATE OF last_latitude, last_longitude ON public.provider_members
FOR EACH ROW EXECUTE FUNCTION public.sync_provider_location();

CREATE OR REPLACE FUNCTION public.sync_request_location()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.pickup_location := extensions.ST_SetSRID(
    extensions.ST_MakePoint(NEW.pickup_longitude, NEW.pickup_latitude), 4326
  )::extensions.geography;
  IF NEW.destination_latitude IS NULL THEN
    NEW.destination_location := NULL;
  ELSE
    NEW.destination_location := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.destination_longitude, NEW.destination_latitude), 4326
    )::extensions.geography;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER rescue_requests_sync_location
BEFORE INSERT OR UPDATE OF pickup_latitude, pickup_longitude, destination_latitude, destination_longitude
ON public.rescue_requests
FOR EACH ROW EXECUTE FUNCTION public.sync_request_location();

CREATE OR REPLACE FUNCTION public.validate_location_checkpoint()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.rescue_requests rr
    JOIN public.provider_members pm ON pm.user_id = NEW.provider_id
    WHERE rr.id = NEW.request_id
      AND rr.assigned_provider_id = NEW.provider_id
      AND rr.assigned_team_id = pm.team_id
      AND rr.status IN ('assigned', 'en_route', 'awaiting_arrival_confirmation', 'arrived',
        'diagnosing', 'awaiting_quote', 'quote_approved', 'repairing', 'transporting', 'awaiting_completion')
  ) THEN
    RAISE EXCEPTION 'LOCATION_CHECKPOINT_NOT_ALLOWED' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER provider_location_checkpoints_validate
BEFORE INSERT ON public.provider_location_checkpoints
FOR EACH ROW EXECUTE FUNCTION public.validate_location_checkpoint();

CREATE OR REPLACE FUNCTION public.validate_request_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.assigned_provider_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.provider_members pm
    WHERE pm.user_id = NEW.assigned_provider_id
      AND pm.team_id = NEW.assigned_team_id
      AND pm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'INVALID_PROVIDER_ASSIGNMENT' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER rescue_requests_validate_assignment
BEFORE INSERT OR UPDATE OF assigned_team_id, assigned_provider_id ON public.rescue_requests
FOR EACH ROW EXECUTE FUNCTION public.validate_request_assignment();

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
    WHEN 'awaiting_arrival_confirmation' THEN NEW.status IN ('arrived', 'en_route', 'searching', 'needs_dispatch', 'cancelled')
    WHEN 'arrived' THEN NEW.status IN ('diagnosing', 'needs_dispatch', 'cancelled')
    WHEN 'diagnosing' THEN NEW.status IN ('awaiting_quote', 'repairing', 'transporting', 'needs_dispatch', 'cancelled')
    WHEN 'awaiting_quote' THEN NEW.status IN ('diagnosing', 'quote_approved', 'needs_dispatch', 'cancelled')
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
  IF NEW.status = 'arrived' THEN NEW.arrived_at := COALESCE(NEW.arrived_at, NOW()); END IF;
  IF NEW.status = 'completed' THEN NEW.completed_at := COALESCE(NEW.completed_at, NOW()); END IF;
  IF NEW.status = 'cancelled' THEN NEW.cancelled_at := COALESCE(NEW.cancelled_at, NOW()); END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER rescue_requests_enforce_state_machine
BEFORE UPDATE OF status ON public.rescue_requests
FOR EACH ROW EXECUTE FUNCTION public.enforce_request_state_machine();

CREATE OR REPLACE FUNCTION public.record_request_status_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor UUID;
BEGIN
  BEGIN
    actor := NULLIF(current_setting('app.actor_id', TRUE), '')::UUID;
  EXCEPTION WHEN invalid_text_representation THEN
    actor := NULL;
  END;
  actor := COALESCE(actor, auth.uid());

  INSERT INTO public.request_status_events(request_id, from_status, to_status, actor_id)
  VALUES (NEW.id, CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.status END, NEW.status, actor);
  RETURN NEW;
END;
$$;

CREATE TRIGGER rescue_requests_record_initial_status
AFTER INSERT ON public.rescue_requests
FOR EACH ROW EXECUTE FUNCTION public.record_request_status_event();
CREATE TRIGGER rescue_requests_record_status_change
AFTER UPDATE OF status ON public.rescue_requests
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.record_request_status_event();

CREATE OR REPLACE FUNCTION public.prevent_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'STATUS_EVENTS_ARE_APPEND_ONLY' USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER request_status_events_immutable
BEFORE UPDATE OR DELETE ON public.request_status_events
FOR EACH ROW EXECUTE FUNCTION public.prevent_event_mutation();

CREATE OR REPLACE FUNCTION public.validate_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.rescue_requests rr
    WHERE rr.id = NEW.request_id
      AND rr.status = 'completed'
      AND rr.customer_id = NEW.customer_id
      AND rr.assigned_provider_id = NEW.provider_id
  ) THEN
    RAISE EXCEPTION 'REVIEW_REQUIRES_COMPLETED_ASSIGNED_REQUEST' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reviews_validate_relationship
BEFORE INSERT OR UPDATE OF request_id, customer_id, team_id, provider_id ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.validate_review();

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  safe_name TEXT;
BEGIN
  safe_name := LEFT(TRIM(COALESCE(
    NEW.raw_user_meta_data ->> 'display_name',
    NEW.raw_user_meta_data ->> 'full_name',
    'Người dùng'
  )), 80);
  IF safe_name = '' THEN safe_name := 'Người dùng'; END IF;

  INSERT INTO public.profiles(id, display_name, role, locale)
  VALUES (
    NEW.id,
    safe_name,
    'customer',
    CASE WHEN NEW.raw_user_meta_data ->> 'locale' = 'en' THEN 'en' ELSE 'vi' END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Reset schema public không xóa auth.users. Backfill mọi tài khoản đã tồn tại và
-- cố ý đưa vai trò về customer; admin sẽ được bootstrap lại bằng script 03.
INSERT INTO public.profiles(id, display_name, role, locale)
SELECT
  user_row.id,
  COALESCE(NULLIF(LEFT(TRIM(COALESCE(
    user_row.raw_user_meta_data ->> 'display_name',
    user_row.raw_user_meta_data ->> 'full_name',
    'Người dùng'
  )), 80), ''), 'Người dùng'),
  'customer',
  CASE WHEN user_row.raw_user_meta_data ->> 'locale' = 'en' THEN 'en' ELSE 'vi' END
FROM auth.users AS user_row
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.current_profile_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = auth.uid() AND p.is_active
$$;

-- The mobile admin searches by the account's verified login phone instead of
-- copying a UUID. Only the backend login can execute this minimal, exact-match
-- lookup; phone numbers are never returned or written to audit metadata.
CREATE OR REPLACE FUNCTION public.api_lookup_account_by_phone(search_phone TEXT)
RETURNS TABLE(user_id UUID, display_name TEXT, role TEXT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF search_phone IS NULL OR search_phone !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_PHONE' USING ERRCODE = '22023';
  END IF;

  IF (
    SELECT COUNT(*)
    FROM auth.users user_account
    JOIN public.profiles profile ON profile.id = user_account.id
    WHERE user_account.phone = search_phone AND profile.is_active
  ) > 1 THEN
    RAISE EXCEPTION 'ACCOUNT_PHONE_NOT_UNIQUE' USING ERRCODE = '23505';
  END IF;

  RETURN QUERY
  SELECT profile.id, profile.display_name, profile.role
  FROM auth.users user_account
  JOIN public.profiles profile ON profile.id = user_account.id
  WHERE user_account.phone = search_phone
    AND profile.is_active;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_dispatch_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(public.current_profile_role() IN ('dispatcher', 'admin'), FALSE)
$$;

CREATE OR REPLACE FUNCTION public.can_view_request(target_request UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.rescue_requests rr
    WHERE rr.id = target_request
      AND (
        rr.customer_id = auth.uid()
        OR rr.assigned_provider_id = auth.uid()
        OR public.is_dispatch_staff()
      )
  )
$$;

CREATE OR REPLACE FUNCTION public.can_access_realtime_topic(topic_name TEXT, wants_write BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  topic_kind TEXT;
  topic_id UUID;
BEGIN
  topic_kind := split_part(topic_name, ':', 1);
  BEGIN
    topic_id := split_part(topic_name, ':', 2)::UUID;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN FALSE;
  END;

  IF topic_kind = 'user' THEN
    RETURN NOT wants_write AND topic_id = auth.uid();
  END IF;
  IF topic_kind <> 'request' THEN
    RETURN FALSE;
  END IF;
  IF NOT wants_write THEN
    RETURN public.can_view_request(topic_id);
  END IF;

  RETURN public.is_dispatch_staff() OR EXISTS (
    SELECT 1 FROM public.rescue_requests rr
    JOIN public.provider_members pm ON pm.user_id = auth.uid()
    WHERE rr.id = topic_id
      AND rr.assigned_provider_id = auth.uid()
      AND rr.status IN ('assigned', 'en_route', 'awaiting_arrival_confirmation', 'arrived',
        'diagnosing', 'awaiting_quote', 'quote_approved', 'repairing', 'transporting', 'awaiting_completion')
      AND pm.status = 'active'
  );
END;
$$;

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
  selected_offer public.dispatch_offers%ROWTYPE;
  selected_request public.rescue_requests%ROWTYPE;
  locked_provider UUID;
BEGIN
  SELECT * INTO selected_offer
  FROM public.dispatch_offers
  WHERE id = offer_id AND provider_id = actor_id
  FOR UPDATE;

  IF NOT FOUND OR selected_offer.status <> 'pending' OR selected_offer.expires_at <= NOW() THEN
    RAISE EXCEPTION 'OFFER_NOT_AVAILABLE' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO selected_request
  FROM public.rescue_requests
  WHERE id = selected_offer.request_id
  FOR UPDATE;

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

CREATE OR REPLACE FUNCTION public.purge_expired_location_checkpoints(retention INTERVAL DEFAULT INTERVAL '24 hours')
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  deleted_count BIGINT;
BEGIN
  IF retention < INTERVAL '1 hour' OR retention > INTERVAL '30 days' THEN
    RAISE EXCEPTION 'INVALID_LOCATION_RETENTION';
  END IF;
  DELETE FROM public.provider_location_checkpoints
  WHERE recorded_at < NOW() - retention;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.minimize_closed_request_data(retention INTERVAL DEFAULT INTERVAL '30 days')
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  changed_count BIGINT;
BEGIN
  IF retention < INTERVAL '1 day' OR retention > INTERVAL '365 days' THEN
    RAISE EXCEPTION 'INVALID_REQUEST_RETENTION';
  END IF;
  UPDATE public.rescue_requests
  SET pickup_latitude = ROUND(pickup_latitude::NUMERIC, 2)::DOUBLE PRECISION,
      pickup_longitude = ROUND(pickup_longitude::NUMERIC, 2)::DOUBLE PRECISION,
      pickup_note = NULL,
      destination_latitude = CASE WHEN destination_latitude IS NULL THEN NULL
        ELSE ROUND(destination_latitude::NUMERIC, 2)::DOUBLE PRECISION END,
      destination_longitude = CASE WHEN destination_longitude IS NULL THEN NULL
        ELSE ROUND(destination_longitude::NUMERIC, 2)::DOUBLE PRECISION END,
      destination_note = NULL,
      vehicle_description = NULL,
      location_precision = 'approximate'
  WHERE status IN ('completed', 'cancelled')
    AND location_precision = 'exact'
    AND COALESCE(completed_at, cancelled_at, updated_at) < NOW() - retention;
  GET DIAGNOSTICS changed_count = ROW_COUNT;
  RETURN changed_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_assistant_usage_events(retention INTERVAL DEFAULT INTERVAL '2 days')
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  deleted_count BIGINT;
BEGIN
  IF retention < INTERVAL '1 day' OR retention > INTERVAL '30 days' THEN
    RAISE EXCEPTION 'INVALID_ASSISTANT_USAGE_RETENTION';
  END IF;
  DELETE FROM public.assistant_usage_events
  WHERE created_at < NOW() - retention;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_push_delivery_receipts(retention INTERVAL DEFAULT INTERVAL '2 days')
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  deleted_count BIGINT;
BEGIN
  IF retention < INTERVAL '1 day' OR retention > INTERVAL '30 days' THEN
    RAISE EXCEPTION 'INVALID_PUSH_RECEIPT_RETENTION';
  END IF;
  DELETE FROM public.push_delivery_receipts
  WHERE created_at < NOW() - retention;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_profile_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_dispatch_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_request(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_realtime_topic(TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.api_accept_dispatch_offer(UUID, UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.purge_expired_location_checkpoints(INTERVAL) TO service_role;
GRANT EXECUTE ON FUNCTION public.minimize_closed_request_data(INTERVAL) TO service_role;
GRANT EXECUTE ON FUNCTION public.purge_assistant_usage_events(INTERVAL) TO service_role;
GRANT EXECUTE ON FUNCTION public.purge_push_delivery_receipts(INTERVAL) TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rescue_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_verification_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_verification_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rescue_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispatch_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.case_attention_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_feedback_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_location_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_quality_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_delivery_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limit_windows ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_select_own ON public.profiles
FOR SELECT TO authenticated
USING (id = auth.uid());
CREATE POLICY profiles_update_own ON public.profiles
FOR UPDATE TO authenticated
USING (id = auth.uid() AND is_active)
WITH CHECK (id = auth.uid() AND is_active);

CREATE POLICY teams_select_verified_or_staff ON public.rescue_teams
FOR SELECT TO authenticated
USING (status = 'verified' OR public.is_dispatch_staff());
CREATE POLICY team_verification_requirements_no_client_access ON public.team_verification_requirements
FOR SELECT TO authenticated USING (FALSE);
CREATE POLICY team_verification_checks_no_client_access ON public.team_verification_checks
FOR SELECT TO authenticated USING (FALSE);
CREATE POLICY service_types_select_active ON public.service_types
FOR SELECT TO authenticated
USING (is_active OR public.is_dispatch_staff());
CREATE POLICY service_zones_no_client_access ON public.service_zones
FOR SELECT TO authenticated USING (FALSE);
CREATE POLICY provider_members_select_own_or_staff ON public.provider_members
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_dispatch_staff());
CREATE POLICY capabilities_select_authenticated ON public.team_capabilities
FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY requests_select_participants ON public.rescue_requests
FOR SELECT TO authenticated
USING (public.can_view_request(id));
CREATE POLICY offers_select_recipient_or_staff ON public.dispatch_offers
FOR SELECT TO authenticated
USING (provider_id = auth.uid() OR public.is_dispatch_staff());
CREATE POLICY quotes_select_participants ON public.quotes
FOR SELECT TO authenticated
USING (public.can_view_request(request_id));
CREATE POLICY status_events_select_participants ON public.request_status_events
FOR SELECT TO authenticated
USING (public.can_view_request(request_id));
CREATE POLICY case_attention_flags_no_client_access ON public.case_attention_flags
FOR SELECT TO authenticated USING (FALSE);
CREATE POLICY request_feedback_events_no_client_access ON public.request_feedback_events
FOR SELECT TO authenticated USING (FALSE);
CREATE POLICY locations_select_participants ON public.provider_location_checkpoints
FOR SELECT TO authenticated
USING (public.can_view_request(request_id));
CREATE POLICY reviews_select_authenticated ON public.reviews
FOR SELECT TO authenticated
USING (NOT is_hidden OR customer_id = auth.uid() OR provider_id = auth.uid() OR public.is_dispatch_staff());
CREATE POLICY incident_reports_no_client_access ON public.incident_reports
FOR SELECT TO authenticated USING (FALSE);
CREATE POLICY team_quality_alerts_no_client_access ON public.team_quality_alerts
FOR SELECT TO authenticated USING (FALSE);
CREATE POLICY push_devices_select_own ON public.push_devices
FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY push_delivery_receipts_no_client_access ON public.push_delivery_receipts
FOR SELECT TO authenticated USING (FALSE);
CREATE POLICY audit_logs_select_staff ON public.audit_logs
FOR SELECT TO authenticated USING (public.is_dispatch_staff());
-- Deliberately deny PostgREST clients. The backend role bypasses RLS and has
-- only SELECT/INSERT on this quota table.
CREATE POLICY assistant_usage_no_client_access ON public.assistant_usage_events
FOR SELECT TO authenticated USING (FALSE);
CREATE POLICY api_rate_limit_windows_no_client_access ON public.api_rate_limit_windows
FOR SELECT TO authenticated USING (FALSE);

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
-- Mobile only reads/updates its minimal profile through PostgREST. All rescue,
-- dispatch, quote, location and operator reads go through the authenticated API.
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name, avatar_path, locale, terms_version, terms_accepted_at)
  ON public.profiles TO authenticated;

-- Spring API least-privilege grants. BYPASSRLS is needed because JWT identity
-- is validated by Spring Security, not by PostgREST/auth.uid(). It does not
-- grant any table, schema-owner or DDL privilege by itself.
REVOKE ALL ON SCHEMA public FROM motorescue_api;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM motorescue_api;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM motorescue_api;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM motorescue_api;
GRANT USAGE ON SCHEMA public TO motorescue_api;
GRANT USAGE ON SCHEMA extensions TO motorescue_api;
GRANT SELECT ON public.profiles TO motorescue_api;
GRANT UPDATE (role, is_active, deletion_requested_at) ON public.profiles TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.rescue_teams TO motorescue_api;
GRANT SELECT ON public.team_verification_requirements TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.team_verification_checks TO motorescue_api;
GRANT SELECT, UPDATE ON public.service_types TO motorescue_api;
GRANT SELECT ON public.service_zones TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.provider_members TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.team_capabilities TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.rescue_requests TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.dispatch_offers TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.quotes TO motorescue_api;
GRANT SELECT ON public.request_status_events TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.case_attention_flags TO motorescue_api;
GRANT SELECT, INSERT ON public.request_feedback_events TO motorescue_api;
GRANT SELECT, INSERT ON public.provider_location_checkpoints TO motorescue_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reviews TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.incident_reports TO motorescue_api;
GRANT SELECT, INSERT, UPDATE ON public.team_quality_alerts TO motorescue_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_devices TO motorescue_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_delivery_receipts TO motorescue_api;
GRANT SELECT, INSERT ON public.audit_logs TO motorescue_api;
GRANT SELECT, INSERT, DELETE ON public.assistant_usage_events TO motorescue_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_rate_limit_windows TO motorescue_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO motorescue_api;
GRANT EXECUTE ON FUNCTION public.api_lookup_account_by_phone(TEXT) TO motorescue_api;
GRANT EXECUTE ON FUNCTION public.api_accept_dispatch_offer(UUID, UUID, INTEGER) TO motorescue_api;
GRANT EXECUTE ON FUNCTION public.purge_expired_location_checkpoints(INTERVAL) TO motorescue_api;
GRANT EXECUTE ON FUNCTION public.minimize_closed_request_data(INTERVAL) TO motorescue_api;
GRANT EXECUTE ON FUNCTION public.purge_assistant_usage_events(INTERVAL) TO motorescue_api;
GRANT EXECUTE ON FUNCTION public.purge_push_delivery_receipts(INTERVAL) TO motorescue_api;

DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS motorescue_realtime_read ON realtime.messages';
    EXECUTE 'DROP POLICY IF EXISTS motorescue_realtime_write ON realtime.messages';
    EXECUTE $policy$
      CREATE POLICY motorescue_realtime_read ON realtime.messages
      FOR SELECT TO authenticated
      USING (public.can_access_realtime_topic(realtime.topic(), FALSE))
    $policy$;
    EXECUTE $policy$
      CREATE POLICY motorescue_realtime_write ON realtime.messages
      FOR INSERT TO authenticated
      WITH CHECK (public.can_access_realtime_topic(realtime.topic(), TRUE))
    $policy$;
  END IF;
END;
$$;
-- END SOURCE: B1__initial_schema.sql

-- BEGIN SOURCE: V2__dispatch_routing_and_operations.sql
-- SHA256: 3113a8595eb1e8d04d2895e5f25970e5b7f92a4e5169ed6de9effc59de388f3e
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
-- END SOURCE: V2__dispatch_routing_and_operations.sql

-- BEGIN SOURCE: V3__communications_working_hours_and_partners.sql
-- SHA256: c96547d532d0ff3d5436b5ad6b14e3e7c52afffdd84b1c25aa039761786df381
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
-- END SOURCE: V3__communications_working_hours_and_partners.sql

-- BEGIN SOURCE: V4__streamlined_flow_tracking_and_accounts.sql
-- SHA256: 1dead153c306403cd6028da3a4e9be5024d9dc997cf8d773ba5302e49d5c089e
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
-- END SOURCE: V4__streamlined_flow_tracking_and_accounts.sql

-- BEGIN SOURCE: V5__support_live_chat_attachments.sql
-- SHA256: d95e0a6853a516cc780ad5d1c4008ddaad1d7d708a85cbf7cffa1766f1ee5122
-- Live support chat image attachments for customer/provider <-> admin messaging.

CREATE TABLE IF NOT EXISTS public.support_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  uploader_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 2097152),
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS support_attachments_ticket_idx
  ON public.support_attachments(ticket_id, created_at DESC);

ALTER TABLE public.support_attachments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_attachments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.support_attachments TO motorescue_api;

ALTER TABLE public.support_messages
  ADD COLUMN IF NOT EXISTS attachment_id UUID REFERENCES public.support_attachments(id) ON DELETE SET NULL;

ALTER TABLE public.support_messages
  DROP CONSTRAINT IF EXISTS support_messages_body_check;
ALTER TABLE public.support_messages
  DROP CONSTRAINT IF EXISTS support_messages_body_or_attachment_check;
ALTER TABLE public.support_messages
  ADD CONSTRAINT support_messages_body_or_attachment_check
    CHECK (char_length(body) BETWEEN 0 AND 4000 AND (char_length(body) >= 1 OR attachment_id IS NOT NULL));
-- END SOURCE: V5__support_live_chat_attachments.sql

-- BEGIN TEST SETUP PERMISSIONS
-- Explicit grants survive a reset of public and do not rely on Supabase defaults.
-- Never grant these privileges to anon/authenticated or expose the server key in the app.
DO $setup_role_guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role' AND rolbypassrls) THEN
    RAISE EXCEPTION 'SUPABASE_SERVICE_ROLE_REQUIRED';
  END IF;
END;
$setup_role_guard$;

GRANT USAGE ON SCHEMA public, extensions TO service_role;
GRANT SELECT ON public.profiles, public.service_types, public.team_verification_requirements,
  public.rescue_teams, public.provider_members, public.team_capabilities,
  public.team_verification_checks, public.team_working_hours TO service_role;
GRANT UPDATE (role) ON public.profiles TO service_role;
GRANT INSERT ON public.rescue_teams, public.provider_members, public.team_capabilities,
  public.team_verification_checks, public.team_working_hours TO service_role;
GRANT UPDATE (status, verified_by, verified_at) ON public.rescue_teams TO service_role;
-- END TEST SETUP PERMISSIONS

DO $setup_permissions_check$
DECLARE
  target_table TEXT;
  target_column TEXT;
BEGIN
  IF NOT has_schema_privilege('service_role', 'public', 'USAGE')
    OR NOT has_schema_privilege('service_role', 'extensions', 'USAGE') THEN
    RAISE EXCEPTION 'TEST_SETUP_SCHEMA_USAGE_MISSING';
  END IF;
  FOREACH target_table IN ARRAY ARRAY['profiles', 'service_types', 'team_verification_requirements',
    'rescue_teams', 'provider_members', 'team_capabilities', 'team_verification_checks', 'team_working_hours'] LOOP
    IF NOT has_table_privilege('service_role', 'public.' || target_table, 'SELECT') THEN
      RAISE EXCEPTION 'TEST_SETUP_SELECT_MISSING: %', target_table;
    END IF;
  END LOOP;
  FOREACH target_table IN ARRAY ARRAY['rescue_teams', 'provider_members',
    'team_capabilities', 'team_verification_checks', 'team_working_hours'] LOOP
    IF NOT has_table_privilege('service_role', 'public.' || target_table, 'INSERT') THEN
      RAISE EXCEPTION 'TEST_SETUP_INSERT_MISSING: %', target_table;
    END IF;
  END LOOP;
  IF NOT has_column_privilege('service_role', 'public.profiles', 'role', 'UPDATE') THEN
    RAISE EXCEPTION 'TEST_SETUP_PROFILE_ROLE_UPDATE_MISSING';
  END IF;
  FOREACH target_column IN ARRAY ARRAY['status', 'verified_by', 'verified_at'] LOOP
    IF NOT has_column_privilege('service_role', 'public.rescue_teams', target_column, 'UPDATE') THEN
      RAISE EXCEPTION 'TEST_SETUP_TEAM_UPDATE_MISSING: %', target_column;
    END IF;
  END LOOP;
END;
$setup_permissions_check$;

-- BEGIN SCHEMA VERIFICATION
-- Kiểm tra schema hiện tại sau khi áp dụng đầy đủ các migration.
-- Chỉ đọc metadata và một số bất biến dữ liệu; không thay thế test RLS bằng JWT.

DO $$
DECLARE
  table_name TEXT;
  missing_tables TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF to_regprocedure('public.api_operator_users(uuid)') IS NULL
    OR to_regprocedure('public.api_account_enabled(uuid)') IS NULL THEN
    RAISE EXCEPTION 'USER_MANAGEMENT_MIGRATION_REQUIRED';
  END IF;
  IF NOT has_function_privilege('motorescue_api','public.api_operator_users(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.api_operator_users(uuid)','EXECUTE')
    OR has_function_privilege('anon','public.api_operator_users(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'USER_DIRECTORY_PERMISSIONS_INVALID';
  END IF;
  IF to_regprocedure('public.api_operator_provider_contacts(uuid,uuid)') IS NULL
    OR NOT has_function_privilege('motorescue_api','public.api_operator_provider_contacts(uuid,uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.api_operator_provider_contacts(uuid,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.api_operator_provider_contacts(uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'ADMIN_CONTACT_DIRECTORY_PERMISSIONS_INVALID';
  END IF;
  FOREACH table_name IN ARRAY ARRAY[
    'profiles', 'rescue_teams', 'team_verification_requirements', 'team_verification_checks',
    'service_types', 'service_zones', 'provider_members', 'team_capabilities',
    'rescue_requests', 'dispatch_offers', 'quotes', 'request_status_events',
    'case_attention_flags', 'request_feedback_events', 'provider_location_checkpoints',
    'reviews', 'incident_reports', 'team_quality_alerts', 'push_devices',
    'push_delivery_receipts', 'audit_logs', 'assistant_usage_events', 'api_rate_limit_windows',
    'provider_dispatch_stats', 'dispatch_recovery_jobs', 'push_outbox',
    'user_notifications', 'support_tickets', 'support_messages', 'support_attachments', 'announcements', 'team_working_hours', 'support_contact_settings', 'notification_section_reads',
    'shop_applications', 'team_representatives', 'team_invitations', 'hidden_request_history',
    'provider_live_locations'
  ] LOOP
    IF to_regclass('public.' || table_name) IS NULL THEN
      missing_tables := array_append(missing_tables, table_name);
    END IF;
  END LOOP;

  IF cardinality(missing_tables) > 0 THEN
    RAISE EXCEPTION 'MISSING_TABLES: %', array_to_string(missing_tables, ', ');
  END IF;
END;
$$;

DO $$
DECLARE
  missing_columns TEXT;
BEGIN
  SELECT string_agg(required.table_name || '.' || required.column_name, ', ' ORDER BY 1)
  INTO missing_columns
  FROM (VALUES
    ('profiles', 'deleted_at'),
    ('rescue_teams', 'partner_reference'),
    ('rescue_teams', 'verified_by'),
    ('rescue_teams', 'verified_at'),
    ('rescue_teams', 'receiving_paused'),
    ('rescue_teams', 'working_hours_version'),
    ('provider_members', 'availability_until'),
    ('provider_members', 'departure_expires_at'),
    ('dispatch_offers', 'origin_latitude'),
    ('dispatch_offers', 'origin_longitude'),
    ('dispatch_offers', 'origin_accuracy_m'),
    ('dispatch_offers', 'availability_started_at'),
    ('team_verification_checks', 'checked_by'),
    ('team_verification_checks', 'checked_at'),
    ('provider_members', 'contact_phone_e164'),
    ('provider_members', 'location_accuracy_m'),
    ('provider_members', 'available_since'),
    ('provider_location_checkpoints', 'accuracy_m'),
    ('service_types', 'label_en'),
    ('service_types', 'description_en'),
    ('service_types', 'requires_destination'),
    ('service_types', 'matching_eta_window_seconds'),
    ('service_types', 'matching_eta_weight'),
    ('service_types', 'matching_experience_weight'),
    ('service_types', 'matching_waiting_weight'),
    ('service_types', 'matching_recent_cases_weight'),
    ('service_types', 'matching_experience_reference_cases'),
    ('service_types', 'matching_waiting_reference_seconds'),
    ('service_types', 'matching_recent_window_days'),
    ('service_types', 'matching_recent_reference_cases'),
    ('service_types', 'matching_starvation_skip_threshold'),
    ('service_types', 'matching_offer_ttl_seconds'),
    ('provider_dispatch_stats', 'consecutive_skips'),
    ('provider_dispatch_stats', 'last_offered_at'),
    ('dispatch_recovery_jobs', 'lease_id'),
    ('dispatch_recovery_jobs', 'available_at'),
    ('push_outbox', 'state'),
    ('push_outbox', 'expires_at'),
    ('push_outbox', 'lease_id'),
    ('service_zones', 'boundary'),
    ('rescue_requests', 'pickup_location'),
    ('rescue_requests', 'pickup_source'),
    ('rescue_requests', 'pickup_accuracy_m'),
    ('rescue_requests', 'assigned_provider_latitude'),
    ('rescue_requests', 'assigned_provider_longitude'),
    ('rescue_requests', 'assigned_provider_accuracy_m'),
    ('rescue_requests', 'assigned_provider_position_at'),
    ('rescue_requests', 'destination_location'),
    ('rescue_requests', 'work_type'),
    ('rescue_requests', 'cancellation_code'),
    ('rescue_requests', 'cancellation_stage'),
    ('rescue_requests', 'is_late_cancellation'),
    ('rescue_requests', 'provider_near_pickup_on_cancel'),
    ('rescue_requests', 'cancelled_by'),
    ('push_devices', 'installation_id'),
    ('push_delivery_receipts', 'push_device_id'),
    ('push_delivery_receipts', 'expo_ticket_id'),
    ('push_delivery_receipts', 'status'),
    ('push_delivery_receipts', 'next_check_at'),
    ('push_delivery_receipts', 'attempt_count'),
    ('reviews', 'team_id'),
    ('reviews', 'moderation_note'),
    ('incident_reports', 'resolution_note'),
    ('team_quality_alerts', 'review_count_checkpoint')
  ) AS required(table_name, column_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns column_info
    WHERE column_info.table_schema = 'public'
      AND column_info.table_name = required.table_name
      AND column_info.column_name = required.column_name
  );

  IF missing_columns IS NOT NULL THEN
    RAISE EXCEPTION 'MISSING_REQUIRED_COLUMNS: %', missing_columns;
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'push_delivery_receipts'
      AND column_name IN (
        'expo_push_token', 'title', 'body', 'message', 'payload', 'request_id', 'latitude', 'longitude'
      )
  ) THEN
    RAISE EXCEPTION 'PUSH_RECEIPT_SENSITIVE_COLUMN_FOUND';
  END IF;
END;
$$;

DO $$
DECLARE
  missing_indexes TEXT;
BEGIN
  SELECT string_agg(required.index_name, ', ' ORDER BY required.index_name)
  INTO missing_indexes
  FROM (VALUES
    ('rescue_requests_one_active_customer_idx'),
    ('rescue_requests_one_active_provider_idx'),
    ('rescue_requests_pickup_gix'),
    ('rescue_requests_destination_gix'),
    ('service_zones_boundary_gix'),
    ('provider_members_location_gix'),
    ('push_devices_installation_id_key'),
    ('push_delivery_receipts_pending_idx'),
    ('provider_dispatch_stats_service_skips_idx'),
    ('dispatch_offers_provider_accepted_recent_idx'),
    ('rescue_requests_provider_service_completed_idx'),
    ('dispatch_recovery_due_idx'),
    ('push_outbox_due_idx'),
    ('push_outbox_retention_idx')
  ) AS required(index_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indexrelid = to_regclass('public.' || required.index_name)
      AND i.indisvalid AND i.indisready
  );

  IF missing_indexes IS NOT NULL THEN
    RAISE EXCEPTION 'MISSING_SAFETY_INDEXES: %', missing_indexes;
  END IF;
END;
$$;

DO $$
DECLARE
  unprotected TEXT;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname)
  INTO unprotected
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND c.relname IN (
      'profiles', 'rescue_teams', 'team_verification_requirements', 'team_verification_checks',
      'service_types', 'service_zones', 'provider_members', 'team_capabilities',
      'rescue_requests', 'dispatch_offers', 'quotes', 'request_status_events',
      'case_attention_flags', 'request_feedback_events', 'provider_location_checkpoints',
      'reviews', 'incident_reports', 'team_quality_alerts', 'push_devices',
      'push_delivery_receipts', 'audit_logs', 'assistant_usage_events', 'api_rate_limit_windows',
      'provider_dispatch_stats', 'dispatch_recovery_jobs', 'push_outbox',
      'user_notifications', 'support_tickets', 'support_messages', 'support_attachments', 'announcements', 'team_working_hours', 'support_contact_settings', 'notification_section_reads',
      'shop_applications', 'team_representatives', 'team_invitations', 'hidden_request_history',
      'provider_live_locations'
    )
    AND NOT c.relrowsecurity;

  IF unprotected IS NOT NULL THEN
    RAISE EXCEPTION 'RLS_DISABLED_ON: %', unprotected;
  END IF;
END;
$$;

DO $$
DECLARE
  exposed_function TEXT;
BEGIN
  SELECT p.proname
  INTO exposed_function
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND (
      has_function_privilege('anon', p.oid, 'EXECUTE')
      OR (
        has_function_privilege('authenticated', p.oid, 'EXECUTE')
        AND p.proname NOT IN (
          'current_profile_role', 'is_dispatch_staff',
          'can_view_request', 'can_access_realtime_topic'
        )
      )
    )
  LIMIT 1;

  IF exposed_function IS NOT NULL THEN
    RAISE EXCEPTION 'UNEXPECTED_CLIENT_FUNCTION_EXECUTE: %', exposed_function;
  END IF;

  IF NOT has_function_privilege(
    'authenticated', 'public.can_access_realtime_topic(text,boolean)', 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'REALTIME_AUTH_FUNCTION_NOT_EXECUTABLE';
  END IF;
END;
$$;

DO $$
DECLARE
  role_constraint TEXT;
BEGIN
  SELECT pg_get_constraintdef(constraint_record.oid)
  INTO role_constraint
  FROM pg_constraint constraint_record
  WHERE constraint_record.conrelid = 'public.profiles'::regclass
    AND constraint_record.conname = 'profiles_role_check';

  IF role_constraint IS NULL
    OR role_constraint LIKE '%dispatcher%'
    OR role_constraint NOT LIKE '%customer%'
    OR role_constraint NOT LIKE '%provider%'
    OR role_constraint NOT LIKE '%admin%' THEN
    RAISE EXCEPTION 'UNEXPECTED_PROFILE_ROLE_CONSTRAINT: %', role_constraint;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE role NOT IN ('customer', 'provider', 'admin')
  ) THEN
    RAISE EXCEPTION 'UNEXPECTED_PROFILE_ROLE_VALUE';
  END IF;
END;
$$;

DO $$
DECLARE
  unsafe_grants TEXT;
BEGIN
  SELECT string_agg(table_name || ':' || privilege_type, ', ' ORDER BY table_name, privilege_type)
  INTO unsafe_grants
  FROM information_schema.role_table_grants
  WHERE table_schema = 'public'
    AND grantee IN ('anon', 'authenticated')
    AND table_name IN (
      'rescue_teams', 'team_verification_requirements', 'team_verification_checks',
      'service_types', 'service_zones', 'provider_members', 'team_capabilities', 'rescue_requests',
      'dispatch_offers', 'quotes', 'request_status_events', 'case_attention_flags',
      'request_feedback_events', 'provider_location_checkpoints', 'provider_live_locations', 'reviews', 'incident_reports',
      'team_quality_alerts', 'push_devices', 'push_delivery_receipts',
      'audit_logs', 'assistant_usage_events', 'api_rate_limit_windows', 'provider_dispatch_stats'
    )
    AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER');

  IF unsafe_grants IS NOT NULL THEN
    RAISE EXCEPTION 'DIRECT_BUSINESS_MUTATION_GRANTED: %', unsafe_grants;
  END IF;
END;
$$;

DO $$
DECLARE
  exposed_reads TEXT;
BEGIN
  SELECT string_agg(table_name, ', ' ORDER BY table_name)
  INTO exposed_reads
  FROM information_schema.role_table_grants
  WHERE table_schema = 'public'
    AND grantee IN ('anon', 'authenticated')
    AND privilege_type = 'SELECT'
    AND table_name IN (
      'rescue_teams', 'team_verification_requirements', 'team_verification_checks',
      'service_types', 'service_zones', 'provider_members', 'team_capabilities',
      'rescue_requests', 'dispatch_offers', 'quotes', 'request_status_events',
      'case_attention_flags', 'request_feedback_events', 'provider_location_checkpoints', 'provider_live_locations',
      'reviews', 'incident_reports', 'team_quality_alerts', 'push_devices',
      'push_delivery_receipts', 'audit_logs', 'assistant_usage_events', 'api_rate_limit_windows',
      'provider_dispatch_stats'
    );

  IF exposed_reads IS NOT NULL THEN
    RAISE EXCEPTION 'SENSITIVE_POSTGREST_READ_GRANTED: %', exposed_reads;
  END IF;
END;
$$;

DO $$
DECLARE
  missing_functions TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF to_regprocedure('public.current_profile_role()') IS NULL THEN
    missing_functions := array_append(missing_functions, 'current_profile_role');
  END IF;
  IF to_regprocedure('public.can_view_request(uuid)') IS NULL THEN
    missing_functions := array_append(missing_functions, 'can_view_request');
  END IF;
  IF to_regprocedure('public.api_accept_dispatch_offer(uuid,uuid,integer)') IS NULL THEN
    missing_functions := array_append(missing_functions, 'api_accept_dispatch_offer');
  END IF;
  IF to_regprocedure('public.api_lookup_account_by_phone(text)') IS NULL THEN
    missing_functions := array_append(missing_functions, 'api_lookup_account_by_phone');
  END IF;
  IF to_regprocedure('public.purge_expired_location_checkpoints(interval)') IS NULL THEN
    missing_functions := array_append(missing_functions, 'purge_expired_location_checkpoints');
  END IF;
  IF to_regprocedure('public.minimize_closed_request_data(interval)') IS NULL THEN
    missing_functions := array_append(missing_functions, 'minimize_closed_request_data');
  END IF;
  IF to_regprocedure('public.purge_assistant_usage_events(interval)') IS NULL THEN
    missing_functions := array_append(missing_functions, 'purge_assistant_usage_events');
  END IF;
  IF to_regprocedure('public.purge_push_delivery_receipts(interval)') IS NULL THEN
    missing_functions := array_append(missing_functions, 'purge_push_delivery_receipts');
  END IF;

  IF cardinality(missing_functions) > 0 THEN
    RAISE EXCEPTION 'MISSING_SECURITY_FUNCTIONS: %', array_to_string(missing_functions, ', ');
  END IF;
END;
$$;

DO $$
DECLARE
  exposed_rpc TEXT;
BEGIN
  SELECT p.proname
  INTO exposed_rpc
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN (
      'api_accept_dispatch_offer', 'purge_expired_location_checkpoints',
      'minimize_closed_request_data', 'purge_assistant_usage_events',
      'purge_push_delivery_receipts'
    )
    AND (
      has_function_privilege('anon', p.oid, 'EXECUTE')
      OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
    )
  LIMIT 1;

  IF exposed_rpc IS NOT NULL THEN
    RAISE EXCEPTION 'PRIVILEGED_RPC_EXPOSED_TO_CLIENT: %', exposed_rpc;
  END IF;
END;
$$;

DO $$
DECLARE
  missing_policy_tables TEXT;
BEGIN
  SELECT string_agg(required.table_name, ', ' ORDER BY required.table_name)
  INTO missing_policy_tables
  FROM (VALUES
    ('profiles'), ('rescue_teams'), ('team_verification_requirements'),
    ('team_verification_checks'), ('service_types'), ('service_zones'), ('provider_members'),
    ('team_capabilities'), ('rescue_requests'), ('dispatch_offers'), ('quotes'),
    ('request_status_events'), ('case_attention_flags'), ('request_feedback_events'),
    ('provider_location_checkpoints'), ('reviews'), ('incident_reports'), ('team_quality_alerts'),
    ('push_devices'), ('push_delivery_receipts'), ('audit_logs'), ('assistant_usage_events'),
    ('api_rate_limit_windows'), ('provider_dispatch_stats')
  ) AS required(table_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = required.table_name
  );

  IF missing_policy_tables IS NOT NULL THEN
    RAISE EXCEPTION 'TABLE_WITHOUT_POLICY: %', missing_policy_tables;
  END IF;
END;
$$;

DO $$
DECLARE
  runtime_role RECORD;
BEGIN
  SELECT rolname, rolcanlogin, rolinherit, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
  INTO runtime_role
  FROM pg_roles
  WHERE rolname = 'motorescue_api';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MOTORESCUE_API_ROLE_MISSING';
  END IF;
  IF runtime_role.rolsuper OR runtime_role.rolcreatedb OR runtime_role.rolcreaterole
    OR runtime_role.rolreplication OR NOT runtime_role.rolbypassrls
    OR NOT runtime_role.rolcanlogin OR runtime_role.rolinherit THEN
    RAISE EXCEPTION 'MOTORESCUE_API_ROLE_UNSAFE';
  END IF;
  IF has_schema_privilege('motorescue_api', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'MOTORESCUE_API_HAS_DDL_PRIVILEGE';
  END IF;
  IF NOT has_schema_privilege('motorescue_api', 'extensions', 'USAGE') THEN
    RAISE EXCEPTION 'MOTORESCUE_API_EXTENSION_USAGE_MISSING';
  END IF;
  IF NOT (
    has_table_privilege('motorescue_api', 'public.assistant_usage_events', 'SELECT')
    AND has_table_privilege('motorescue_api', 'public.assistant_usage_events', 'INSERT')
    AND has_table_privilege('motorescue_api', 'public.assistant_usage_events', 'DELETE')
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_API_ASSISTANT_GRANT_MISSING';
  END IF;
  IF NOT (
    has_table_privilege('motorescue_api', 'public.api_rate_limit_windows', 'SELECT')
    AND has_table_privilege('motorescue_api', 'public.api_rate_limit_windows', 'INSERT')
    AND has_table_privilege('motorescue_api', 'public.api_rate_limit_windows', 'UPDATE')
    AND has_table_privilege('motorescue_api', 'public.api_rate_limit_windows', 'DELETE')
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_API_RATE_LIMIT_GRANT_MISSING';
  END IF;
  IF NOT (
    has_table_privilege('motorescue_api', 'public.provider_dispatch_stats', 'SELECT')
    AND has_table_privilege('motorescue_api', 'public.provider_dispatch_stats', 'INSERT')
    AND has_table_privilege('motorescue_api', 'public.provider_dispatch_stats', 'UPDATE')
    AND has_table_privilege('motorescue_api', 'public.provider_dispatch_stats', 'DELETE')
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_API_DISPATCH_STATS_GRANT_MISSING';
  END IF;
  IF NOT (
    has_table_privilege('motorescue_api', 'public.service_types', 'SELECT')
    AND has_table_privilege('motorescue_api', 'public.service_types', 'UPDATE')
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_API_CATALOG_GRANT_MISSING';
  END IF;
  IF NOT (
    has_table_privilege('motorescue_api', 'public.team_quality_alerts', 'SELECT')
    AND has_table_privilege('motorescue_api', 'public.team_quality_alerts', 'INSERT')
    AND has_table_privilege('motorescue_api', 'public.team_quality_alerts', 'UPDATE')
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_API_QUALITY_ALERT_GRANT_MISSING';
  END IF;
  IF NOT (
    has_table_privilege('motorescue_api', 'public.push_delivery_receipts', 'SELECT')
    AND has_table_privilege('motorescue_api', 'public.push_delivery_receipts', 'INSERT')
    AND has_table_privilege('motorescue_api', 'public.push_delivery_receipts', 'UPDATE')
    AND has_table_privilege('motorescue_api', 'public.push_delivery_receipts', 'DELETE')
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_API_PUSH_RECEIPT_GRANT_MISSING';
  END IF;
  IF NOT has_table_privilege(
    'motorescue_api', 'public.team_verification_requirements', 'SELECT'
  ) OR NOT (
    has_table_privilege('motorescue_api', 'public.team_verification_checks', 'SELECT')
    AND has_table_privilege('motorescue_api', 'public.team_verification_checks', 'INSERT')
    AND has_table_privilege('motorescue_api', 'public.team_verification_checks', 'UPDATE')
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_API_PARTNER_VERIFICATION_GRANT_MISSING';
  END IF;
  IF NOT has_function_privilege(
    'motorescue_api', 'public.api_lookup_account_by_phone(text)', 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_API_ACCOUNT_LOOKUP_GRANT_MISSING';
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'provider_location_checkpoints'
      AND column_name = 'accuracy_m'
      AND is_nullable = 'YES'
  ) THEN
    RAISE EXCEPTION 'CHECKPOINT_ACCURACY_MUST_BE_REQUIRED';
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN (
        'profiles', 'rescue_teams', 'team_verification_checks',
        'provider_members', 'rescue_requests', 'audit_logs'
      )
      AND column_name IN (
        'cccd', 'citizen_id', 'driver_license', 'password', 'access_token', 'refresh_token',
        'contract_file', 'contract_path', 'identity_document_path'
      )
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_SENSITIVE_COLUMN_FOUND';
  END IF;
END;
$$;

DO $$
DECLARE
  missing_profile_count BIGINT;
BEGIN
  SELECT COUNT(*)
  INTO missing_profile_count
  FROM auth.users auth_user
  LEFT JOIN public.profiles profile ON profile.id = auth_user.id
  WHERE profile.id IS NULL;

  IF missing_profile_count > 0 THEN
    RAISE EXCEPTION 'AUTH_USERS_WITHOUT_PROFILE: %', missing_profile_count;
  END IF;

  IF (SELECT COUNT(*) FROM public.service_types WHERE code IN ('flat_tire','dead_battery','electric_battery','out_of_fuel','minor_repair','motorbike_transport')) <> 6 THEN
    RAISE EXCEPTION 'UNEXPECTED_SERVICE_CATALOG_SIZE';
  END IF;
  IF (SELECT COUNT(*) FROM public.team_verification_requirements WHERE is_active AND is_required) <> 6 THEN
    RAISE EXCEPTION 'UNEXPECTED_PARTNER_VERIFICATION_REQUIREMENTS';
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger trigger_info
    WHERE trigger_info.tgrelid = 'auth.users'::regclass
      AND trigger_info.tgname = 'on_auth_user_created'
      AND trigger_info.tgenabled IN ('O', 'A')
      AND NOT trigger_info.tgisinternal
  ) THEN
    RAISE EXCEPTION 'AUTH_PROFILE_TRIGGER_MISSING';
  END IF;

  IF to_regclass('realtime.messages') IS NULL THEN
    RAISE EXCEPTION 'REALTIME_MESSAGES_TABLE_MISSING';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'realtime' AND tablename = 'messages'
      AND policyname = 'motorescue_realtime_read'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'realtime' AND tablename = 'messages'
      AND policyname = 'motorescue_realtime_write'
  ) THEN
    RAISE EXCEPTION 'MOTORESCUE_REALTIME_POLICIES_MISSING';
  END IF;
END;
$$;

-- Hai bảng hàng đợi bật RLS nhưng cố ý không có policy client (deny-by-default).
-- Dùng effective privileges: phát hiện cả quyền qua PUBLIC hoặc role được kế thừa.
DO $$
DECLARE
  queue_name TEXT;
  client_role TEXT;
  privilege_name TEXT;
BEGIN
  FOREACH queue_name IN ARRAY ARRAY['dispatch_recovery_jobs', 'push_outbox'] LOOP
    FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
        IF has_table_privilege(client_role, 'public.' || queue_name, privilege_name) THEN
          RAISE EXCEPTION 'QUEUE_EXPOSED: %.% %', client_role, queue_name, privilege_name;
        END IF;
      END LOOP;
      IF has_any_column_privilege(client_role, 'public.' || queue_name, 'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'QUEUE_COLUMN_EXPOSED: %.%', client_role, queue_name;
      END IF;
    END LOOP;
    FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF NOT has_table_privilege('motorescue_api', 'public.' || queue_name, privilege_name) THEN
        RAISE EXCEPTION 'QUEUE_RUNTIME_GRANT_MISSING: % %', queue_name, privilege_name;
      END IF;
    END LOOP;
  END LOOP;
END;
$$;

DO $$
DECLARE
  column_name TEXT;
  trigger_name TEXT;
BEGIN
  FOREACH column_name IN ARRAY ARRAY['id', 'role', 'is_active', 'deletion_requested_at'] LOOP
    IF has_column_privilege('authenticated', 'public.profiles', column_name, 'UPDATE')
      OR has_column_privilege('anon', 'public.profiles', column_name, 'UPDATE') THEN
      RAISE EXCEPTION 'PROFILE_PRIVILEGED_COLUMN_WRITABLE: %', column_name;
    END IF;
  END LOOP;
  FOREACH trigger_name IN ARRAY ARRAY['rescue_requests_dispatch_recovery', 'rescue_requests_assignment_position', 'rescue_requests_service_area'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger t
      WHERE t.tgrelid = 'public.rescue_requests'::regclass AND t.tgname = trigger_name
        AND NOT t.tgisinternal AND t.tgenabled IN ('O', 'A')
    ) THEN
      RAISE EXCEPTION 'REQUIRED_TRIGGER_MISSING_OR_DISABLED: %', trigger_name;
    END IF;
  END LOOP;
END;
$$;

DO $$
BEGIN
  IF to_regprocedure('public.api_is_in_service_area(double precision,double precision)') IS NULL THEN
    RAISE EXCEPTION 'V9_SERVICE_COVERAGE_FUNCTION_MISSING';
  END IF;
  IF NOT has_function_privilege('motorescue_api',
    'public.api_is_in_service_area(double precision,double precision)', 'EXECUTE') THEN
    RAISE EXCEPTION 'SERVICE_COVERAGE_RUNTIME_GRANT_MISSING';
  END IF;
  IF public.api_is_in_service_area(16.180001, 108.20)
    OR public.api_is_in_service_area(15.949999, 108.20)
    OR public.api_is_in_service_area(16.06, 108.049999)
    OR public.api_is_in_service_area(16.06, 108.340001) THEN
    RAISE EXCEPTION 'SERVICE_AREA_EXCEEDS_DEMO_EXTRACT';
  END IF;
END;
$$;

DO $shop_contract$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name = 'provider_members' AND column_name = 'status' AND column_default LIKE '%pending%')
    OR position('team.base_latitude' IN pg_get_functiondef('public.capture_assignment_position()'::regprocedure)) = 0
    OR position('team.base_latitude' IN pg_get_functiondef('public.enforce_assignment_service_area()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'V10_SHOP_DISPATCH_AND_APPROVAL_MISSING';
  END IF;
END;
$shop_contract$;
DO $communication_contract$
DECLARE
  communication_table TEXT;
  client_role TEXT;
  privilege_name TEXT;
BEGIN
  FOREACH communication_table IN ARRAY ARRAY['user_notifications', 'support_tickets', 'support_messages', 'support_attachments', 'announcements'] LOOP
    FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
        IF has_table_privilege(client_role, 'public.' || communication_table, privilege_name) THEN
          RAISE EXCEPTION 'COMMUNICATION_CLIENT_GRANT: % % %', communication_table, client_role, privilege_name;
        END IF;
        IF privilege_name <> 'DELETE' THEN
          IF has_any_column_privilege(client_role, 'public.' || communication_table, privilege_name) THEN
            RAISE EXCEPTION 'COMMUNICATION_CLIENT_COLUMN_GRANT: % % %', communication_table, client_role, privilege_name;
          END IF;
        END IF;
      END LOOP;
    END LOOP;
    FOREACH privilege_name IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF communication_table = 'support_attachments' AND privilege_name = 'UPDATE' THEN
        CONTINUE;
      END IF;
      IF NOT has_table_privilege('motorescue_api', 'public.' || communication_table, privilege_name) THEN
        RAISE EXCEPTION 'COMMUNICATION_RUNTIME_GRANT_MISSING: % %', communication_table, privilege_name;
      END IF;
    END LOOP;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.incident_reports'::regclass
    AND tgname = 'incident_support_ticket' AND tgenabled IN ('O', 'A')) THEN
    RAISE EXCEPTION 'INCIDENT_SUPPORT_TRIGGER_MISSING';
  END IF;
  IF EXISTS (SELECT 1 FROM public.incident_reports r LEFT JOIN public.support_tickets t ON t.incident_id = r.id
    WHERE t.id IS NULL OR t.owner_id <> r.customer_id
      OR (r.status <> 'open' AND t.status <> r.status)) THEN
    RAISE EXCEPTION 'INCIDENT_SUPPORT_LINK_MISMATCH';
  END IF;
END;
$communication_contract$;
DO $shop_address_check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rescue_teams' AND column_name = 'base_address') THEN
    RAISE EXCEPTION 'V12_SHOP_ADDRESS_MISSING';
  END IF;
END;
$shop_address_check$;
DO $gasoline_scope_check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.service_types'::regclass
    AND conname = 'service_types_gasoline_scope' AND convalidated)
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.team_capabilities'::regclass
    AND conname = 'team_capabilities_gasoline_scope' AND convalidated)
    OR EXISTS (SELECT 1 FROM public.service_types WHERE code = 'electric_battery' AND is_active)
    OR EXISTS (SELECT 1 FROM public.team_capabilities WHERE service_code = 'electric_battery' AND is_active) THEN
    RAISE EXCEPTION 'V13_GASOLINE_SCOPE_MISSING';
  END IF;
END;
$gasoline_scope_check$;
DO $$
DECLARE function_name TEXT; trigger_name TEXT; role_name TEXT;
BEGIN
  FOREACH function_name IN ARRAY ARRAY[
    'public.api_team_receiving_until(uuid,timestamp with time zone)',
    'public.api_provider_receiving_until(uuid,timestamp with time zone)',
    'public.api_offer_is_receivable(uuid,timestamp with time zone)'
  ] LOOP
    IF to_regprocedure(function_name) IS NULL
      OR NOT has_function_privilege('motorescue_api', function_name, 'EXECUTE') THEN
      RAISE EXCEPTION 'V14_WORKING_HOURS_FUNCTION_MISSING: %', function_name;
    END IF;
  END LOOP;
  FOREACH trigger_name IN ARRAY ARRAY['provider_availability_hours', 'dispatch_offer_hours'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgname = trigger_name
      AND t.tgrelid IN ('public.provider_members'::regclass, 'public.dispatch_offers'::regclass)
      AND NOT t.tgisinternal AND t.tgenabled IN ('O', 'A')) THEN
      RAISE EXCEPTION 'V14_WORKING_HOURS_TRIGGER_MISSING: %', trigger_name;
    END IF;
  END LOOP;
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF has_table_privilege(role_name, 'public.team_working_hours', 'SELECT,INSERT,UPDATE,DELETE') THEN
      RAISE EXCEPTION 'WORKING_HOURS_CLIENT_ACCESS';
    END IF;
  END LOOP;
  IF NOT has_table_privilege('motorescue_api', 'public.team_working_hours', 'SELECT')
    OR NOT has_table_privilege('motorescue_api', 'public.team_working_hours', 'INSERT')
    OR NOT has_table_privilege('motorescue_api', 'public.team_working_hours', 'UPDATE')
    OR NOT has_table_privilege('motorescue_api', 'public.team_working_hours', 'DELETE') THEN
    RAISE EXCEPTION 'WORKING_HOURS_RUNTIME_GRANT_MISSING';
  END IF;
END;
$$;

DO $$
DECLARE table_name TEXT; role_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['shop_applications','team_representatives','team_invitations'] LOOP
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF has_table_privilege(role_name, 'public.' || table_name, 'SELECT,INSERT,UPDATE,DELETE') THEN
        RAISE EXCEPTION 'PARTNER_TABLE_EXPOSED: % %', table_name, role_name;
      END IF;
    END LOOP;
    IF NOT has_table_privilege('motorescue_api', 'public.' || table_name, 'SELECT')
      OR NOT has_table_privilege('motorescue_api', 'public.' || table_name, 'INSERT')
      OR NOT has_table_privilege('motorescue_api', 'public.' || table_name, 'UPDATE') THEN
      RAISE EXCEPTION 'PARTNER_RUNTIME_GRANT_MISSING: %', table_name;
    END IF;
  END LOOP;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name = 'rescue_requests' AND column_name = 'base_price_vnd') THEN
    RAISE EXCEPTION 'BASE_PRICE_COLUMN_MISSING';
  END IF;
  IF to_regprocedure('public.api_customer_provider_cooldown(uuid,uuid,timestamp with time zone)') IS NULL THEN
    RAISE EXCEPTION 'CUSTOMER_PROVIDER_COOLDOWN_MISSING';
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='group_admin_rescue_notification' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'ADMIN_CASE_NOTIFICATION_GROUPING_MISSING';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_notifications n JOIN public.profiles p ON p.id=n.user_id
    WHERE p.role='admin' AND n.target_type='rescue' GROUP BY n.user_id,n.target_id HAVING COUNT(*)>1) THEN
    RAISE EXCEPTION 'DUPLICATE_ADMIN_CASE_NOTIFICATIONS';
  END IF;
END $$;
DO $customer_contact_contract$
BEGIN
  IF to_regprocedure('public.api_customer_case_phone(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'V18_CUSTOMER_CONTACT_MISSING';
  END IF;
  IF NOT has_function_privilege('motorescue_api', 'public.api_customer_case_phone(uuid,uuid)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.api_customer_case_phone(uuid,uuid)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.api_customer_case_phone(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'V18_CUSTOMER_CONTACT_GRANTS_INVALID';
  END IF;
END;
$customer_contact_contract$;
DO $personal_history_contract$
BEGIN
  IF to_regclass('public.hidden_request_history') IS NULL THEN RAISE EXCEPTION 'V19_HISTORY_MISSING'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.hidden_request_history'::regclass)
    OR has_table_privilege('anon','public.hidden_request_history','SELECT')
    OR has_table_privilege('authenticated','public.hidden_request_history','SELECT')
    OR has_table_privilege('authenticated','public.hidden_request_history','INSERT')
    OR NOT has_table_privilege('motorescue_api','public.hidden_request_history','SELECT')
    OR NOT has_table_privilege('motorescue_api','public.hidden_request_history','INSERT')
    OR NOT has_table_privilege('motorescue_api','public.service_types','INSERT') THEN
    RAISE EXCEPTION 'V19_HISTORY_GRANTS_INVALID';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_notifications' AND column_name='deleted_at')
    OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='announcements' AND column_name='withdrawn_at')
    OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='announcements' AND column_name='version') THEN
    RAISE EXCEPTION 'V19_NOTIFICATION_COLUMNS_MISSING';
  END IF;
END;
$personal_history_contract$;
SELECT 'Schema/security checks passed; JWT and end-to-end tests still required' AS result;

DO $$
BEGIN
  IF to_regprocedure('public.account_contact_phone(uuid)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'rescue_require_customer_contact' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'EMAIL_ACCOUNT_CONTACT_SCHEMA_MISSING';
  END IF;
  IF has_function_privilege('authenticated','public.account_contact_phone(uuid)','EXECUTE')
     OR has_function_privilege('anon','public.account_contact_phone(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'ACCOUNT_CONTACT_PHONE_PRIVACY_VIOLATION';
  END IF;
END $$;

-- END SCHEMA VERIFICATION

COMMIT;

SELECT 'Database initialized through V5; schema/security checks passed. Optional: 02_seed_demo_teams.sql' AS result;
