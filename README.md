# SMS Homologado

Landing page comercial para apresentação dos serviços SMS, RCS e e-mail, com formulário de contato integrado à plataforma One360 para criação de oportunidades.

- **Produção:** https://smshomologado.com.br
- **Versão em produção:** `v1.0.1` (02/12/2026)
- **Commit de referência do código:** `e4a3dbf`
- **Versão anterior:** `v1.0.0`
- **Hospedagem:** KingHost

## Arquitetura

```mermaid
flowchart TD
    A[Landing page HTML, CSS e JavaScript] --> B[Cloudflare Turnstile]
    B --> C[POST /api/leads - Node.js / Express]
    C --> D[Cloudflare Siteverify]
    D -->|Token válido| E[One360 - createOpportunity]
    E --> F[Oportunidade comercial]
    D -->|Token inválido| G[Requisição rejeitada]
```

O front-end utiliza a Site Key pública do Turnstile. O servidor recebe o token do formulário e valida-o junto ao Cloudflare antes de chamar a One360. A chave secreta e as credenciais comerciais permanecem no ambiente privado do back-end.

## Estrutura principal

```text
SMS_Homologado/
├── index.html
├── css/
├── img/
├── js/
│   └── scripts.js
├── server.js
├── package.json
├── package-lock.json
├── .gitignore
└── README.md
```

O arquivo `.env` é mantido fora do versionamento. `node_modules/` é gerado pela instalação das dependências. O diagrama de arquivos acima não é uma listagem exaustiva do repositório.

## Tecnologias e dependências

- HTML, CSS e JavaScript.
- Node.js, com suporte nativo a `fetch` e `AbortSignal.timeout` (recomenda-se Node.js 22 ou 24 LTS compatível com a hospedagem; a versão instalada em produção deve ser registrada).
- Express `^5.3.0`.
- dotenv `^18.0.10`.
- express-rate-limit `^8.7.5`.
- Cloudflare Turnstile.
- API One360.
- Git, GitHub e FileZilla.

As versões efetivamente instaladas das dependências são determinadas pelo `package-lock.json` ao executar `npm ci`.

## Configuração local

Na raiz do projeto, instale as dependências:

```powershell
npm ci
```

Configure um `.env` privado com os nomes abaixo. Os valores são exemplos ou marcadores, não credenciais reais.

```dotenv
PORT=3000
HOST=127.0.0.1
ONE360_BASE_URL=https://api.exemplo.invalid
ONE360_API_KEY=<chave-autorizada>
ONE360_QUEUE_ID=<id-da-fila>
ONE360_PIPELINE_ID=<id-do-pipeline>
ONE360_STAGE_ID=<id-da-etapa>
ONE360_RESPONSIBLE_ID=<id-do-responsavel>
TURNSTILE_SECRET_KEY=<chave-secreta>
```

O servidor também aceita `PORT_SERVER`, com prioridade sobre `PORT`. Quando `PORT_SERVER` é definido, o host padrão passa a ser `0.0.0.0`, salvo se `HOST` for configurado. Preserve os valores exigidos pelo ambiente KingHost.

Inicie o servidor:

```powershell
node server.js
```

Abra `http://127.0.0.1:3000` e verifique a saúde da aplicação:

```powershell
curl.exe -i http://127.0.0.1:3000/api/health
```

Para testar o formulário localmente, utilize um widget Turnstile autorizado para o ambiente local e credenciais One360 de teste, quando disponíveis. Não utilize as credenciais de produção para testes não autorizados.

## Rotas HTTP

| Método | Rota | Finalidade |
| --- | --- | --- |
| GET | `/` | Entrega o HTML quando a página é servida pelo Express. |
| GET | `/api/health` | Verifica a resposta do servidor; não testa a integração externa. |
| POST | `/api/leads` | Valida o formulário e tenta criar a oportunidade na One360. |

O Express também disponibiliza `/css`, `/js` e `/img` a partir das respectivas pastas locais, quando presentes.

### Formulário de leads

A rota recebe JSON com os campos `name`, `phone`, `email`, `credit` (opcional) e `turnstileToken`. O telefone é normalizado para o formato brasileiro com prefixo `+55`.

Após validar os dados e o token, o back-end chama `POST /int/createOpportunity` na URL base da One360, utilizando HTTPS. Os IDs de fila, pipeline, etapa e responsável são definidos pelas variáveis de ambiente. O servidor exige um ID inteiro positivo na resposta da One360 para considerar a criação confirmada.

