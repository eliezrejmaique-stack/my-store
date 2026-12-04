ALTER TABLE public.gcash_transaction
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN customer_id integer REFERENCES public.customer (customer_id),
  DROP CONSTRAINT ck_gcash_type,
  ADD CONSTRAINT ck_gcash_type
    CHECK (txn_type IN ('cash-in', 'cash-out', 'payment', 'sale'));

ALTER TABLE public.payment
  ALTER COLUMN user_id DROP NOT NULL;

UPDATE public.product AS p
SET stock_qty = p.stock_qty + sold.quantity
FROM (
  SELECT si.product_id, sum(si.quantity) AS quantity
  FROM public.sale_item AS si
  JOIN public.sale AS s ON s.sale_id = si.sale_id
  WHERE s.order_id IS NOT NULL
  GROUP BY si.product_id
) AS sold
WHERE p.product_id = sold.product_id;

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

    IF v_item.quantity <> trunc(v_item.quantity) THEN
      RAISE EXCEPTION 'Sale quantities must be whole units';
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
  VALUES (
    now(),
    NULL,
    v_method,
    CASE WHEN v_method = 'credit' THEN v_customer_id ELSE NULL END,
    v_order_id
  )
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
  END LOOP;

  IF v_method = 'gcash' THEN
    INSERT INTO public.gcash_transaction
      (txn_datetime, user_id, customer_id, txn_type, amount, service_fee)
    VALUES (now(), NULL, v_customer_id, 'sale', v_total, 0);
  END IF;

  RETURN v_sale_id;
END;
$function$;

CREATE OR REPLACE VIEW public.v_daily_sales AS
WITH report_rows AS (
  SELECT
    (COALESCE(co.picked_up_at, vst.sale_datetime) AT TIME ZONE 'Asia/Manila')::date AS sale_date,
    vst.sale_type,
    vst.total
  FROM public.v_sale_total AS vst
  JOIN public.sale AS s ON s.sale_id = vst.sale_id
  LEFT JOIN public.customer_order AS co ON co.order_id = s.order_id
)
SELECT
  sale_date,
  COALESCE(sum(total) FILTER (WHERE sale_type = 'cash'), 0) AS cash_total,
  COALESCE(sum(total) FILTER (WHERE sale_type = 'credit'), 0) AS credit_total,
  sum(total) AS grand_total,
  COALESCE(sum(total) FILTER (WHERE sale_type = 'gcash'), 0) AS gcash_total
FROM report_rows
GROUP BY sale_date
ORDER BY sale_date DESC;

CREATE OR REPLACE VIEW public.v_weekly_sales AS
WITH report_rows AS (
  SELECT
    date_trunc(
      'week',
      COALESCE(co.picked_up_at, vst.sale_datetime) AT TIME ZONE 'Asia/Manila'
    )::date AS week_start,
    vst.sale_type,
    vst.total
  FROM public.v_sale_total AS vst
  JOIN public.sale AS s ON s.sale_id = vst.sale_id
  LEFT JOIN public.customer_order AS co ON co.order_id = s.order_id
)
SELECT
  week_start,
  COALESCE(sum(total) FILTER (WHERE sale_type = 'cash'), 0) AS cash_total,
  COALESCE(sum(total) FILTER (WHERE sale_type = 'credit'), 0) AS credit_total,
  sum(total) AS grand_total,
  COALESCE(sum(total) FILTER (WHERE sale_type = 'gcash'), 0) AS gcash_total
FROM report_rows
GROUP BY week_start
ORDER BY week_start DESC;

CREATE OR REPLACE VIEW public.v_daily_gcash AS
SELECT
  (txn_datetime AT TIME ZONE 'Asia/Manila')::date AS txn_date,
  txn_type,
  count(*) AS transactions,
  sum(amount) AS total_amount,
  sum(service_fee) AS total_fees
FROM public.gcash_transaction
GROUP BY (txn_datetime AT TIME ZONE 'Asia/Manila')::date, txn_type
ORDER BY (txn_datetime AT TIME ZONE 'Asia/Manila')::date DESC, txn_type;

CREATE OR REPLACE VIEW public.v_best_sellers_this_week AS
SELECT
  p.product_id,
  p.name,
  p.unit,
  sum(si.quantity) AS qty_sold,
  sum(round(si.quantity * si.unit_price, 2)) AS sales_amount
FROM public.sale_item AS si
JOIN public.sale AS s ON s.sale_id = si.sale_id
JOIN public.product AS p ON p.product_id = si.product_id
LEFT JOIN public.customer_order AS co ON co.order_id = s.order_id
WHERE COALESCE(co.picked_up_at, s.sale_datetime) >=
  date_trunc('week', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila'
GROUP BY p.product_id, p.name, p.unit
ORDER BY sum(si.quantity) DESC
LIMIT 10;
