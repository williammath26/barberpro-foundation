# Roadmap — Agendaaê

## Concluído
- [x] Infraestrutura: Lovable Cloud ativo, projeto React + TypeScript inicializado.
- [x] Modelagem do banco: 10 tabelas, RLS, funções, gatilhos e índices.
- [x] Tela de login e cadastro (e-mail/senha, Google, Lovable) + redefinição de senha.
- [x] Cadastro da barbearia no painel (testado pelo usuário).
- [x] Módulo Serviços: nome, preço, duração, descrição e ativo/inativo (testes de regra passando).

- [x] Barbeiros e horários: cadastro, serviços de cada barbeiro, expediente semanal e folgas.

- [x] Analytics da Agenda: quatro eventos registrados; consultas bem-sucedidas, reservas, cancelamentos e conflitos validados no navegador com respostas simuladas.

## Pendente
- [x] Agenda: consulta diária, disponibilidade por serviço/barbeiro e registro com tratamento de conflitos; testes de regras e fluxos simulados passaram.
- [ ] Validar criação e cancelamento de um atendimento real na Agenda (aguarda cliente cadastrado e um horário real escolhido pelo usuário).
- [x] Clientes: cadastro, busca e histórico.
- [ ] Equipe: convidar administradores e recepcionistas.
- [ ] Agendamento pelo cliente: página pública escolhendo serviço, barbeiro e horário.
- [x] Infraestrutura de agendamento público: três funções com permissões explícitas e documentação; 27 testes reais de integração e 48 testes de regressão passaram, sem liberar leitura anônima das tabelas.
