-- =============================================================================
-- TrayTrack: Complete PostgreSQL / Supabase Schema Migration (0001)
-- Single source of truth for multi-tenant restaurant intelligence & waste ops
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- =============================================================================
-- 1. AUTHENTICATION AND ORGANIZATION
-- =============================================================================

-- 1. profiles (mirrors auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  phone TEXT,
  default_restaurant_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. restaurants
CREATE TABLE public.restaurants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  cuisine_type TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  currency TEXT NOT NULL DEFAULT 'USD',
  address TEXT,
  city TEXT,
  country TEXT,
  seating_capacity INTEGER CHECK (seating_capacity IS NULL OR seating_capacity >= 0),
  monthly_waste_target_kg NUMERIC(12, 3) NOT NULL DEFAULT 150.000,
  co2e_factor_kg_per_kg_waste NUMERIC(8, 4) NOT NULL DEFAULT 2.5000,
  co2e_factor_source TEXT NOT NULL DEFAULT 'EPA WARM / FAO Food Wastage Footprint (configurable)',
  co2e_factor_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD CONSTRAINT fk_profiles_default_restaurant
  FOREIGN KEY (default_restaurant_id) REFERENCES public.restaurants(id) ON DELETE SET NULL;

-- 3. restaurant_members
CREATE TABLE public.restaurant_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'chef', 'kitchen_staff', 'inventory_manager')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, user_id)
);

-- =============================================================================
-- 2. MENU MANAGEMENT & INGREDIENTS
-- =============================================================================

-- 4. menu_categories
CREATE TABLE public.menu_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, name)
);

-- 5. menu_items
CREATE TABLE public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.menu_categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  sku TEXT,
  description TEXT,
  selling_price NUMERIC(10, 2) NOT NULL CHECK (selling_price >= 0),
  standard_serving_grams NUMERIC(10, 2) CHECK (standard_serving_grams IS NULL OR standard_serving_grams > 0),
  standard_servings_per_batch INTEGER NOT NULL DEFAULT 1 CHECK (standard_servings_per_batch > 0),
  prep_time_minutes INTEGER CHECK (prep_time_minutes IS NULL OR prep_time_minutes >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, name)
);

-- 6. ingredients
CREATE TABLE public.ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  unit TEXT NOT NULL CHECK (unit IN ('kg', 'g', 'l', 'ml', 'pcs', 'bunch', 'pack')),
  unit_cost NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  par_level NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (par_level >= 0),
  safety_stock NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (safety_stock >= 0),
  shelf_life_days INTEGER CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
  storage_type TEXT NOT NULL DEFAULT 'dry' CHECK (storage_type IN ('dry', 'chilled', 'frozen', 'ambient')),
  supplier_name TEXT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, name)
);

-- 7. menu_item_ingredients (bill of materials per menu item)
CREATE TABLE public.menu_item_ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  quantity_per_serving NUMERIC(12, 4) NOT NULL CHECK (quantity_per_serving > 0),
  unit TEXT NOT NULL CHECK (unit IN ('kg', 'g', 'l', 'ml', 'pcs', 'bunch', 'pack')),
  prep_loss_factor NUMERIC(5, 4) NOT NULL DEFAULT 0 CHECK (prep_loss_factor >= 0 AND prep_loss_factor < 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (menu_item_id, ingredient_id)
);

-- =============================================================================
-- 3. INVENTORY
-- =============================================================================

-- 8. inventory
CREATE TABLE public.inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  quantity_on_hand NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  incoming_order_quantity NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (incoming_order_quantity >= 0),
  unit TEXT NOT NULL CHECK (unit IN ('kg', 'g', 'l', 'ml', 'pcs', 'bunch', 'pack')),
  nearest_expiry_date DATE,
  last_restocked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, ingredient_id)
);

-- 9. inventory_transactions
CREATE TABLE public.inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('purchase', 'usage', 'waste', 'adjustment', 'return', 'transfer')),
  quantity_delta NUMERIC(12, 4) NOT NULL,
  quantity_after NUMERIC(12, 4) NOT NULL CHECK (quantity_after >= 0),
  unit_cost_snapshot NUMERIC(12, 4) NOT NULL DEFAULT 0,
  reference_type TEXT,
  reference_id UUID,
  notes TEXT,
  performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. stock_adjustments
