import { select, zoom, zoomIdentity, zoomTransform } from "d3"

function setupNoteGraph(graph: HTMLElement, signal: AbortSignal) {
  const options = { signal }
  const viewport = graph.querySelector<HTMLElement>("#note-network")!
  const plane = graph.querySelector<HTMLElement>(".map-plane")!
  const toggle = graph.querySelector<HTMLButtonElement>(".map-toggle")!
  const zoomIn = graph.querySelector<HTMLButtonElement>(".map-in")!
  const zoomOut = graph.querySelector<HTMLButtonElement>(".map-out")!
  const reset = graph.querySelector<HTMLButtonElement>(".map-reset")!
  const label = graph.querySelector<HTMLElement>(".map-label")!
  const nodes = [...graph.querySelectorAll<HTMLElement>("[data-node]")]
  const edges = [...graph.querySelectorAll<SVGLineElement>("line")]
  let expanded = false
  let active: HTMLElement | undefined
  let touch = false

  // Keep titles outside the clipped, zoomable plane so even edge nodes are readable.
  function placeLabel(node: HTMLElement) {
    const dot = node.getBoundingClientRect()
    const box = graph.getBoundingClientRect()
    const left = dot.left + dot.width / 2 - label.offsetWidth / 2
    const rightmost = document.documentElement.clientWidth - label.offsetWidth - 12
    const above = dot.top - label.offsetHeight - 5
    label.style.left = Math.max(12, Math.min(left, rightmost)) - box.left + "px"
    const below = dot.bottom + 5
    const fitsBelow = below + label.offsetHeight < window.innerHeight - 8
    const useBelow = above < 8 || (expanded && above < box.top && fitsBelow)
    label.style.top = (useBelow ? below : above) - box.top + "px"
  }

  function highlight(node?: HTMLElement, tapped = false) {
    if (!node && !active) return
    active = node
    const slug = node?.dataset.node
    const nearby = new Set([slug])
    label.textContent = node?.getAttribute("aria-label") ?? ""
    label.classList.toggle("map-tapped", tapped)
    for (const edge of edges) {
      const { source, target } = edge.dataset
      const connected = source === slug || target === slug
      if (connected) nearby.add(source).add(target)
      edge.classList.toggle("map-dim", !!slug && !connected)
    }
    for (const dot of nodes) {
      dot.classList.toggle("map-active", dot === node)
      dot.classList.toggle("map-dim", !!slug && !nearby.has(dot.dataset.node))
    }
    if (node) placeLabel(node)
  }

  const surface = select(viewport)
  const maxScale = 4
  const gesture = zoom<HTMLElement, unknown>()
    .scaleExtent([1, maxScale])
    .clickDistance(4)
    .filter((event) => {
      // Allow the page to scroll when swiping across the small preview.
      if (event.type === "touchstart") return expanded
      return event.type === "wheel" || (!event.button && !event.ctrlKey)
    })
    .on("zoom", ({ transform: { x, y, k } }) => {
      highlight()
      // Resize the shared coordinate plane, leaving labels and hit targets in CSS pixels.
      plane.style.width = plane.style.height = k * 100 + "%"
      plane.style.transform = `translate(${x}px, ${y}px)`
      plane.style.setProperty("--zoom-grow", Math.min(6, (k - 1) * 3) + "px")
      graph.classList.toggle("map-zoomed", k > 1)
      reset.textContent = Math.round(k * 100) + "%"
      zoomOut.disabled = k <= 1
      zoomIn.disabled = k >= maxScale
    })
    .on("end", ({ sourceEvent }) => {
      if (sourceEvent?.type === "wheel") highlight(nodes.find((node) => node.matches(":hover")))
    })

  function fit() {
    surface.call(gesture.transform, zoomIdentity)
  }

  function expand(open: boolean) {
    expanded = open
    toggle.setAttribute("aria-expanded", String(open))
    toggle.title = open ? "Collapse graph" : "Expand graph"
    toggle.setAttribute("aria-label", toggle.title)
    fit()
  }

  surface.call(gesture).on("dblclick.zoom", null)
  fit()
  const resize = new ResizeObserver(() => {
    gesture.translateExtent([
      [0, 0],
      [viewport.clientWidth, viewport.clientHeight],
    ])
    // Reapply the new pan bounds without discarding the user's zoom on resize.
    if (zoomTransform(viewport).k !== 1) surface.call(gesture.scaleBy, 1)
    if (active) placeLabel(active)
  })
  resize.observe(viewport)
  signal.addEventListener("abort", () => {
    resize.disconnect()
    surface.on(".zoom", null)
  })
  toggle.addEventListener("click", () => expand(!expanded), options)
  zoomIn.addEventListener("click", () => surface.call(gesture.scaleBy, 1.5), options)
  zoomOut.addEventListener("click", () => surface.call(gesture.scaleBy, 1 / 1.5), options)
  reset.addEventListener("click", fit, options)

  for (const node of nodes) {
    node.addEventListener(
      "pointerenter",
      (e) => {
        if (e.pointerType !== "touch") highlight(node)
      },
      options,
    )
    node.addEventListener(
      "pointerleave",
      (e) => {
        if (e.pointerType !== "touch") highlight()
      },
      options,
    )
    node.addEventListener(
      "focus",
      () => {
        if (!node.matches(":focus-visible")) return
        const dot = node.getBoundingClientRect()
        const box = viewport.getBoundingClientRect()
        if (
          dot.left < box.left ||
          dot.right > box.right ||
          dot.top < box.top ||
          dot.bottom > box.bottom
        ) {
          fit()
        }
        highlight(node)
      },
      options,
    )
    node.addEventListener(
      "blur",
      () => {
        if (active === node) highlight()
      },
      options,
    )
  }

  viewport.addEventListener(
    "pointerdown",
    (e) => {
      touch = e.pointerType === "touch"
    },
    options,
  )
  viewport.addEventListener(
    "click",
    (event) => {
      const node = (event.target as Element).closest<HTMLElement>("[data-node]")
      if (!node) {
        if (!expanded) expand(true)
        else highlight()
      } else if (touch && event.detail && active !== node) {
        // A first tap previews the title. Let a second tap follow the normal Quartz link.
        event.preventDefault()
        event.stopPropagation()
        if (!expanded) expand(true)
        highlight(node, true)
      }
    },
    options,
  )
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return
      if (active) highlight()
      else if (expanded) {
        expand(false)
        toggle.focus()
      }
    },
    options,
  )
}

