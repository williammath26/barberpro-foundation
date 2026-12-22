-- Public booking entry points only; existing tables, RLS and triggers stay unchanged.
CREATE FUNCTION public.get_public_booking_page(_slug text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $fn$
DECLARE v_shop uuid; v_name text; v_timezone text;
BEGIN
  IF _slug IS NULL OR length(_slug) > 80 OR _slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Estabelecimento indisponível.';
  END IF;
  SELECT b.id, b.name, b.timezone INTO v_shop, v_name, v_timezone
  FROM public.barbershops b WHERE b.slug = _slug AND b.is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Estabelecimento indisponível.';
  END IF;
  RETURN jsonb_build_object(
    'establishment', jsonb_build_object('name', v_name, 'slug', _slug, 'timezone', v_timezone),
    'services', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'description', s.description,
      'price', s.price, 'duration_minutes', s.duration_minutes) ORDER BY s.name, s.id)
      FROM public.services s WHERE s.barbershop_id = v_shop AND s.is_active), '[]'::jsonb),
    'professionals', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', b.id, 'display_name', b.display_name) ORDER BY b.display_name, b.id)
      FROM public.barbers b WHERE b.barbershop_id = v_shop AND b.is_active), '[]'::jsonb),
    'professional_services', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'barber_id', bs.barber_id, 'service_id', bs.service_id) ORDER BY bs.barber_id, bs.service_id)
      FROM public.barber_services bs
      JOIN public.barbers b ON b.id = bs.barber_id AND b.barbershop_id = v_shop AND b.is_active
      JOIN public.services s ON s.id = bs.service_id AND s.barbershop_id = v_shop AND s.is_active
      WHERE bs.barbershop_id = v_shop), '[]'::jsonb));
END;
$fn$;
REVOKE ALL ON FUNCTION public.get_public_booking_page(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_booking_page(text) TO anon, authenticated;

CREATE FUNCTION public.get_public_available_slots(_slug text, _service_id uuid, _barber_id uuid, _date date)
RETURNS TABLE(starts_at timestamptz, ends_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $fn$
DECLARE v_shop uuid; v_timezone text; v_duration integer;
BEGIN
  IF _slug IS NULL OR length(_slug) > 80 OR _slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR _service_id IS NULL OR _barber_id IS NULL OR _date IS NULL OR NOT isfinite(_date)
     OR _date < DATE '0001-01-01' OR _date > DATE '9999-12-30' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Dados de disponibilidade inválidos.';
  END IF;
  SELECT b.id, b.timezone, s.duration_minutes INTO v_shop, v_timezone, v_duration
  FROM public.barbershops b
  JOIN public.services s ON s.barbershop_id = b.id AND s.id = _service_id AND s.is_active
  JOIN public.barbers br ON br.barbershop_id = b.id AND br.id = _barber_id AND br.is_active
  JOIN public.barber_services bs ON bs.barbershop_id = b.id AND bs.barber_id = br.id AND bs.service_id = s.id
  WHERE b.slug = _slug AND b.is_active;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names tz WHERE tz.name = v_timezone) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Serviço ou profissional indisponível.';
  END IF;
  RETURN QUERY
  WITH candidates AS (
    SELECT g.local_start, _date + w.end_time AS local_period_end
    FROM public.working_hours w
    CROSS JOIN LATERAL generate_series(
      _date + w.start_time, (_date + w.end_time) - make_interval(mins => v_duration), interval '15 minutes'
    ) AS g(local_start)
    WHERE w.barbershop_id = v_shop AND w.barber_id = _barber_id
      AND w.weekday = extract(dow FROM _date)::integer
  ), instants AS (
    SELECT c.local_start, c.local_period_end,
      c.local_start AT TIME ZONE v_timezone AS slot_start,
      (c.local_start AT TIME ZONE v_timezone) + make_interval(mins => v_duration) AS slot_end
    FROM candidates c
  )
  SELECT DISTINCT i.slot_start, i.slot_end FROM instants i
  WHERE i.slot_start > statement_timestamp()
    AND (i.slot_start AT TIME ZONE v_timezone) = i.local_start
    AND (i.slot_end AT TIME ZONE v_timezone)::date = _date
    AND (i.slot_end AT TIME ZONE v_timezone) <= i.local_period_end
    AND i.slot_end <= (i.local_period_end AT TIME ZONE v_timezone)
    AND NOT EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.barbershop_id = v_shop AND a.barber_id = _barber_id
        AND a.status IN ('scheduled', 'confirmed')
        AND a.starts_at < i.slot_end AND a.ends_at > i.slot_start
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.barber_time_off t
      WHERE t.barbershop_id = v_shop AND t.barber_id = _barber_id
        AND t.starts_at < i.slot_end AND t.ends_at > i.slot_start
    )
  ORDER BY i.slot_start;
