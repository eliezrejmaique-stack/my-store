ALTER TABLE public.customer_order
  ADD COLUMN customer_name text,
  ADD COLUMN contact_no text,
  ADD COLUMN delivery_address text;

UPDATE public.customer_order AS co
SET
  customer_name = c.full_name,
  contact_no = c.contact_no,
  delivery_address = c.address
FROM public.customer AS c
WHERE c.customer_id = co.customer_id;

CREATE OR REPLACE FUNCTION public.place_order(
  items jsonb,
  payment_method text,
  p_customer_name text,
  p_contact_no text,
  p_delivery_address text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_customer_id integer;
  v_customer_name text;
  v_contact_no text;
  v_delivery_address text;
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
  SELECT customer_id, full_name, contact_no, address
  INTO v_customer_id, v_customer_name, v_contact_no, v_delivery_address
  FROM public.customer
  WHERE auth_user_id = auth.uid();

  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'No customer record found for this account';
  END IF;

  IF items IS NULL OR jsonb_typeof(items) <> 'array' OR jsonb_array_length(items) = 0 THEN
    RAISE EXCEPTION 'Your cart is empty';
  END IF;

  IF v_method IS NULL OR v_method NOT IN ('cash', 'gcash', 'credit') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  v_customer_name := COALESCE(NULLIF(btrim(p_customer_name), ''), v_customer_name);
  v_contact_no := COALESCE(NULLIF(btrim(p_contact_no), ''), v_contact_no);
  v_delivery_address := COALESCE(NULLIF(btrim(p_delivery_address), ''), v_delivery_address);

  IF NULLIF(btrim(v_customer_name), '') IS NULL
     OR NULLIF(btrim(v_contact_no), '') IS NULL
     OR NULLIF(btrim(v_delivery_address), '') IS NULL THEN
    RAISE EXCEPTION 'Customer name, phone number, and delivery address are required';
  END IF;

  FOR v_item IN
    SELECT (e->>'product_id')::integer AS product_id,
           sum((e->>'quantity')::numeric) AS quantity
    FROM jsonb_array_elements(items) AS e
    GROUP BY 1
  LOOP
    IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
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
    WHERE customer_id = v_customer_id
    FOR UPDATE;

    SELECT balance INTO v_balance
    FROM public.v_customer_balance
    WHERE customer_id = v_customer_id;

    IF COALESCE(v_balance, 0) + v_total > COALESCE(v_limit, 0) THEN
      RAISE EXCEPTION 'Credit purchase exceeds your credit limit';
    END IF;
  END IF;

  UPDATE public.customer
  SET full_name = v_customer_name,
      contact_no = v_contact_no,
      address = v_delivery_address
  WHERE customer_id = v_customer_id;

  INSERT INTO public.customer_order (
    customer_id, customer_name, contact_no, delivery_address, status
  )
  VALUES (
    v_customer_id, v_customer_name, v_contact_no, v_delivery_address, 'pending'
  )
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

CREATE OR REPLACE FUNCTION public.place_order(items jsonb, payment_method text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  RETURN public.place_order(items, payment_method, NULL, NULL, NULL);
END;
$function$;

REVOKE ALL ON FUNCTION public.place_order(jsonb, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, text, text, text, text) TO authenticated, service_role;
