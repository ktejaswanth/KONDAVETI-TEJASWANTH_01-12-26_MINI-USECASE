-- =============================================================================
-- TrayTrack: Row-Level Security (RLS), Storage & Realtime Migration (0002)
-- Idempotent: safe to run or re-run in Supabase SQL Editor
-- =============================================================================

-- Security definer helpers (avoid recursive RLS evaluation on restaurant_members)
CREATE OR REPLACE FUNCTION public.is_restaurant_member(p_restaurant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.restaurant_members rm
    WHERE rm.restaurant_id = p_restaurant_id
      AND rm.user_id = auth.uid()
      AND rm.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_restaurant_role(p_restaurant_id UUID, p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.restaurant_members rm
    WHERE rm.restaurant_id = p_restaurant_id
      AND rm.user_id = auth.uid()
      AND rm.status = 'active'
      AND rm.role = ANY(p_roles)
  );
$$;

-- Enable RLS on all 27 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waste_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waste_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preparation_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preparation_plan_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demand_forecasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forecast_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_analysis_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anomaly_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_decision_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sustainability_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 1. profiles
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_self_or_teammate ON public.profiles;
CREATE POLICY profiles_select_self_or_teammate ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.restaurant_members rm_me
      JOIN public.restaurant_members rm_other ON rm_me.restaurant_id = rm_other.restaurant_id
      WHERE rm_me.user_id = auth.uid()
        AND rm_me.status = 'active'
        AND rm_other.user_id = profiles.id
    )
  );

DROP POLICY IF EXISTS profiles_insert_self ON public.profiles;
CREATE POLICY profiles_insert_self ON public.profiles
  FOR INSERT WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- -----------------------------------------------------------------------------
-- 2. restaurants
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS restaurants_select_member ON public.restaurants;
CREATE POLICY restaurants_select_member ON public.restaurants
  FOR SELECT USING (
    deleted_at IS NULL AND (owner_id = auth.uid() OR public.is_restaurant_member(id))
  );

DROP POLICY IF EXISTS restaurants_insert_owner ON public.restaurants;
CREATE POLICY restaurants_insert_owner ON public.restaurants
  FOR INSERT WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS restaurants_update_admin ON public.restaurants;
CREATE POLICY restaurants_update_admin ON public.restaurants
  FOR UPDATE USING (
    owner_id = auth.uid() OR public.has_restaurant_role(id, ARRAY['owner', 'manager'])
  )
  WITH CHECK (
    owner_id = auth.uid() OR public.has_restaurant_role(id, ARRAY['owner', 'manager'])
  );

-- -----------------------------------------------------------------------------
-- 3. restaurant_members
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS members_select_tenant ON public.restaurant_members;
CREATE POLICY members_select_tenant ON public.restaurant_members
  FOR SELECT USING (public.is_restaurant_member(restaurant_id) OR user_id = auth.uid());

