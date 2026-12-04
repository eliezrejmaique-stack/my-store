ALTER TABLE public.product
  DROP CONSTRAINT ck_product_unit,
  DROP CONSTRAINT ck_product_whole_units;

UPDATE public.product
SET unit = 'piece'
WHERE unit = 'kilo';

ALTER TABLE public.product
  ADD CONSTRAINT ck_product_unit
    CHECK (unit IN ('piece', 'pack')),
  ADD CONSTRAINT ck_product_whole_units
    CHECK (
      stock_qty = trunc(stock_qty)
      AND reorder_level = trunc(reorder_level)
    );

CREATE OR REPLACE FUNCTION public.fn_sale_item_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_stock numeric(10,3);
  v_price numeric(10,2);
BEGIN
  SELECT stock_qty, selling_price
  INTO v_stock, v_price
  FROM product
  WHERE product_id = NEW.product_id
  FOR UPDATE;

  IF NEW.quantity <> trunc(NEW.quantity) THEN
    RAISE EXCEPTION 'BR6: sale quantities must be whole units';
  END IF;

  IF NEW.quantity > v_stock THEN
    RAISE EXCEPTION 'BR3: not enough stock (% available, % requested)',
                    v_stock, NEW.quantity;
  END IF;

  IF NEW.unit_price IS NULL THEN
    NEW.unit_price := v_price;
  END IF;

  UPDATE product
  SET stock_qty = stock_qty - NEW.quantity
  WHERE product_id = NEW.product_id;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_delivery_item_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.quantity <> trunc(NEW.quantity) THEN
    RAISE EXCEPTION 'BR6: delivery quantities must be whole units';
  END IF;

  UPDATE product
  SET stock_qty = stock_qty + NEW.quantity
  WHERE product_id = NEW.product_id;

  RETURN NEW;
END;
$function$;
