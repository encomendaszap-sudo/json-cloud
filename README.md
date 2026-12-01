# JSON Cloud

Servidor Node.js / Express multiaplicação. Fase 1: bootstrap HTTP, configuração de armazenamento externo e health check. Nenhuma API de dados pública nesta fase.

## Hostinger
- Node.js 22, arquivo inicial server.js, comando npm start.
- Defina DATA_DIR como caminho absoluto privado, fora da pasta de deploy e da raiz pública. Confirme persistência e permissões com o provedor.
- PORT é fornecida pelo ambiente quando disponível.
- npm install; npm start.
- GET /health verifica inicialização HTTP.

## Roadmap
1. Armazenamento JSON atômico e fila por arquivo, instância única.
2. Aplicações isoladas, credenciais com hash, permissões por caminho.
3. CRUD dinâmico /api/{appId}/{arquivo}/{chave}.
4. Painel administrativo e auditoria.
5. Revisões, idempotência, histórico durável, WebSocket e reconexão.
6. SDK, backups e testes de implantação.

Nunca publique dados, credenciais ou arquivos .env. Não habilite múltiplos processos escritores sem coordenação. Compatibilidade real com Hostinger ainda precisa de teste.

## Backup offline
Com o servidor parado, consulte [contrato de backup](docs/contracts/backup.md). Nunca restaure sobre o DATA_DIR existente.
