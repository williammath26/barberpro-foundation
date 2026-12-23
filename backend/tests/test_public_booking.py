"""Real PostgREST contract tests; create isolated, disposable establishments only.

Opt in with PUBLIC_BOOKING_TEST_SESSION_FILE (a private owner session JSON), or
PUBLIC_BOOKING_TEST_OWNER_TOKEN. Never use client records as fixtures. All created
establishments and their dependent rows are removed in the fixture finalizer.
"""
import concurrent.futures
import datetime as dt
import json
import os
import pathlib
import uuid
from zoneinfo import ZoneInfo

import httpx
import pytest
from conftest import _setting


class BookingAPI:
    def __init__(self, url, key, token):
        self.url, self.key, self.token = url.rstrip('/'), key, token
        self.shops = []

    def call(self, method, path, *, public=False, data=None, params=None):
        headers = {'apikey': self.key, 'Content-Type': 'application/json'}
        if not public:
            headers['Authorization'] = f'Bearer {self.token}'
        if method == 'POST' and not path.startswith('rpc/'):
            headers['Prefer'] = 'return=representation'
        return httpx.request(method, f'{self.url}/rest/v1/{path}', headers=headers,
                             json=data, params=params, timeout=30)

    def insert(self, table, data):
        response = self.call('POST', table, data=data)
        assert response.status_code == 201, (table, response.status_code, response.text[:180])
        return response.json()[0]

    def rpc(self, name, data, *, public=True):
        return self.call('POST', 'rpc/' + name, public=public, data=data)

    def rows(self, table, shop):
        response = self.call('GET', table, params={'barbershop_id': 'eq.' + shop, 'select': '*'})
        assert response.status_code == 200
        return response.json()

    def shop(self, timezone='America/Fortaleza'):
        suffix = uuid.uuid4().hex
        shop = self.insert('barbershops', {'name': 'Teste isolado de agenda',
                                         'slug': 'qa-public-' + suffix, 'timezone': timezone})
        self.shops.append(shop['id'])
        service = self.insert('services', {'barbershop_id': shop['id'], 'name': 'Serviço de teste',
                                          'price': 87.50, 'duration_minutes': 30})
        barber = self.insert('barbers', {'barbershop_id': shop['id'], 'display_name': 'Profissional de teste'})
        self.insert('barber_services', {'barbershop_id': shop['id'], 'barber_id': barber['id'], 'service_id': service['id']})
        response = self.call('POST', 'working_hours', data=[
            {'barbershop_id': shop['id'], 'barber_id': barber['id'], 'weekday': day,
             'start_time': start, 'end_time': end}
            for day in range(7) for start, end in [('09:00', '12:00'), ('13:00', '18:00')]])
        assert response.status_code == 201
        return shop, service, barber

    def cleanup(self):
        failures = []
        for shop in reversed(self.shops):
            # IDs here are exclusively those returned by shop() in this run.
            for table in ['appointments', 'customers']:
                response = self.call('DELETE', table, params={'barbershop_id': 'eq.' + shop})
                if response.status_code not in (200, 204):
                    failures.append((table, response.status_code))
            response = self.call('DELETE', 'barbershops', params={'id': 'eq.' + shop})
            if response.status_code not in (200, 204):
                failures.append(('barbershops', response.status_code))
        assert not failures, ('Test fixture cleanup failed', failures)


@pytest.fixture(scope='module')
def api():
    token = os.environ.get('PUBLIC_BOOKING_TEST_OWNER_TOKEN')
    session_file = os.environ.get('PUBLIC_BOOKING_TEST_SESSION_FILE')
    if session_file:
        session = json.loads(pathlib.Path(session_file).read_text())
        token = session.get('access_token') or session.get('session', {}).get('access_token')
    if not token:
        pytest.skip('Opt in with a private owner session for disposable public-booking tests.')
    url = _setting('SUPABASE_URL', 'VITE_SUPABASE_URL')
    key = _setting('SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_PUBLISHABLE_KEY')
    assert url and key
    instance = BookingAPI(url, key, token)
    try:
        yield instance
    finally:
        instance.cleanup()


