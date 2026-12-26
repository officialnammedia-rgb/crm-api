-- ============================================================================
-- Next 19 — Safe, Idempotent Demo Data Seeder for Sales/Pitch Account
-- Target: ONLY tenant where lower(owner_email) = 'onlygaming889@gmail.com'
-- NEVER deletes or modifies any other ISP tenant!
--
-- Run on the GCP VM (from ~/crm-api/backend):
--   docker compose exec -T postgres psql -U crm_admin -d isp_crm < db/seed-demo-account.sql
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_tenant_id uuid;
  v_biz_name text;
  v_owner_name text;
  v_bill_prefix text;
  v_cycle text := to_char(current_date, 'Mon YYYY');

  -- Areas
  v_a1 uuid; v_a2 uuid; v_a3 uuid; v_a4 uuid; v_a5 uuid;
  -- Plans
  v_p1 uuid; v_p2 uuid; v_p3 uuid; v_p4 uuid; v_p5 uuid;
  -- Collectors
  v_c1 uuid; v_c2 uuid; v_c3 uuid; v_c4 uuid;

  -- Loop helpers
  v_cid uuid;
  v_bid uuid;
  v_m integer;
  v_d integer;
  v_dt date;
  v_amt integer;
  v_mode text;
  v_cust_rec record;
  v_bill_num integer := 2001;
  v_full_perms jsonb := '{"collect_offline":true,"collect_online":true,"record_advance":true,"add_customer":true,"edit_customer":true,"manage_followups":true,"undo_payment":true,"view_all_customers":false,"view_revenue":false}'::jsonb;
  v_def_perms jsonb := '{"collect_offline":true,"collect_online":true,"record_advance":true,"add_customer":false,"edit_customer":false,"manage_followups":true,"undo_payment":false,"view_all_customers":false,"view_revenue":false}'::jsonb;
