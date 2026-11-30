from fastapi import FastAPI, Query, Depends, HTTPException, UploadFile, File, Form
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from sqlalchemy import or_
import secrets
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, StreamingResponse
import starlette.status as status
from typing import List, Optional
from database import engine
import models
from logic import *
from schemas.auth import LoginInput, RegisterInput
from schemas.usuario import *
from schemas.livros import *
from schemas.assinatura import *
from schemas.avaliacao import *
from schemas.livrousuario import *

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

models.Base.metadata.create_all(bind=engine)

security = HTTPBasic()

@app.get("/livros/generos")
def listar_generos():
    session = SessionLocal()
    try:
        generos = {}
        for (valor,) in session.query(models.Livro.genero).filter(models.Livro.genero.isnot(None)).all():
            for parte in valor.split(";"):
                nome = parte.strip()
                if nome:
                    chave = nome.casefold()
                    if chave not in generos or nome < generos[chave]:
                        generos[chave] = nome
        return sorted(generos.values(), key=str.casefold)
    finally:
        session.close()

def require_admin(credentials: HTTPBasicCredentials = Depends(security), id_usuario: int = Query(...)):
    session = SessionLocal()
    try:
        account = session.query(models.Assinatura).filter(models.Assinatura.email == credentials.username).first()
        if not account or not secrets.compare_digest(account.senha_hash.encode(), credentials.password.encode()):
            raise HTTPException(status_code=401, detail="Credenciais inválidas")
        user = session.get(models.Usuario, id_usuario)
        if not user or user.id_assinatura != account.id_assinatura or user.tipo != "administrador":
            raise HTTPException(status_code=403, detail="Acesso permitido apenas a administradores")
    finally:
        session.close()


@app.get("/admin/livros", dependencies=[Depends(require_admin)])
def admin_search_books(query: str = Query(..., min_length=1), limit: int = Query(100, ge=1, le=200)):
    session = SessionLocal()
    try:
        term = f"%{query.strip()}%"
        if not query.strip():
            return []
        books = session.query(models.Livro).filter(or_(models.Livro.titulo.ilike(term), models.Livro.autor.ilike(term), models.Livro.genero.ilike(term), models.Livro.sinopse.ilike(term))).order_by(models.Livro.id_livro).limit(limit).all()
        return [{"id": book.id_livro, "titulo": book.titulo, "autor": book.autor, "genero": book.genero, "deletado": book.deletado} for book in books]
    finally:
        session.close()


@app.post("/admin/livros", dependencies=[Depends(require_admin)])
def admin_create_book(titulo: str = Form(..., min_length=1, max_length=255), autor: str = Form(..., min_length=1, max_length=150), genero: str = Form(..., min_length=1, max_length=100), ano_de_publicacao: int = Form(..., ge=0, le=32767), pais: str = Form("", max_length=100), linguagem: str = Form("", max_length=100), sinopse: str = Form(""), restricao_de_idade: int = Form(0, ge=0, le=32767), pdf: UploadFile = File(...), capa: UploadFile = File(...)):
    if not titulo.strip() or not autor.strip() or not genero.strip():
        raise HTTPException(status_code=400, detail="Título, autor e gênero são obrigatórios")
    if pdf.file.read(5) != b"%PDF-" or capa.file.read(3) != b"\xff\xd8\xff":
        raise HTTPException(status_code=400, detail="Envie um PDF válido e uma capa JPEG válida")
    pdf.file.seek(0)
    capa.file.seek(0)
    session = SessionLocal()
    uploaded = []
    try:
        book = models.Livro(titulo=titulo.strip(), autor=autor.strip(), genero=genero.strip(), ano_de_publicacao=ano_de_publicacao, pais=pais or None, linguagem=linguagem or None, sinopse=sinopse or None, restricao_de_idade=restricao_de_idade)
        session.add(book)
        session.flush()
        bucket = os.environ["R2_BUCKET_NAME"]
        for file, key, content_type in [(pdf, f"livros/{book.id_livro}.pdf", "application/pdf"), (capa, f"capas/{book.id_livro}.jpg", "image/jpeg")]:
            uploaded.append(key)
            r2.upload_fileobj(file.file, bucket, key, ExtraArgs={"ContentType": content_type})
        session.commit()
        return {"message": "Livro cadastrado com sucesso", "id": book.id_livro}
    except Exception:
        session.rollback()
        for key in uploaded:
            try:
                r2.delete_object(Bucket=os.environ["R2_BUCKET_NAME"], Key=key)
            except Exception:
                pass
        raise
    finally:
        session.close()