CREATE TABLE public.stock_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  previous_quantity NUMERIC(12, 4) NOT NULL,
  new_quantity NUMERIC(12, 4) NOT NULL CHECK (new_quantity >= 0),
  reason TEXT NOT NULL CHECK (reason IN ('recount', 'spoilage', 'damage', 'received_stock', 'prep_correction', 'other')),
  notes TEXT,
  adjusted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =============================================================================
-- 4. MEAL OPERATIONS & WASTE MANAGEMENT
-- =============================================================================

-- 11. meal_records
CREATE TABLE public.meal_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE RESTRICT,
  service_date DATE NOT NULL,
  meal_period TEXT NOT NULL DEFAULT 'all_day' CHECK (meal_period IN ('breakfast', 'lunch', 'dinner', 'all_day')),
  quantity_prepared INTEGER NOT NULL DEFAULT 0 CHECK (quantity_prepared >= 0),
  quantity_sold INTEGER NOT NULL DEFAULT 0 CHECK (quantity_sold >= 0),
  revenue_total NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (revenue_total >= 0),
  is_holiday BOOLEAN NOT NULL DEFAULT false,
  special_event TEXT,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. waste_images (created before waste_records so waste_records can reference it)
CREATE TABLE public.waste_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  annotated_storage_path TEXT,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
  detection_status TEXT NOT NULL DEFAULT 'queued' CHECK (detection_status IN ('queued', 'processing', 'completed', 'failed')),
  detected_food_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  food_category TEXT,
  estimated_leftover_percentage NUMERIC(5, 2) CHECK (estimated_leftover_percentage IS NULL OR (estimated_leftover_percentage >= 0 AND estimated_leftover_percentage <= 100)),
  estimated_weight_grams NUMERIC(10, 2) CHECK (estimated_weight_grams IS NULL OR estimated_weight_grams >= 0),
  confidence_score NUMERIC(5, 4) CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
  detection_method TEXT,
  uncertainty_notes TEXT,
  requires_human_verification BOOLEAN NOT NULL DEFAULT true,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. waste_records
CREATE TABLE public.waste_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE SET NULL,
  ingredient_id UUID REFERENCES public.ingredients(id) ON DELETE SET NULL,
  waste_image_id UUID REFERENCES public.waste_images(id) ON DELETE SET NULL,
  waste_category TEXT NOT NULL CHECK (waste_category IN ('plate_leftover', 'prep_trim', 'spoilage', 'overproduction', 'burnt_or_damaged', 'expired')),
  quantity_wasted_kg NUMERIC(12, 4) NOT NULL CHECK (quantity_wasted_kg >= 0),
  estimated_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (estimated_cost >= 0),
  servings_wasted NUMERIC(10, 2),
  meal_period TEXT NOT NULL DEFAULT 'all_day' CHECK (meal_period IN ('breakfast', 'lunch', 'dinner', 'all_day')),
  reason_notes TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai_vision_verified', 'inventory_spoilage')),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 14. preparation_plans
CREATE TABLE public.preparation_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  plan_date DATE NOT NULL,
  meal_period TEXT NOT NULL DEFAULT 'all_day' CHECK (meal_period IN ('breakfast', 'lunch', 'dinner', 'all_day')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_approval', 'approved', 'in_progress', 'completed', 'rejected')),
  optimization_notes TEXT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, plan_date, meal_period)
);

-- 15. preparation_plan_items
CREATE TABLE public.preparation_plan_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  preparation_plan_id UUID NOT NULL REFERENCES public.preparation_plans(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE RESTRICT,
  predicted_demand_servings NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (predicted_demand_servings >= 0),
  recommended_prep_servings INTEGER NOT NULL CHECK (recommended_prep_servings >= 0),
  approved_prep_servings INTEGER CHECK (approved_prep_servings IS NULL OR approved_prep_servings >= 0),
  actual_prepared_servings INTEGER CHECK (actual_prepared_servings IS NULL OR actual_prepared_servings >= 0),
  actual_served_servings INTEGER CHECK (actual_served_servings IS NULL OR actual_served_servings >= 0),
  expected_leftover_risk TEXT NOT NULL DEFAULT 'low' CHECK (expected_leftover_risk IN ('low', 'medium', 'high')),
  is_checked BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (preparation_plan_id, menu_item_id)
);

