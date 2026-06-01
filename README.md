# BikeVital API

REST API (Fastify + MongoDB) do BikeVital.

## Desenvolvimento local

```bash
npm install
cp .env.example .env
npm run dev
```

A API sobe em `http://localhost:9000` (porta padrão).

### Stack Docker (desenvolvimento)

```bash
npm run dev:docker
```

Usa [`docker-compose.dev.yml`](docker-compose.dev.yml): MongoDB na porta host `27018`, API com hot-reload (`Dockerfile.dev`).

### Testes de integração

```bash
npm run test:integration
```

Sobe apenas o MongoDB via `docker-compose.dev.yml` e executa os testes em `tests/integration`.

## Deploy na Hostinger (Docker + GitHub Actions)

O deploy usa a action oficial [Deploy on Hostinger VPS](https://github.com/marketplace/actions/deploy-on-hostinger-vps): push na branch `main` (ou execução manual) envia o [`docker-compose.yml`](docker-compose.yml) de produção para a VPS, faz build da imagem e sobe **apenas a API** na porta **9000**. O banco de dados em produção é o **MongoDB Atlas** (acessível pelo painel web); não há container Mongo na VPS.

### Pré-requisitos na VPS

- Docker e Docker Compose instalados
- Porta **9000** liberada no firewall
- (Opcional) DNS apontando para o IP da VPS

O painel admin (`bikeVitalAdmin`) pode rodar no mesmo host na porta 80 com `project-name` diferente (`bikevital-admin` vs `bikevital-api`).

### GitHub — Environment `production`

Crie o environment **production** em `Settings → Environments → production` e configure:

| Tipo | Nome | Descrição |
|------|------|-----------|
| Secret | `HOSTINGER_API_KEY` | API key do painel Hostinger |
| Secret | `MONGODB_URI` | URI completa do Atlas (ex.: `mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/`) |
| Variable | `HOSTINGER_VM_ID` | ID numérico da VPS (ex.: hostname `srv123456.hstgr.cloud` → `123456`) |
| Variable | `MONGODB_DATABASE` | Nome do banco no Atlas (ex.: `bikevital_prod`); usado por `client.db()` após conectar |
| Variable | `JWT_ISSUER` | Emissor JWT (ex.: `bikevital`) |
| Variable | `JWT_AUDIENCE` | Audience JWT (ex.: `bikevital`) |
| Variable | `ADMIN_FRONTEND_ORIGINS` | URL(s) do admin, separadas por vírgula (ex.: `http://SEU_IP` ou `https://admin.seudominio.com`) |
| Secret | `JWT_SECRET` | Segredo HS256 com pelo menos 32 caracteres |
| Secret | `GOOGLE_CLIENT_ID` | OAuth Google (obrigatório em produção — D-08) |
| Secret | `APPLE_CLIENT_ID` | Sign in with Apple |
| Secret | `APPLE_TEAM_ID` | |
| Secret | `APPLE_KEY_ID` | |
| Secret | `APPLE_PRIVATE_KEY` | Conteúdo do `.p8` com `\n` literais entre linhas |

Repositório **privado**: configure SSH deploy key na VPS e em `Settings → Deploy keys` (ver documentação Hostinger da action).

### MongoDB Atlas

1. **Database Access** — usuário e senha com permissão no cluster.
2. **Network Access** — adicione o IP público da VPS Hostinger (recomendado) ou `0.0.0.0/0` temporariamente para validar o deploy.
3. No GitHub, `MONGODB_URI` (secret) com a connection string incluindo senha; `MONGODB_DATABASE` (variable) com o nome do banco desejado.

Nunca commite a URI no repositório. Se a senha foi exposta, rotacione no Atlas.

### Branch `main`

O workflow dispara apenas em `main`. Se o repositório ainda usa `master`:

```bash
git branch -m master main
git push -u origin main
```

Defina `main` como default branch no GitHub e remova `master` remota se desejado.

### Integração com o admin

No repositório **bikeVitalAdmin**, atualize a variable `VITE_API_BASE_URL` no environment `production` para a URL pública da API, por exemplo:

- `http://SEU_IP_VPS:9000`

Faça redeploy do admin após alterar. A API precisa de `ADMIN_FRONTEND_ORIGINS` apontando para a origem onde o admin é servido (CORS).

### Teste local do compose de produção

Exporte as variáveis obrigatórias, incluindo `MONGODB_URI` apontando ao Atlas (ou outro Mongo), e execute:

```bash
docker compose build
docker compose up
```

### Redeploy manual

No GitHub: **Actions** → **Deploy to Hostinger** → **Run workflow**.

### Verificação

```bash
curl http://SEU_IP_VPS:9000/health
```

Resposta esperada com `mongo: "ready"` quando a API alcançar o Atlas. Na VPS, `docker ps` deve listar somente o container da API (sem `mongo`).
