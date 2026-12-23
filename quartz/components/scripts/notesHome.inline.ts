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
  if (graph) {
    const toggle = graph.querySelector<HTMLButtonElement>(".map-toggle")!
    const label = graph.querySelector<HTMLElement>(".map-label")!
    const nodes = [...graph.querySelectorAll<HTMLElement>("[data-node]")]
    const edges = [...graph.querySelectorAll<SVGLineElement>("line")]
    function highlight(node?: HTMLElement) {
      const slug = node?.dataset.node
      const nearby = new Set([slug])
      label.textContent = node?.getAttribute("aria-label") ?? ""
      for (const edge of edges) {
        const { source, target } = edge.dataset
        const connected = source === slug || target === slug
        if (connected) nearby.add(source).add(target)
        edge.classList.toggle("map-dim", !!slug && !connected)
      }
      for (const dot of nodes) {
        dot.classList.toggle("map-dim", !!slug && !nearby.has(dot.dataset.node))
      }
    }
    toggle.addEventListener(
      "click",
      () => {
        const expand = toggle.getAttribute("aria-expanded") !== "true"
        toggle.setAttribute("aria-expanded", String(expand))
        toggle.setAttribute("aria-label", expand ? "Collapse graph" : "Expand graph")
        highlight()
      },
      options,
    )
    for (const node of nodes) {
      node.addEventListener("pointerenter", () => highlight(node), options)
      node.addEventListener("pointerleave", () => highlight(), options)
      node.addEventListener("focus", () => highlight(node), options)
      node.addEventListener("blur", () => highlight(), options)
    }
  }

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
