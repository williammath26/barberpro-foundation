# Testes de integração Supabase

Os testes deste diretório acessam um projeto Supabase real. Use preferencialmente um projeto separado de QA, nunca o banco de produção.

Configure no ambiente ou no arquivo `.env` da raiz do repositório:

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `QA_USER_B_EMAIL`: e-mail de uma conta de teste com papel owner na loja QA
- `QA_USER_B_PASSWORD`: senha dessa conta de teste
- `QA_SHOP_ID`: UUID da barbearia usada pelos testes

Não versione o arquivo `.env` nem compartilhe as credenciais. O arquivo `.env.example` contém apenas os nomes das variáveis.

Para executar: `python -m pytest backend/tests`.
Os testes de integração serão ignorados automaticamente quando as variáveis obrigatórias não estiverem configuradas.

## Agendamento público

Dependências Python: `pytest` e `httpx`. Os testes em `test_public_booking.py` verificam a API real, não respostas simuladas. Exigem opt-in com `PUBLIC_BOOKING_TEST_OWNER_TOKEN` ou `PUBLIC_BOOKING_TEST_SESSION_FILE`, apontando para um JSON privado com `access_token`. A conta deve poder criar estabelecimentos; cada fixture cria seu próprio estabelecimento e o remove, com os dependentes, no final. Use preferencialmente um ambiente isolado de QA. Não versione nem imprima a sessão.

Com URL e chave publicável configuradas, execute `python3 -m pytest backend/tests/test_public_booking.py -q`. Sem sessão opt-in esses testes são ignorados. Incluem projeção pública, isolamento, validações, expediente/folgas/fuso, reservas simultâneas, preço/duração do banco, rollback e competição com agenda interna.
