# Arquitetura obrigatória

## Transportes
Express HTTP e WebSocket (biblioteca ws) no mesmo servidor HTTP e PORT. Ambos usam um serviço de operações comum; nenhuma regra de negócio duplicada. WebSocket suporta autenticação, get/set/patch/push/remove, subscribe/unsubscribe e sync. HTTP oferece operações equivalentes e recuperação de alterações. SDK usa reconexão com backoff e fallback HTTP. Validar suporte a upgrade e timeouts na Hostinger antes de produção.

## Protocolo
Envelope com requestId, appId, action, path, data e expectedRevision opcional. Autenticação da sessão antes de operações; validar autorização em cada operação e inscrição. Tokens nunca em URLs ou logs. Resposta correlacionada por requestId, sucesso, revisão ou erro estruturado. Confirmação somente após persistência. Identificadores de mutação duráveis por aplicação e credencial, compartilhados entre transportes; revisão e deduplicação persistidas atomicamente com a mutação. Conflitos explícitos, sem sobrescrita silenciosa quando expectedRevision divergir. Inscrições recebem alterações autorizadas, inclusive caminhos ancestrais/descendentes relevantes. Reconexão por cursor durável ou snapshot se histórico expirado. Limites de mensagens, heartbeat, backpressure, rate limiting e expiração/revogação de sessões.

## Console /admin
Interface responsiva em português, sem build obrigatório. Login administrativo seguro, sessões HttpOnly/Secure/SameSite, proteção CSRF, rate limiting. Primeiro administrador provisionado fora da API pública. Dashboard com métricas reais; aplicações e limites; explorador JSON com edição e revisão; geração, rotação e revogação de tokens; administradores e papéis; permissões por caminho; conexões socket; auditoria; backups/restauração; documentação API; configurações. Segredos exibidos uma única vez e armazenados como hashes. Isolamento por aplicação inclusive logs e backups. Não disponibilizar operações administrativas sem autenticação.

## Persistência e implantação
DATA_DIR absoluto privado fora do deploy, validado inclusive contra symlinks e raiz pública. Uma instância escritora inicialmente. Gravação atômica, filas por arquivo, recuperação após falhas e backups. Não publicar dados no Git. Node 22, Express, npm start, sem Docker. Testar persistência após redeploy, permissões e WebSocket real na Hostinger.

## Ordem de implementação
1. Storage e testes.
2. Identidade, aplicações e credenciais.
3. Serviço de operações e HTTP.
4. WebSocket e sincronização durável.
5. Console administrativo e explorador.
6. SDK, auditoria, backups e validação Hostinger.

Este documento é especificação, não confirmação de implementação.
