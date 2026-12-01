# Guia AI-First
Entrada: AGENTS.md. Estado: PROJECT-STATE.md. Arquitetura: ARCHITECTURE.md. Planejamento: ROADMAP.md. Índice legível por máquina: modules.json.
Cada módulo implementado deve ter manifest.json com id, status, entrypoints, exports, dependencies, invariants, tests e contracts. Mantenha referências a arquivos existentes; módulos planejados ficam no índice com status planned. Não crie abstrações vazias apenas para preencher diretórios.
Dependências: transportes -> operações -> autorização e armazenamento. Administração usa serviços, não acesso direto aos arquivos. Storage não depende de transportes. Contratos públicos versionados; mudanças incompatíveis exigem decisão e plano de migração.
Fluxo: inspecionar estado e código, definir escopo, verificar contratos, implementar, testar, atualizar documentação, revisar diff. Registre decisões em docs/decisions com contexto, alternativas, decisão e consequências. Não confunda planejamento com implementação.
Critérios de conclusão: testes relevantes executados ou bloqueio registrado; segurança revisada; documentação sincronizada; nenhuma credencial no Git; compatibilidade Node 22 preservada. 
