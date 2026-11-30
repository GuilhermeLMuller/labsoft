import { useEffect, useState, type FormEvent } from "react"
import { createUserBookRecord, createUserProfile, deleteUserProfile, fetchBook, fetchSubscriptionAccount, fetchSubscriptionPlans, fetchUserBookRecords, fetchUserProfile, fetchUserReviews, listUsersBySubscription, updateSubscriptionPlan, updateUserAge, updateUserBookRecord, type SubscriptionPlan, type UserBookRecord, type UserProfile } from "./api"
import { BookCover, Icon, type IconName } from "./shared"

const API_URL = (import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "")

type Props = {
  name: string
  userId: number
  favorites: number[]
  onToggleFavorite: (id: number) => void
  onBack: () => void
  onLogout: () => void
  onOpenBook: (id: number) => void
  progress: Record<number, number>
  setProgress?: (id: number, page: number) => void
  downloaded: number[]
  setDownloaded: React.Dispatch<React.SetStateAction<number[]>>
}

type Tab = "resumo" | "historico" | "favoritos" | "estatisticas" | "avaliacoes" | "assinatura"

const tabs: { id: Tab; label: string; icon: IconName; public?: boolean }[] = [
  { id: "resumo", label: "Resumo", icon: "home" },
  { id: "historico", label: "Histórico", icon: "clock" },
  { id: "favoritos", label: "Favoritos", icon: "heart", public: true },
  { id: "estatisticas", label: "Estatísticas", icon: "library" },
  { id: "avaliacoes", label: "Avaliações", icon: "star", public: true },
  { id: "assinatura", label: "Assinatura", icon: "users" },
]

type CatalogBook = { id: number; title: string; author: string; genre: string; rating: string; color: string; accent: string; mark: string }

const byId = (id: number): CatalogBook =>
  ({
    id,
    title: `Livro #${id}`,
    author: "Autor não informado",
    genre: "Livro",
    rating: "—",
    color: "from-[#68736d] to-[#35443d]",
    accent: "#e9e2d0",
    mark: "catálogo",
  })

function mergeBook(book: CatalogBook, details: Awaited<ReturnType<typeof fetchBook>>): CatalogBook {
  return {
    ...book,
    title: details.titulo || book.title,
    author: details.autor || book.author,
    genre: details.genero || book.genre,
  }
}

function FavoriteCover({ book }: { book: CatalogBook }) {
  const [coverError, setCoverError] = useState(false)

  useEffect(() => {
    setCoverError(false)
  }, [book.id])

  if (coverError) return <BookCover book={book} />

  return (
    <div className="relative aspect-[3/4.35] overflow-hidden rounded-md shadow-[0_14px_30px_rgba(41,30,22,0.16)]">
      <img
        alt={`Capa do livro ${book.title}`}
        className="h-full w-full object-cover"
        onError={() => setCoverError(true)}
        src={`${API_URL}/livro/${book.id}/capa`}
      />
    </div>
  )
}

const fmt = (n: number) => n.toLocaleString("pt-BR")
const formatDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString("pt-BR")

function displayPlanName(name?: string) {
  if (!name) return "carregando..."
  const normalized = name.replace(/^plano\s+/i, "").trim()
  return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : name
}

function ageBand(age: number) {
  if (age < 10) return "Infantil"
  if (age < 14) return "Infantojuvenil"
  if (age < 18) return "Juvenil"
  return "Catálogo completo"
}

function Stars({ value }: { value: number }) {
  return (
    <span aria-label={`${value} de 5 estrelas`} className="flex gap-0.5 text-[#b55f40]">
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon className="h-4 w-4" filled={n <= value} key={n} name="star" />
      ))}
    </span>
  )
}

