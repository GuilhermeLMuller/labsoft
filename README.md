# Como executar o projeto

O projeto usa um frontend React/Vite, um backend FastAPI e um banco PostgreSQL remoto. O Docker Compose inicia o frontend e o backend.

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

## Fluxo de execução para o administrador

Se você quiser entrar como um usuário administrador, então use as seguintes credenciais:
email: polivraria@gmail.com
senha: quadripoli3

1. Clique em **Entrar**, informe as credenciais de administrador descritas acima e selecione o perfil de administrador.
2. Acesse **Administrar livros** para cadastrar um livro. Preencha título, autor, gênero e ano de publicação e envie o PDF e a capa em JPEG.
3. Na mesma página, pesquise livros por título, autor, gênero ou sinopse. Use **Remover** para retirá-los do catálogo e **Restaurar** para disponibilizá-los novamente.
4. Acesse **Dashboard** para consultar usuários, acessos, leituras e downloads, além dos dados por categoria e por livro.
5. Volte à página inicial para demonstrar a busca no catálogo, as recomendações e a página de detalhes de um livro.
6. Acesse **Meu perfil** para visualizar o histórico, os favoritos, as avaliações e as estatísticas.

Para parar, pressione `Ctrl+C` no terminal. Para remover os contêineres criados pelo Compose, execute:

```bash
docker compose down
```