BEGIN
  -- 1. Find ONLY the target demo ISP account
  SELECT id, business_name, owner_name, coalesce(nullif(bill_prefix, ''), 'SKY')
    INTO v_tenant_id, v_biz_name, v_owner_name, v_bill_prefix
  FROM public.tenants
  WHERE lower(owner_email) = 'onlygaming889@gmail.com'
  LIMIT 1;

  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Tenant with owner_email = onlygaming889@gmail.com not found. Register it in the app first, then re-run this script.';
  END IF;

  -- Enable RLS context strictly for this single tenant
  PERFORM set_config('app.role', 'admin', true);
  PERFORM set_config('app.tenant_id', v_tenant_id::text, true);

  -- Idempotency check: skip if demo subscribers already seeded
  IF EXISTS (
    SELECT 1 FROM public.customers
    WHERE tenant_id = v_tenant_id AND user_id = 'SR-2001'
  ) THEN
    RAISE NOTICE 'Demo data already present for % (onlygaming889@gmail.com). Skipping to avoid duplicates.', v_biz_name;
    RETURN;
  END IF;

  -- Ensure realistic branding/UPI/GST-ready settings without overwriting custom name/logo
  UPDATE public.tenants
     SET tagline = coalesce(nullif(tagline, ''), 'High-Speed Fiber Broadband'),
         upi_id = coalesce(nullif(upi_id, ''), 'skyrocket@okaxis'),
         upi_payee_name = coalesce(nullif(upi_payee_name, ''), business_name),
         gst_enabled = true,
         gstin = coalesce(nullif(gstin, ''), '09AABCS1429B1Z5'),
         tax_label = 'GST',
         tax_rate = 18,
         tax_inclusive = true,
         bank_name = coalesce(nullif(bank_name, ''), 'HDFC Bank'),
         bank_account_number = coalesce(nullif(bank_account_number, ''), '50200048192014'),
         bank_ifsc = coalesce(nullif(bank_ifsc, ''), 'HDFC0000184'),
         next_user_number = greatest(next_user_number, 2030),
         next_bill_number = greatest(next_bill_number, 2025),
         status = 'active',
         updated_at = now()
   WHERE id = v_tenant_id;

  -- 2. Zones / Areas
  INSERT INTO public.areas (tenant_id, name, code) VALUES (v_tenant_id, 'Sector 18', 'S18') RETURNING id INTO v_a1;
  INSERT INTO public.areas (tenant_id, name, code) VALUES (v_tenant_id, 'Indirapuram', 'IND') RETURNING id INTO v_a2;
  INSERT INTO public.areas (tenant_id, name, code) VALUES (v_tenant_id, 'Vaishali', 'VSH') RETURNING id INTO v_a3;
  INSERT INTO public.areas (tenant_id, name, code) VALUES (v_tenant_id, 'Noida Ext.', 'NEX') RETURNING id INTO v_a4;
  INSERT INTO public.areas (tenant_id, name, code) VALUES (v_tenant_id, 'Crossing Rep.', 'CRP') RETURNING id INTO v_a5;

  -- 3. Broadband Plans
  INSERT INTO public.plans (tenant_id, name, speed_mbps, price, cycle_days) VALUES (v_tenant_id, 'Basic 50', 50, 499, 30) RETURNING id INTO v_p1;
  INSERT INTO public.plans (tenant_id, name, speed_mbps, price, cycle_days) VALUES (v_tenant_id, 'Home 100', 100, 699, 30) RETURNING id INTO v_p2;
  INSERT INTO public.plans (tenant_id, name, speed_mbps, price, cycle_days) VALUES (v_tenant_id, 'Fiber 150', 150, 899, 30) RETURNING id INTO v_p3;
  INSERT INTO public.plans (tenant_id, name, speed_mbps, price, cycle_days) VALUES (v_tenant_id, 'Ultra 300', 300, 1299, 30) RETURNING id INTO v_p4;
  INSERT INTO public.plans (tenant_id, name, speed_mbps, price, cycle_days) VALUES (v_tenant_id, 'Business 500', 500, 2499, 30) RETURNING id INTO v_p5;

  -- 4. Field Collectors (with realistic permissions & cash in hand)
  INSERT INTO public.collectors (tenant_id, name, phone, email, code, area_ids, permissions, active, unsettled_cash, joined_date, last_settled_date)
    VALUES (v_tenant_id, 'Rohan Kulkarni', '9811001101', 'rohan.demo@skyrocket.local', 'CL-01', ARRAY[v_a1, v_a2], v_full_perms, true, 4196, current_date - 420, current_date - 3)
    ON CONFLICT (tenant_id, phone) DO UPDATE SET area_ids = EXCLUDED.area_ids
    RETURNING id INTO v_c1;

  INSERT INTO public.collectors (tenant_id, name, phone, email, code, area_ids, permissions, active, unsettled_cash, joined_date, last_settled_date)
    VALUES (v_tenant_id, 'Imran Shaikh', '9811001102', 'imran.demo@skyrocket.local', 'CL-02', ARRAY[v_a3], v_def_perms, true, 2497, current_date - 260, current_date - 5)
    ON CONFLICT (tenant_id, phone) DO UPDATE SET area_ids = EXCLUDED.area_ids
    RETURNING id INTO v_c2;

  INSERT INTO public.collectors (tenant_id, name, phone, email, code, area_ids, permissions, active, unsettled_cash, joined_date, last_settled_date)
    VALUES (v_tenant_id, 'Vikram Nair', '9811001103', 'vikram.demo@skyrocket.local', 'CL-03', ARRAY[v_a4], v_def_perms, true, 1299, current_date - 190, current_date - 2)
    ON CONFLICT (tenant_id, phone) DO UPDATE SET area_ids = EXCLUDED.area_ids
    RETURNING id INTO v_c3;

  INSERT INTO public.collectors (tenant_id, name, phone, email, code, area_ids, permissions, active, unsettled_cash, joined_date, last_settled_date)
    VALUES (v_tenant_id, 'Deepak Verma', '9811001104', 'deepak.demo@skyrocket.local', 'CL-04', ARRAY[v_a5], v_def_perms, true, 899, current_date - 95, current_date - 6)
    ON CONFLICT (tenant_id, phone) DO UPDATE SET area_ids = EXCLUDED.area_ids
    RETURNING id INTO v_c4;

  -- 5. Cash Handover Settlements
  INSERT INTO public.settlements (tenant_id, collector_id, amount, date, timestamp, note) VALUES
    (v_tenant_id, v_c1, 6400, current_date - 3, now() - interval '3 days', 'Cash handed over at office'),
    (v_tenant_id, v_c2, 3290, current_date - 5, now() - interval '5 days', 'Weekly settlement verified'),
    (v_tenant_id, v_c3, 4590, current_date - 2, now() - interval '2 days', 'Evening deposit received');

  -- 6. Subscribers (24 realistic records spanning Paid, Due Today, Tomorrow, Overdue, Follow-up, Advance)
  CREATE TEMP TABLE _demo_cust (
    uid text, nm text, ph text, addr text,
    aid uuid, pid uuid, pname text, spd int, base_p int,
    cid uuid, cname text, term int, amt int,
    status text, mode text, due_off int, paid_off int,
    adv int, fu_off int, fu_note text, rem_hrs int, qr_hrs int, note text
  ) ON COMMIT DROP;

  INSERT INTO _demo_cust VALUES
    -- PAID (14 customers: offline + online, 1m / 3m / 6m discounted)
    ('SR-2001','Ananya Deshmukh','9845110201','14, Pocket B, Sector 18',v_a1,v_p3,'Fiber 150',150,899,v_c1,'Rohan Kulkarni',1,899,'paid','offline',28,0,0,NULL,NULL,NULL,NULL,'Prefers evening cash pickup'),
    ('SR-2002','Karthik Reddy','9845110202','202, Cedar Towers, Indirapuram',v_a2,v_p4,'Ultra 300',300,1299,v_c1,'Rohan Kulkarni',3,3599,'paid','online',88,0,500,NULL,NULL,NULL,NULL,'3-month discounted plan'),
    ('SR-2003','Meera Iyer','9880233011','88, Sector 4, Vaishali',v_a3,v_p2,'Home 100',100,699,v_c2,'Imran Shaikh',1,699,'paid','offline',29,-1,0,NULL,NULL,NULL,NULL,NULL),
    ('SR-2004','Siddharth Menon','9741344901','B-404, Lakeview Park, Noida Ext.',v_a4,v_p5,'Business 500',500,2499,v_c3,'Vikram Nair',1,2499,'paid','online',28,-2,2499,NULL,NULL,NULL,NULL,'Studio office — paid advance'),
    ('SR-2005','Priya Sharma','9845110205','51, Shipra Suncity',v_a2,v_p2,'Home 100',100,699,v_c1,'Rohan Kulkarni',1,699,'paid','online',30,0,0,NULL,NULL,NULL,NULL,NULL),
    ('SR-2006','Nikhil Joshi','9880233018','19, Main Market, Vaishali',v_a3,v_p3,'Fiber 150',150,899,v_c2,'Imran Shaikh',1,899,'paid','offline',27,-1,0,NULL,NULL,NULL,NULL,NULL),
    ('SR-2007','Farah Khan','9741344909','301, Maple Heights, Gaur City',v_a4,v_p2,'Home 100',100,699,v_c3,'Vikram Nair',1,699,'paid','offline',26,-2,0,NULL,NULL,NULL,NULL,NULL),
    ('SR-2008','Arvind Rao','9900355110','7, Panchsheel Greens',v_a5,v_p1,'Basic 50',50,499,v_c4,'Deepak Verma',1,499,'paid','offline',29,0,0,NULL,NULL,NULL,NULL,NULL),
    ('SR-2009','Kavya Bhat','9845110209','108, Palm Grove, Sector 18',v_a1,v_p3,'Fiber 150',150,899,v_c1,'Rohan Kulkarni',1,899,'paid','offline',25,-3,0,NULL,NULL,NULL,NULL,NULL),
    ('SR-2010','Raghav Gupta','9900355119','42, Golf Links, Crossing Rep.',v_a5,v_p3,'Fiber 150',150,899,v_c4,'Deepak Verma',1,899,'paid','online',28,-1,900,NULL,NULL,NULL,NULL,'Paid advance for next cycle'),
    ('SR-2011','Aarav Malhotra','9811402101','1204, ATS Advantage, Indirapuram',v_a2,v_p4,'Ultra 300',300,1299,v_c1,'Rohan Kulkarni',6,6999,'paid','online',174,-4,0,NULL,NULL,NULL,NULL,'6-month saver pack'),
    ('SR-2012','Pooja Nair','9811402102','9, Sector 3, Vaishali',v_a3,v_p3,'Fiber 150',150,899,v_c2,'Imran Shaikh',1,899,'paid','offline',24,-4,0,NULL,NULL,NULL,NULL,NULL),
    ('SR-2013','Ritesh Bansal','9811402103','402, Techzone 4, Noida Ext.',v_a4,v_p4,'Ultra 300',300,1299,v_c3,'Vikram Nair',1,1299,'paid','online',23,-5,0,NULL,NULL,NULL,NULL,NULL),
    ('SR-2014','Shruti Kapoor','9811402104','22, Orbit Plaza, Crossing Rep.',v_a5,v_p2,'Home 100',100,699,v_c4,'Deepak Verma',1,699,'paid','online',26,-3,0,NULL,NULL,NULL,NULL,NULL),
    -- DUE TODAY (3)
    ('SR-2015','Sneha Patel','9845110211','74, Block C, Sector 18',v_a1,v_p3,'Fiber 150',150,899,v_c1,'Rohan Kulkarni',1,899,'unpaid',NULL,0,NULL,0,0,'Visit around 5:30 PM',3,NULL,NULL),
    ('SR-2016','Harshavardhan M','9880233022','12, Sector 5, Vaishali',v_a3,v_p4,'Ultra 300',300,1299,v_c2,'Imran Shaikh',1,1299,'unpaid',NULL,0,NULL,0,NULL,NULL,NULL,2,'Asked for WhatsApp UPI QR'),
    ('SR-2017','Divya Krishnan','9741344913','605, Silver Springs, Noida Ext.',v_a4,v_p2,'Home 100',100,699,v_c3,'Vikram Nair',1,699,'unpaid',NULL,0,NULL,300,0,'Balance pending after advance',NULL,NULL,NULL),
    -- DUE TOMORROW (3)
    ('SR-2018','Manish Tiwari','9845110214','26, Orange County, Indirapuram',v_a2,v_p2,'Home 100',100,699,v_c1,'Rohan Kulkarni',3,1899,'unpaid',NULL,1,NULL,0,NULL,NULL,NULL,NULL,'Interested in 3m discount'),
    ('SR-2019','Neha Agarwal','9900355125','103, Banyan Enclave, Crossing Rep.',v_a5,v_p4,'Ultra 300',300,1299,v_c4,'Deepak Verma',1,1299,'unpaid',NULL,1,NULL,0,NULL,NULL,NULL,NULL,NULL),
    ('SR-2020','Tanvi Kapoor','9880233031','55, Near Metro, Vaishali',v_a3,v_p1,'Basic 50',50,499,v_c2,'Imran Shaikh',1,499,'unpaid',NULL,1,NULL,0,NULL,NULL,NULL,NULL,NULL),
    -- OVERDUE / UNPAID (4)
    ('SR-2021','Suresh Gowda','9845110217','309, Corporate Park, Sector 18',v_a1,v_p5,'Business 500',500,2499,v_c1,'Rohan Kulkarni',1,2499,'unpaid',NULL,-6,NULL,0,0,'Promised payment today',6,4,'Design agency, 2nd floor'),
    ('SR-2022','Zoya Merchant','9845110218','17, Ahinsa Khand, Indirapuram',v_a2,v_p3,'Fiber 150',150,899,v_c1,'Rohan Kulkarni',1,899,'unpaid',NULL,-4,NULL,0,0,'Call before visiting',NULL,NULL,NULL),
    ('SR-2023','Pranav Hegde','9741344919','9, Cherry County, Noida Ext.',v_a4,v_p4,'Ultra 300',300,1299,v_c3,'Vikram Nair',1,1299,'unpaid',NULL,-8,NULL,0,1,'Out of station till tomorrow',10,NULL,NULL),
    ('SR-2024','Rekha Sundaram','9900355130','64, Paramount Symphony, Crossing',v_a5,v_p2,'Home 100',100,699,v_c4,'Deepak Verma',1,699,'unpaid',NULL,-3,NULL,0,0,'Collect cash at reception',NULL,NULL,NULL);

  FOR v_cust_rec IN SELECT * FROM _demo_cust LOOP
    INSERT INTO public.customers (
      tenant_id, user_id, name, phone, address, area_id, plan_id, collector_id,
      term_months, monthly_amount, due_date, valid_till, status, payment_mode,
      paid_date, paid_by_collector_id, advance_balance, follow_up_date,
      follow_up_note, last_reminder_sent_at, last_qr_sent_at, notes, created_at
    ) VALUES (
      v_tenant_id, v_cust_rec.uid, v_cust_rec.nm, v_cust_rec.ph, v_cust_rec.addr,
      v_cust_rec.aid, v_cust_rec.pid, v_cust_rec.cid, v_cust_rec.term, v_cust_rec.amt,
      current_date + v_cust_rec.due_off,
      CASE WHEN v_cust_rec.status = 'paid' THEN current_date + v_cust_rec.due_off ELSE NULL END,
      v_cust_rec.status, v_cust_rec.mode,
      CASE WHEN v_cust_rec.paid_off IS NOT NULL THEN current_date + v_cust_rec.paid_off ELSE NULL END,
      CASE WHEN v_cust_rec.status = 'paid' THEN v_cust_rec.cid ELSE NULL END,
      v_cust_rec.adv,
      CASE WHEN v_cust_rec.fu_off IS NOT NULL THEN current_date + v_cust_rec.fu_off ELSE NULL END,
      v_cust_rec.fu_note,
      CASE WHEN v_cust_rec.rem_hrs IS NOT NULL THEN now() - (v_cust_rec.rem_hrs || ' hours')::interval ELSE NULL END,
      CASE WHEN v_cust_rec.qr_hrs IS NOT NULL THEN now() - (v_cust_rec.qr_hrs || ' hours')::interval ELSE NULL END,
      v_cust_rec.note,
      current_date - 180
    )
    ON CONFLICT (tenant_id, user_id) DO NOTHING
    RETURNING id INTO v_cid;

    IF v_cid IS NOT NULL AND v_cust_rec.status = 'paid' THEN
      INSERT INTO public.bills (
        tenant_id, bill_number, customer_id, customer_user_id, customer_name,
        customer_phone, customer_address, area_name, plan_name, speed_mbps,
        term_months, base_amount, discount_amount, tax_label, tax_rate,
        tax_amount, tax_inclusive, amount, mode, collector_id, collector_name,
        billing_cycle, valid_from, valid_till, issued_date, issued_at, status
      ) VALUES (
        v_tenant_id,
        v_bill_prefix || '-' || v_bill_num::text,
        v_cid, v_cust_rec.uid, v_cust_rec.nm, v_cust_rec.ph, v_cust_rec.addr,
        (SELECT name FROM public.areas WHERE id = v_cust_rec.aid),
        v_cust_rec.pname, v_cust_rec.spd, v_cust_rec.term,
        CASE WHEN (v_cust_rec.base_p * v_cust_rec.term) > v_cust_rec.amt THEN v_cust_rec.base_p * v_cust_rec.term ELSE NULL END,
        CASE WHEN (v_cust_rec.base_p * v_cust_rec.term) > v_cust_rec.amt THEN (v_cust_rec.base_p * v_cust_rec.term) - v_cust_rec.amt ELSE NULL END,
        'GST', 18, round((v_cust_rec.amt * 18.0) / 118.0)::int, true,
        v_cust_rec.amt, v_cust_rec.mode, v_cust_rec.cid, v_cust_rec.cname,
        v_cycle, current_date + v_cust_rec.paid_off, current_date + v_cust_rec.due_off,
        current_date + v_cust_rec.paid_off,
        (current_date + v_cust_rec.paid_off)::timestamptz + interval '11 hours',
        'paid'
      ) RETURNING id INTO v_bid;

      UPDATE public.customers SET latest_bill_id = v_bid WHERE id = v_cid;

      INSERT INTO public.payments (tenant_id, customer_id, collector_id, amount, mode, kind, bill_id, date, timestamp)
      VALUES (
        v_tenant_id, v_cid, v_cust_rec.cid, v_cust_rec.amt, v_cust_rec.mode, 'bill', v_bid,
        current_date + v_cust_rec.paid_off,
        (current_date + v_cust_rec.paid_off)::timestamptz + interval '11 hours'
      );

      v_bill_num := v_bill_num + 1;
    END IF;
  END LOOP;

  -- 7. Rich Historical Payments across 30D, 3M & 12M (so ALL chart tabs look alive & growing!)
  SELECT id INTO v_cid FROM public.customers WHERE tenant_id = v_tenant_id AND user_id = 'SR-2001';

  -- Past 30 days (days -6 .. -29)
  FOR v_d IN 6..29 LOOP
    v_dt := current_date - v_d;
    v_amt := 800 + ((v_d * 347) % 2400);
    v_mode := CASE WHEN v_d % 2 = 0 THEN 'online' ELSE 'offline' END;
    INSERT INTO public.payments (tenant_id, customer_id, collector_id, amount, mode, kind, date, timestamp, note)
    VALUES (v_tenant_id, v_cid, CASE WHEN v_d % 3 = 0 THEN v_c2 ELSE v_c1 END, v_amt, v_mode, 'bill', v_dt, v_dt::timestamptz + interval '14 hours', 'Historical demo entry');
  END LOOP;

  -- Past 11 previous months (smooth realistic ISP growth trajectory for 3M & 12M charts!)
  FOR v_m IN 1..11 LOOP
    v_dt := (date_trunc('month', current_date) - (v_m || ' months')::interval)::date + 12;
    v_amt := 14500 + ((12 - v_m) * 1850) + ((v_m * 719) % 3200);
    -- Split into online + offline realistic entries
    INSERT INTO public.payments (tenant_id, customer_id, collector_id, amount, mode, kind, date, timestamp, note)
    VALUES
      (v_tenant_id, v_cid, v_c1, round(v_amt * 0.56)::int, 'online', 'bill', v_dt, v_dt::timestamptz + interval '12 hours', 'Monthly demo summary'),
      (v_tenant_id, v_cid, v_c2, round(v_amt * 0.44)::int, 'offline', 'bill', v_dt + 2, (v_dt + 2)::timestamptz + interval '16 hours', 'Monthly demo summary');
  END LOOP;

  -- 8. Audit entry
  INSERT INTO public.audit_logs (tenant_id, actor, role, event)
  VALUES (v_tenant_id, 'Demo Seeder', 'system', 'Seeded Skyrocket demo showcase (24 subscribers, 4 collectors, 12m history)');

  RAISE NOTICE 'SUCCESS: Seeded demo workspace for "%" (onlygaming889@gmail.com)!', v_biz_name;
END $$;

COMMIT;