END;
$fn$;
REVOKE ALL ON FUNCTION public.get_public_available_slots(text, uuid, uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_available_slots(text, uuid, uuid, date) TO anon, authenticated;

CREATE FUNCTION public.create_public_appointment(
  _slug text, _service_id uuid, _barber_id uuid, _starts_at timestamptz, _full_name text, _phone text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $fn$
DECLARE
  v_shop uuid; v_timezone text; v_duration integer; v_price numeric;
  v_name text; v_phone text; v_customer uuid; v_appointment uuid; v_end timestamptz;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Use o canal de agendamento público sem sessão.';
  END IF;
  IF _slug IS NULL OR length(_slug) > 80 OR _slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR _service_id IS NULL OR _barber_id IS NULL OR _starts_at IS NULL OR NOT isfinite(_starts_at)
    OR _starts_at <= statement_timestamp()
    OR _starts_at < TIMESTAMPTZ '0001-01-01 00:00:00+00' OR _starts_at >= TIMESTAMPTZ '9999-12-30 00:00:00+00'
    OR _full_name IS NULL OR _phone IS NULL OR length(_full_name) > 150
    OR length(_phone) > 32 OR _full_name ~ '[[:cntrl:]]' OR _phone ~ '[[:cntrl:]]'
    OR _phone !~ '^[+0-9 ().-]+$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Dados de agendamento inválidos.';
  END IF;
  v_name := btrim(_full_name);
  v_phone := regexp_replace(_phone, '[^0-9]', '', 'g');
  IF length(v_name) < 2 OR length(v_phone) NOT BETWEEN 10 AND 13 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Informe nome e telefone válidos.';
  END IF;
  -- Share locks protect the public configuration while this reservation is written.
  SELECT b.id, b.timezone INTO v_shop, v_timezone
  FROM public.barbershops b WHERE b.slug = _slug AND b.is_active FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Serviço ou profissional indisponível.';
  END IF;
  SELECT s.duration_minutes, s.price INTO v_duration, v_price
  FROM public.services s WHERE s.id = _service_id AND s.barbershop_id = v_shop AND s.is_active FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Serviço ou profissional indisponível.';
  END IF;
  PERFORM 1 FROM public.barbers b WHERE b.id = _barber_id AND b.barbershop_id = v_shop AND b.is_active FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Serviço ou profissional indisponível.';
  END IF;
  PERFORM 1 FROM public.barber_services bs
    WHERE bs.barbershop_id = v_shop AND bs.barber_id = _barber_id AND bs.service_id = _service_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Serviço ou profissional indisponível.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names tz WHERE tz.name = v_timezone) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Horário indisponível.';
  END IF;
  PERFORM 1 FROM public.working_hours w
    WHERE w.barbershop_id = v_shop AND w.barber_id = _barber_id
      AND w.weekday = extract(dow FROM (_starts_at AT TIME ZONE v_timezone))::integer FOR SHARE;
  IF NOT EXISTS (
    SELECT 1 FROM public.get_public_available_slots(_slug, _service_id, _barber_id,
      (_starts_at AT TIME ZONE v_timezone)::date) s WHERE s.starts_at = _starts_at
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23P01', MESSAGE = 'Horário indisponível. Atualize os horários e escolha outro.';
  END IF;
  v_end := _starts_at + make_interval(mins => v_duration);
  INSERT INTO public.customers(barbershop_id, profile_id, full_name, phone)
  VALUES(v_shop, NULL, v_name, v_phone) RETURNING id INTO v_customer;
  INSERT INTO public.appointments(barbershop_id, customer_id, barber_id, service_id,
    starts_at, ends_at, duration_minutes, price, status, created_by)
  VALUES(v_shop, v_customer, _barber_id, _service_id, _starts_at, v_end, v_duration, v_price, 'scheduled', NULL)
  RETURNING id INTO v_appointment;
  RETURN jsonb_build_object('id', v_appointment, 'starts_at', _starts_at, 'ends_at', v_end,
    'price', v_price, 'duration_minutes', v_duration, 'status', 'scheduled');
EXCEPTION
  WHEN exclusion_violation THEN
    RAISE EXCEPTION USING ERRCODE = '23P01', MESSAGE = 'Horário indisponível. Atualize os horários e escolha outro.';
  WHEN check_violation OR foreign_key_violation OR invalid_datetime_format OR datetime_field_overflow THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Dados de agendamento inválidos.';
  WHEN raise_exception THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Horário ou dados de agendamento indisponíveis.';
END;
$fn$;
REVOKE ALL ON FUNCTION public.create_public_appointment(text, uuid, uuid, timestamptz, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_public_appointment(text, uuid, uuid, timestamptz, text, text) TO anon;
COMMENT ON FUNCTION public.get_public_booking_page(text) IS 'Public projection for an active establishment. No private customer, membership or appointment data.';
COMMENT ON FUNCTION public.get_public_available_slots(text, uuid, uuid, date) IS 'Available starts only, scoped to one establishment, service, professional and shop-local day.';
COMMENT ON FUNCTION public.create_public_appointment(text, uuid, uuid, timestamptz, text, text) IS 'Anonymous transactional booking. Server-owned price/duration. No existing customer lookup or public history access.';
