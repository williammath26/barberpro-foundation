# Agendaaê — Banco de dados

Fuso padrão: `America/Fortaleza` (coluna `barbershops.timezone`). Datas em TIMESTAMPTZ; `working_hours` usa hora local da barbearia.

## Tabelas e relacionamentos
- profiles (1:1 auth.users) — criado automaticamente no cadastro.
- barbershops — o criador vira `owner` automaticamente.
- shop_memberships (profile N:N barbershop) — papel: owner | admin | barber | receptionist.
- customers (barbershop, profile opcional) — um perfil pode ser cliente de várias barbearias.
- barbers (barbershop, profile opcional).
- services (barbershop) — preço ≥ 0, duração 5–480 min.
- barber_services (barber N:N service).
- working_hours (barber, dia 0=domingo…6, início/fim, sem sobreposição).
- barber_time_off (barber, intervalo).
- appointments (customer, barber, service; preço e duração copiados no momento do agendamento).
Chaves estrangeiras compostas `(id, barbershop_id)` garantem que tudo pertence à mesma barbearia.

## Regras de acesso (RLS)
| Tabela | Ver | Criar/editar | Excluir |
|---|---|---|---|
| profiles | próprio; colegas da barbearia; recepção vê clientes | próprio | — |
| barbershops | ativas (logados); membros | criar: qualquer logado; editar: owner/admin | owner |
| shop_memberships | próprio vínculo; membros da barbearia | owner: todos os papéis; admin: só barber/receptionist; ninguém altera o próprio papel | owner/admin (mesma regra); usuário pode sair (exceto owner) |
| customers | owner/admin/recepção; o próprio cliente; barbeiro só clientes que atende | owner/admin/recepção; cliente cria/edita o próprio | owner/admin |
| barbers, services, barber_services, working_hours | membros; logados veem itens ativos de barbearias ativas | owner/admin | owner/admin |
| barber_time_off | owner/admin/recepção; o próprio barbeiro | owner/admin; barbeiro (próprias folgas) | idem |
| appointments | owner/admin/recepção; barbeiro (próprios); cliente (próprios) | recepção+: tudo; cliente: agenda para si, só cancela; barbeiro: só status/observações | owner/admin |

## Funções
- Permissão (SECURITY DEFINER, sem recursão): has_shop_role, is_shop_member, is_shop_manager, is_shop_frontdesk, is_barber_self, is_customer_self, barber_serves_customer, can_view_profile.
- get_barber_busy_slots(barbeiro, de, até): só intervalos ocupados, sem dados de clientes (máx. 31 dias).

## Triggers
handle_new_user, criação de owner, updated_at, bloqueio de troca de barbearia, proteção de papéis/último owner, validação de cliente, validação de agendamento (expediente, folgas, serviço do barbeiro, passado, snapshot de preço/duração). Conflitos de horário são barrados por EXCLUDE constraint (seguro com acessos simultâneos).

## Agendamento público sem conta

Migração `0004_public_booking_functions`: adiciona somente três funções, sem mudar tabelas, RLS, gatilhos, constraints ou funções da agenda interna. Todas são `SECURITY DEFINER`, de proprietário controlado (`postgres`), com `search_path = pg_catalog`, referências qualificadas e sem SQL dinâmico.

| Operação | Parâmetros | Execução permitida | Retorno |
|---|---|---|---|
| `get_public_booking_page` | `_slug text` | `anon`, `authenticated` | JSON com `establishment` (nome, slug, fuso), `services` (id, nome, descrição, preço, duração), `professionals` (id, nome de exibição) e `professional_services` (vínculos válidos) |
| `get_public_available_slots` | `_slug text`, `_service_id uuid`, `_barber_id uuid`, `_date date` | `anon`, `authenticated` | Lista de `starts_at`, `ends_at` disponíveis, em instantes com fuso |
| `create_public_appointment` | `_slug text`, `_service_id uuid`, `_barber_id uuid`, `_starts_at timestamptz`, `_full_name text`, `_phone text` | somente `anon` | JSON da reserva recém-criada: `id`, `starts_at`, `ends_at`, `price`, `duration_minutes`, `status` |

`PUBLIC` não recebe EXECUTE. `authenticated` não recebe EXECUTE na criação pública; a futura tela `/agendar/:slug` deve usar um cliente realmente anônimo, sem sessão, apenas com chave publicável. Não usar o cliente autenticado compartilhado para essa criação. Não há credencial administrativa no frontend, política pública de tabela nem permissão anônima em `get_barber_busy_slots`.

