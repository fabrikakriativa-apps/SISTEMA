BEGIN;
SELECT set_config('request.jwt.claim.sub',(SELECT user_id::text FROM public.memberships WHERE organization_id='0e398095-cc22-421b-ae34-7bf0df8ad7b2' AND active AND role='admin' LIMIT 1),true);
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'role','authenticated')::text,true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE org uuid:='0e398095-cc22-421b-ae34-7bf0df8ad7b2';doc public.budgets;lead public.sales_opportunities;created public.orders;again public.orders;rejected boolean;
BEGIN
 SELECT * INTO doc FROM public.budgets WHERE organization_id=org AND display_number='ORC-2026-000301';
 SELECT * INTO lead FROM public.sales_opportunities WHERE organization_id=org AND budget_id=doc.id AND archived_at IS NULL;
 IF doc.status<>'sent' OR lead.client_id IS NULL OR lead.client_id=doc.client_id THEN RAISE EXCEPTION 'Expected separate contact/customer fixture';END IF;
 created:=public.approve_budget_and_create_order(org,doc.id);
 IF created.client_id<>doc.client_id OR created.total<>3430 THEN RAISE EXCEPTION 'Order customer or total changed';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.sales_opportunities WHERE id=lead.id AND client_id=lead.client_id AND budget_id=doc.id AND stage='won') THEN RAISE EXCEPTION 'Contact/link lost';END IF;
 again:=public.approve_budget_and_create_order(org,doc.id);
 IF again.id<>created.id OR (SELECT count(*) FROM public.orders WHERE organization_id=org AND budget_id=doc.id AND status<>'cancelled')<>1 THEN RAISE EXCEPTION 'Duplicate order';END IF;
 rejected:=false;
 BEGIN UPDATE public.sales_opportunities SET client_id=(SELECT id FROM public.clients WHERE organization_id=org AND id NOT IN (doc.client_id,lead.client_id) LIMIT 1) WHERE id=lead.id;EXCEPTION WHEN OTHERS THEN rejected:=true;END;
 IF NOT rejected THEN RAISE EXCEPTION 'Unrelated contact substitution accepted';END IF;
 rejected:=false;
 BEGIN UPDATE public.sales_opportunities SET related_budget_ids=array[gen_random_uuid()] WHERE id=lead.id;EXCEPTION WHEN OTHERS THEN rejected:=true;END;
 IF NOT rejected THEN RAISE EXCEPTION 'Invalid document link accepted';END IF;
END $test$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
SELECT 'PASS: approval, separate contact and customer retained, total preserved, idempotency, invalid links blocked' AS result;
ROLLBACK;
