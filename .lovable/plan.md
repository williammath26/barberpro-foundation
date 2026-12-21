# Infraestrutura de agendamento público do Agendaaê

## Objetivo e limite desta etapa

Permitir que visitantes sem conta consultem um estabelecimento pelo slug, vejam horários livres e registrem um atendimento com nome e telefone. Entregar as três operações PostgreSQL, documentação e testes. A tela `/agendar/:slug` não será desenvolvida nesta etapa de infraestrutura.

A regra central é: um visitante pode reservar um horário, mas não pode consultar clientes ou atendimentos de outras pessoas nem acessar dados privados de outro estabelecimento.

Nenhuma alteração no banco será executada antes da aprovação deste plano. A implementação será aditiva, sem remover tabelas, colunas, políticas, funções ou dados existentes.

## Análise confirmada no banco atual

- Existem dez tabelas de negócio com RLS habilitada. As políticas consultadas são destinadas a `authenticated`; não há política permitindo leitura ou escrita direta anônima.
- O catálogo registra privilégios de tabela para `anon`, mas a RLS continua bloqueando o acesso direto. Não ampliar esses privilégios nem modificar as políticas existentes.
- `barbershops.slug` é único. Serviços, profissionais, clientes e atendimentos pertencem a um estabelecimento; chaves estrangeiras compostas impedem vínculos de atendimento entre estabelecimentos.
- `appointments_no_overlap` é uma restrição de exclusão para intervalos sobrepostos do mesmo profissional nos estados `scheduled` e `confirmed`. Será preservada como proteção final contra reservas simultâneas.
- `appointment_guard` já verifica serviço, profissional, vínculo profissional–serviço, expediente e folgas; calcula o término. O bloqueio de horários passados não se aplica ao ramo sem usuário autenticado, portanto a nova operação deverá validá-lo explicitamente.
- `customer_guard` admite a execução sem usuário autenticado. A nova função deverá validar nome e telefone por conta própria, sem usar isso como autorização para operações arbitrárias.
- `get_barber_busy_slots` exige autenticação e retorna intervalos ocupados, incluindo folgas. Não será liberada para `anon` nem alterada: a nova consulta retornará apenas disponibilidade.
- As três operações públicas solicitadas não constam entre as funções consultadas.

### Caminhos existentes revisados

A agenda interna consulta estabelecimentos e dados do dia, usa a função de ocupação para disponibilidade, revalida antes da inserção e altera estados diretamente sob RLS. O histórico de clientes lê atendimentos sob RLS. Os gatilhos de proteção do estabelecimento e de atualização, além das chaves estrangeiras e exclusão, permanecem intactos. Nenhum desses caminhos receberá mudanças de comportamento.

## Operações propostas

### 1. `get_public_booking_page(_slug text)`

- Validar slug e localizar somente um estabelecimento ativo.
- Retornar uma projeção explícita: nome, slug e fuso; serviços ativos com identificador, nome, descrição, preço e duração; profissionais ativos com identificador e nome de exibição; vínculos válidos entre esses serviços e profissionais.
- Não retornar `created_by`, `profile_id`, membros da equipe, contatos pessoais, clientes, atendimentos, motivos de folga ou qualquer linha inteira com `SELECT *`.
- Slug inexistente e estabelecimento inativo terão a mesma resposta pública de indisponibilidade.

### 2. `get_public_available_slots(_slug text, _service_id uuid, _barber_id uuid, _date date)`

- Resolver o estabelecimento pelo slug e conferir que o serviço e profissional são ativos, pertencem a ele e estão vinculados.
- Consultar um único dia por chamada; validar data e fuso IANA no servidor.
- Usar a duração salva do serviço e gerar candidatos a cada 15 minutos, a partir do início de cada período de expediente, como na agenda interna.
- Converter horários locais para instantes com o fuso do estabelecimento, respeitando mudanças de horário de verão e rejeitando horários locais inexistentes.
- Excluir horários passados, intervalos que ultrapassem o expediente, atravessem pausas ou mudem de dia, folgas e sobreposição com `scheduled`/`confirmed`.
- Retornar somente início e término dos horários livres, sem intervalos ocupados nem seus motivos ou identificadores.

### 3. `create_public_appointment(_slug text, _service_id uuid, _barber_id uuid, _starts_at timestamptz, _full_name text, _phone text)`

- Não aceitar preço, duração, término, estado, identificador de cliente, autor, perfil ou estabelecimento arbitrário como parâmetros.
- Validar nome aparado de 2 a 150 caracteres; telefone obrigatório com 10 a 13 dígitos após normalização, com limite de comprimento do texto original; rejeitar entradas nulas, controles, datas não finitas e horários passados.
- Resolver e revalidar estabelecimento, serviço, profissional e vínculo no banco. Ler preço e duração atuais; proteger as linhas consultadas contra alterações durante a transação.
- Verificar novamente que o início solicitado corresponde a um horário elegível da mesma regra usada na consulta pública.
- Criar um cadastro de cliente sem perfil e o atendimento em uma única transação, em estado `scheduled`, com preço e duração obtidos do serviço.
- Não localizar, vincular, editar ou revelar um cliente existente usando apenas o telefone informado: telefone sem verificação não comprova identidade. Isso pode gerar cadastros repetidos, mas não permite se apropriar de históricos existentes.
- Preservar os gatilhos existentes e a exclusão concorrente. Se ocorrer conflito na inserção, desfazer também a criação do cliente.
- Retornar apenas o comprovante da reserva recém-criada: identificador opaco, início, término, preço, duração e estado. Esse identificador não dará acesso público posterior ao atendimento.
- Mensagens públicas serão controladas, sem detalhes de SQL, nomes de clientes ou conteúdo de registros privados.