@pytest.fixture
def setup(api):
    shop, service, barber = api.shop()
    date = dt.datetime.now(ZoneInfo(shop['timezone'])).date() + dt.timedelta(days=7)
    args = {'_slug': shop['slug'], '_service_id': service['id'], '_barber_id': barber['id'], '_date': date.isoformat()}
    return shop, service, barber, date, args


def slots(api, args):
    response = api.rpc('get_public_available_slots', args)
    assert response.status_code == 200, (response.status_code, response.text[:180])
    result = response.json()
    assert all(set(row) == {'starts_at', 'ends_at'} for row in result)
    return result


def assert_conflict(response):
    # PostgREST maps SQLSTATE 23P01 to HTTP 400 (unlike unique/FK 409).
    assert response.status_code == 400, response.text[:180]
    assert response.json()['code'] == '23P01', response.text[:180]
    assert response.json()['message'] == 'Horário indisponível. Atualize os horários e escolha outro.'


def booking(args, start):
    return {key: value for key, value in args.items() if key != '_date'} | {
        '_starts_at': start, '_full_name': 'Cliente de teste', '_phone': '(11) 99999-9999'}


def test_public_projection_and_inactive_entities(api, setup):
    shop, service, barber, _, args = setup
    inactive = api.insert('services', {'barbershop_id': shop['id'], 'name': 'Não público', 'price': 9,
                                       'duration_minutes': 30, 'is_active': False})
    api.insert('barbers', {'barbershop_id': shop['id'], 'display_name': 'Não público', 'is_active': False})
    response = api.rpc('get_public_booking_page', {'_slug': shop['slug']})
    assert response.status_code == 200
    page = response.json()
    assert set(page) == {'establishment', 'services', 'professionals', 'professional_services'}
    assert set(page['establishment']) == {'name', 'slug', 'timezone'}
    assert [item['id'] for item in page['services']] == [service['id']]
    assert set(page['services'][0]) == {'id', 'name', 'description', 'price', 'duration_minutes'}
    assert page['professionals'] == [{'id': barber['id'], 'display_name': barber['display_name']}]
    assert page['professional_services'] == [{'barber_id': barber['id'], 'service_id': service['id']}]
    assert inactive['id'] not in json.dumps(page)
    assert api.rpc('get_public_booking_page', {'_slug': shop['slug']}, public=False).status_code == 200


def test_missing_and_inactive_shop_same_public_error(api, setup):
    shop, _, _, _, _ = setup
    assert api.call('PATCH', 'barbershops', params={'id': 'eq.' + shop['id']}, data={'is_active': False}).status_code == 204
    inactive = api.rpc('get_public_booking_page', {'_slug': shop['slug']})
    missing = api.rpc('get_public_booking_page', {'_slug': 'not-present-' + uuid.uuid4().hex})
    assert inactive.status_code == missing.status_code == 400
    assert inactive.json()['message'] == missing.json()['message']


def test_working_hours_lunch_and_day_bounds(api, setup):
    shop, _, _, date, args = setup
    result = slots(api, args)
    local = [dt.datetime.fromisoformat(row['starts_at']).astimezone(ZoneInfo(shop['timezone'])) for row in result]
    assert local[0].time() == dt.time(9)
    assert local[-1].time() == dt.time(17, 30)
    # 09:00–11:30: 11 starts; 13:00–17:30: 19 starts.
    assert len(local) == 30
    assert all(value.date() == date and (value.time() <= dt.time(11, 30) or value.time() >= dt.time(13)) for value in local)
    assert all((dt.datetime.fromisoformat(row['ends_at']) - dt.datetime.fromisoformat(row['starts_at'])).total_seconds() == 1800 for row in result)


def test_time_off_and_adjacent_booking(api, setup):
    shop, _, barber, _, args = setup
    available = slots(api, args)
    start, end = available[0]['starts_at'], available[0]['ends_at']
    api.insert('barber_time_off', {'barbershop_id': shop['id'], 'barber_id': barber['id'],
                                  'starts_at': start, 'ends_at': end, 'reason': 'Privado: não retornar'})
    refreshed = slots(api, args)
    assert start not in [row['starts_at'] for row in refreshed]
    assert available[1]['starts_at'] not in [row['starts_at'] for row in refreshed]
    assert end in [row['starts_at'] for row in refreshed]
    assert_conflict(api.rpc('create_public_appointment', booking(args, start)))
    assert api.rpc('create_public_appointment', booking(args, end)).status_code == 200


