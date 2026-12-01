# Instalação candidata — Hostinger
Não é certificação de compatibilidade. Validar primeiro em ambiente de teste.
1. Configurar aplicação Node.js 22, raiz do repositório, entrada server.js, comando npm start, um processo. Não usar build estático.
2. Definir DATA_DIR absoluto em volume persistente privado fora do deploy e da raiz pública. Criar com permissão 0700. Confirmar que o plano permite escrita e persistência nesse caminho.
3. Configurar PORT fornecido pela plataforma e origens HTTPS exatas em CORS_ORIGINS e WS_ORIGINS. Incluir a origem do próprio servidor para SDK browser.
4. Executar npm install, npm test, npm audit --omit=dev --audit-level=high e npm run preflight. Preflight cria o diretório se ausente; não grava dados de aplicação.
5. Com servidor parado, fornecer ADMIN_INITIAL_PASSWORD por ambiente seguro e executar npm run admin:provision. Remover a variável imediatamente. Não gravar senha no Git ou histórico de comandos.
6. Iniciar npm start; validar /health e /admin por HTTPS e /ws por WSS. Seguir HOSTINGER-CHECKLIST.md.
7. Antes de atualização, parar servidor, criar backup fora do deploy (npm run backup -- create /caminho/privado/backup.json), verificar (npm run backup -- verify /caminho/privado/backup.json). Nunca restaurar sobre DATA_DIR ativo.
8. Se WRITER_LOCKED, confirmar que nenhum escritor está ativo antes de intervenção manual. Não automatizar remoção de lock.
Rollback de código não deve restaurar dados automaticamente. Validar compatibilidade de formato antes de voltar versão. Não usar tokens irrestritos em frontend público.
