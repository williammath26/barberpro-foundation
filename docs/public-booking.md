# Agendaaê — Agendamento público

## Objetivo

Permitir que qualquer cliente agende sem criar conta, usando um endereço público por estabelecimento:

`/agendar/:slug`

O slug já é criado no cadastro de `barbershops` por `CreateBarbershopForm`. A URL de produção será divulgada como `https://agendaae.com.br/agendar/:slug` quando o domínio estiver configurado.

## Estado atual identificado

- `barbershops` já possui `slug` e `timezone`.
- Serviços, profissionais, vínculos profissional-serviço, expediente e folgas já existem.
- A agenda interna já calcula horários com fuso do estabelecimento e considera expediente/ocupação.
- O cadastro interno grava diretamente em `appointments`, mas depende de um cliente existente.
- A documentação atual de RLS descreve leitura de estabelecimentos/serviços para usuários autenticados e criação de clientes/agendamentos vinculada ao próprio cliente. Portanto, o fluxo anônimo não pode ser habilitado com segurança apenas adicionando uma rota React.

## Contrato necessário no Lovable Cloud / Supabase

**Não alterar migrations ou schema diretamente pelo GitHub.** Antes de ativar a tela pública, implementar e validar no Lovable as funções abaixo como RPCs PostgreSQL `SECURITY DEFINER`, com `search_path` fixo, validação completa de entrada e permissões `EXECUTE` explícitas para `anon` e `authenticated` somente onde necessário.

### 1. `get_public_booking_page(_slug text)`

Retorna somente dados públicos do estabelecimento ativo:
- id, nome, slug, telefone/endereço público (se aplicável) e timezone;
- serviços ativos (id, nome, descrição, preço, duração);
- profissionais ativos (id, nome de exibição);
- vínculos entre profissionais e serviços.

Não retornar e-mails privados, IDs de usuários/perfis, clientes, observações, dados internos ou lista de agendamentos.

### 2. `get_public_available_slots(_slug text, _barber_id uuid, _service_id uuid, _date date)`

Retorna apenas os horários livres para aquele profissional/serviço/data, no fuso do estabelecimento. Deve validar:
- estabelecimento ativo e slug válido;
- profissional ativo pertencente ao estabelecimento;
- serviço ativo pertencente ao estabelecimento e vinculado ao profissional;
- expediente do profissional, folgas e duração do serviço;
- não oferecer horários passados.

Não retornar nomes, telefones, IDs ou intervalos de clientes/agendamentos existentes.

### 3. `create_public_appointment(...)`

Recebe slug, profissional, serviço, início do horário, nome e telefone do cliente (e e-mail opcional, se o produto decidir coletá-lo). Deve executar tudo em uma única transação:
- validar novamente estabelecimento, serviço, profissional, vínculo, expediente, folga e horário futuro;
- recalcular duração e preço no servidor; nunca confiar em preço/duração enviados pelo navegador;
- localizar/criar o registro de cliente daquele estabelecimento sem expor clientes existentes;
- criar o agendamento com status `scheduled` e snapshot de preço/duração;
- impedir conflito simultâneo no banco (constraint/lock apropriado);
- retornar apenas confirmação mínima do novo agendamento, sem dados de terceiros.

Não aceitar `customer_id`, `barbershop_id`, preço, duração ou status arbitrários do navegador. Não permitir leitura pública de tabelas de clientes ou agendamentos. Considerar proteção anti-abuso (limite de requisições e CAPTCHA se necessário).

## Fluxo da página

1. Abrir `/agendar/:slug` e carregar a página pelo RPC público.
2. Escolher serviço.
3. Escolher profissional (ou oferecer “qualquer profissional” em uma etapa futura).
4. Escolher data e consultar horários pelo RPC.
5. Informar nome e telefone.
6. Confirmar e mostrar resumo do agendamento.
7. Exibir estado amigável quando o estabelecimento não existir, estiver inativo ou não tiver horários.

## Regras de produto

- Cliente não precisa criar conta.
- Cada estabelecimento usa o próprio slug já gerado no cadastro.
- O link deve aparecer no painel do estabelecimento com ação de copiar/compartilhar, após a página pública estar funcional.
- O link não fica ativo para agendamento até as RPCs e permissões anônimas serem implementadas e testadas.
- A agenda interna continua sendo a fonte de verdade para o estabelecimento.
- Timezone sempre vem de `barbershops.timezone`; não assumir o fuso do dispositivo.

## Critérios de aceite

- Visitante anônimo consegue consultar somente informações públicas e horários livres.
- Visitante anônimo consegue criar um agendamento sem criar conta.
- Não consegue consultar clientes, telefones de terceiros, notas, ou agendamentos existentes.
- Tentativas com slug/serviço/profissional incompatíveis são rejeitadas.
- Dois clientes tentando o mesmo horário simultaneamente não conseguem gerar conflito.
- Horários respeitam expediente, folgas, duração e fuso do estabelecimento.
- O novo agendamento aparece na agenda interna como `scheduled`.
- Build, lint e testes automatizados passam; testes reais de RLS/RPC são feitos no projeto Supabase/Lovable de desenvolvimento.