function SectionTitle({ eyebrow, title, aside }: { eyebrow: string; title: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-[#a35d3e]">{eyebrow}</p>
        <h2 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
      </div>
      {aside}
    </div>
  )
}

function Empty({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#c9c1b2] py-14 text-center">
      <Icon className="mx-auto h-7 w-7 text-[#8c877d]" name={icon} />
      <h3 className="mt-3 font-serif text-xl font-semibold">{title}</h3>
      <p className="mx-auto mt-1 max-w-sm text-sm text-[#77736a]">{text}</p>
    </div>
  )
}

const inputClass =
  "h-11 rounded-xl border border-[#ddd7ca] bg-white px-4 text-sm outline-none transition placeholder:text-[#9a968c] focus:border-[#245947] focus:ring-2 focus:ring-[#245947]/15"

export default function ProfilePage({ name, userId, onToggleFavorite, onBack, onLogout, onOpenBook, progress, setProgress, downloaded, setDownloaded }: Props) {
  const [tab, setTab] = useState<Tab>("resumo")
  const [visitor, setVisitor] = useState(false)
  const [readIds, setReadIds] = useState<number[]>([])
  const [profileFavorites, setProfileFavorites] = useState<number[]>([])
  const [records, setRecords] = useState<UserBookRecord[]>([])
  const [reviews, setReviews] = useState<Awaited<ReturnType<typeof fetchUserReviews>>>([])
  const [email, setEmail] = useState("")
  const [userType, setUserType] = useState("")
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [plan, setPlan] = useState<number | null>(null)
  const [subscriptionId, setSubscriptionId] = useState<number | null>(null)
  const [members, setMembers] = useState<UserProfile[]>([])
  const [newMember, setNewMember] = useState({ name: "", age: "" })
  const [planError, setPlanError] = useState("")
  const [profileError, setProfileError] = useState("")
  const [bookCatalog, setBookCatalog] = useState<Record<number, CatalogBook>>({})

  useEffect(() => {
    let active = true
    Promise.all([fetchUserBookRecords(userId), fetchUserReviews(userId), fetchUserProfile(userId), fetchSubscriptionPlans()])
      .then(async ([nextRecords, nextReviews, profile, availablePlans]) => {
        const [account, subscriptionUsers] = await Promise.all([
          fetchSubscriptionAccount(profile.subscription_id),
          listUsersBySubscription(profile.subscription_id),
        ])
        if (!active) return
        setRecords(nextRecords)
        setReadIds(nextRecords.filter((record) => record.lido).map((record) => record.id_livro))
        setDownloaded(nextRecords.filter((record) => record.baixado).map((record) => record.id_livro))
        setProfileFavorites(nextRecords.filter((record) => record.favoritado).map((record) => record.id_livro))
        const bookIds = [...new Set([...nextRecords.map((record) => record.id_livro), ...nextReviews.map((review) => review.id_livro)])]
        const loadedBooks = await Promise.allSettled(bookIds.map((id) => fetchBook(id)))
        if (active) {
          setBookCatalog((current) => {
            const next = { ...current }
            loadedBooks.forEach((result, index) => {
              if (result.status === "fulfilled") {
                const id = bookIds[index]
                next[id] = mergeBook(byId(id), result.value)
              }
            })
            return next
          })
        }
        nextRecords.forEach((record) => {
          if (record.pagina_lendo !== null) setProgress?.(record.id_livro, record.pagina_lendo)
        })
        setReviews(nextReviews)
        setEmail(account.email)
        setUserType(profile.type)
        setPlans(availablePlans)
        setSubscriptionId(account.id)
        setPlan(account.subscription_type_id)
        setMembers(subscriptionUsers)
      })
      .catch((error: Error) => {
        if (active) {
          setRecords([])
          setProfileError(error.message)
        }
      })
    return () => {
      active = false
    }
  }, [setDownloaded, setProgress, userId])

  const visibleTabs = visitor ? tabs.filter((t) => t.public) : tabs
  const current = visibleTabs.some((t) => t.id === tab) ? tab : visibleTabs[0].id
  const initials = name.trim().slice(0, 2).toUpperCase()
  const reading = records.filter((record) => !record.lido && (record.lendo || record.pagina_lendo !== null))
  const recent = records.filter((record) => record.data_visualizado).sort((a, b) => (b.data_visualizado ?? "").localeCompare(a.data_visualizado ?? ""))
  const selectedPlan = plans.find((item) => item.id === plan)
  const favoriteBooks = profileFavorites.map((id) => bookCatalog[id] ?? byId(id))
  const formatPrice = (price: number) => price.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

  const toggleVisitor = () => {
    const next = !visitor
    setVisitor(next)
    if (next && !tabs.find((t) => t.id === tab)?.public) setTab("favoritos")
  }

  const persistBookState = async (bookId: number, field: "lido" | "baixado" | "favoritado" | "pagina", value: boolean | number) => {
    const current = records.find((record) => record.id_livro === bookId)
    try {
      if (current) {
        await updateUserBookRecord(current, field, value)
        setRecords((items) => items.map((item) => item.id === current.id ? { ...item, [field === "pagina" ? "pagina_lendo" : field]: value, ...(field === "lido" ? { data_lido: value ? new Date().toLocaleDateString("sv-SE") : null } : {}) } : item))
      } else {
        const created = await createUserBookRecord(userId, bookId, {
          [field === "pagina" ? "pagina_lendo" : field]: value,
        })
        setRecords((items) => [...items, {
          id: created.livro_usuario.id_livro_usuario,
          id_livro: bookId,
          id_usuario: userId,
          lido: field === "lido" ? Boolean(value) : false,
          baixado: field === "baixado" ? Boolean(value) : false,
          lendo: false,
          pagina_lendo: field === "pagina" ? Number(value) : null,
          favoritado: field === "favoritado" ? Boolean(value) : false,
          visualizado: true,
        }])
      }
      return true
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Não foi possível salvar a alteração.")
      return false
    }
  }

  const addMember = (event: FormEvent) => {
    event.preventDefault()
    const age = Number(newMember.age)
    if (!newMember.name.trim() || !Number.isInteger(age) || age < 0 || age > 110) {
      setPlanError("Informe um nome e uma idade válida.")
      return
    }
    if (!selectedPlan || members.length >= selectedPlan.max_users) {
      setPlanError(`O plano ${selectedPlan?.name ?? "selecionado"} permite até ${selectedPlan?.max_users ?? 0} acessos.`)
      return
    }
    setPlanError("")
    void createUserProfile(
      subscriptionId ?? 0,
      newMember.name.trim(),
      "leitor",
      age,
    )
      .then((result) => {
        setMembers((current) => [...current, result.user])
        setNewMember({ name: "", age: "" })
      })
      .catch((error: Error) => setPlanError(error.message))
  }

  const changePlan = async (next: SubscriptionPlan) => {
    if (next.max_users < members.length) {
      setPlanError(`Remova perfis antes de mudar para o plano ${next.name}, que permite até ${next.max_users} acesso${next.max_users === 1 ? "" : "s"}."`)
      return
    }
    if (!subscriptionId) return
    setPlanError("")
    try {
      await updateSubscriptionPlan(subscriptionId, next.id)
      setPlan(next.id)
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : "Não foi possível alterar o plano.")
    }
  }

  const downloadBadge = (id: number) =>
    downloaded.includes(id) ? (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#245947]">
        <Icon className="h-3.5 w-3.5" name="check" /> Baixado
      </span>
    ) : (
      <button
        className="inline-flex items-center gap-1 rounded-full border border-[#245947] px-3 py-1 text-xs font-bold text-[#245947] transition hover:bg-[#245947] hover:text-white"
        onClick={() => onOpenBook(id)}
        type="button"
      >
        <Icon className="h-3.5 w-3.5" name="download" /> Baixar
      </button>
    )

  return (
    <main>
      <section className="mx-auto max-w-[1400px] px-5 pt-7 sm:px-8 lg:px-12 lg:pt-10">
        <button
          className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-[#245947]"
          onClick={onBack}
          type="button"
        >
          <Icon className="h-4 w-4 rotate-180" name="chevron" /> Voltar ao início
        </button>

        <div className="relative overflow-hidden rounded-[28px] bg-[#1d493b] text-white">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -right-10 -top-10 h-72 w-72 rounded-full border border-white/10" />
          <div className="relative grid gap-8 px-6 py-9 sm:px-10 lg:grid-cols-[1fr_auto] lg:items-end lg:px-14 lg:py-12">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
              <div className="grid h-24 w-24 shrink-0 place-items-center rounded-full bg-[#e7c98c] font-serif text-3xl font-semibold text-[#243329] ring-4 ring-white/15 sm:h-28 sm:w-28 sm:text-4xl">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em]">
                    {userType || "Perfil"}
                  </span>
                  {!visitor && (
                    <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em]">
                      Plano {displayPlanName(selectedPlan?.name)}
                    </span>
                  )}
                </div>
                <h1 className="mt-3 truncate font-serif text-4xl leading-tight tracking-tight sm:text-5xl">{name}</h1>
                <p className="mt-2 text-sm text-[#e6eee9]/80">
                  {!visitor && email}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="grid grid-cols-2 divide-x divide-white/20 rounded-2xl border border-white/15 bg-white/5">
                {[
                  [fmt(readIds.length), "livros lidos"],
                  [String(profileFavorites.length), "favoritos"],
                ].map(([v, l]) => (
                  <div className="px-5 py-3 text-center" key={l}>
                    <strong className="block font-serif text-2xl">{v}</strong>
                    <span className="text-[10px] uppercase tracking-[0.14em] text-white/70">{l}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="relative flex flex-wrap items-center gap-2 border-t border-white/15 px-6 py-3 sm:px-10 lg:px-14">
            <button
              aria-pressed={visitor}
              className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition ${
                visitor ? "bg-[#e7c98c] text-[#243329]" : "border border-white/25 hover:bg-white/10"
              }`}
              onClick={toggleVisitor}
              type="button"
            >
              <Icon className="h-4 w-4" name="eye" /> {visitor ? "Sair da visão de visitante" : "Ver como outro usuário"}
            </button>
            <button
              className="ml-auto inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold text-white/85 transition hover:bg-white/10"
              onClick={onLogout}
              type="button"
            >
              <Icon className="h-4 w-4" name="logout" /> Sair da conta
            </button>
          </div>
        </div>

        {visitor && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-[#efeae0] px-4 py-3 text-sm text-[#5a574f]" role="status">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#a35d3e]" name="eye" />
            Esta é a visão de outros usuários que clicam no seu perfil: apenas favoritos e avaliações públicas.
          </p>
        )}
        {profileError && (
          <p className="mt-4 rounded-xl border border-[#e5b7aa] bg-[#fff4f0] px-4 py-3 text-sm text-[#a8402b]" role="alert">
            {profileError}
          </p>
        )}

        <div className="mt-6 flex gap-1 overflow-x-auto border-b border-[#ded8cb]" role="tablist">
          {visibleTabs.map((t) => (
            <button
              aria-selected={current === t.id}
              className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition ${
                current === t.id ? "border-[#245947] text-[#245947]" : "border-transparent text-[#77736a] hover:text-[#245947]"
              }`}
              key={t.id}
              onClick={() => setTab(t.id)}
              role="tab"
              type="button"
            >
              <Icon className="h-4 w-4" name={t.icon} /> {t.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-[1400px] px-5 py-10 sm:px-8 lg:px-12 lg:py-14">
        {current === "resumo" && (
          <div className="space-y-14">
            <div>
              <SectionTitle eyebrow="Sempre salvo" title="Continue de onde parou" />
              <div className="grid gap-4 lg:grid-cols-2">
                {reading.map((r) => {
                  const b = bookCatalog[r.id_livro] ?? byId(r.id_livro)
                  const page = progress[r.id_livro] ?? r.pagina_lendo ?? 0
                  return (
                    <article className="flex gap-5 rounded-2xl border border-[#ded8cb] bg-white/60 p-4 sm:items-center sm:p-5" key={r.id}>
                      <div className="w-[92px] shrink-0 sm:w-[112px]">
                        <FavoriteCover book={b} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-serif text-xl font-semibold">{b.title}</h3>
                        <p className="mt-1 text-sm text-[#77736a]">{b.author}</p>
                        <p className="mt-4 text-xs text-[#77736a]">{page ? `Parou na página ${page}` : "Leitura em andamento"}</p>
                        <button className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#245947]" onClick={() => onOpenBook(r.id_livro)} type="button">
                          <Icon className="h-4 w-4" name="book" /> Abrir na página {page}
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
              {reading.length === 0 && <Empty icon="book" title="Nenhuma leitura em andamento" text="Seus livros em andamento aparecerão aqui." />}
            </div>

            <div>
              <SectionTitle eyebrow="Do mais novo ao mais antigo" title="Visualizados recentemente" />
              <div className="-mx-5 flex gap-5 overflow-x-auto px-5 pb-2 sm:mx-0 sm:px-0">
                {recent.map((r) => {
                  const b = bookCatalog[r.id_livro] ?? byId(r.id_livro)
                  return (
                    <article className="w-[140px] shrink-0 cursor-pointer sm:w-[168px]" key={r.id} onClick={() => onOpenBook(r.id_livro)}>
                      <FavoriteCover book={b} />
                      <h3 className="mt-3 truncate font-serif text-base font-semibold">{b.title}</h3>
                      <p className="text-xs text-[#77736a]">{r.data_visualizado && formatDate(r.data_visualizado)}</p>
                    </article>
                  )
                })}
              </div>
              {recent.length === 0 && <Empty icon="clock" title="Nenhum livro visualizado" text="Os livros visualizados aparecerão aqui." />}
            </div>

            <div className="grid overflow-hidden rounded-[24px] bg-[#c76745] text-white lg:grid-cols-[1.2fr_0.8fr]">
              <div className="px-7 py-9 sm:px-12">
                <Icon className="h-7 w-7 text-[#f5d79c]" name="clock" />
                <h2 className="mt-4 font-serif text-3xl font-semibold leading-tight">Sua jornada de leitura</h2>
                <p className="mt-3 max-w-md text-sm leading-6 text-white/80">
                  Você marcou {readIds.length} livros como lidos.
                </p>
                <button className="mt-5 text-sm font-bold underline underline-offset-4" onClick={() => setTab("estatisticas")} type="button">
                  Ver estatísticas completas
                </button>
              </div>
              <div className="grid grid-cols-2 border-t border-white/20 lg:border-l lg:border-t-0">
                <div className="flex flex-col justify-center border-r border-white/20 p-7 text-center">
                  <strong className="font-serif text-4xl">{readIds.length}</strong>
                  <span className="mt-2 text-xs uppercase tracking-[0.14em] text-white/70">Livros lidos</span>
                </div>
                <div className="flex flex-col justify-center p-7 text-center">
                  <strong className="font-serif text-4xl">{reading.length}</strong>
                  <span className="mt-2 text-xs uppercase tracking-[0.14em] text-white/70">Em andamento</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {current === "historico" && (
          <div>
            <SectionTitle eyebrow="Leituras e downloads" title="Seu histórico" />
            <p className="mb-5 text-sm text-[#77736a]">
              {readIds.length} livros marcados como lidos · {downloaded.length} baixados para leitura offline.
            </p>
            <ul className="divide-y divide-[#ded8cb] overflow-hidden rounded-2xl border border-[#ded8cb] bg-white/60">
              {records.map((record) => {
                const b = bookCatalog[record.id_livro] ?? byId(record.id_livro)
                const isRead = readIds.includes(b.id)
                return (
                  <li className="grid grid-cols-[56px_1fr] items-center gap-x-4 gap-y-3 p-4 sm:grid-cols-[56px_1fr_auto_auto] sm:gap-x-6 sm:p-5" key={b.id}>
                    <div className="w-14">
                      <FavoriteCover book={b} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate font-serif text-lg font-semibold">
                        <button className="hover:underline" onClick={() => onOpenBook(b.id)} type="button">{b.title}</button>
                      </h3>
                      <p className="truncate text-sm text-[#77736a]">{b.author} · {b.genre}</p>
                    </div>
                    <div className="col-start-2 sm:col-start-auto">{downloadBadge(b.id)}</div>
                    <label className="col-start-2 inline-flex cursor-pointer items-center gap-2 text-sm font-medium sm:col-start-auto">
                      <input
                        checked={isRead}
                        className="peer sr-only"
                        onChange={() => {
                          void persistBookState(b.id, "lido", !isRead).then((saved) => {
                            if (saved) setReadIds((r) => (isRead ? r.filter((x) => x !== b.id) : [...r, b.id]))
                          })
                        }}
                        type="checkbox"
                      />
                      <span className="grid h-6 w-6 place-items-center rounded-md border border-[#bfb7a7] bg-white text-white transition peer-checked:border-[#245947] peer-checked:bg-[#245947] peer-focus-visible:ring-2 peer-focus-visible:ring-[#245947]/30">
                        <Icon className="h-4 w-4" name="check" />
                      </span>
                      {isRead ? "Já li" : "Marcar como lido"}
                    </label>
                  </li>
                )
              })}
            </ul>
            {records.length === 0 && <Empty icon="clock" title="Histórico vazio" text="Os livros acessados aparecerão aqui." />}
          </div>
        )}

        {current === "favoritos" && (
          <div>
            <SectionTitle eyebrow={visitor ? "Indicações públicas" : "Livros que você indica"} title="Favoritos" />
            {profileFavorites.length === 0 ? (
              <Empty icon="heart" text="Favorite livros no catálogo e eles aparecem aqui, visíveis para quem abrir seu perfil." title="Nenhum favorito ainda" />
            ) : (
              <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-5">
                {favoriteBooks.map((b) => {
                  const id = b.id
                  return (
                    <article key={id}>
                      <div className="relative">
                        <FavoriteCover book={b} />
                        {!visitor && (
                          <button
                            aria-label={`Remover ${b.title} dos favoritos`}
                            aria-pressed="true"
                            className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-[#b65c40] text-white shadow-sm transition hover:bg-[#8e3f31]"
                            onClick={() => {
                              void persistBookState(id, "favoritado", false).then((saved) => {
                                if (saved) {
                                  setProfileFavorites((items) => items.filter((item) => item !== id))
                                  onToggleFavorite(id)
                                }
                              })
                            }}
                            title="Desfavoritar"
                            type="button"
                          >
                            <Icon className="h-4 w-4" filled name="heart" />
                          </button>
                        )}
                      </div>
                      <h3 className="mt-4 truncate font-serif text-lg font-semibold">
                        <button className="hover:underline" onClick={() => onOpenBook(id)} type="button">{b.title}</button>
                      </h3>
                      <p className="truncate text-xs text-[#77736a]">{b.author}</p>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {current === "estatisticas" && (
          <div>
            <SectionTitle eyebrow="Seus registros" title="Suas estatísticas de leitura" />
            <div className="grid gap-5 md:grid-cols-2">
              {[
                { label: "Livros lidos", value: readIds.length },
                { label: "Livros em andamento", value: reading.length },
                { label: "Favoritos", value: profileFavorites.length },
                { label: "Avaliações", value: reviews.length },
              ].map((s) => (
                  <article className="rounded-2xl border border-[#ded8cb] bg-white/60 p-6" key={s.label}>
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#8d6e57]">{s.label}</p>
                    <p className="mt-2 font-serif text-5xl font-semibold">{fmt(s.value)}</p>
                  </article>
              ))}
            </div>
          </div>
        )}

        {current === "avaliacoes" && (
          <div>
            <SectionTitle eyebrow="Sua opinião na página do livro" title="Avaliações e comentários" />
            <div className="grid gap-4 lg:grid-cols-2">
              {reviews.map((r) => {
                const b = bookCatalog[r.id_livro] ?? byId(r.id_livro)
                return (
                  <article className="flex gap-4 rounded-2xl border border-[#ded8cb] bg-white/60 p-5" key={r.id}>
                    <div className="w-[72px] shrink-0">
                      <FavoriteCover book={b} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate font-serif text-lg font-semibold">{b.title}</h3>
                      <div className="mt-1 flex items-center gap-3">
                        <Stars value={r.rating} />
                      </div>
                      {r.comment && <p className="mt-3 text-sm leading-6 text-[#4a483f]">“{r.comment}”</p>}
                    </div>
                  </article>
                )
              })}
            </div>
            {reviews.length === 0 && <Empty icon="star" title="Nenhuma avaliação ainda" text="Suas avaliações aparecerão aqui." />}
          </div>
        )}

        {current === "assinatura" && (
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <SectionTitle eyebrow="Assinatura" title="Seu plano" />
              <div className="space-y-3" role="radiogroup" aria-label="Plano de assinatura">
                {plans.map((availablePlan) => (
                  <button
                    aria-checked={plan === availablePlan.id}
                    className={`flex w-full items-start gap-4 rounded-2xl border p-5 text-left transition ${
                      plan === availablePlan.id ? "border-[#245947] bg-[#245947]/5 ring-1 ring-[#245947]" : "border-[#ded8cb] bg-white/60 hover:border-[#245947]/50"
                    }`}
                    key={availablePlan.id}
                    onClick={() => changePlan(availablePlan)}
                    role="radio"
                    type="button"
                  >
                    <span className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${plan === availablePlan.id ? "border-[#245947] bg-[#245947] text-white" : "border-[#bfb7a7]"}`}>
                      {plan === availablePlan.id && <Icon className="h-3 w-3" name="check" />}
                    </span>
                    <span className="flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <strong className="font-serif text-xl">{displayPlanName(availablePlan.name)}</strong>
                        <span className="text-sm font-semibold text-[#a35d3e]">{formatPrice(availablePlan.price)}/mês</span>
                      </span>
                      <span className="mt-1 block text-sm text-[#77736a]">
                        Até {availablePlan.max_users} {availablePlan.max_users === 1 ? "acesso" : "acessos"} com uma única assinatura.
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              {plans.length === 0 && !profileError && <p className="text-sm text-[#77736a]">Carregando planos disponíveis...</p>}
              {planError && <p className="mt-3 text-sm text-[#a8402b]" role="alert">{planError}</p>}
            </div>

            <div>
              <SectionTitle
                aside={<span className="text-sm font-semibold text-[#77736a]">{members.length} de {selectedPlan?.max_users ?? 0} acessos</span>}
                eyebrow="Perfis da assinatura"
                title="Quem lê com você"
              />
              <ul className="divide-y divide-[#ded8cb] overflow-hidden rounded-2xl border border-[#ded8cb] bg-white/60">
                {members.map((m) => (
                  <li className="flex flex-wrap items-center gap-4 p-4 sm:px-5" key={m.id}>
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-[#e7ded0] font-serif font-semibold text-[#6c503d]">
                      {m.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{m.name}{m.type === "titular" && <span className="ml-2 text-xs font-bold uppercase tracking-[0.12em] text-[#245947]">Titular</span>}</p>
                      <p className="text-xs text-[#77736a]">{m.age === null || m.age === undefined ? "Idade não informada" : `${ageBand(m.age)}${m.age < 18 ? " · conteúdo limitado pela idade" : ""}`}</p>
                    </div>
                    {m.id === userId ? (
                      <span className="inline-flex items-center gap-1 text-sm text-[#77736a]"><Icon className="h-4 w-4" name="lock" /> {m.age ?? "—"} anos</span>
                    ) : (
                      <>
                        <label className="flex items-center gap-2 text-sm text-[#77736a]">
                          Idade
                          <input
                            aria-label={`Idade de ${m.name}`}
                            className={`${inputClass} h-10 w-20 px-3`}
                            max={110}
                            min={0}
                            onChange={(e) => setMembers((list) => list.map((x) => (x.id === m.id ? { ...x, age: Math.max(0, Number(e.target.value)) } : x)))}
                            onBlur={(e) => {
                              const nextAge = Number(e.target.value)
                              if (Number.isInteger(nextAge) && nextAge >= 0 && nextAge <= 120) {
                                void updateUserAge(m.id, nextAge).catch((error: Error) => setPlanError(error.message))
                              }
                            }}
                            type="number"
                            value={m.age ?? ""}
                          />
                        </label>
                        <button
                          className="text-xs font-semibold text-[#a8402b] hover:underline"
                          onClick={() => {
                            void deleteUserProfile(m.id)
                              .then(() => setMembers((list) => list.filter((x) => x.id !== m.id)))
                              .catch((error: Error) => setPlanError(error.message))
                          }}
                          type="button"
                        >
                          Remover
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              {selectedPlan && members.length < selectedPlan.max_users && (
                <form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={addMember}>
                  <input aria-label="Nome do perfil" className={`${inputClass} flex-1`} onChange={(e) => setNewMember({ ...newMember, name: e.target.value })} placeholder="Nome do perfil" value={newMember.name} />
                  <input aria-label="Idade do perfil" className={`${inputClass} sm:w-28`} onChange={(e) => setNewMember({ ...newMember, age: e.target.value })} placeholder="Idade" type="number" value={newMember.age} />
                  <button className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#245947] px-5 text-sm font-bold text-white transition hover:bg-[#1b4637]" type="submit">
                    <Icon className="h-4 w-4" name="plus" /> Adicionar
                  </button>
                </form>
              )}
              <p className="mt-4 text-xs leading-5 text-[#77736a]">
                Só o titular configura a idade dos perfis menores de idade, e o catálogo exibido a cada perfil respeita essa faixa etária.
              </p>
            </div>
          </div>
        )}
      </section>
    </main>
  )
}
