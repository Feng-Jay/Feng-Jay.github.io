import { getDate } from "../Date"
import { Icon, NotesTop, NotesFooter, topics } from "../NotesFrame"
import { byDateAndAlphabetical } from "../PageList"
import { QuartzComponent } from "../types"
import { resolveRelative } from "../../util/path"
import { isNote } from "../../util/notes"
import { noteGraph } from "../../util/noteGraph"
import style from "../styles/notesHome.scss"
// @ts-ignore
import script from "../scripts/notesHome.inline"

export const NotesHome: QuartzComponent = (props) => {
  const { cfg, allFiles, fileData } = props
  const notes = allFiles.filter(isNote).sort(byDateAndAlphabetical(cfg))
  const { nodes, links } = noteGraph(notes)
  const filters = [["all", "All"], ...Object.entries(topics).map(([id, topic]) => [id, topic.name])]

  return (
    <div class="notes-home">
      <NotesTop {...props} />
      <main>
        <div class="notes-intro">
          <h1>
            Notes<span>.</span>
          </h1>
          {nodes.length > 0 && (
            <div class="notes-map" role="group" aria-label="Note graph">
              <div class="map-tools">
                <button
                  type="button"
                  class="map-toggle"
                  aria-label="Expand graph"
                  title="Expand graph"
                  aria-expanded="false"
                  aria-controls="note-network"
                >
                  <Icon path="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />
                  <Icon path="M6 6l12 12M6 18 18 6" />
                </button>
                <button type="button" class="map-in" aria-label="Zoom in" title="Zoom in">
                  <Icon path="M5 12h14M12 5v14" />
                </button>
                <button type="button" class="map-reset" aria-label="Reset zoom" title="Reset zoom">
                  100%
                </button>
                <button type="button" class="map-out" aria-label="Zoom out" title="Zoom out">
                  <Icon path="M5 12h14" />
                </button>
              </div>
              <div id="note-network">
                <div class="map-plane">
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    {links.map(({ source, target, reference }) => (
                      <line
                        x1={source.x}
                        y1={source.y}
                        x2={target.x}
                        y2={target.y}
                        vector-effect="non-scaling-stroke"
                        data-source={source.slug}
                        data-target={target.slug}
                        class={reference ? "map-reference" : "map-tag-link"}
                      />
                    ))}
                  </svg>
                  {nodes.map(({ slug, x, y, label, kind, degree }) => (
                    <a
                      href={resolveRelative(fileData.slug!, slug)}
                      aria-label={label}
                      class="map-node"
                      draggable={false}
                      data-node={slug}
                      data-kind={kind}
                      style={{
                        left: x + "%",
                        top: y + "%",
                        "--size": 8 + Math.min(degree, 6) + "px",
                      }}
                    />
                  ))}
                </div>
              </div>
              <div class="map-label" aria-hidden="true" />
              <div class="map-legend">
                Filled dots are notes. Rings are shared tags. Solid lines show direct links.
              </div>
            </div>
          )}
        </div>
        <nav class="notes-filters" aria-label="Browse by topic">
          {filters.map(([id, name]) => (
            <button type="button" data-filter={id} aria-pressed={id === "all"}>
              {name}
              <span>
                {id === "all"
                  ? notes.length
                  : notes.filter((n) => n.slug!.startsWith(id + "/")).length}
              </span>
            </button>
          ))}
          <button class="notes-sort" type="button" title="Reverse date order">
            <Icon path="M6 4v16m-4-4 4 4 4-4M11 5h11M13 10h7m-7 5h4" />
            <span>Newest first</span>
          </button>
        </nav>
        <ul class="notes-list popover-hint">
          {notes.map((note) => {
            const slug = note.slug!
            const topic = slug.split("/")[0] as keyof typeof topics
            const date = getDate(cfg, note)?.toISOString().slice(0, 10)
            const summary = note.frontmatter?.description?.trim()
            return (
              <li data-topic={topic} data-note={slug}>
                <a href={resolveRelative(fileData.slug!, slug)}>
                  <span class="notes-topic">
                    <Icon path={topics[topic].icon} />
                    {topics[topic].name}
                  </span>
                  <div class="notes-copy">
                    <h2>{note.frontmatter!.title}</h2>
                    {summary && summary !== "test" && <p>{summary}</p>}
                  </div>
                  {date && <time datetime={date}>{date.replaceAll("-", ".")}</time>}
                </a>
              </li>
            )
          })}
        </ul>
        <p class="notes-empty" role="status" hidden>
          No matching notes. Try another search or topic.
        </p>
      </main>
      <NotesFooter {...props} />
    </div>
  )
}

NotesHome.css = style
NotesHome.afterDOMLoaded = script
