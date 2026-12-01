# Hostinger — critérios de aceitação
- Node 22, npm install, npm test e npm audit --omit=dev --audit-level=high com resultados registrados.
- Executar node server.js em um único processo; DATA_DIR absoluto, privado, persistente e fora do deploy; verificar permissões e persistência após atualização.
- Definir PORT conforme plataforma, CORS_ORIGINS e WS_ORIGINS explícitos. HTTPS/WSS obrigatório externamente.
- Provisionar administrador com servidor parado; remover ADMIN_INITIAL_PASSWORD após uso.
- Validar /health, /admin, login, isolamento de aplicações, CRUD, revogação, WebSocket e reconexão por proxy real.
- Testar desligamento SIGTERM e reinício, lock residual e backup/restauração em diretório separado.
- Medir RSS e latência sob carga representativa; limites atuais não são capacidade comprovada.
- Não publicar produção sem aprovação e evidência dos testes. Não remover lock sem confirmar ausência de escritores.