@app.patch("/admin/livros/{book_id}", dependencies=[Depends(require_admin)])
def admin_set_book_status(book_id: int, deletado: bool):
    session = SessionLocal()
    try:
        book = session.get(models.Livro, book_id)
        if not book:
            raise HTTPException(status_code=404, detail="Livro não encontrado")
        book.deletado = deletado
        session.commit()
        return {"message": "Livro removido" if deletado else "Livro restaurado"}
    finally:
        session.close()


@app.get("/")
async def root():
    return {"message": "Hello World"}


@app.get("/auth/plans")
async def subscription_types():
    return list_subscription_types()


@app.post("/auth/register")
async def register(new_account: RegisterInput):
    try:
        return register_account(new_account.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.post("/auth/login")
async def login(login_data: LoginInput):
    try:
        return login_account(login_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=401, content={"message": str(exc)})

## User ##

@app.get("/data/usuarios")
async def get_usuarios(
    id_usuario: Optional[int] = Query(None, description="Filtrar por ID do usuário"),
    nome: Optional[str] = Query(None, description="Filtrar por nome"),
    tipo: Optional[str] = Query(None, description="Filtrar por tipo"),
    idade: Optional[int] = Query(None, description="Filtrar por idade"),
    id_assinatura: Optional[int] = Query(None, description="Filtrar por assinatura"),
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    return list_usuarios(nome=nome, tipo=tipo, idade=idade, id_assinatura=id_assinatura, offset=offset, limit=limit, id_usuario=id_usuario)


@app.post("/data/usuarios")
async def create_user_endpoint(user_data: CreateUserInput):
    try:
        return create_user(user_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.put("/data/usuarios", dependencies=[Depends(require_admin)])
async def replace_user_endpoint(user_data: ReplaceUserInput):
    try:
        return replace_user(user_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/usuarios/nome")
async def update_user_name_endpoint(user_data: UpdateUserNameInput):
    try:
        return update_user_name(user_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/usuarios/tipo", dependencies=[Depends(require_admin)])
async def update_user_tipo_endpoint(user_data: UpdateUserTipoInput):
    try:
        return update_user_tipo(user_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/usuarios/idade")
async def update_user_idade_endpoint(user_data: UpdateUserIdadeInput):
    try:
        return update_user_idade(user_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.delete("/data/usuarios")
async def delete_user_endpoint(user_data: DeleteUserInput):
    try:
        return delete_user(user_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


## livros ##
@app.post("/data/livros", dependencies=[Depends(require_admin)])
async def create_book_endpoint(book_data: CreateBookInput):
    try:
        return create_book(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.put("/data/livros", dependencies=[Depends(require_admin)])
async def replace_book_endpoint(book_data: ReplaceBookInput):
    try:
        return replace_book(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livros/autor", dependencies=[Depends(require_admin)])
async def update_book_autor_endpoint(book_data: UpdateBookAutorInput):
    try:
        return update_book_autor(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livros/ano", dependencies=[Depends(require_admin)])
async def update_book_ano_endpoint(book_data: UpdateBookAnoInput):
    try:
        return update_book_ano(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livros/pais", dependencies=[Depends(require_admin)])
async def update_book_pais_endpoint(book_data: UpdateBookPaisInput):
    try:
        return update_book_pais(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livros/linguagem", dependencies=[Depends(require_admin)])
async def update_book_linguagem_endpoint(book_data: UpdateBookLinguagemInput):
    try:
        return update_book_linguagem(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livros/sinopse", dependencies=[Depends(require_admin)])
async def update_book_sinopse_endpoint(book_data: UpdateBookSinopseInput):
    try:
        return update_book_sinopse(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livros/idade", dependencies=[Depends(require_admin)])
async def update_book_idade_endpoint(book_data: UpdateBookIdadeInput):
    try:
        return update_book_idade(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livros/titulo", dependencies=[Depends(require_admin)])
async def update_book_titulo_endpoint(book_data: UpdateBookTituloInput):
    try:
        return update_book_titulo(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livros/genero", dependencies=[Depends(require_admin)])
async def update_book_genero_endpoint(book_data: UpdateBookGeneroInput):
    try:
        return update_book_genero(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.delete("/data/livros", dependencies=[Depends(require_admin)])
async def delete_book_endpoint(book_data: DeleteBookInput):
    try:
        return delete_book(book_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})

## Assinatura ##

@app.post("/data/assinaturas")
async def create_assinatura_endpoint(assinatura_data: CreateAssinaturaInput):
    try:
        return create_assinatura(assinatura_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.put("/data/assinaturas", dependencies=[Depends(require_admin)])
async def replace_assinatura_endpoint(assinatura_data: ReplaceAssinaturaInput):
    try:
        return replace_assinatura(assinatura_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/assinaturas/tipo")
async def update_assinatura_tipo_endpoint(assinatura_data: UpdateAssinaturaTipoInput):
    try:
        return update_assinatura_tipo(assinatura_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/assinaturas/email")
async def update_assinatura_email_endpoint(assinatura_data: UpdateAssinaturaEmailInput):
    try:
        return update_assinatura_email(assinatura_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/assinaturas/senha", dependencies=[Depends(require_admin)])
async def update_assinatura_senha_endpoint(assinatura_data: UpdateAssinaturaSenhaInput):
    try:
        return update_assinatura_senha(assinatura_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.delete("/data/assinaturas")
async def delete_assinatura_endpoint(assinatura_data: DeleteAssinaturaInput):
    try:
        return delete_assinatura(assinatura_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})

## Avaliacoes ##

@app.post("/data/avaliacoes")
async def create_avaliacao_endpoint(avaliacao_data: CreateAvaliacaoInput):
    try:
        return create_avaliacao(avaliacao_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.put("/data/avaliacoes")
async def replace_avaliacao_endpoint(avaliacao_data: ReplaceAvaliacaoInput):
    try:
        return replace_avaliacao(avaliacao_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/avaliacoes/comentario")
async def update_avaliacao_comentario_endpoint(avaliacao_data: UpdateAvaliacaoComentarioInput):
    try:
        return update_avaliacao_comentario(avaliacao_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/avaliacoes/estrelas")
async def update_avaliacao_estrelas_endpoint(avaliacao_data: UpdateAvaliacaoEstrelasInput):
    try:
        return update_avaliacao_estrelas(avaliacao_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.delete("/data/avaliacoes")
async def delete_avaliacao_endpoint(avaliacao_data: DeleteAvaliacaoInput):
    try:
        return delete_avaliacao(avaliacao_data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


## livrousuario ##
@app.post("/data/livro_usuario")
async def create_livro_usuario_endpoint(data: CreateLivroUsuarioInput):
    try:
        return create_livro_usuario(data.model_dump(exclude_unset=True))
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.put("/data/livro_usuario")
async def replace_livro_usuario_endpoint(data: ReplaceLivroUsuarioInput):
    try:
        return replace_livro_usuario(data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})



@app.patch("/data/livro_usuario/lido")
async def update_livro_usuario_lido_endpoint(data: UpdateLidoInput):
    try:
        return update_livro_usuario_lido(data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})



@app.patch("/data/livro_usuario/baixado")
async def update_livro_usuario_baixado_endpoint(data: UpdateBaixadoInput):
    try:
        return update_livro_usuario_baixado(data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})



@app.patch("/data/livro_usuario/favoritado")
async def update_livro_usuario_favoritado_endpoint(data: UpdateFavoritadoInput):
    try:
        return update_livro_usuario_favoritado(data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livro_usuario/lendo")
async def update_livro_usuario_lendo_endpoint(data: UpdateLendoInput):
    try:
        return update_livro_usuario_lendo(data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.patch("/data/livro_usuario/pagina")
async def update_livro_usuario_pagina_endpoint(data: UpdatePaginaLendoInput):
    try:
        return update_livro_usuario_pagina(data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})


@app.delete("/data/livro_usuario")
async def delete_livro_usuario_endpoint(data: DeleteLivroUsuarioInput):
    try:
        return delete_livro_usuario(data.model_dump())
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"message": str(exc)})



#@app.put      =>Substituir
#@app.patch    =>Atualizar parcialmente 
#@app.delete   =>DELETE
#@app.post     =>criar

@app.get("/data/assinaturas")
async def get_assinaturas(    
    email: Optional[str] = Query(None, description="Filtrar por email"),
    id_tipo_assinatura: Optional[int] = Query(None, description="Filtrar por tipo de assinatura"),
    id_assinatura: Optional[int] = Query(None, description="Filtrar por assinatura"),
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),):
    # Implement your logic to retrieve assinaturas here
    return list_assinaturas(email=email, id_tipo_assinatura=id_tipo_assinatura, id_assinatura=id_assinatura, offset=offset, limit=limit)  # Placeholder response


@app.get("/data/livros")
async def get_livros(
    genero: str | None = None,
    autor: str | None = None,
    pais: str | None = None,
    linguagem: str | None = None,
    titulo: str | None = None,
    ano_publicacao: int | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    # Implement your logic to retrieve livros here
     return list_livros(genero=genero, autor=autor, pais=pais, linguagem=linguagem, titulo=titulo, ano_publicacao=ano_publicacao, offset=offset, limit=limit)

@app.get("/data/livros/busca")
async def search_livros_endpoint(
    query: str = Query(default="", min_length=1),
    limit: int = Query(50, ge=1, le=200),
    id_usuario: Optional[int] = Query(default=None),
):
    if not query or not query.strip():
        return []
    try:
        return search_livros(query=query, limit=limit, id_usuario=id_usuario)
    except ValueError as exc:
        return JSONResponse(status_code=404, content={"message": str(exc)})

@app.get("/data/avaliacoes")
async def get_avaliacoes(
    id_usuario: Optional[int] = Query(None, description="Filtrar por ID do usuário"),
    id_livro: Optional[int] = Query(None, description="Filtrar por ID do livro"),
    estrelas: Optional[int] = Query(None, description="Filtrar por número de estrelas"),
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    # Implement your logic to retrieve avaliacoes here
    return list_avaliacoes(id_usuario=id_usuario, id_livro=id_livro, estrelas=estrelas, offset=offset, limit=limit)  # Placeholder response

@app.get("/data/livro_usuario")
async def get_livro_usuario(
    id_usuario: Optional[int] = Query(None),
    id_livro: Optional[int] = Query(None),
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    # Implement your logic to retrieve livro_usuario here
    return list_livro_usuario(id_usuario=id_usuario, id_livro=id_livro, offset=offset, limit=limit)  # Placeholder response



#REQUESTS A PÁGINA QUE APARECE AO CLICAR NO LIVRO A SEGUIR, para buscar as avaiações use /data/avaliacoes?id_livro={id_livro}

@app.get("/livro/{id_livro}")
async def get_livro_by_id(id_livro: int):
    try:
        return get_livro(id_livro)
    except ValueError as exc:
        return JSONResponse(status_code=404, content={"message": str(exc)})
@app.get("/livro/{id_livro}/estatisticas")
async def get_estatisticas_livro(id_livro: int):
    try:
        return get_livro_estatisticas(id_livro)
    except ValueError as exc:
        return JSONResponse(status_code=404, content={"message": str(exc)})

#arquivos
@app.get("/livro/{id_livro}/pdf/conteudo")
def get_pdf_conteudo(id_livro: int):
    try:
        arquivo = abrir_livro_pdf(id_livro)
    except ValueError as exc:
        return JSONResponse(status_code=404, content={"message": str(exc)})

    def conteudo():
        try:
            yield from arquivo.iter_chunks(chunk_size=64 * 1024)
        finally:
            arquivo.close()

    return StreamingResponse(conteudo(), media_type="application/pdf")


@app.get("/livro/{id_livro}/pdf")
async def get_pdf(id_livro: int):
    try:
         return RedirectResponse(ler_livro_pdf(id_livro), status_code=status.HTTP_302_FOUND)
    except ValueError as exc:
        return JSONResponse(status_code=404, content={"message": str(exc)})

@app.get("/livro/{id_livro}/capa")
async def get_capa(id_livro: int):
    try:
         return RedirectResponse(url = ler_livro_capa(id_livro), status_code=status.HTTP_302_FOUND)
    except ValueError as exc:
        return JSONResponse(status_code=404, content={"message": str(exc)})
    
@app.get("/livro/{id_livro}/pdf/download")
async def get_pdf_download(id_livro: int):
    try:
        arquivo = download_livro_pdf(id_livro)
        return RedirectResponse(url=arquivo, status_code=status.HTTP_302_FOUND)
    except ValueError as exc:
        return JSONResponse(status_code=404, content={"message": str(exc)})


@app.get("/admin/dashboard", dependencies=[Depends(require_admin)])
async def get_dashboard_endpoint(
    limit: int = Query(20, ge=1, le=100, description="Quantidade de conteúdos no ranking de acessos"),
):
    return get_dashboard(limit=limit)
#recomendação
@app.get("/data/usuarios/{id_usuario}/recomendacoes")
async def get_recomendacoes(
    id_usuario: int,
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=50),
):
    try:
        return recommend_livros(id_usuario, offset=offset, limit=limit)
    except ValueError as exc:
        return JSONResponse(status_code=404, content={"message": str(exc)})