## Segurança e permissões necessárias

- Criar funções `SECURITY DEFINER` com `search_path = pg_catalog` e referências totalmente qualificadas a tabelas e funções. Nenhum SQL dinâmico baseado no visitante.
- Usar proprietário controlado para a execução privilegiada e limitar rigorosamente os dados e operações permitidos pelos parâmetros.
- Revogar `EXECUTE` de `PUBLIC` nas funções novas antes de conceder permissões explícitas.
- Conceder as duas consultas a `anon` e `authenticated`.
- Conceder a criação pública a `anon`; não a `authenticated`. A futura página deverá usar uma chamada realmente anônima, mesmo quando aberta por alguém logado, sem enviar sua sessão. Isso evita mudar os gatilhos atuais que tratam inserções de usuários autenticados de forma diferente.
- Se forem necessários auxiliares SQL para compartilhar validação e disponibilidade, não conceder sua execução a `PUBLIC`, `anon` ou `authenticated`; somente as funções de entrada os utilizarão.
- Não criar políticas RLS públicas em `customers`, `appointments`, `profiles`, `shop_memberships` ou nas demais tabelas. Não liberar `get_barber_busy_slots` para visitantes.
- Não usar nem expor credenciais administrativas no navegador. As chamadas públicas usarão apenas a chave publicável.

## Riscos e limites

- Uma função `SECURITY DEFINER` contorna RLS: erros de implementação podem expor dados. Mitigação: campos permitidos explícitos, filtro de estabelecimento em todas as consultas, parâmetros restritos e testes negativos.
- Um visitante pode enviar nome ou telefone de outra pessoa; esta etapa não verifica propriedade do telefone e não deve afirmar que verifica identidade.
- Um endpoint de reserva anônima pode receber reservas falsas ou em excesso. Esta etapa não inclui CAPTCHA, confirmação por telefone nem limitação de requisições improvisada; essas proteções devem ser avaliadas antes de ampla divulgação.
- A disponibilidade pode mudar entre consulta e confirmação. Revalidação transacional e restrição de exclusão garantem que apenas uma reserva conflitante persista.
- Cada estabelecimento ativo será consultável pelo seu slug, conforme o escopo solicitado. Não haverá listagem pública global nem publicação de contatos pessoais.
- Não alterar agendamentos existentes, históricos, folgas, dados de clientes ou permissões da equipe. Nenhum dado de teste deve permanecer no ambiente usado por clientes reais.

## Implementação após aprovação

1. Aplicar uma migração aditiva pelo mecanismo de migrações do Lovable Cloud, com as três operações, auxiliares privados se necessários e concessões explícitas.
2. Regenerar os tipos e documentar contratos, retornos, falhas, permissões e isolamento em `docs/database.md`.
3. Acrescentar testes de integração ao conjunto existente; usar fixtures controladas e reversão transacional quando disponível. Testes concorrentes que exigem duas conexões deverão usar ambiente isolado ou fixtures próprias com limpeza garantida, nunca reservas reais.
4. Executar os testes novos, regressões existentes e verificações de permissões. Informar separadamente qualquer caso não executado por falta de ambiente ou credenciais de teste.

## Critérios de aceitação e testes

- `anon` acessa as três operações previstas, mas não lê nem escreve diretamente clientes, atendimentos, perfis ou membros.
- Consultas retornam somente os campos públicos definidos; slug inexistente e estabelecimento inativo não revelam registros privados.
- Serviço/profissional inativo, vínculo ausente e identificadores de outro estabelecimento são rejeitados.
- Nome/telefone inválidos, datas não finitas, horários passados e início fora da grade são rejeitados no servidor.
- Expediente, pausas, folgas, duração, limites do dia e fusos diferentes, incluindo horário de verão, produzem os horários corretos.
- Preço e duração persistidos são exatamente os atuais do banco; parâmetros de preço/duração não existem no contrato público.
- Falha de reserva não deixa cliente órfão. Telefone repetido não altera nem expõe cadastro anterior.
- Duas reservas concorrentes sobrepostas: exatamente uma persiste; reservas adjacentes são permitidas.
- Reserva pública e reserva interna disputando o mesmo horário obedecem à mesma restrição de exclusão.
- Consulta autenticada de ocupação, criação interna, confirmação/cancelamento e histórico de clientes mantêm suas regras atuais.
- Comparar definições de RLS, gatilhos e constraints antes/depois para comprovar que as proteções existentes não foram modificadas.

Nenhuma migração foi aplicada e nenhum teste de criação foi executado nesta etapa de análise.
