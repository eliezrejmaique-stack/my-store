ALTER TABLE public.customer_order
  ADD COLUMN IF NOT EXISTS picked_up_at timestamptz;

ALTER TABLE public.sale
  ADD COLUMN order_id bigint,
  ADD CONSTRAINT sale_order_id_fkey
    FOREIGN KEY (order_id) REFERENCES public.customer_order (order_id),
  ADD CONSTRAINT sale_order_id_key UNIQUE (order_id);

CREATE OR REPLACE FUNCTION public.set_customer_order_picked_up_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status = 'picked_up' THEN
    NEW.picked_up_at := COALESCE(NEW.picked_up_at, pg_catalog.now());
  ELSE
    NEW.picked_up_at := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER customer_order_set_picked_up_at
BEFORE INSERT OR UPDATE ON public.customer_order
FOR EACH ROW
EXECUTE FUNCTION public.set_customer_order_picked_up_at();

CREATE OR REPLACE FUNCTION public.place_order(items jsonb, payment_method text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_customer_id integer;
  v_order_id bigint;
  v_sale_id integer;
  v_item record;
  v_name text;
  v_price numeric;
  v_stock numeric;
  v_total numeric := 0;
  v_balance numeric;
  v_limit numeric;
  v_method text := lower(trim(payment_method));
BEGIN
  SELECT customer_id INTO v_customer_id
  FROM public.customer
  WHERE auth_user_id = auth.uid();

  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'No customer record found for this account';
  END IF;

  IF items IS NULL OR jsonb_typeof(items) <> 'array' OR jsonb_array_length(items) = 0 THEN
    RAISE EXCEPTION 'Your cart is empty';
  END IF;

  IF v_method NOT IN ('cash', 'gcash', 'credit') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  FOR v_item IN
    SELECT (e->>'product_id')::integer AS product_id,
           sum((e->>'quantity')::numeric) AS quantity
    FROM jsonb_array_elements(items) AS e
    GROUP BY 1
  LOOP
    IF v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'Invalid quantity';
    END IF;

    SELECT name, selling_price, stock_qty
    INTO v_name, v_price, v_stock
    FROM public.product
    WHERE product_id = v_item.product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % no longer exists', v_item.product_id;
    END IF;

    IF v_stock < v_item.quantity THEN
      RAISE EXCEPTION 'Not enough stock for %', v_name;
    END IF;

    v_total := v_total + (v_price * v_item.quantity);
  END LOOP;

  IF v_method = 'credit' THEN
    SELECT credit_limit INTO v_limit
    FROM public.customer
    WHERE customer_id = v_customer_id;

    SELECT balance INTO v_balance
    FROM public.v_customer_balance
    WHERE customer_id = v_customer_id;

    IF COALESCE(v_balance, 0) + v_total > COALESCE(v_limit, 0) THEN
      RAISE EXCEPTION 'Credit purchase exceeds your credit limit';
    END IF;
  END IF;

  INSERT INTO public.customer_order (customer_id, status)
  VALUES (v_customer_id, 'pending')
  RETURNING order_id INTO v_order_id;

  INSERT INTO public.sale (sale_datetime, user_id, sale_type, customer_id, order_id)
  VALUES (now(), NULL, v_method, v_customer_id, v_order_id)
  RETURNING sale_id INTO v_sale_id;

  FOR v_item IN
    SELECT (e->>'product_id')::integer AS product_id,
           sum((e->>'quantity')::numeric) AS quantity
    FROM jsonb_array_elements(items) AS e
    GROUP BY 1
  LOOP
    SELECT selling_price, stock_qty
    INTO v_price, v_stock
    FROM public.product
    WHERE product_id = v_item.product_id
    FOR UPDATE;

    IF v_stock < v_item.quantity THEN
      RAISE EXCEPTION 'Not enough stock';
    END IF;

    INSERT INTO public.sale_item (sale_id, product_id, quantity, unit_price)
    VALUES (v_sale_id, v_item.product_id, v_item.quantity, v_price);

    UPDATE public.product
    SET stock_qty = stock_qty - v_item.quantity
    WHERE product_id = v_item.product_id;
  END LOOP;

  IF v_method = 'gcash' THEN
    INSERT INTO public.gcash_transaction
      (txn_datetime, user_id, txn_type, amount, service_fee)
    VALUES (now(), NULL, 'sale', v_total, 0);
  END IF;

  RETURN v_sale_id;
END;
$function$;

CREATE OR REPLACE VIEW public.v_daily_sales AS
SELECT
  COALESCE(co.picked_up_at, vst.sale_datetime)::date AS sale_date,
  COALESCE(sum(vst.total) FILTER (WHERE vst.sale_type = 'cash'), 0) AS cash_total,
  COALESCE(sum(vst.total) FILTER (WHERE vst.sale_type = 'credit'), 0) AS credit_total,
  sum(vst.total) AS grand_total
FROM public.v_sale_total AS vst
JOIN public.sale AS s ON s.sale_id = vst.sale_id
LEFT JOIN public.customer_order AS co ON co.order_id = s.order_id
WHERE s.order_id IS NULL OR co.picked_up_at IS NOT NULL
GROUP BY COALESCE(co.picked_up_at, vst.sale_datetime)::date
ORDER BY COALESCE(co.picked_up_at, vst.sale_datetime)::date DESC;

CREATE OR REPLACE VIEW public.v_weekly_sales AS
SELECT
  date_trunc('week', COALESCE(co.picked_up_at, vst.sale_datetime))::date AS week_start,
  COALESCE(sum(vst.total) FILTER (WHERE vst.sale_type = 'cash'), 0) AS cash_total,
  COALESCE(sum(vst.total) FILTER (WHERE vst.sale_type = 'credit'), 0) AS credit_total,
  sum(vst.total) AS grand_total
FROM public.v_sale_total AS vst
JOIN public.sale AS s ON s.sale_id = vst.sale_id
LEFT JOIN public.customer_order AS co ON co.order_id = s.order_id
WHERE s.order_id IS NULL OR co.picked_up_at IS NOT NULL
GROUP BY date_trunc('week', COALESCE(co.picked_up_at, vst.sale_datetime))::date
ORDER BY date_trunc('week', COALESCE(co.picked_up_at, vst.sale_datetime))::date DESC;
