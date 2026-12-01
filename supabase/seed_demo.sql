-- =============================================================================
-- TrayTrack: Idempotent Demo Data Seed Script
-- Run in Supabase SQL Editor to populate realistic 28-day kitchen operations
-- for any existing restaurant that has no menu items yet.
-- =============================================================================

DO $$
DECLARE
  r RECORD;
  v_cat_main UUID;
  v_cat_bowl UUID;
  v_ing_rice UUID;
  v_ing_chicken UUID;
  v_ing_paneer UUID;
  v_ing_greens UUID;
  v_ing_oil UUID;
  v_menu_cb UUID;
  v_menu_vb UUID;
  v_menu_pfr UUID;
  v_day INTEGER;
  v_dt DATE;
  v_boost INTEGER;
  v_cb_sold INTEGER;
  v_vb_sold INTEGER;
  v_pfr_sold INTEGER;
BEGIN
  FOR r IN SELECT id, owner_id FROM public.restaurants WHERE deleted_at IS NULL
  LOOP
    -- Skip restaurants that already have menu items
    IF EXISTS (SELECT 1 FROM public.menu_items WHERE restaurant_id = r.id AND deleted_at IS NULL) THEN
      CONTINUE;
    END IF;

    -- 1. Categories
    INSERT INTO public.menu_categories (restaurant_id, name, display_order)
    VALUES (r.id, 'Signature Mains', 1) RETURNING id INTO v_cat_main;

    INSERT INTO public.menu_categories (restaurant_id, name, display_order)
    VALUES (r.id, 'Rice & Bowls', 2) RETURNING id INTO v_cat_bowl;

    INSERT INTO public.menu_categories (restaurant_id, name, display_order)
    VALUES (r.id, 'Sides & Salads', 3);

    -- 2. Ingredients
    INSERT INTO public.ingredients (restaurant_id, name, category, unit, unit_cost, par_level, safety_stock, shelf_life_days, storage_type)
    VALUES (r.id, 'Aged Basmati Rice', 'grains', 'kg', 2.80, 80, 25, 180, 'dry')
    RETURNING id INTO v_ing_rice;

    INSERT INTO public.ingredients (restaurant_id, name, category, unit, unit_cost, par_level, safety_stock, shelf_life_days, storage_type)
    VALUES (r.id, 'Free-Range Chicken Breast', 'protein', 'kg', 7.40, 50, 18, 5, 'chilled')
    RETURNING id INTO v_ing_chicken;

    INSERT INTO public.ingredients (restaurant_id, name, category, unit, unit_cost, par_level, safety_stock, shelf_life_days, storage_type)
    VALUES (r.id, 'Fresh Paneer', 'dairy', 'kg', 6.20, 30, 10, 7, 'chilled')
    RETURNING id INTO v_ing_paneer;

    INSERT INTO public.ingredients (restaurant_id, name, category, unit, unit_cost, par_level, safety_stock, shelf_life_days, storage_type)
    VALUES (r.id, 'Mixed Seasonal Greens', 'produce', 'kg', 4.50, 25, 8, 4, 'chilled')
    RETURNING id INTO v_ing_greens;

    INSERT INTO public.ingredients (restaurant_id, name, category, unit, unit_cost, par_level, safety_stock, shelf_life_days, storage_type)
    VALUES (r.id, 'Cold-Pressed Olive Oil', 'pantry', 'l', 9.50, 20, 6, 365, 'ambient')
    RETURNING id INTO v_ing_oil;

    -- 3. Inventory (includes low-stock & near-expiry items for alerts)
    INSERT INTO public.inventory (restaurant_id, ingredient_id, quantity_on_hand, incoming_order_quantity, unit, nearest_expiry_date)
    VALUES
      (r.id, v_ing_rice, 48, 20, 'kg', CURRENT_DATE + 14),
      (r.id, v_ing_chicken, 11, 0, 'kg', CURRENT_DATE + 2),
      (r.id, v_ing_paneer, 14, 5, 'kg', CURRENT_DATE + 2),
      (r.id, v_ing_greens, 6, 0, 'kg', CURRENT_DATE + 2),
      (r.id, v_ing_oil, 15, 0, 'l', CURRENT_DATE + 30);

    -- 4. Menu Items
    INSERT INTO public.menu_items (restaurant_id, category_id, name, selling_price, standard_serving_grams, standard_servings_per_batch)
    VALUES (r.id, v_cat_main, 'Chicken Biryani', 16.50, 420, 20)
    RETURNING id INTO v_menu_cb;

    INSERT INTO public.menu_items (restaurant_id, category_id, name, selling_price, standard_serving_grams, standard_servings_per_batch)
    VALUES (r.id, v_cat_bowl, 'Veg Biryani', 13.00, 380, 20)
    RETURNING id INTO v_menu_vb;

    INSERT INTO public.menu_items (restaurant_id, category_id, name, selling_price, standard_serving_grams, standard_servings_per_batch)
    VALUES (r.id, v_cat_bowl, 'Paneer Fried Rice', 14.50, 390, 15)
    RETURNING id INTO v_menu_pfr;

    -- 5. Recipes
    INSERT INTO public.menu_item_ingredients (restaurant_id, menu_item_id, ingredient_id, quantity_per_serving, unit, prep_loss_factor)
    VALUES
      (r.id, v_menu_cb, v_ing_rice, 0.14, 'kg', 0.04),
      (r.id, v_menu_cb, v_ing_chicken, 0.18, 'kg', 0.08),
      (r.id, v_menu_vb, v_ing_rice, 0.15, 'kg', 0.04),
      (r.id, v_menu_vb, v_ing_greens, 0.09, 'kg', 0.10),
      (r.id, v_menu_pfr, v_ing_rice, 0.14, 'kg', 0.04),
      (r.id, v_menu_pfr, v_ing_paneer, 0.12, 'kg', 0.05);

    -- 6. 28 days of historical meal & waste records for XGBoost + Isolation Forest
    FOR v_day IN 1..28 LOOP
      v_dt := CURRENT_DATE - v_day;
      v_boost := CASE WHEN EXTRACT(ISODOW FROM v_dt) IN (6, 7) THEN 18 ELSE 0 END;
      v_cb_sold := 82 + v_boost + (v_day % 7);
      v_vb_sold := 54 + ROUND(v_boost * 0.6) + (v_day % 5);
      v_pfr_sold := 38 + ROUND(v_boost * 0.5) + (v_day % 4);

      INSERT INTO public.meal_records (restaurant_id, menu_item_id, service_date, meal_period, quantity_prepared, quantity_sold, revenue_total, recorded_by)
      VALUES
        (r.id, v_menu_cb, v_dt, 'dinner', v_cb_sold + (CASE WHEN v_day = 3 THEN 28 ELSE 6 END), v_cb_sold, ROUND((v_cb_sold * 16.50)::numeric, 2), r.owner_id),
        (r.id, v_menu_vb, v_dt, 'lunch', v_vb_sold + 4, v_vb_sold, ROUND((v_vb_sold * 13.00)::numeric, 2), r.owner_id),
        (r.id, v_menu_pfr, v_dt, 'dinner', v_pfr_sold + 9, v_pfr_sold, ROUND((v_pfr_sold * 14.50)::numeric, 2), r.owner_id);

      INSERT INTO public.waste_records (restaurant_id, menu_item_id, ingredient_id, waste_category, quantity_wasted_kg, estimated_cost, meal_period, reason_notes, recorded_at, recorded_by)
      VALUES
        (
          r.id, v_menu_cb, v_ing_chicken,
          CASE WHEN v_day = 3 THEN 'overproduction' ELSE 'plate_leftover' END,
          CASE WHEN v_day = 3 THEN 11.40 ELSE 2.10 + (v_day % 3) * 0.40 END,
          CASE WHEN v_day = 3 THEN 84.36 ELSE 16.50 END,
          'dinner',
          CASE WHEN v_day = 3 THEN 'Unexpected rain slowed dinner dine-in traffic' ELSE 'Post-service plate clearance' END,
          (v_dt::text || ' 21:30:00+00')::timestamptz,
          r.owner_id
        ),
        (
          r.id, v_menu_pfr, v_ing_paneer,
          'plate_leftover',
          1.90 + (v_day % 4) * 0.30,
          12.80,
          'dinner',
          'Large portion size often leaves rice and paneer',
          (v_dt::text || ' 22:00:00+00')::timestamptz,
          r.owner_id
        );
    END LOOP;

    -- 7. Sample notification for low-stock chicken & greens
    INSERT INTO public.notifications (restaurant_id, type, severity, title, message, action_url)
    VALUES
      (r.id, 'inventory_alert', 'critical', 'Low Stock: Free-Range Chicken Breast', '11 kg on hand is below safety stock (18 kg) and expires in 2 days.', '/inventory'),
      (r.id, 'inventory_alert', 'warning', 'Low Stock: Mixed Seasonal Greens', '6 kg on hand is below safety stock (8 kg).', '/inventory');
  END LOOP;
END $$;
