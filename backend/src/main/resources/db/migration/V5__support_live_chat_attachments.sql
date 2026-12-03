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
