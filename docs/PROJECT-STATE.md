# Estado atual
Implementado e enviado: bootstrap Express (server.js), configuração DATA_DIR, health check, motor JsonStorage e teste de isolamento/concorrência.
Não verificado: execução de npm test, instalação de dependências e deploy Hostinger.
Limitações conhecidas: storage ainda não ligado à API; autorização e cadastro inexistentes; revisão/idempotência duráveis pendentes; leitura cria diretórios; remoção da raiz grava objeto vazio; chaves restritas a ASCII alfanumérico, hífen e underscore; arrays são valores, não caminhos navegáveis. Validar symlinks e persistência real antes de produção.
Próxima tarefa: revisar e testar storage, definir contratos de revisão e idempotência; implementar cadastro e credenciais antes de expor CRUD.

Atualização: ApplicationRegistry implementado com cadastro e tokens por aplicação, hash, expiração e revogação. Testes escritos, não executados. Sem rotas públicas. Próximo: revisar storage e registry, implementar autorização por caminho e contrato de operações duráveis.
