# CTI Nexus

Projeto Integrador · SENAI · ADS

```
CTI_NEXUS/
├── backend/          API Spring Boot 3.5 + Java 21 (porta 8080)
├── frontend/         Vue 3 + Vite (porta 5173)
└── analytics-python/ ETL, estatísticas e API FastAPI (porta 8000)
```

O Java valida a planilha e encaminha as linhas válidas ao serviço Python. O Python persiste os clientes, contratos, estatísticas e o snapshot de cada painel no PostgreSQL. O Java expõe o lote e o painel por rotas protegidas por JWT.

## Requisitos

- Java 21
- Node.js e npm
- Python 3.10+
- Docker com Docker Compose, para o PostgreSQL local

## Preparar o banco local

Na raiz do projeto:

```powershell
docker compose up -d postgres
```

O banco local de desenvolvimento usa `ctiinsights`, usuário `postgres` e senha `cti-nexus-local`. Esses valores são apenas para desenvolvimento local; use credenciais próprias nos ambientes compartilhados.

## Configuração

1. Copie `backend/.env.example` para `backend/.env`.
2. No `backend/.env`, configure `DB_URL=jdbc:postgresql://localhost:5432/ctiinsights`, `DB_USER=postgres`, `DB_PASSWORD=cti-nexus-local`, um `JWT_SECRET` aleatório com pelo menos 32 caracteres e `ADMIN_PASSWORD`.
3. Copie `analytics-python/.env.example` para `analytics-python/.env`. Use os mesmos dados PostgreSQL. Se preencher `ETL_API_KEY`, configure o mesmo valor em `ETL_KEY` no `backend/.env`.
4. Instale as dependências do frontend:

```powershell
cd frontend
npm install
cd ..
```

## Executar localmente

### Atalho: tudo em um terminal

Depois de preparar o banco, os arquivos `.env` e o ambiente Python (`.venv`, passo do Terminal 1 abaixo), rode na raiz:

```powershell
npm install
npm run dev:completo
```

Isso sobe o frontend, o backend com PostgreSQL e a API Python juntos. O comando `npm run dev` sobe só o frontend e o backend no modo H2 (sem Python e sem dashboard).

### Passo a passo: um terminal por serviço

Inicie cada serviço em um terminal separado, a partir da raiz do projeto.

**Terminal 1 — ETL e API Python**

```powershell
cd analytics-python
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — Backend Java**

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

**Terminal 3 — Frontend**

```powershell
cd frontend
npm run dev
```

Abra http://localhost:5173. O backend executa `schema.sql` ao iniciar, criando as tabelas necessárias no PostgreSQL.

## Problemas comuns no Windows

- **Docker Desktop:** instale com `winget install -e --id Docker.DockerDesktop` e use o backend WSL 2. Se aparecer "Virtual Machine Platform is not enabled", rode no PowerShell como administrador `Enable-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform -All` e **reinicie o Windows**. Antes de `npm run dev:completo`, espere o Docker Desktop mostrar "Engine running".
- **`uvicorn.exe` bloqueado pelo Device Guard / Controle Inteligente de Aplicativos:** use `python -m uvicorn` em vez de `uvicorn` (os scripts do `package.json` já fazem isso).
- **`py` ou `python` não encontrado:** instale com `winget install -e --id Python.Python.3.12`.
- **Login carregando sem parar:** confira se o backend está ligado. Se o PC entrou em suspensão, recarregue a página (Ctrl+Shift+R).

## API analítica

- `POST /api/uploads/validadas` — recebe o upload validado (requer autenticação).
- `GET /api/dashboard` — retorna as estatísticas persistidas do lote processado mais recente (requer autenticação).
- `GET /api/dashboard?loteId=<id>` — retorna as estatísticas de um lote específico (requer autenticação).
- `GET /api/dashboard/lotes` — lista o histórico de processamento (requer autenticação).
- `GET http://localhost:8000/saude` — verifica se o serviço Python está ativo.

As rotas do ETL são destinadas à comunicação entre os serviços; a chave opcional `ETL_API_KEY` deve ser a mesma em `backend/.env` (`ETL_KEY`) e `analytics-python/.env` (`ETL_API_KEY`).

## Testes

```powershell
cd backend
.\mvnw.cmd test
cd ..\analytics-python
py -m unittest discover -s tests
cd ..\frontend
npm test
npm run build
```

Planilhas prontas para testar o upload ficam em `testes/planilhas/`: `teste_validos.csv` (10 linhas válidas) e `teste_erros.csv` (1 válida e 19 com erro, uma para cada regra).

## Modo local sem PostgreSQL

O perfil Java `local` usa H2 para testar as funcionalidades Java sem Azure ou Docker:

```powershell
cd backend
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
```

Esse perfil não compartilha o banco com o ETL Python. Para testar o fluxo completo de upload e dashboard, inicie o PostgreSQL e execute os serviços Java e Python com a mesma configuração de banco descrita acima.

## Primeiro acesso

Entre com o e-mail definido em `ADMIN_EMAIL` (padrão `admin@cti.local`) e a senha definida em `ADMIN_PASSWORD`. Depois de 5 senhas erradas, o login daquele e-mail fica bloqueado por 15 minutos. Novos usuários se cadastram em `/cadastro` e só entram depois que o administrador aprovar em **Usuários**.

## Deploy (Azure + Vercel)

| Parte | Onde | Pasta |
|---|---|---|
| Banco | Azure PostgreSQL (ou Neon) | — |
| Python | Azure App Service · Python 3.12 · Linux | `analytics-python` |
| Java | Azure App Service · Java 21 · Java SE · Linux | `backend` |
| Site | Vercel · Vite | `frontend` |

Ordem: banco → Python → Java → Vercel → `CORS_ORIGINS` no Java.

### Variáveis de ambiente

**Python** — `DB_HOST`, `DB_PORT=5432`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSLMODE=require`, `ETL_API_KEY`, `SCM_DO_BUILD_DURING_DEPLOYMENT=true`.
Comando de inicialização: `python -m uvicorn api:app --host 0.0.0.0 --port 8000`.

**Java** — `DB_URL=jdbc:postgresql://HOST:5432/BANCO?sslmode=require`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET` (32+ caracteres), `ETL_URL=https://<python>.azurewebsites.net/etl`, `ETL_KEY` (igual ao `ETL_API_KEY`), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS=https://<site>.vercel.app` (sem `/` no fim).

**Vercel** — `VITE_API_URL=https://<java>.azurewebsites.net/api` (com ou sem `/api`).

### Workflows criados pela Azure (Central de Implantação)

O projeto é um monorepo, então o primeiro deploy falha até ajustar as pastas no arquivo que a Azure cria em `.github/workflows/`:

- Python (`main_<app-python>.yml`): `pip install -r analytics-python/requirements.txt` e `cd analytics-python && zip ../release.zip ./* -r`.
- Java (`main_<app-java>.yml`): `mvn clean install -f backend/pom.xml` e o caminho do artefato `${{ github.workspace }}/backend/target/*.jar`.

### Testar

```powershell
python testes/testar_tudo.py --back https://<java>.azurewebsites.net --python https://<python>.azurewebsites.net
```
