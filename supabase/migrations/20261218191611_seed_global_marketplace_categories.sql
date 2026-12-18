insert into public.categories (name)
values
  ('Fashion & Clothing'),
  ('Phones & Electronics'),
  ('Shoes & Bags'),
  ('Home & Kitchen'),
  ('Beauty & Personal Care'),
  ('Food & Groceries'),
  ('Baby & Kids'),
  ('Sports & Outdoors'),
  ('Automotive'),
  ('Books & Stationery'),
  ('Tools & Hardware'),
  ('Garden & Outdoor')
on conflict (name) do nothing;
