-- Add separate Regular Dish, Veg Special Dish, and Non-Veg Special Dish columns to weekly_menu_entries
ALTER TABLE weekly_menu_entries ADD COLUMN regular_dish TEXT NOT NULL DEFAULT '';
ALTER TABLE weekly_menu_entries ADD COLUMN veg_special_dish TEXT NOT NULL DEFAULT '';
ALTER TABLE weekly_menu_entries ADD COLUMN non_veg_special_dish TEXT NOT NULL DEFAULT '';

-- Backfill regular_dish from existing veg_dish/non_veg_dish if present
UPDATE weekly_menu_entries
SET regular_dish = CASE
    WHEN TRIM(COALESCE(veg_dish, '')) != '' THEN veg_dish
    ELSE COALESCE(non_veg_dish, '')
END
WHERE TRIM(COALESCE(regular_dish, '')) = '';

-- Backfill special dishes from legacy special_dish when marked available
UPDATE weekly_menu_entries
SET veg_special_dish = special_dish,
    non_veg_special_dish = special_dish
WHERE special_dish_available = 1
  AND TRIM(COALESCE(special_dish, '')) != ''
  AND TRIM(COALESCE(veg_special_dish, '')) = ''
  AND TRIM(COALESCE(non_veg_special_dish, '')) = '';
