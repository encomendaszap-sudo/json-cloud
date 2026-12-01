# Estado atual
Bootstrap, storage, registry, permissões e operações internas implementados. Revisões e recibos persistentes por arquivo/credencial, histórico dos últimos 256 caminhos alterados e sync por snapshot autorizado implementados. Testes escritos, não executados. HTTP autenticado montado no Express; WebSocket autenticado e inscrições implementados; API administrativa inicial com provisionamento offline, sessão segura e CSRF implementada. Limites: 10 MB por estado incluindo metadados, 10000 recibos sem expiração (bloqueia novas mutações ao atingir limite), escritor único, chaves ASCII, arrays não navegáveis, leitura cria diretórios. Arquivos legados exigem migração explícita. Sync exige cursor de snapshot anterior do mesmo caminho; histórico não contém valores nem replay incremental. Próximo: executar testes, revisar limites e validar interface e implementar administradores por aplicação e backups. Interface /admin inicial implementada; API não implantada; explorador JSON inicial implementado; monitoramento em memória e auditoria administrativa diária implementados; papéis, backups e SDK pendentes. Auditoria best effort, sem retenção ou proteção contra adulteração; métricas de disco pendentes. Hostinger não validada.

Contas administrativas owner/manager/viewer e isolamento por aplicação implementados sem validação executada. Próximo: backups e restauração; testar isolamento antes de produção. Alteração de papéis, recuperação de senha e auditoria individual pendentes.

Backup offline completo ou por aplicação, verificação SHA256 e restauração completa em novo DATA_DIR implementados. Painel, agendamento, retenção, restauração parcial e coordenação de escritores pendentes. Próximo: SDK e validação integrada. Nenhum teste executado.

SDK JavaScript nativo implementado: HTTP, WebSocket, fallback com requestId, reconexão e inscrições. Fila offline persistente, CORS, testes integrados e publicação pendentes. Próximo: validação real e correção de falhas.

Auditoria inicial: CI Node 22 configurada em push/PR/manual; corrigido carregamento de sessão delegada no painel, limpeza de dados administrativos no logout e rejeição de DATA_DIR com symlink. Clone local bloqueado por DNS; resultado CI ainda não confirmado. Não publicar antes dos testes e revisão de limites, CORS, fila offline e escritor único.

Auditoria 12.3: lock exclusivo em DATA_DIR para entrada CLI, provisionamento e backup offline. Lock residual após crash exige inspeção manual; não remover enquanto escritor ativo. CORS HTTP por origens explícitas; sem credenciais cookie cross-origin. WS origin policy e drenagem completa de operações pendentes antes de liberar lock ainda precisam revisão. Testes não confirmados.

Auditoria 12.4: política Origin WS explícita, drenagem de tarefas WS inclusive sessões desconectadas, limite de saída inclui próxima mensagem. Testes e comportamento do proxy Hostinger não confirmados. Próximo: SDK, reconexão e fila offline.

12.5: SDK outbox opcional persistente, adaptador localStorage, FIFO, retry periódico com requestId e confirmação explícita, bloqueio por conflito. Sem coordenação multiaba ou adaptador Node persistente pronto; testes escritos não executados. Próximo: backup, desempenho e validação integrada.

12.6: limites de fila de mutações e verificação adicional de manifesto de backup, compatível com arquivos antigos. Sem benchmark ou testes confirmados; limite de recibos permanece para evitar duplicação. Próximo: validação integrada e revisão Hostinger.

12.7: test/integration.test.js cobre HTTP -> WS com mesmo recibo, SDK e outbox. Consulta de workflow por commit retornou lista vazia (conector filtra PR); não comprova execução nem aprovação. Publicação bloqueada até npm test e validação de proxy/volume.

## Validação confirmada — 2026-12-01
CI #42, run 46629128034, Node 22.23.5: 17 testes aprovados, 0 falhas, 0 vulnerabilidades reportadas pelo npm audit. Aviso de runtime Node 20 das actions v4, não da aplicação. PR #1 integrado à main no commit 04f2f41c81d9fc66f64e544d4d1d2b299c51bad1. Esta evidência substitui as notas anteriores de testes não executados para a versão validada. Hostinger, preflight real e carga ainda não validados. Não houve deploy.
