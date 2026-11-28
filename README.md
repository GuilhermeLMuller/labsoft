# Como executar o projeto

O projeto usa um frontend React/Vite, um backend FastAPI e um banco PostgreSQL remoto. O Docker Compose inicia o frontend e o backend; não é necessário instalar PostgreSQL localmente.

Para testar sem acesso ao banco remoto, veja [Banco de dados local](#banco-de-dados-local).

## Pré-requisitos

- Docker com Docker Compose instalado e em execução.

### Instalar o Docker

Se você ainda não tiver o Docker instalado:

- **Windows ou macOS:** baixe e instale o [Docker Desktop](https://www.docker.com/products/docker-desktop/).
- **Linux:** siga as [instruções oficiais de instalação](https://docs.docker.com/engine/install/) para sua distribuição e instale também o [Docker Compose](https://docs.docker.com/compose/install/linux/).

Após a instalação, inicie o Docker Desktop ou o serviço Docker, conforme seu sistema. Para conferir a instalação, execute no terminal:

```bash
docker --version
docker compose version
```

## Iniciar com Docker

Em um banco existente, execute antes a migração `labsoft-banco_de_dados/database/4-livros-deletados.sql` no PostgreSQL. O script adiciona a coluna `deletado` aos livros existentes. O banco deve conter um usuário do tipo `administrador` para acessar a opção **Administrar livros** após o login. O cadastro de livros utiliza o bucket R2 configurado no backend e aceita arquivos PDF e capas JPEG.

Na raiz do repositório, execute:

```bash
docker compose up --build
```

Na primeira execução, o Docker precisa baixar imagens e dependências. Quando os serviços estiverem prontos, acesse:

- Aplicação: http://localhost:8443
- Documentação da API: http://localhost:8000/docs

Para parar, pressione `Ctrl+C`. Para remover os contêineres criados pelo Compose, execute:

```bash
docker compose down
```

## Banco de dados local

Para executar um PostgreSQL no Docker e testar o site sem o banco da faculdade, use o arquivo `labsoft-banco_de_dados/meu-projeto/.env.r2.local` fornecido no repositório. Ele configura o bucket R2 compartilhado para testes, separado do bucket usado com o banco da faculdade.

Na raiz do repositório, execute:

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
```

O Docker cria o banco, as tabelas e um plano de assinatura inicial. O backend usa esse banco local e o bucket de teste em vez dos valores correspondentes configurados em `backend/.env`. Acesse http://localhost:8443, crie uma conta e faça login com ela. O banco começa vazio: contas e livros do servidor da faculdade não são copiados automaticamente. Os PDFs e as capas cadastrados são enviados ao bucket de teste, compartilhado entre os colegas que usam essa configuração. Como cada banco local gera IDs independentemente, cadastros de livros em computadores diferentes podem sobrescrever arquivos com o mesmo ID nesse bucket; use buckets separados para evitar colisões.

Para verificar os serviços ou consultar os logs do backend:

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml ps
docker compose -f docker-compose.yml -f docker-compose.local.yml logs backend
```

Para parar os serviços, execute:

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml down
```

Os dados locais permanecem salvos em um volume Docker após parar os serviços. Para apagar todos esses dados e começar novamente, use `docker compose -f docker-compose.yml -f docker-compose.local.yml down -v` antes de iniciar de novo. Os scripts de inicialização só são executados quando o volume é criado pela primeira vez.
