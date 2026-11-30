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
