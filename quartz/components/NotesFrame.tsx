import { QuartzComponent } from "./types"
import Darkmode from "./Darkmode"
import Search from "./Search"
import { pathToRoot } from "../util/path"
import { concatenateResources } from "../util/resources"
import { isNote } from "../util/notes"
import style from "./styles/notesArticle.scss"

const ThemeToggle = Darkmode()
export const topics = {
  research: { name: "Research", icon: "M9 3h6m-5 0v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M7.5 14h9" },
  reading: { name: "Reading", icon: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14" },
  ideas: { name: "Life", icon: "m3 21 9-9M6 18l1-7 7-7a4.24 4.24 0 0 1 6 6l-7 7-7 1Zm7-5h4" },
}

export function Icon({ path }: { path: string }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d={path} />
    </svg>
  )
}

const NoteSearch = Search()

export const NotesTop: QuartzComponent = (props) => {
  const base = pathToRoot(props.fileData.slug!)
  return (
    <header class="notes-top">
      <a class="notes-author" href="/" aria-label="Fengjie Li’s homepage">
        <img src={base + "/static/fj-favicon.svg"} width="32" height="32" alt="" />
        Fengjie Li
        <Icon path="M6 18 18 6M6 6h12v12" />
      </a>
      {props.fileData.slug === "notes" ? (
        <label class="notes-search">
          <Icon path="M17 17l4 4M19 10.8a8.2 8.2 0 1 1-16.4 0 8.2 8.2 0 0 1 16.4 0" />
          <input
            type="search"
            placeholder="Search"
            aria-label="Search notes"
            autocomplete="off"
          />
          <kbd>⌘ K</kbd>
        </label>
      ) : (
        <NoteSearch {...props} />
      )}
      <a
        class="notes-rss"
        href={base + "/index.xml"}
        type="application/rss+xml"
        data-router-ignore
        title="Subscribe via RSS"
        aria-label="Subscribe via RSS"
      >
        <Icon path="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16M6 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0" />
      </a>
      <ThemeToggle {...props} />
    </header>
  )
}

NotesTop.beforeDOMLoaded = ThemeToggle.beforeDOMLoaded
NotesTop.afterDOMLoaded = NoteSearch.afterDOMLoaded
NotesTop.css = concatenateResources(ThemeToggle.css, NoteSearch.css, style)

export const NotesTrail: QuartzComponent = ({ fileData }) => {
  const topic = fileData.slug!.split("/")[0] as keyof typeof topics
  return (
    <nav class="notes-trail" aria-label="Breadcrumb" data-topic={topic}>
      <a href="/notes">
        <Icon path="M20 12H4m7-7-7 7 7 7" />
        Notes
      </a>
      {isNote(fileData) && (
        <>
          <span aria-hidden="true">/</span>
          <a href={`/notes?topic=${topic}`}>
            <Icon path={topics[topic].icon} />
            {topics[topic].name}
          </a>
        </>
      )}
    </nav>
  )
}

export const NotesFooter: QuartzComponent = ({ fileData }) => (
  <div class="notes-end">
    <span>© {new Date().getFullYear()} Fengjie Li</span>
    <a href="https://scholar.google.com/citations?user=btcwJ_EAAAAJ&hl=en">Google Scholar</a>
    <a href="https://github.com/Feng-Jay">GitHub</a>
    <a href={pathToRoot(fileData.slug!) + "/index.xml"} data-router-ignore>
      RSS
    </a>
  </div>
)