@pytest.mark.parametrize('invalid', ['service_other_shop', 'barber_other_shop', 'service_inactive', 'barber_inactive', 'unlinked'])
def test_invalid_tenant_and_active_links(api, setup, invalid):
    shop, service, barber, _, args = setup
    other_shop, other_service, other_barber = api.shop()
    bad = dict(args)
    if invalid == 'service_other_shop':
        bad['_service_id'] = other_service['id']
    elif invalid == 'barber_other_shop':
        bad['_barber_id'] = other_barber['id']
    elif invalid == 'service_inactive':
        assert api.call('PATCH', 'services', params={'id': 'eq.' + service['id']}, data={'is_active': False}).status_code == 204
    elif invalid == 'barber_inactive':
        assert api.call('PATCH', 'barbers', params={'id': 'eq.' + barber['id']}, data={'is_active': False}).status_code == 204
    else:
        unlinked = api.insert('barbers', {'barbershop_id': shop['id'], 'display_name': 'Sem serviço'})
        bad['_barber_id'] = unlinked['id']
    assert api.rpc('get_public_available_slots', bad).status_code == 400
    local = dt.datetime.fromisoformat(args['_date'] + 'T09:00:00').replace(tzinfo=ZoneInfo(shop['timezone']))
    assert api.rpc('create_public_appointment', booking(bad, local.isoformat())).status_code == 400
    assert api.rows('appointments', shop['id']) == []
    assert api.rows('customers', shop['id']) == []
    assert api.rows('appointments', other_shop['id']) == []


@pytest.mark.parametrize('field,value', [('_full_name', None), ('_full_name', ' '), ('_full_name', 'a' * 151),
    ('_full_name', 'Nome\nControle'), ('_phone', None), ('_phone', '123'), ('_phone', '1' * 14),
    ('_phone', 'letters11999999999'), ('_starts_at', 'infinity'), ('_starts_at', '2000-01-01T00:00:00Z')])
def test_invalid_input_no_orphans(api, setup, field, value):
    shop, _, _, _, args = setup
    payload = booking(args, slots(api, args)[0]['starts_at'])
    payload[field] = value
    assert api.rpc('create_public_appointment', payload).status_code == 400
    assert api.rows('customers', shop['id']) == []
    assert api.rows('appointments', shop['id']) == []


def test_off_grid_start_and_null_dates(api, setup):
    shop, _, _, date, args = setup
    start = dt.datetime.fromisoformat(slots(api, args)[0]['starts_at']) + dt.timedelta(minutes=1)
    assert_conflict(api.rpc('create_public_appointment', booking(args, start.isoformat())))
    assert api.rpc('get_public_available_slots', args | {'_date': None}).status_code == 400
    assert api.rpc('get_public_available_slots', args | {'_date': 'infinity'}).status_code == 400
    assert slots(api, args | {'_date': (date - dt.timedelta(days=14)).isoformat()}) == []
    assert api.rows('customers', shop['id']) == []


def test_server_price_duration_and_duplicate_phone_no_identity_link(api, setup):
    shop, _, _, _, args = setup
    existing = api.insert('customers', {'barbershop_id': shop['id'], 'full_name': 'Histórico protegido', 'phone': '11999999999'})
    available = slots(api, args)
    bad = api.rpc('create_public_appointment', booking(args, available[0]['starts_at']) | {'_price': 0, '_duration_minutes': 5})
    assert bad.status_code in (400, 404)
    response = api.rpc('create_public_appointment', booking(args, available[0]['starts_at']))
    assert response.status_code == 200, (response.status_code, response.text[:180])
    receipt = response.json()
    assert set(receipt) == {'id', 'starts_at', 'ends_at', 'price', 'duration_minutes', 'status'}
    assert receipt['price'] == 87.5 and receipt['duration_minutes'] == 30 and receipt['status'] == 'scheduled'
    appointment = api.rows('appointments', shop['id'])[0]
    assert appointment['customer_id'] != existing['id']
    assert appointment['price'] == receipt['price'] and appointment['duration_minutes'] == receipt['duration_minutes']
    customers = api.rows('customers', shop['id'])
    assert len(customers) == 2
    assert next(row for row in customers if row['id'] == existing['id'])['full_name'] == 'Histórico protegido'
    assert all(row['profile_id'] is None for row in customers)
    assert_conflict(api.rpc('create_public_appointment', booking(args, available[0]['starts_at'])))
    assert len(api.rows('customers', shop['id'])) == 2


