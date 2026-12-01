# HTTP v1
/api/{appId}/{file}/{keys...}. Authorization: Bearer token. GET reads; GET ?since=N syncs; POST push; PUT set; PATCH shallow merge; DELETE remove. Mutations require Idempotency-Key; X-Expected-Revision optional integer. JSON bodies including primitives. Responses JSON, POST 201, other success 200; missing data represented by exists:false. Errors safe codes, 401 missing token, 403 denied, 409 conflict. No credentials in URLs. No public admin provisioning yet.

CORS_ORIGINS: lista separada por vírgulas de origens exatas sem barra final; padrão vazio. OPTIONS permitido somente para origem cadastrada. CORS não substitui autenticação. Não habilitado para /admin.
