# SMS Homologado

Landing page comercial para apresentação dos serviços SMS, RCS e e-mail, com formulário de contato integrado à plataforma One360 para criação de oportunidades.

- **Produção:** https://smshomologado.com.br
- **Versão em produção:** `v1.0.2` (validação em 03/12/2026; tag a publicar)
- **Versão anterior:** `v1.0.1`
- **Hospedagem:** KingHost

## Arquitetura

```mermaid
flowchart TD
    P[Diretório público www] --> A[Landing page HTML, CSS e JavaScript]
    A --> B[Cloudflare Turnstile]
    B --> C[POST /api/leads - Node.js / Express]
    C --> D[Cloudflare Siteverify]
    D -->|Token válido| E[One360 - createOpportunity]
    E --> F[Oportunidade comercial]
    D -->|Token inválido| G[Requisição rejeitada]
```

O front-end utiliza a Site Key pública do Turnstile. O servidor valida o token junto ao Cloudflare antes de chamar a One360. A chave secreta e as credenciais comerciais permanecem no ambiente privado do back-end.

Desde a v1.0.2, o Express utiliza `PUBLIC_DIR` para localizar o HTML e os recursos estáticos. Em produção, o diretório é `/home/smshomologado/www`; no ambiente local, quando a variável não é definida, utiliza-se `__dirname` (diretório de `server.js`).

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

O arquivo `.env` é mantido fora do versionamento. `node_modules/` é gerado pela instalação das dependências. A estrutura acima não é uma listagem exaustiva do repositório. Os PNGs originais das imagens convertidas podem ser preservados localmente; a página utiliza os WebPs correspondentes.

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

Configure um `.env` privado. Os valores abaixo são exemplos ou marcadores, não credenciais reais.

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

`PUBLIC_DIR` é opcional no ambiente local. Se definido, deve apontar para o diretório que contém `index.html`, `css/`, `js/` e `img/`. Não utilize o caminho Linux da produção no ambiente Windows.

Inicie o servidor:

```powershell
node server.js
```

Abra `http://127.0.0.1:3000` e verifique a saúde da aplicação:

```powershell
curl.exe -i http://127.0.0.1:3000/api/health
```

Para testar o formulário localmente, utilize um widget Turnstile autorizado para o ambiente local e credenciais One360 de teste, quando disponíveis. Não utilize credenciais de produção para testes não autorizados.

## Rotas HTTP

| Método | Rota | Finalidade |
| --- | --- | --- |
| GET | `/` | Entrega o HTML a partir do diretório público configurado. |
| GET | `/api/health` | Verifica a resposta do servidor; não testa a integração externa. |
| POST | `/api/leads` | Valida o formulário e tenta criar a oportunidade na One360. |

O Express disponibiliza `/css`, `/js` e `/img` a partir das respectivas pastas em `PUBLIC_DIR` ou, na ausência da variável, no diretório de `server.js`.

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
- Limite de 5 requisições à rota de leads por janela de 15 minutos, conforme a chave padrão do express-rate-limit.
- Desde a v1.0.1, `app.set("trust proxy", 1)` configura a confiança em um salto de proxy. A configuração foi testada localmente e implantada; ainda é necessário confirmar com a KingHost a topologia e o tratamento de `X-Forwarded-For`, inclusive a impossibilidade de falsificação do IP pelo cliente.
- Limite de 16 KB para o corpo JSON e validação dos campos recebidos.
- Deduplicação em memória por HMAC-SHA256: janela de 15 minutos para envios confirmados e 3 minutos para resultados incertos. A proteção não persiste após reinício do processo nem é compartilhada entre instâncias.
- Timeout de 10 segundos para a verificação Turnstile e 15 segundos para a API One360.
- Credenciais lidas de variáveis de ambiente, nunca publicadas em `www` nem no Git.

## Publicação na KingHost

A implantação funciona sem `.htaccess`. O Criador de Sites anterior foi cancelado, permitindo a publicação da landing page própria.

### Front-end

Via SFTP, envie `index.html`, `css/`, `img/` e `js/` ao diretório `/home/smshomologado/www/`. Preserve os demais arquivos necessários da hospedagem e não publique credenciais. Em atualizações que introduzam novos recursos, envie-os antes do HTML que os referencia.

### Back-end

A aplicação Node.js é mantida em `/home/smshomologado/apps_nodejs/`. Preserve a estrutura já configurada, a porta e o mapeamento existente da API. Envie apenas os arquivos alterados e necessários; caso haja mudanças de dependências, utilize o procedimento de instalação da hospedagem com base no lockfile.

No `.env` privado de produção, mantenha:

```dotenv
PUBLIC_DIR=/home/smshomologado/www
```

Não é necessário duplicar o front-end em `apps_nodejs` para a v1.0.2 quando `PUBLIC_DIR` está configurado corretamente. As cópias antigas não foram removidas nesta etapa.

Se houver alteração do `.env` ou do código do servidor, reinicie a aplicação pelo painel Node.js da KingHost, considerando uma breve indisponibilidade. A versão de Node.js e a configuração interna do proxy ainda precisam ser registradas a partir do painel da hospedagem.

### Verificação pós-publicação