document.addEventListener("nav", () => {
  const root = document.querySelector<HTMLElement>(".notes-home")
  if (!root) return

  const input = root.querySelector<HTMLInputElement>('input[type="search"]')!
  const filters = [...root.querySelectorAll<HTMLButtonElement>("[data-filter]")]
  const list = root.querySelector<HTMLElement>(".notes-list")!
  const rows = [...list.querySelectorAll<HTMLElement>("[data-note]")]
  const sort = root.querySelector<HTMLButtonElement>(".notes-sort")!
  const empty = root.querySelector<HTMLElement>(".notes-empty")!
  const url = new URL(location.href)
  let topic =
    filters.find((btn) => btn.dataset.filter === url.searchParams.get("topic"))?.dataset.filter ??
    "all"
  let ascending = url.searchParams.get("order") === "asc"
  let index: ContentIndex = {}
  input.value = history.state?.notesQuery ?? ""
  if (!navigator.platform.includes("Mac")) root.querySelector("kbd")!.textContent = "Ctrl K"

  function filterNotes() {
    const query = input.value.trim().toLowerCase()
    let total = 0
    for (const row of rows) {
      const note = index[row.dataset.note!]
      const matches =
        !query ||
        [row.textContent, note?.content, note?.tags?.join(" ")].some((value) =>
          value?.toLowerCase().includes(query),
        )
      row.hidden = (topic !== "all" && row.dataset.topic !== topic) || !matches
      if (!row.hidden) total++
    }
    empty.hidden = total > 0
    for (const button of filters) {
      button.setAttribute("aria-pressed", String(button.dataset.filter === topic))
    }
  }

  function orderNotes() {
    list.append(...(ascending ? [...rows].reverse() : rows))
    sort.querySelector("span")!.textContent = ascending ? "Oldest first" : "Newest first"
    sort.classList.toggle("ascending", ascending)
  }

  // Restore filters on Back without exposing search terms in shareable URLs.
  function saveView() {
    if (topic === "all") url.searchParams.delete("topic")
    else url.searchParams.set("topic", topic)
    if (ascending) url.searchParams.set("order", "asc")
    else url.searchParams.delete("order")
    if (location.protocol !== "file:") {
      history.replaceState({ ...history.state, notesQuery: input.value }, "", url)
    }
  }

  const controller = new AbortController()
  const options = { signal: controller.signal }
  window.addCleanup(() => controller.abort())
  const graph = root.querySelector<HTMLElement>(".notes-map")
  if (graph) setupNoteGraph(graph, controller.signal)

  for (const button of filters) {
    button.addEventListener(
      "click",
      () => {
        topic = button.dataset.filter!
        filterNotes()
        saveView()
      },
      options,
    )
  }
  sort.addEventListener(
    "click",
    () => {
      ascending = !ascending
      orderNotes()
      saveView()
    },
    options,
  )
  input.addEventListener(
    "input",
    () => {
      filterNotes()
      saveView()
    },
    options,
  )
  document.addEventListener(
    "keydown",
    (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        input.focus()
        input.select()
      }
    },
    options,
  )

  orderNotes()
  filterNotes()
  fetchData
    .then((data) => {
      if (controller.signal.aborted) return
      index = data
      filterNotes()
    })
    .catch(() => {
      // Title and summary search still work when the full-text index is unavailable.
    })
})