-- =============================================================================
-- 5. AI AND PREDICTIONS
-- =============================================================================

-- 16. demand_forecasts
CREATE TABLE public.demand_forecasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  horizon_days INTEGER NOT NULL CHECK (horizon_days IN (7, 14, 30)),
  model_name TEXT NOT NULL DEFAULT 'xgboost_demand_v1',
  model_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  ai_summary TEXT,
  insufficient_data BOOLEAN NOT NULL DEFAULT false,
  data_points_used INTEGER NOT NULL DEFAULT 0,
  generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 17. forecast_results
CREATE TABLE public.forecast_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  demand_forecast_id UUID NOT NULL REFERENCES public.demand_forecasts(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  forecast_date DATE NOT NULL,
  predicted_servings NUMERIC(10, 2) NOT NULL CHECK (predicted_servings >= 0),
  lower_bound_servings NUMERIC(10, 2) CHECK (lower_bound_servings IS NULL OR lower_bound_servings >= 0),
  upper_bound_servings NUMERIC(10, 2) CHECK (upper_bound_servings IS NULL OR upper_bound_servings >= 0),
  confidence_score NUMERIC(5, 4) CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (demand_forecast_id, menu_item_id, forecast_date)
);

-- 18. ai_recommendations
CREATE TABLE public.ai_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('inventory', 'waste_reduction', 'demand', 'menu', 'anomaly', 'cost', 'sustainability')),
  description TEXT NOT NULL,
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  recommendation TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('critical', 'high', 'medium', 'low')),
  confidence NUMERIC(5, 4) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  estimated_impact TEXT,
  estimated_financial_impact NUMERIC(12, 2),
  required_approval BOOLEAN NOT NULL DEFAULT true,
  source_module TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'approved', 'rejected', 'completed')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 19. ai_conversations
CREATE TABLE public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Conversation',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 20. ai_messages
CREATE TABLE public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  tool_calls JSONB DEFAULT '[]'::jsonb,
  structured_data JSONB,
  model_id TEXT,
  token_usage JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 21. ai_analysis_jobs
CREATE TABLE public.ai_analysis_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('vision_detection', 'demand_forecast', 'anomaly_detection', 'prep_optimization', 'insights_generation', 'report_generation')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  input_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_payload JSONB,
  error_message TEXT,
  requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 22. anomaly_events
CREATE TABLE public.anomaly_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  anomaly_category TEXT NOT NULL CHECK (anomaly_category IN ('waste_spike', 'ingredient_usage_spike', 'menu_performance_shift', 'abnormal_stock_adjustment', 'prep_vs_served_gap')),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE SET NULL,
  ingredient_id UUID REFERENCES public.ingredients(id) ON DELETE SET NULL,
  affected_entity_name TEXT NOT NULL,
  actual_measurement NUMERIC(12, 4) NOT NULL,
  expected_baseline NUMERIC(12, 4) NOT NULL,
  deviation_pct NUMERIC(8, 2) NOT NULL,
  unit TEXT NOT NULL DEFAULT 'kg',
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  explanation TEXT NOT NULL,
  suggested_investigation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 23. ai_decision_logs
CREATE TABLE public.ai_decision_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  recommendation_id UUID NOT NULL REFERENCES public.ai_recommendations(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('approved', 'rejected', 'marked_review', 'marked_completed')),
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes TEXT,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =============================================================================
-- 6. REPORTING, NOTIFICATIONS, SUSTAINABILITY & AUDIT
-- =============================================================================

