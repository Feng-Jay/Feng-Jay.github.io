import { autoUpdate, computePosition, flip, inline, shift } from "@floating-ui/dom"
import { normalizeRelativeURLs } from "../../util/path"
import { fetchCanonical, getAnchorTarget } from "./util"

function setupFootnotePreview(link: HTMLAnchorElement) {
  const sup = link.closest("sup")
  if (!sup || link.dataset.noPopover === "true") return

  let preview: HTMLDivElement | undefined
  let stopPositioning: (() => void) | undefined

  function close() {
    stopPositioning?.()
    stopPositioning = undefined
    preview?.remove()
    preview = undefined
    document.removeEventListener("keydown", onKey)
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === "Escape") close()
  }

  function open(event: PointerEvent) {
    if (preview || event.pointerType === "touch") return
    const note = getAnchorTarget(link.hash)
    if (!note?.matches("[data-footnotes] li")) return

    const copy = note.cloneNode(true) as HTMLElement
    copy.querySelectorAll("[data-footnote-backref], .popover").forEach((el) => el.remove())
    copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"))
    const inner = document.createElement("div")
    inner.className = "popover-inner"
    inner.append(...copy.childNodes)

    // Keep source links beside the superscript link so they remain independently clickable.
    const popover = document.createElement("div")
    popover.className = "popover footnote-popover"
    popover.append(inner)
    link.after(popover)
    preview = popover
    stopPositioning = autoUpdate(link, popover, async () => {
      const { x, y } = await computePosition(link, popover, { middleware: [flip(), shift()] })
      Object.assign(popover.style, { left: `${x}px`, top: `${y}px` })
    })
    document.addEventListener("keydown", onKey)
  }

  link.addEventListener("pointerenter", open)
  link.addEventListener("click", close)
  sup.addEventListener("pointerleave", close)
  window.addCleanup(() => {
    close()
    link.removeEventListener("pointerenter", open)
    link.removeEventListener("click", close)
    sup.removeEventListener("pointerleave", close)
  })
}

const p = new DOMParser()
async function mouseEnterHandler(
  this: HTMLAnchorElement,
  { clientX, clientY }: { clientX: number; clientY: number },
) {
  const link = this
  if (link.dataset.noPopover === "true") {
    return
  }

  async function setPosition(popoverElement: HTMLElement) {
    const { x, y } = await computePosition(link, popoverElement, {
      middleware: [inline({ x: clientX, y: clientY }), shift(), flip()],
    })
    Object.assign(popoverElement.style, {
      left: `${x}px`,
      top: `${y}px`,
    })
  }

  const hasAlreadyBeenFetched = () =>
    [...link.children].some((child) => child.classList.contains("popover"))

  // dont refetch if there's already a popover
  if (hasAlreadyBeenFetched()) {
    return setPosition(link.lastChild as HTMLElement)
  }

  const thisUrl = new URL(document.location.href)
  thisUrl.hash = ""
  thisUrl.search = ""
  const targetUrl = new URL(link.href)
  const hash = decodeURIComponent(targetUrl.hash)
  targetUrl.hash = ""
  targetUrl.search = ""

  const response = await fetchCanonical(targetUrl).catch((err) => {
    console.error(err)
  })

  // bailout if another popover exists
  if (hasAlreadyBeenFetched()) {
    return
  }

  if (!response) return
  const [contentType] = response.headers.get("Content-Type")!.split(";")
  const [contentTypeCategory, typeInfo] = contentType.split("/")

  const popoverElement = document.createElement("div")
  popoverElement.classList.add("popover")
  const popoverInner = document.createElement("div")
  popoverInner.classList.add("popover-inner")
  popoverElement.appendChild(popoverInner)

  popoverInner.dataset.contentType = contentType ?? undefined

  switch (contentTypeCategory) {
    case "image":
      const img = document.createElement("img")
      img.src = targetUrl.toString()
      img.alt = targetUrl.pathname

      popoverInner.appendChild(img)
      break
    case "application":
      switch (typeInfo) {
        case "pdf":
          const pdf = document.createElement("iframe")
          pdf.src = targetUrl.toString()
          popoverInner.appendChild(pdf)
          break
        default:
          break
      }
      break
    default:
      const contents = await response.text()
      const html = p.parseFromString(contents, "text/html")
      normalizeRelativeURLs(html, targetUrl)
      // strip all IDs from elements to prevent duplicates
      html.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"))
      const elts = [...html.getElementsByClassName("popover-hint")]
      if (elts.length === 0) return

      elts.forEach((elt) => popoverInner.appendChild(elt))
  }

  setPosition(popoverElement)
  link.appendChild(popoverElement)

  if (hash !== "") {
    const heading = popoverInner.querySelector(hash) as HTMLElement | null
    if (heading) {
      // leave ~12px of buffer when scrolling to a heading
      popoverInner.scroll({ top: heading.offsetTop - 12, behavior: "instant" })
    }
  }
}

document.addEventListener("nav", () => {
  const links = [...document.getElementsByClassName("internal")] as HTMLAnchorElement[]
  for (const link of links) {
    if (link.hasAttribute("data-footnote-backref")) continue
    if (link.hasAttribute("data-footnote-ref")) {
      setupFootnotePreview(link)
      continue
    }
    link.addEventListener("mouseenter", mouseEnterHandler)
    window.addCleanup(() => link.removeEventListener("mouseenter", mouseEnterHandler))
  }
})
