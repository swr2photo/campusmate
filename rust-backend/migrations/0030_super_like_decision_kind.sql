-- Allow 'super_like' in decisions.kind
ALTER TABLE decisions 
DROP CONSTRAINT IF EXISTS decisions_kind_check,
ADD CONSTRAINT decisions_kind_check CHECK (kind = ANY (ARRAY['like'::text, 'super_like'::text, 'skip'::text]));
