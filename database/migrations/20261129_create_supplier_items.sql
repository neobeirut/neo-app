-- Create many-to-many join table between suppliers and catalog items (products)
-- Allows each product to keep its default supplier (items.supplier_id) while also
-- being purchasable from multiple suppliers.

CREATE TABLE IF NOT EXISTS public.supplier_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL DEFAULT '79256f11-a9f8-4fec-901d-69baf929762d'::uuid,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT supplier_items_supplier_item_unique UNIQUE (supplier_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_supplier_items_restaurant_id ON public.supplier_items(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_supplier_items_supplier_id ON public.supplier_items(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_items_item_id ON public.supplier_items(item_id);

ALTER TABLE public.supplier_items ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'supplier_items' AND policyname = 'Enable read access for all users on supplier_items'
  ) THEN
    CREATE POLICY "Enable read access for all users on supplier_items"
      ON public.supplier_items FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'supplier_items' AND policyname = 'Enable write access for all users on supplier_items'
  ) THEN
    CREATE POLICY "Enable write access for all users on supplier_items"
      ON public.supplier_items FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Backfill from existing items.supplier_id (default supplier)
INSERT INTO public.supplier_items (restaurant_id, supplier_id, item_id)
SELECT
  COALESCE(i.restaurant_id, s.restaurant_id, '79256f11-a9f8-4fec-901d-69baf929762d'::uuid),
  i.supplier_id,
  i.id
FROM public.items i
JOIN public.suppliers s ON s.id = i.supplier_id
WHERE i.supplier_id IS NOT NULL
ON CONFLICT (supplier_id, item_id) DO NOTHING;

-- Backfill from existing supplier_price_lists
INSERT INTO public.supplier_items (restaurant_id, supplier_id, item_id)
SELECT DISTINCT
  COALESCE(spl.restaurant_id, s.restaurant_id, '79256f11-a9f8-4fec-901d-69baf929762d'::uuid),
  spl.supplier_id,
  spl.item_id
FROM public.supplier_price_lists spl
JOIN public.suppliers s ON s.id = spl.supplier_id
JOIN public.items i ON i.id = spl.item_id
WHERE spl.supplier_id IS NOT NULL
ON CONFLICT (supplier_id, item_id) DO NOTHING;