```powershell
curl.exe -i -H "Cache-Control: no-cache" "https://smshomologado.com.br/api/health"
curl.exe -I "https://smshomologado.com.br/img/Imagem-telefone.webp"
```

Confira a página, todos os recursos visuais, o Turnstile, o retorno de `POST /api/leads` e a criação da oportunidade na One360 com dados de teste autorizados. A resposta de saúde pode ser armazenada em cache; para diagnóstico, utilize também os logs da aplicação e, se necessário, uma URL com parâmetro único.

## Desempenho e otimizações da v1.0.2

- Conversão de quatro imagens PNG para WebP, preservando suas dimensões originais.
- Redução do tamanho agregado dessas imagens de aproximadamente 5,68 MiB para 0,42 MiB (92,64%).
- Definição de atributos `width` e `height` nas imagens e preservação do carregamento preguiçoso nas imagens das soluções.
- Carregamento não bloqueante da folha de estilos da fonte Inter, com fallback `noscript`.
- Centralização dos recursos estáticos por meio de `PUBLIC_DIR`.

### Lighthouse (Mobile)

| Indicador | Antes | Depois |
| --- | ---: | ---: |
| Performance | 67 | 85 |
| Acessibilidade | 96 | 96 |
| Boas práticas | 100 | 100 |
| SEO | 92 | 92 |
| First Contentful Paint (FCP) | 3,5 s | 2,5 s |
| Largest Contentful Paint (LCP) | 11,5 s | 3,8 s |
| Total Blocking Time (TBT) | 0 ms | 0 ms |
| Cumulative Layout Shift (CLS) | 0,027 | 0,027 |
| Speed Index | 3,5 s | 2,5 s |

Ganho observado de 18 pontos em performance e redução aproximada de 67% no LCP. Os relatórios foram realizados com variantes distintas do domínio (`www` e sem `www`); são resultados de laboratório indicativos, sujeitos à variação, e não uma comparação controlada nem métricas de usuários reais. A pontuação de 85 foi aceita para esta versão; novas otimizações de desempenho ficaram fora do escopo atual.

## Backup e recuperação

As versões 1.0.0 e 1.0.2 possuem backups locais separados do Git, com front-end, back-end e credenciais criptografadas. O backup da v1.0.2 está em `C:\Backups\SMS_Homologado_v1.0.2`, organizado em `frontend/`, `backend/` e `credenciais/`.

A comparação da v1.0.2 não apontou diferenças de conteúdo pelo Git em `index.html`, `css/`, `js/`, `server.js`, `package.json` e `package-lock.json`. A pasta `img/` apresentou diferenças na comparação de diretórios, mas os sete recursos utilizados pelo site (quatro WebPs, dois logos e favicon) tiveram hashes SHA-256 idênticos entre o projeto local e o backup baixado da produção.

Para obter o código da versão anterior sem alterar a branch de trabalho atual:

```powershell
git fetch --tags origin
git worktree add --detach ../SMS_Homologado_v1.0.1 v1.0.1
```

Após a publicação da tag v1.0.2, o mesmo procedimento poderá ser usado com essa versão. Antes de restaurar em produção, faça um backup da versão atualmente publicada. Restaure o front-end, o back-end e as configurações compatíveis com a versão escolhida; em versões anteriores à v1.0.2, o Express utiliza o diretório de `server.js` para os recursos estáticos. Preserve as credenciais vigentes, sem sobrescrever chaves mais recentes com credenciais revogadas. Valide novamente o formulário e a One360.

A tag identifica o código; não armazena credenciais nem substitui o backup das configurações da hospedagem.

## Histórico de versões

### v1.0.2 — 03/12/2026

- Otimização das imagens e do carregamento das fontes; atributos de dimensões nas imagens.
- Centralização dos recursos estáticos com `PUBLIC_DIR`.
- Validação do desempenho, Turnstile e integração One360 após as alterações.
- Backup atualizado e comparação dos arquivos de código e das imagens utilizadas.

### v1.0.1 — 02/12/2026

- Configuração `trust proxy` com um salto para tratamento de IPs atrás do proxy da hospedagem.
- Teste local de limitação de requisições e validação funcional em produção. A segurança da cadeia de proxy permanece pendente de confirmação.

### v1.0.0 — 02/12/2026

- Publicação inicial da landing page própria e integração com One360.
- Validação funcional do acesso HTTPS, rota de saúde, Turnstile e criação de oportunidade.

## Pendências técnicas

- Confirmar com a KingHost a cadeia de proxies e o tratamento de `X-Forwarded-For`; revisar logs após a alteração de `trust proxy`.
- Testar rejeição de tokens reutilizados e revisar a validação de hostname/action do Siteverify. A rejeição de tokens ausentes e inválidos já foi testada.
- Avaliar persistência da deduplicação e implementar testes automatizados, se necessário.
- Registrar versão do Node.js e configuração interna de publicação da KingHost.
- Manter cópia adicional protegida do backup em local autorizado e testar a restauração.
- Revisitar desempenho futuramente, se necessário, usando a mesma URL e condições de teste.

O HTTP 401 observado na requisição PAT do Cloudflare foi identificado como parte do fluxo de verificação, sem impedir o envio bem-sucedido. A versão atual teve validação funcional, não uma auditoria completa de segurança. O script `npm test` permanece um marcador sem testes automatizados implementados.
