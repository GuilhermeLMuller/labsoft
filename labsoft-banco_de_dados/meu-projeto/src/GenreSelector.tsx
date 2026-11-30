import { useEffect, useState } from "react"
import { fetchGenres } from "./api"

export default function GenreSelector({ selected, onChange, onReady }: { selected: string[]; onChange: (genres: string[]) => void; onReady: (ready: boolean) => void }) {
  const [genres, setGenres] = useState<string[]>([])
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading")
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    onReady(false)
    setStatus("loading")
    fetchGenres().then((items) => {
      if (!active) return
      setGenres(items)
      setStatus("loaded")
      onReady(true)
    }).catch(() => {
      if (active) setStatus("error")
    })
    return () => { active = false }
  }, [attempt, onReady])

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-[#3b3a33]">Gêneros preferidos</legend>
      <p className="mb-2 text-sm text-[#68665e]">Selecione os gêneros de que você gosta para receber recomendações.</p>
      {status === "loading" && <p className="text-sm text-[#68665e]">Carregando gêneros...</p>}
      {status === "error" && <p className="text-sm text-[#a8402b]" role="alert">Não foi possível carregar os gêneros. <button className="font-semibold underline" onClick={() => setAttempt((value) => value + 1)} type="button">Tentar novamente</button></p>}
      {status === "loaded" && genres.length === 0 && <p className="text-sm text-[#68665e]">Nenhum gênero disponível no momento.</p>}
      <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
        {genres.map((genre) => (
          <label className="flex cursor-pointer items-center gap-2 rounded-full border border-[#ddd7ca] bg-white px-3 py-2 text-sm text-[#3b3a33]" key={genre}>
            <input checked={selected.includes(genre)} className="accent-[#245947]" onChange={(event) => onChange(event.target.checked ? [...selected, genre] : selected.filter((item) => item !== genre))} type="checkbox" />
            {genre}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