| Status HTTP | Interpretação |
| --- | --- |
| 201 | Oportunidade criada com sucesso. |
| 200 | Envio repetido já registrado ou concluído por outra requisição. |
| 400 | Dados inválidos ou token ausente/inadequado. |
| 403 | Token Turnstile rejeitado. |
| 409 | Envio recente com resultado incerto; conferir a One360 antes de repetir. |
| 429 | Limite de requisições atingido. |
| 502 | Não foi possível confirmar a criação na One360. |
| 503 | Configuração incompleta ou verificação de segurança indisponível. |

## Segurança e controle de duplicidade

- Validação do token Turnstile no servidor, via `Siteverify`.
- Limite de 5 requisições à rota de leads por janela de 15 minutos, conforme a chave padrão do express-rate-limit. Verificar o tratamento de IPs atrás do proxy da hospedagem antes de ajustar a configuração.
- Limite de 16 KB para o corpo JSON e validação dos campos recebidos.
- Deduplicação em memória por HMAC-SHA256: janela de 15 minutos para envios confirmados e 3 minutos para resultados incertos. A proteção não persiste após reinício do processo nem é compartilhada entre instâncias.
- Timeout de 10 segundos para a verificação Turnstile e 15 segundos para a API One360.
- Credenciais lidas de variáveis de ambiente, nunca publicadas em `www` nem no Git.

## Publicação na KingHost

A implantação validada em 02/12/2026 funciona sem `.htaccess`. O Criador de Sites anterior foi cancelado, permitindo a publicação da landing page própria.

### Front-end

Via SFTP ou FTPS, envie `index.html`, `css/`, `img/` e `js/` ao diretório `/home/smshomologado/www/`. Preserve os demais arquivos necessários da hospedagem e não publique credenciais.

### Back-end

A aplicação Node.js é mantida no diretório privado da aplicação dentro de `apps_nodejs`. Preserve a estrutura já configurada, a porta e o mapeamento existente da API. Envie apenas os arquivos alterados e necessários; caso haja mudanças de dependências, utilize o procedimento de instalação da hospedagem com base no lockfile.

Se houver alteração do `.env` ou do código do servidor, reinicie a aplicação pelo painel Node.js da KingHost, considerando uma breve indisponibilidade. O caminho completo da aplicação, a versão de Node.js e a configuração interna do proxy ainda precisam ser registrados a partir do painel da hospedagem.

### Verificação pós-publicação

```powershell
curl.exe -i -H "Cache-Control: no-cache" "https://smshomologado.com.br/api/health"
```

Confira a página, os recursos visuais, o Turnstile, o retorno de `POST /api/leads` e a criação da oportunidade na One360 com dados de teste autorizados. A resposta de saúde pode ser armazenada em cache; para diagnóstico, utilize também os logs da aplicação e, se necessário, uma URL com parâmetro único.

## Backup e recuperação

A cópia de produção da versão 1.0.0 foi baixada para um diretório local separado do Git, com front-end, back-end e backup criptografado das credenciais. Os sete arquivos/diretórios principais foram comparados com o projeto local, sem diferenças apontadas pelo Git.

Para obter o código da versão estável sem alterar a branch de trabalho atual:

```powershell
git fetch --tags origin
git worktree add --detach ../SMS_Homologado_v1.0.0 v1.0.0
```

Antes de restaurar em produção, faça um backup da versão atualmente publicada. Utilize o procedimento de publicação acima e restaure as credenciais vigentes pelo armazenamento seguro, sem sobrescrever chaves mais recentes com credenciais revogadas. Valide novamente o formulário e a One360.

A tag identifica o código; não armazena credenciais nem substitui o backup das configurações da hospedagem.

## Situação da versão 1.0.0

Validado em produção em 02/12/2026: acesso HTTPS, exibição da landing page, resposta HTTP 200 da rota de saúde, verificação Turnstile no navegador, retorno HTTP 201 do formulário e criação da oportunidade em tempo real na One360.

Pendências de revisão:

- Identificar a origem de uma requisição HTTP 401 observada no navegador, sem impacto aparente no envio bem-sucedido.
- Testar rejeição de tokens ausentes, inválidos e reutilizados, sem criação de oportunidades indevidas.
- Revisar hostname/action na resposta Siteverify, tratamento de IP no proxy, limitação de requisições e persistência de deduplicação.
- Revisar responsividade, acessibilidade e desempenho.
- Verificar histórico e código em busca de possíveis segredos fora do `.env`.
- Registrar versão do Node.js, caminho privado e configuração de publicação da KingHost em documentação interna.
- Manter cópia adicional protegida do backup em local autorizado e testar a restauração.

O script `npm test` da versão 1.0.0 ainda é um marcador sem testes automatizados implementados. A validação registrada acima foi funcional, não uma auditoria completa de segurança.
