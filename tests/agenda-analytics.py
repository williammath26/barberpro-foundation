# Browser integration check with mocked database responses and an in-memory event collector.
# Run lovable auth-session --json --self, then python3 tests/agenda-analytics.py.
# No application data or real analytics events are written by this test.
import asyncio, json
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

SHOP='11111111-1111-4111-8111-111111111111'
BARBER='22222222-2222-4222-8222-222222222222'
SERVICE='33333333-3333-4333-8333-333333333333'
CUSTOMER='44444444-4444-4444-8444-444444444444'
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        context=await signed_in_context(browser,viewport={'width':1280,'height':1800})
        page=await context.new_page()
        page.on('pageerror',lambda e: print('PAGEERROR:',e))
        bookings=[]
        mode='ok'
        cancel_fail=False
        availability_fail=False
        async def respond(route):
            req=route.request
            entity=req.url.split('/rest/v1/')[1].split('?')[0]
            payload=[]
            if entity=='shop_memberships': payload=[{'role':'owner','barbershop':{'id':SHOP,'name':'Teste de analytics','timezone':'America/Fortaleza'}}]
            elif entity=='barbers': payload=[{'id':BARBER,'display_name':'Barbeiro teste','is_active':True,'profile_id':None}]
            elif entity=='services': payload=[{'id':SERVICE,'name':'Serviço teste','price':35,'duration_minutes':30,'is_active':True}]
            elif entity=='barber_services': payload=[{'barber_id':BARBER,'service_id':SERVICE}]
            elif entity=='working_hours': payload=[{'barber_id':BARBER,'weekday':3,'start_time':'09:00:00','end_time':'12:00:00'}]
            elif entity=='customers': payload=[{'id':CUSTOMER,'full_name':'Cliente teste'}]
            elif entity=='rpc/get_barber_busy_slots':
                if availability_fail:
                    await route.fulfill(status=400,content_type='application/json',body=json.dumps({'code':'P0001','message':'unavailable'})); return
                payload=[{'starts_at':b['starts_at'],'ends_at':b['ends_at']} for b in bookings if b['status'] in ['scheduled','confirmed']]
                if mode=='preflight': payload.append({'starts_at':'2027-01-06T12:00:00Z','ends_at':'2027-01-06T13:00:00Z'})
            elif entity=='appointments':
                if req.method=='POST':
                    if mode in ['database','other']:
                        await route.fulfill(status=409,content_type='application/json',body=json.dumps({'code':'23P01' if mode=='database' else '42501','message':'rejected'})); return
                    b=req.post_data_json
                    b.update({'id':'55555555-5555-4555-8555-555555555555','customer':{'full_name':'Cliente teste'},'barber':{'display_name':'Barbeiro teste'},'service':{'name':'Serviço teste'}})
                    bookings.append(b)
                    await route.fulfill(status=201,content_type='application/json',body=''); return
                elif req.method=='PATCH':
                    if cancel_fail:
                        await route.fulfill(status=403,content_type='application/json',body=json.dumps({'code':'42501','message':'rejected'})); return
                    bookings[0]['status']=req.post_data_json['status']; payload=[{'id':bookings[0]['id']}]
                else: payload=bookings
            await route.fulfill(status=200,content_type='application/json',body=json.dumps(payload))
        await page.route('**/rest/v1/**',respond)
        async def count(name):
            return await page.evaluate('(name) => window.agendaTestEvents.filter(e => e.name === name).length',name)
        async def choose():
            await expect(page.get_by_role('button',name='09:00',exact=True)).to_be_visible()
            await page.get_by_role('button',name='09:00',exact=True).click()
            await page.get_by_label('Cliente',exact=True).select_option(CUSTOMER)
        try:
            await page.goto(f'http://localhost:8080/agenda?date=2027-01-06&shop={SHOP}',wait_until='domcontentloaded')
            await expect(page.get_by_role('heading',name='Agenda',exact=True)).to_be_visible()
            await page.evaluate('window.agendaTestEvents=[]; window.__lovableEvents={track:(name,properties)=>{window.agendaTestEvents.push({name,properties});return null}}')
            await page.get_by_label('Barbeiro',exact=True).select_option(BARBER)
            await page.get_by_label('Serviço',exact=True).select_option(SERVICE)
            await expect(page.get_by_role('button',name='09:00',exact=True)).to_be_visible()
            assert await count('project.agenda_availability_consulted')==1
            await page.get_by_role('button',name='Atualizar horários',exact=True).click()
            await expect(page.get_by_role('button',name='09:00',exact=True)).to_be_visible()
            assert await count('project.agenda_availability_consulted')==2
            print('ok: consulta inicial e atualização registradas sem duplicação por render')
            await choose()
            await page.get_by_role('button',name='Registrar atendimento',exact=True).click()
            region=page.get_by_role('region',name='Atendimentos do dia',exact=True)
            await expect(region.get_by_role('heading',name='Cliente teste',exact=True)).to_be_visible()
            assert await count('project.agenda_appointment_booked')==1
            await region.get_by_role('button',name='Confirmar',exact=True).click()
            await expect(region.get_by_text('Confirmado',exact=True)).to_be_visible()
            assert await count('project.agenda_appointment_cancelled')==0
            cancel_fail=True
            page.once('dialog',lambda d:d.accept())
            await region.get_by_role('button',name='Cancelar atendimento',exact=True).click()
            await expect(region.get_by_role('alert')).to_be_visible()
            assert await count('project.agenda_appointment_cancelled')==0
            cancel_fail=False
            page.once('dialog',lambda d:d.accept())
            await region.get_by_role('button',name='Cancelar atendimento',exact=True).click()
            await expect(region.get_by_text('Cancelado',exact=True)).to_be_visible()
            assert await count('project.agenda_appointment_cancelled')==1
            print('ok: reserva e cancelamento só contam após sucesso; confirmação e falha não contam')
            await choose(); mode='preflight'
            await page.get_by_role('button',name='Registrar atendimento',exact=True).click()
            await expect(page.get_by_text('O horário não está mais disponível. Atualize e escolha outro.',exact=True)).to_be_visible()
            assert await count('project.agenda_booking_conflict')==1
            mode='ok'
            await page.get_by_role('button',name='Atualizar horários',exact=True).click()
            await choose(); mode='database'
            await page.get_by_role('button',name='Registrar atendimento',exact=True).click()
            await expect(page.get_by_text('Esse horário acabou de ser ocupado. Atualize os horários e escolha outro.',exact=True)).to_be_visible()
            assert await count('project.agenda_booking_conflict')==2
            stages=await page.evaluate('window.agendaTestEvents.filter(e=>e.name==="project.agenda_booking_conflict").map(e=>e.properties.stage)')
            assert stages==['availability_recheck','database']
            assert await count('project.agenda_appointment_booked')==1
            print('ok: conflitos de rechecagem e banco distinguíveis; não contam como reservas')
            mode='other'
            await page.get_by_role('button',name='Atualizar horários',exact=True).click()
            await choose()
            await page.get_by_role('button',name='Registrar atendimento',exact=True).click()
            await expect(page.get_by_text('Você não tem permissão para registrar ou alterar esse atendimento.',exact=True)).to_be_visible()
            assert await count('project.agenda_booking_conflict')==2
            before=await count('project.agenda_availability_consulted')
            availability_fail=True
            await page.get_by_role('button',name='Atualizar horários',exact=True).click()
            await expect(page.get_by_text('Não foi possível consultar a disponibilidade. Não é seguro agendar agora.',exact=True)).to_be_visible()
            assert await count('project.agenda_availability_consulted')==before
            print('ok: falhas genéricas e consultas malsucedidas não inflam contadores')
            events=await page.evaluate('window.agendaTestEvents')
            assert {e['name'] for e in events}=={'project.agenda_availability_consulted','project.agenda_appointment_booked','project.agenda_appointment_cancelled','project.agenda_booking_conflict'}
            for e in events:
                assert set(e['properties'])<= {'busy_interval_count','stage'}
                assert SHOP not in json.dumps(e) and CUSTOMER not in json.dumps(e)
            availability_fail=False; mode='ok'
            await page.evaluate('window.__lovableEvents={track:()=>{throw new Error("analytics unavailable")}}')
            await page.get_by_role('button',name='Consultar novamente',exact=True).click()
            await choose()
            await page.get_by_role('button',name='Registrar atendimento',exact=True).click()
            await expect(region.get_by_text('Agendado',exact=True)).to_be_visible()
            print('ok: analytics sem dados pessoais; falha do coletor não bloqueia atendimento')
        except Exception:
            print(await page.locator('body').aria_snapshot()); raise
        await browser.close()
asyncio.run(main())
