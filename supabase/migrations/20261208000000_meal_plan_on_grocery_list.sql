-- Remember which planned meals have already gone onto the grocery list, so
-- "Add this week's meals" only adds meals that are new since last time.
alter table recipes.meal_plan
  add column if not exists added_to_groceries boolean not null default false;
