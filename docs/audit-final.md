# Auditoria de estabilização

Revisão estática: rotas administrativas verificam sessão, CSRF e atribuição do projeto; WebSocket verifica credenciais a cada 30 segundos e reautoriza leituras de inscrições. Interface invalida respostas pendentes ao trocar/sair do projeto. Cache de variantes expira após 30 dias; originais referenciados são preservados.

Pendências de homologação: execução npm test, instalação Sharp, teste de backup/restauração, teste real do painel e SDK em navegador externo, teste Hostinger com múltiplos workers. Não considerar revisão estática equivalente a aprovação dos testes. GitHub Actions ainda não apresentou execução na consulta realizada.