-- 24. reports
CREATE TABLE public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  report_type TEXT NOT NULL CHECK (report_type IN ('daily_waste', 'weekly_waste', 'monthly_waste', 'ingredient_usage', 'inventory', 'menu_performance', 'financial_loss', 'sustainability')),
  title TEXT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_summary TEXT,
  recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 25. notifications
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('inventory_alert', 'anomaly_alert', 'ai_recommendation', 'job_completed', 'prep_plan', 'system')),
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  action_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 26. sustainability_metrics
CREATE TABLE public.sustainability_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  metric_month DATE NOT NULL,
  total_waste_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
  baseline_waste_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
  food_saved_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
  estimated_co2e_avoided_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
  estimated_water_saved_liters NUMERIC(14, 2) NOT NULL DEFAULT 0,
  target_waste_kg NUMERIC(12, 3) NOT NULL DEFAULT 150.000,
  conversion_factor_co2e NUMERIC(8, 4) NOT NULL DEFAULT 2.5000,
  conversion_factor_source TEXT NOT NULL DEFAULT 'EPA WARM / FAO Food Wastage Footprint',
  is_estimated BOOLEAN NOT NULL DEFAULT true,
  ai_trend_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, metric_month)
);

-- 27. audit_logs
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =============================================================================
-- INDEXES FOR PERFORMANCE & TENANT ISOLATION QUERIES
-- =============================================================================

CREATE INDEX idx_restaurant_members_user ON public.restaurant_members(user_id);
CREATE INDEX idx_restaurant_members_rest ON public.restaurant_members(restaurant_id);
CREATE INDEX idx_menu_items_rest ON public.menu_items(restaurant_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_ingredients_rest ON public.ingredients(restaurant_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_inventory_rest ON public.inventory(restaurant_id);
CREATE INDEX idx_inventory_tx_rest_created ON public.inventory_transactions(restaurant_id, created_at DESC);
CREATE INDEX idx_meal_records_rest_date ON public.meal_records(restaurant_id, service_date DESC);
CREATE INDEX idx_waste_records_rest_recorded ON public.waste_records(restaurant_id, recorded_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_waste_images_rest_created ON public.waste_images(restaurant_id, created_at DESC);
CREATE INDEX idx_prep_plans_rest_date ON public.preparation_plans(restaurant_id, plan_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_demand_forecasts_rest_created ON public.demand_forecasts(restaurant_id, created_at DESC);
CREATE INDEX idx_forecast_results_forecast_date ON public.forecast_results(demand_forecast_id, forecast_date);
CREATE INDEX idx_ai_recommendations_rest_status ON public.ai_recommendations(restaurant_id, status, created_at DESC);
CREATE INDEX idx_ai_conversations_rest_user ON public.ai_conversations(restaurant_id, user_id, updated_at DESC);
CREATE INDEX idx_ai_messages_conv_created ON public.ai_messages(conversation_id, created_at ASC);
CREATE INDEX idx_ai_jobs_rest_status ON public.ai_analysis_jobs(restaurant_id, status, created_at DESC);
CREATE INDEX idx_anomaly_events_rest_detected ON public.anomaly_events(restaurant_id, detected_at DESC);
CREATE INDEX idx_reports_rest_created ON public.reports(restaurant_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_notifications_rest_read ON public.notifications(restaurant_id, is_read, created_at DESC);
CREATE INDEX idx_audit_logs_rest_created ON public.audit_logs(restaurant_id, created_at DESC);

-- =============================================================================
-- TRIGGERS FOR updated_at ON ALL TABLES
-- =============================================================================

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles', 'restaurants', 'restaurant_members', 'menu_categories',
    'menu_items', 'ingredients', 'menu_item_ingredients', 'inventory',
    'inventory_transactions', 'stock_adjustments', 'meal_records',
    'waste_images', 'waste_records', 'preparation_plans',
    'preparation_plan_items', 'demand_forecasts', 'forecast_results',
    'ai_recommendations', 'ai_conversations', 'ai_messages',
    'ai_analysis_jobs', 'anomaly_events', 'ai_decision_logs',
    'reports', 'notifications', 'sustainability_metrics', 'audit_logs'
  ]
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- =============================================================================
-- AUTH USER PROFILE SYNC TRIGGER
-- =============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