def test_public_cannot_read_or_write_private_tables_or_authenticated_busy_rpc(api, setup):
    shop, _, barber, date, args = setup
    for table in ['customers', 'appointments', 'profiles', 'shop_memberships', 'barber_time_off']:
        response = api.call('GET', table, public=True, params={'select': '*', 'limit': 1})
        assert response.status_code in (200, 401, 403)
        if response.status_code == 200:
            assert response.json() == []
    denied = api.call('POST', 'customers', public=True, data={'barbershop_id': shop['id'], 'full_name': 'Não autorizado'})
    assert denied.status_code in (401, 403)
    available = slots(api, args)
    denied_booking = api.call('POST', 'appointments', public=True, data={
        'barbershop_id': shop['id'], 'customer_id': str(uuid.uuid4()), 'barber_id': barber['id'],
        'service_id': args['_service_id'], 'starts_at': available[0]['starts_at'],
        'ends_at': available[0]['ends_at'], 'duration_minutes': 30, 'price': 87.5})
    assert denied_booking.status_code in (401, 403)
    assert api.rpc('get_barber_busy_slots', {'_barber_id': barber['id'], '_from': available[0]['starts_at'], '_to': available[-1]['ends_at']}).status_code in (401, 403, 404)
    assert api.rpc('create_public_appointment', booking(args, available[0]['starts_at']), public=False).status_code in (401, 403, 404)


def test_concurrent_public_reservations_only_one_and_adjacent_allowed(api, setup):
    shop, _, _, _, args = setup
    available = slots(api, args)
    payload = booking(args, available[0]['starts_at'])
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: api.rpc('create_public_appointment', payload), range(2)))
    assert sorted(response.status_code for response in responses) == [200, 400]
    assert_conflict(next(response for response in responses if response.status_code == 400))
    assert len(api.rows('appointments', shop['id'])) == len(api.rows('customers', shop['id'])) == 1
    assert api.rpc('create_public_appointment', booking(args, available[0]['ends_at'])).status_code == 200
    assert len(api.rows('appointments', shop['id'])) == 2


def test_internal_creation_cancel_and_public_competition(api, setup):
    shop, service, barber, _, args = setup
    available = slots(api, args)
    customer = api.insert('customers', {'barbershop_id': shop['id'], 'full_name': 'Cliente interno de teste'})
    payload = {'barbershop_id': shop['id'], 'customer_id': customer['id'], 'barber_id': barber['id'],
               'service_id': service['id'], 'starts_at': available[0]['starts_at'],
               'ends_at': available[0]['ends_at'], 'duration_minutes': 30, 'price': 87.5}
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        public = pool.submit(api.rpc, 'create_public_appointment', booking(args, available[0]['starts_at']))
        internal = pool.submit(api.call, 'POST', 'appointments', data=payload)
        public_response, internal_response = public.result(), internal.result()
        statuses = public_response.status_code, internal_response.status_code
    assert statuses in [(200, 400), (400, 201)]
    if statuses[0] == 400:
        assert_conflict(public_response)
    else:
        assert internal_response.json()['code'] == '23P01'
    appointments = api.rows('appointments', shop['id'])
    assert len(appointments) == 1
    appointment = appointments[0]
    start, end = available[0]['starts_at'], available[-1]['ends_at']
    busy = api.rpc('get_barber_busy_slots', {'_barber_id': barber['id'], '_from': start, '_to': end}, public=False)
    assert busy.status_code == 200 and len(busy.json()) == 1
    # The same owner can see history and change state through the unchanged RLS path.
    for status in ['confirmed', 'cancelled']:
        assert api.call('PATCH', 'appointments', params={'id': 'eq.' + appointment['id']}, data={'status': status}).status_code == 204
    assert available[0]['starts_at'] in [row['starts_at'] for row in slots(api, args)]


