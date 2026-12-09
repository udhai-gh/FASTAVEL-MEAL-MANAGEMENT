-- Add Special Dish fields to weekly_menu_entries and special_dish_name to meal_tokens

ALTER TABLE weekly_menu_entries ADD COLUMN special_dish TEXT NOT NULL DEFAULT '';
ALTER TABLE weekly_menu_entries ADD COLUMN special_dish_available INTEGER NOT NULL DEFAULT 0;
ALTER TABLE meal_tokens ADD COLUMN special_dish_name TEXT;
