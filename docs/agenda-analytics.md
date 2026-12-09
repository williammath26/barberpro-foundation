# Analytics da Agenda

O acompanhamento usa os eventos nativos do Lovable. Não envia nomes, e-mails, telefone, observações, identificadores de barbearia/cliente/barbeiro, valores ou datas de atendimento. Nenhuma mudança de acesso ou schema foi necessária.

| Evento | Momento contado | Propriedades |
|---|---|---|
| `project.agenda_availability_consulted` | Consulta da disponibilidade retorna com sucesso. Inclui atualizações manuais e automáticas (foco na janela e invalidação após alterações); exclui a rechecagem interna de reserva. Não representa visitantes únicos. | `busy_interval_count`: quantidade de intervalos ocupados/folgas retornados, não quantidade de horários disponíveis. |
| `project.agenda_appointment_booked` | Inclusão de um atendimento concluída com sucesso na Agenda. | Nenhuma. |
| `project.agenda_appointment_cancelled` | Atualização para cancelado concluída com sucesso na Agenda. Confirmação, conclusão e falha de cancelamento não contam. | Nenhuma. |
| `project.agenda_booking_conflict` | Tentativa de reserva recusada por horário indisponível na rechecagem ou conflito simultâneo no banco (`23P01`). Erros genéricos e de permissão não contam. | `stage`: `availability_recheck` ou `database`. |

Os eventos são emitidos nos handlers existentes. Analytics indisponível não impede consultas, reservas ou cancelamentos. São medições de uso da Agenda, não um registro contábil completo de operações feitas por outros caminhos.

O catálogo em `.lovable/events.json` contém exatamente quatro eventos. Ele foi validado localmente e pelo coletor. A recepção real dos eventos não é exercitada no localhost: os testes usam um coletor em memória. Eventos do preview não aparecem nos relatórios de tráfego publicado; publique a versão para iniciar o acompanhamento no site publicado. A coleta respeita as escolhas de consentimento e Global Privacy Control.

## Verificação

- `bun run test --maxWorkers=2`
- `lovable auth-session --json --self`
- `python3 tests/agenda-analytics.py`

O teste de navegador intercepta respostas da API e substitui o coletor apenas na página localhost. Confere sucesso, falhas, ambos os conflitos, ausência de dados pessoais e continuidade da operação quando analytics falha. Não grava dados fictícios na aplicação nem no coletor real.

## Métrica principal

Agendamentos marcados como concluídos a cada semana são contados pelos atendimentos persistidos com `status = completed`. Os eventos acima não substituem essa métrica e não adicionam um evento de conclusão.
