CREATE SCHEMA IF NOT EXISTS private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE VIEW private.v_sale_total_reporting
WITH (security_invoker = false) AS
SELECT
  s.sale_id,
  s.sale_datetime,
  s.sale_type,
  s.customer_id,
  s.user_id,
  sum(round(si.quantity * si.unit_price, 2)) AS total
FROM public.sale AS s
JOIN public.sale_item AS si ON si.sale_id = s.sale_id
GROUP BY s.sale_id;

REVOKE ALL ON private.v_sale_total_reporting FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE VIEW public.v_daily_sales
WITH (security_invoker = false) AS
WITH report_rows AS (
  SELECT
    (COALESCE(co.picked_up_at, vst.sale_datetime) AT TIME ZONE 'Asia/Manila')::date AS sale_date,
    vst.sale_type,
    vst.total
  FROM private.v_sale_total_reporting AS vst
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

CREATE OR REPLACE VIEW public.v_weekly_sales
WITH (security_invoker = false) AS
WITH report_rows AS (
  SELECT
    date_trunc(
      'week',
      COALESCE(co.picked_up_at, vst.sale_datetime) AT TIME ZONE 'Asia/Manila'
    )::date AS week_start,
    vst.sale_type,
    vst.total
  FROM private.v_sale_total_reporting AS vst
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

CREATE POLICY "Customers can read own sales"
ON public.sale
FOR SELECT
TO authenticated
USING (
  customer_id IN (
    SELECT c.customer_id
    FROM public.customer AS c
    WHERE c.auth_user_id = (SELECT auth.uid())
  )
  OR order_id IN (
    SELECT co.order_id
    FROM public.customer_order AS co
    WHERE co.customer_id IN (
      SELECT c.customer_id
      FROM public.customer AS c
      WHERE c.auth_user_id = (SELECT auth.uid())
    )
  )
);

CREATE POLICY "Customers can read own sale items"
ON public.sale_item
FOR SELECT
TO authenticated
USING (
  sale_id IN (
    SELECT s.sale_id
    FROM public.sale AS s
  )
);

CREATE POLICY "Customers can read own payments"
ON public.payment
FOR SELECT
TO authenticated
USING (
  customer_id IN (
    SELECT c.customer_id
    FROM public.customer AS c
    WHERE c.auth_user_id = (SELECT auth.uid())
  )
);
