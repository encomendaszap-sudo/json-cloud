# Admin v1
Provisionamento offline com DATA_DIR e ADMIN_INITIAL_PASSWORD, executar node scripts/provision-admin.js com servidor parado. Senha mínima 16 caracteres, scrypt com salt. Sessão em memória de 8h, cookie Secure HttpOnly SameSite Strict, CSRF obrigatório em mutações. HTTPS obrigatório. API /admin/api/login, /session, /logout, /applications, /applications/:id/credentials. Somente administrador global inicial. Interface /admin implementada em HTML/CSS/ESM, com login, aplicações, credenciais e métricas de contagem. Papéis, auditoria e explorador pendentes. Rate limit por IP observado pelo Express; configurar proxy confiável antes da produção.

Explorador: GET /applications/:id/files, GET /applications/:id/data?path=..., POST /applications/:id/data com action set/remove, path, data, expectedRevision e requestId. Somente sessão global autenticada; CSRF em escrita; usa motor compartilhado. Importação/exportação local do conteúdo do editor, sem backup integral.

Monitoramento e auditoria global: ver docs/contracts/monitor.md. A interface consulta métricas e registros por data UTC mediante atualização manual.

Contas delegadas: owner cria manager/viewer com IDs explícitos, desativa contas e lista metadados. GET/POST /accounts e DELETE /accounts/:username exclusivos do owner. Manager acessa dados e credenciais das aplicações atribuídas; viewer somente GET. Sessões verificam desativação a cada requisição. Login aceita username, default owner. Alteração de papéis, recuperação de senha e auditoria individual ainda pendentes.
