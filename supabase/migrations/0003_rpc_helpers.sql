-- =============================================================================
-- TrayTrack: Transactional RPC Helpers (0003)
-- Atomic multi-table operations protected by auth.uid() membership checks
-- =============================================================================

-- Create a restaurant and immediately assign creator as active owner
CREATE OR REPLACE FUNCTION public.create_restaurant_with_owner(
  p_name TEXT,
  p_cuisine_type TEXT DEFAULT NULL,
  p_timezone TEXT DEFAULT 'UTC',
  p_currency TEXT DEFAULT 'USD',
  p_city TEXT DEFAULT NULL,
  p_country TEXT DEFAULT NULL,
  p_seating_capacity INTEGER DEFAULT NULL
)
RETURNS public.restaurants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_slug TEXT;
  v_restaurant public.restaurants;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.profiles (id, email, full_name)
  SELECT u.id, COALESCE(u.email, ''), COALESCE(u.raw_user_meta_data ->> 'full_name', '')
  FROM auth.users u
  WHERE u.id = v_user_id
  ON CONFLICT (id) DO NOTHING;

  v_slug := lower(regexp_replace(trim(p_name), '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(gen_random_uuid()::text, 1, 6);

  INSERT INTO public.restaurants (
    name, slug, cuisine_type, timezone, currency, city, country, seating_capacity, owner_id
  )
  VALUES (
    trim(p_name), v_slug, p_cuisine_type, COALESCE(p_timezone, 'UTC'), COALESCE(p_currency, 'USD'),
    p_city, p_country, p_seating_capacity, v_user_id
  )
  RETURNING * INTO v_restaurant;

  INSERT INTO public.restaurant_members (restaurant_id, user_id, role, status, invited_by)
  VALUES (v_restaurant.id, v_user_id, 'owner', 'active', v_user_id);

  UPDATE public.profiles
  SET default_restaurant_id = COALESCE(default_restaurant_id, v_restaurant.id)
  WHERE id = v_user_id;

  INSERT INTO public.audit_logs (restaurant_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_restaurant.id, v_user_id, 'restaurant.created', 'restaurants', v_restaurant.id, jsonb_build_object('name', v_restaurant.name));

  RETURN v_restaurant;
END;
$$;

-- Atomic inventory adjustment with transaction ledger and audit log
CREATE OR REPLACE FUNCTION public.adjust_inventory_stock(
  p_restaurant_id UUID,
  p_ingredient_id UUID,
  p_new_quantity NUMERIC,
  p_reason TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.inventory
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_prev_qty NUMERIC := 0;
  v_unit TEXT;
  v_unit_cost NUMERIC;
  v_inv public.inventory;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_restaurant_member(p_restaurant_id) THEN
    RAISE EXCEPTION 'Unauthorized restaurant access';
  END IF;

  IF p_new_quantity < 0 THEN
    RAISE EXCEPTION 'Quantity cannot be negative';
  END IF;

  SELECT unit, unit_cost INTO v_unit, v_unit_cost
  FROM public.ingredients
  WHERE id = p_ingredient_id AND restaurant_id = p_restaurant_id AND deleted_at IS NULL;

  IF v_unit IS NULL THEN
    RAISE EXCEPTION 'Ingredient not found in restaurant';
  END IF;

  SELECT quantity_on_hand INTO v_prev_qty
  FROM public.inventory
  WHERE restaurant_id = p_restaurant_id AND ingredient_id = p_ingredient_id
  FOR UPDATE;

  v_prev_qty := COALESCE(v_prev_qty, 0);

  INSERT INTO public.inventory (restaurant_id, ingredient_id, quantity_on_hand, unit, last_restocked_at)
  VALUES (
    p_restaurant_id,
    p_ingredient_id,
    p_new_quantity,
    v_unit,
    CASE WHEN p_new_quantity > v_prev_qty THEN now() ELSE NULL END
  )
  ON CONFLICT (restaurant_id, ingredient_id)
  DO UPDATE SET
    quantity_on_hand = EXCLUDED.quantity_on_hand,
    last_restocked_at = CASE WHEN EXCLUDED.quantity_on_hand > inventory.quantity_on_hand THEN now() ELSE inventory.last_restocked_at END
  RETURNING * INTO v_inv;

  INSERT INTO public.stock_adjustments (restaurant_id, ingredient_id, previous_quantity, new_quantity, reason, notes, adjusted_by)
  VALUES (p_restaurant_id, p_ingredient_id, v_prev_qty, p_new_quantity, p_reason, p_notes, v_user_id);

  INSERT INTO public.inventory_transactions (
    restaurant_id, ingredient_id, transaction_type, quantity_delta, quantity_after,
    unit_cost_snapshot, reference_type, notes, performed_by
  )
  VALUES (
    p_restaurant_id, p_ingredient_id,
    CASE WHEN p_reason = 'received_stock' THEN 'purchase' WHEN p_reason = 'spoilage' THEN 'waste' ELSE 'adjustment' END,
    p_new_quantity - v_prev_qty, p_new_quantity, v_unit_cost, 'stock_adjustment', p_notes, v_user_id
  );

  INSERT INTO public.audit_logs (restaurant_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_restaurant_id, v_user_id, 'inventory.adjusted', 'inventory', v_inv.id,
    jsonb_build_object('ingredient_id', p_ingredient_id, 'previous', v_prev_qty, 'new', p_new_quantity, 'reason', p_reason)
  );

  RETURN v_inv;
END;
$$;