### Validações e transação

- Slug válido (até 80 caracteres), estabelecimento ativo, serviço e profissional ativos do mesmo estabelecimento e vínculo de serviço válido.
- Disponibilidade por um dia, duração do banco e grade de 15 minutos a partir de cada início de expediente. Considera fuso IANA, horário de verão, pausas, limite do dia, folgas e agendamentos `scheduled`/`confirmed`. Não retorna horários ocupados, motivos de folgas ou clientes.
- Nome obrigatório, aparado, 2–150 caracteres, sem controles; telefone obrigatório, texto original até 32 caracteres e 10–13 dígitos normalizados. Somente sinais usuais de telefone são aceitos. Data deve ser finita e futura; início precisa pertencer à grade disponível.
- Preço, duração, término, estado, autor, perfil, estabelecimento e cliente não são valores aceitos do visitante. Preço e duração são lidos novamente do serviço, com locks compartilhados nas configurações usadas.
- Cliente sem perfil e atendimento `scheduled` são criados na mesma transação. Falhas desfazem ambos. Telefone não é identidade: não reutiliza nem altera cadastro existente com o mesmo telefone, podendo gerar duplicação segura.
- Preserva `appointment_guard`, `customer_guard` e `appointments_no_overlap` como última defesa concorrente, inclusive contra agendamento interno.
- `22023`: dados/configuração inválidos; `23P01`: horário indisponível ou conflito; `42501`: canal autenticado não permitido. PostgREST retorna HTTP 400 para `23P01`: o cliente deve distinguir conflitos pelo código SQLSTATE, não apenas pelo status HTTP. Mensagens não expõem linhas privadas. O recibo não autoriza consulta ou cancelamento público posterior.

### Limites

Não verifica propriedade do telefone, não envia confirmação, não implementa CAPTCHA ou limitação improvisada de requisições. Reservas falsas continuam sendo um risco antes de ampla divulgação. A tela pública não faz parte desta etapa.

### Verificação de preservação

Antes e depois da migração, os hashes do catálogo foram idênticos: políticas `9cf23d6d3d2d6c5891ca39fbd8d641e5`; gatilhos `5200fdd0d304dd9897ce8cf61278b2f3`; constraints `da550c6acad07409e2466bfcac45e413`; funções internas de cliente, agendamento e ocupação `0c073d74b02f0df5ebe5a32b11ccdaf7`.

Os testes de integração em `backend/tests/test_public_booking.py` usam a API real com fixtures de estabelecimentos criados pelo teste e remoção por seus IDs, nunca registros reais escolhidos por nome ou posição. A execução é opt-in; ver instruções em `backend/tests/README.md`.

O linter sinaliza as três novas funções por serem `SECURITY DEFINER` executáveis por `anon`: é uma exposição intencional, restrita aos contratos acima, não motivo para abrir tabelas nem para remover o acesso público solicitado. A verificação não constitui auditoria completa de segurança.

### Testes executados

- 27 testes de integração passaram pela API real: projeção pública, estabelecimento inativo/inexistente, serviços e profissionais de outro estabelecimento, validação de entrada, expediente/pausas/folgas, datas inválidas e passadas, grade de horários, dois movimentos de horário de verão, preço/duração relidos na confirmação e não vinculação por telefone.
- Duas reservas públicas simultâneas tiveram exatamente uma confirmação; a disputa com reserva interna também persistiu somente um atendimento. Reservas adjacentes foram aceitas. Falhas não deixaram clientes órfãos; confirmação e cancelamento internos continuaram permitidos sob as regras existentes.
- Leitura e inserção direta anônima de dados privados foram bloqueadas; a criação pública com sessão autenticada e a consulta anônima da função interna de ocupação também foram bloqueadas.
- 48 testes de regressão passaram. No navegador, a agenda interna abriu, atualizou e recarregou sem erros de página.
- Os estabelecimentos descartáveis e seus dependentes foram removidos; uma consulta final confirmou zero estabelecimentos de teste restantes.
- A verificação básica de segurança não encontrou problemas; análise profunda de código não foi executada. Os avisos intencionais do linter e os limites contra abuso continuam documentados acima.
