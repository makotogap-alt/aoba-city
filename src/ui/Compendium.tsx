import { useEffect, useRef, useState } from 'react'
import { BookOpen, Search, X } from 'lucide-react'
import { bookCategories, searchBook, type BookCategory } from '../learning/Compendium'
import { lessonById } from '../learning/AcademyLessons'

export function Compendium({ entryId, close, onLesson }: {
  entryId: string; close: () => void; onLesson: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<BookCategory>()
  const [selected, setSelected] = useState(entryId)
  useEffect(() => {
    const modal = dialog.current
    modal?.showModal()
    return () => modal?.close()
  }, [])

  const results = searchBook(query, category)
  const entry = results.find(result => result.id === selected) ?? results[0]
  const lesson = entry?.lesson && lessonById(entry.lesson)
  return <dialog ref={dialog} className="window study-book" aria-labelledby="compendium-title" onCancel={event => { event.preventDefault(); close() }}>
    <header>
      <BookOpen size={22} aria-hidden="true" /><h2 id="compendium-title">魔導百科事典</h2>
      <button className="close-small" aria-label="百科事典を閉じる" onClick={close}><X size={20} /></button>
    </header>
    <label className="book-search">
      <Search size={16} aria-hidden="true" />
      <input type="search" aria-label="百科事典を検索" placeholder="施設・属性・操作を検索" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <nav className="book-categories" aria-label="百科事典のカテゴリ">
      {[undefined, ...bookCategories].map(item => <button key={item ?? 'all'} aria-pressed={category === item} onClick={() => setCategory(item)}>{item ?? 'すべて'}</button>)}
    </nav>
    <div className="book-contents">
      <nav className="book-index" aria-label="百科事典の項目">
        {results.map(result => <button key={result.id} aria-current={result.id === entry?.id ? 'true' : undefined} onClick={() => setSelected(result.id)}>{result.title}</button>)}
      </nav>
      {entry ? <article className="book-entry" aria-live="polite">
        <p className="book-category">{entry.category}</p>
        <h3>{entry.title}</h3>
        <p>{entry.description}</p>
        {entry.facts?.length ? <dl className="facts">{entry.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null}
        {lesson && <button className="solid" onClick={() => onLesson(lesson.id)}>学園で「{lesson.title}」を学ぶ</button>}
      </article> : <p className="book-empty" role="status">一致する項目がありません。</p>}
    </div>
  </dialog>
}
