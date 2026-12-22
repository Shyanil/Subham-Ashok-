-- Apply before deploying the updated landing page and PHP handler.
-- Keep the previous options valid for historical leads and cached pages.
BEGIN;
ALTER TABLE public.subham_ashok_heights_leads
    DROP CONSTRAINT IF EXISTS subham_ashok_configuration_budget;
ALTER TABLE public.subham_ashok_heights_leads
    ADD CONSTRAINT subham_ashok_configuration_budget CHECK (
        configuration IS NOT NULL AND budget IS NOT NULL AND (
            (configuration = '2 BHK' AND budget IN ('Starting at ₹65 Lakh', 'Starting at ₹62 Lakh')) OR
            (configuration = '3 BHK' AND budget IN ('₹94 Lakh – ₹1.23 Crore', 'Starting at ₹91 Lakh')) OR
            (configuration = '4 BHK' AND budget IN ('₹1.31 Crore', 'Starting at ₹1.26 Crore')) OR
            (configuration = 'Penthouse' AND budget IN ('Price on request', 'Starting at ₹1.15 Crore'))
        )
    ) NOT VALID;
COMMIT;