def test_timezone_and_dst_nonexistent_local_times(api):
    shop, service, barber = api.shop('America/New_York')
    year = dt.datetime.now(dt.timezone.utc).year + 1
    # Second Sunday in March is the spring DST transition for New York.
    march = dt.date(year, 3, 8)
    spring = march + dt.timedelta(days=(6 - march.weekday()) % 7)
    response = api.call('DELETE', 'working_hours', params={'barbershop_id': 'eq.' + shop['id']})
    assert response.status_code == 204
    api.insert('working_hours', {'barbershop_id': shop['id'], 'barber_id': barber['id'],
                                'weekday': 0, 'start_time': '00:00', 'end_time': '05:00'})
    args = {'_slug': shop['slug'], '_service_id': service['id'], '_barber_id': barber['id'], '_date': spring.isoformat()}
    result = slots(api, args)
    starts = [dt.datetime.fromisoformat(row['starts_at']).astimezone(ZoneInfo('America/New_York')) for row in result]
    assert starts and not any(value.hour == 2 for value in starts)
    assert {value.utcoffset() for value in starts} == {dt.timedelta(hours=-5), dt.timedelta(hours=-4)}
    assert all(value.date() == spring for value in starts)
    assert api.rpc('create_public_appointment', booking(args, result[0]['starts_at'])).status_code == 200


def test_price_and_duration_reloaded_at_confirmation(api, setup):
    shop, service, _, _, args = setup
    start = slots(api, args)[0]['starts_at']
    assert api.call('PATCH', 'services', params={'id': 'eq.' + service['id']},
                    data={'price': 99.25, 'duration_minutes': 45}).status_code == 204
    response = api.rpc('create_public_appointment', booking(args, start))
    assert response.status_code == 200
    assert response.json()['price'] == 99.25
    assert response.json()['duration_minutes'] == 45
    appointment = api.rows('appointments', shop['id'])[0]
    assert appointment['price'] == 99.25 and appointment['duration_minutes'] == 45
    assert (dt.datetime.fromisoformat(appointment['ends_at']) -
            dt.datetime.fromisoformat(appointment['starts_at'])).total_seconds() == 2700


def test_fall_dst_preserves_real_duration_and_shop_day(api):
    shop, service, barber = api.shop('America/New_York')
    year = dt.datetime.now(dt.timezone.utc).year + 1
    november = dt.date(year, 11, 1)
    fall = november + dt.timedelta(days=(6 - november.weekday()) % 7)
    assert api.call('DELETE', 'working_hours', params={'barbershop_id': 'eq.' + shop['id']}).status_code == 204
    api.insert('working_hours', {'barbershop_id': shop['id'], 'barber_id': barber['id'],
                                'weekday': 0, 'start_time': '00:00', 'end_time': '05:00'})
    args = {'_slug': shop['slug'], '_service_id': service['id'], '_barber_id': barber['id'], '_date': fall.isoformat()}
    result = slots(api, args)
    starts = [dt.datetime.fromisoformat(row['starts_at']).astimezone(ZoneInfo('America/New_York')) for row in result]
    assert starts and all(value.date() == fall for value in starts)
    assert {value.utcoffset() for value in starts} == {dt.timedelta(hours=-5), dt.timedelta(hours=-4)}
    assert all((dt.datetime.fromisoformat(row['ends_at']) - dt.datetime.fromisoformat(row['starts_at'])).total_seconds() == 1800 for row in result)
    repeated_hour = next(row for row in result if dt.datetime.fromisoformat(row['starts_at']).astimezone(ZoneInfo('America/New_York')).hour == 1)
    assert api.rpc('create_public_appointment', booking(args, repeated_hour['starts_at'])).status_code == 200