DROP POLICY IF EXISTS members_insert_admin_or_bootstrap ON public.restaurant_members;
CREATE POLICY members_insert_admin_or_bootstrap ON public.restaurant_members
  FOR INSERT WITH CHECK (
    public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager'])
    OR (
      user_id = auth.uid()
      AND role = 'owner'
      AND EXISTS (
        SELECT 1 FROM public.restaurants r WHERE r.id = restaurant_id AND r.owner_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS members_update_admin ON public.restaurant_members;
CREATE POLICY members_update_admin ON public.restaurant_members
  FOR UPDATE USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS members_delete_owner ON public.restaurant_members;
CREATE POLICY members_delete_owner ON public.restaurant_members
  FOR DELETE USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

-- -----------------------------------------------------------------------------
-- Standard tenant-isolated CRUD policies for operational tables
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'menu_categories', 'menu_items', 'ingredients', 'menu_item_ingredients',
    'inventory', 'inventory_transactions', 'stock_adjustments', 'meal_records',
    'waste_images', 'waste_records', 'preparation_plans', 'preparation_plan_items',
    'demand_forecasts', 'forecast_results', 'ai_recommendations',
    'ai_analysis_jobs', 'anomaly_events', 'ai_decision_logs',
    'reports', 'sustainability_metrics'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_select_tenant ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_select_tenant ON public.%I FOR SELECT USING (public.is_restaurant_member(restaurant_id));',
      tbl, tbl
    );
    EXECUTE format('DROP POLICY IF EXISTS %I_insert_tenant ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_insert_tenant ON public.%I FOR INSERT WITH CHECK (public.is_restaurant_member(restaurant_id));',
      tbl, tbl
    );
    EXECUTE format('DROP POLICY IF EXISTS %I_update_tenant ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_update_tenant ON public.%I FOR UPDATE USING (public.is_restaurant_member(restaurant_id)) WITH CHECK (public.is_restaurant_member(restaurant_id));',
      tbl, tbl
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS menu_categories_delete_admin ON public.menu_categories;
CREATE POLICY menu_categories_delete_admin ON public.menu_categories
  FOR DELETE USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager', 'chef']));

DROP POLICY IF EXISTS menu_item_ingredients_delete_admin ON public.menu_item_ingredients;
CREATE POLICY menu_item_ingredients_delete_admin ON public.menu_item_ingredients
  FOR DELETE USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager', 'chef']));

-- -----------------------------------------------------------------------------
-- AI Conversations & Messages
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS ai_conversations_select_own ON public.ai_conversations;
CREATE POLICY ai_conversations_select_own ON public.ai_conversations
  FOR SELECT USING (public.is_restaurant_member(restaurant_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS ai_conversations_insert_own ON public.ai_conversations;
CREATE POLICY ai_conversations_insert_own ON public.ai_conversations
  FOR INSERT WITH CHECK (public.is_restaurant_member(restaurant_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS ai_conversations_update_own ON public.ai_conversations;
CREATE POLICY ai_conversations_update_own ON public.ai_conversations
  FOR UPDATE USING (public.is_restaurant_member(restaurant_id) AND user_id = auth.uid())
  WITH CHECK (public.is_restaurant_member(restaurant_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS ai_conversations_delete_own ON public.ai_conversations;
CREATE POLICY ai_conversations_delete_own ON public.ai_conversations
  FOR DELETE USING (public.is_restaurant_member(restaurant_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS ai_messages_select_own ON public.ai_messages;
CREATE POLICY ai_messages_select_own ON public.ai_messages
  FOR SELECT USING (
    public.is_restaurant_member(restaurant_id)
    AND EXISTS (
      SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS ai_messages_insert_own ON public.ai_messages;
CREATE POLICY ai_messages_insert_own ON public.ai_messages
  FOR INSERT WITH CHECK (
    public.is_restaurant_member(restaurant_id)
    AND EXISTS (
      SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- Notifications
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS notifications_select_tenant ON public.notifications;
CREATE POLICY notifications_select_tenant ON public.notifications
  FOR SELECT USING (
    public.is_restaurant_member(restaurant_id)
    AND (user_id IS NULL OR user_id = auth.uid())
  );

DROP POLICY IF EXISTS notifications_insert_tenant ON public.notifications;
CREATE POLICY notifications_insert_tenant ON public.notifications
  FOR INSERT WITH CHECK (public.is_restaurant_member(restaurant_id));

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE USING (
    public.is_restaurant_member(restaurant_id)
    AND (user_id IS NULL OR user_id = auth.uid())
  )
  WITH CHECK (
    public.is_restaurant_member(restaurant_id)
    AND (user_id IS NULL OR user_id = auth.uid())
  );

-- -----------------------------------------------------------------------------
-- Audit logs
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_logs_select_admin ON public.audit_logs;
CREATE POLICY audit_logs_select_admin ON public.audit_logs
  FOR SELECT USING (public.has_restaurant_role(restaurant_id, ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS audit_logs_insert_tenant ON public.audit_logs;
CREATE POLICY audit_logs_insert_tenant ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_restaurant_member(restaurant_id));

-- =============================================================================
-- SUPABASE STORAGE BUCKET FOR WASTE IMAGES (Private, Signed URLs only)
-- =============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'waste-images',
  'waste-images',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS storage_waste_images_select ON storage.objects;
CREATE POLICY storage_waste_images_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'waste-images'
    AND public.is_restaurant_member((storage.foldername(name))[1]::uuid)
  );

DROP POLICY IF EXISTS storage_waste_images_insert ON storage.objects;
CREATE POLICY storage_waste_images_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'waste-images'
    AND public.is_restaurant_member((storage.foldername(name))[1]::uuid)
  );

DROP POLICY IF EXISTS storage_waste_images_delete ON storage.objects;
CREATE POLICY storage_waste_images_delete ON storage.objects
  FOR DELETE USING (
    bucket_id = 'waste-images'
    AND public.has_restaurant_role((storage.foldername(name))[1]::uuid, ARRAY['owner', 'manager'])
  );

-- =============================================================================
-- SUPABASE REALTIME PUBLICATION (Idempotent)
-- =============================================================================
DO $$
DECLARE
  rt_tbl TEXT;
BEGIN
  FOREACH rt_tbl IN ARRAY ARRAY[
    'waste_records', 'inventory', 'notifications',
    'ai_analysis_jobs', 'ai_recommendations', 'preparation_plans'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = rt_tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', rt_tbl);
    END IF;
  END LOOP;
END $$;
