# Credenciais v1
Serviço interno ApplicationRegistry: create(name), get(id), list(), issue(appId, options), revoke(appId,id), authenticate(appId,token,permission).
Tokens aleatórios de 256 bits, exibidos na emissão; digest SHA-256 persistido. Permissões read/write por aplicação; expiração opcional e revogação. Nenhuma rota pública nesta etapa. Namespace _system reservado; transportes devem aceitar somente IDs registrados e verificar autorização a cada operação. Permissões por caminho e login administrativo ainda pendentes. Não registrar tokens em logs.
