import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import satori, { SatoriOptions } from "satori"
import sharp from "sharp"
import { GlobalConfiguration } from "../cfg"
import { QuartzPluginData } from "../plugins/vfile"
import { JSXInternal } from "preact/src/jsx"
import { ThemeKey } from "./theme"
import { i18n } from "../i18n"
import { BuildCtx } from "./ctx"
import { getIconCode, loadEmoji } from "./emoji"
import { unescapeHTML } from "./escape"
import { QUARTZ, joinSegments, FullSlug } from "./path"

export type SocialImageOptions = {
  /**
   * What color scheme to use for image generation (uses colors from config theme)
   */
  colorScheme: ThemeKey
  /**
   * Height to generate image with in pixels (should be around 630px)
   */
  height: number
  /**
   * Width to generate image with in pixels (should be around 1200px)
   */
  width: number
  /**
   * Whether to use the auto generated image for the root path ("/", when set to false) or the default og image (when set to true).
   */
  excludeRoot: boolean
  /**
   * JSX to use for generating image. See satori docs for more info (https://github.com/vercel/satori)
   * @param cfg global quartz config
   * @param userOpts options that can be set by user
   * @param title title of current page
   * @param description description of current page
   * @param fonts global font that can be used for styling
   * @param fileData full fileData of current page
   * @returns prepared jsx to be used for generating image
   */
  imageStructure: (
    cfg: GlobalConfiguration,
    userOpts: UserOpts,
    title: string,
    description: string,
    fonts: SatoriOptions["fonts"],
    fileData: QuartzPluginData,
  ) => JSXInternal.Element
}

export type UserOpts = Omit<SocialImageOptions, "imageStructure">

// Satori cannot use the reader's system fonts. Share a single set of static
// fonts across all cards so both Chinese and Latin glyphs are available offline.
let cachedFonts: SatoriOptions["fonts"] | undefined
function getSatoriFonts(): SatoriOptions["fonts"] {
  cachedFonts ??= ([700, 400] as const).map((weight) => ({
    name: "Noto Sans SC",
    weight,
    style: "normal",
    data: readFileSync(joinSegments(QUARTZ, "fonts", `NotoSansSC-${weight}.woff`)),
  }))
  return cachedFonts
}

let iconPath: string | undefined

// This is the default template for generated social image.
export const defaultImage: SocialImageOptions["imageStructure"] = (
  cfg: GlobalConfiguration,
  { colorScheme, width }: UserOpts,
  title: string,
  description: string,
  fonts: SatoriOptions["fonts"],
  _fileData: QuartzPluginData,
) => {
  // Allow a full em for CJK characters and reserve space for the icon and gap.
  const titleWidth = Array.from(title).reduce((w, c) => w + (c.charCodeAt(0) < 128 ? 0.6 : 1), 0)
  const availableWidth = width - 2 * 80 - 135 - 40
  const titleSize = Math.max(44, Math.min(82, Math.floor(availableWidth / titleWidth)))
  iconPath ??=
    "data:image/png;base64," + readFileSync(joinSegments(QUARTZ, "static", "icon.png"), "base64")

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        height: "100%",
        width: "100%",
        backgroundColor: cfg.theme.colors[colorScheme].light,
        gap: "2rem",
        padding: "1.5rem 5rem",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          width: "100%",
          flexDirection: "row",
          gap: "2.5rem",
        }}
      >
        <img src={iconPath} width={135} height={135} />
        <div
          style={{
            display: "flex",
            color: cfg.theme.colors[colorScheme].dark,
            fontSize: titleSize,
            fontWeight: 700,
            lineHeight: 1.3,
            fontFamily: fonts[0].name,
            flex: 1,
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          <p
            style={{
              margin: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
              lineClamp: 2,
            }}
          >
            {title}
          </p>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          color: cfg.theme.colors[colorScheme].dark,
          fontSize: 44,
          fontWeight: 400,
          lineHeight: 1.4,
          fontFamily: fonts[1].name,
          maxWidth: "100%",
          maxHeight: "40%",
          overflow: "hidden",
        }}
      >
        <p
          style={{
            margin: 0,
            lineClamp: 3,
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {description}
        </p>
      </div>
    </div>
  )
}

export function socialImageInfo(ctx: BuildCtx, fileData: QuartzPluginData) {
  const cfg = ctx.cfg.configuration
  const settings = cfg.generateSocialImages
  const options: SocialImageOptions = {
    colorScheme: "lightMode",
    width: 1200,
    height: 630,
    imageStructure: defaultImage,
    excludeRoot: true,
    ...(typeof settings === "object" ? settings : {}),
  }
  const defaults = i18n(cfg.locale).propertyDefaults
  const meta = fileData.frontmatter
  const title = (meta?.title ?? defaults.title) + (cfg.pageTitleSuffix ?? "")
  const description =
    (typeof meta?.socialDescription === "string" && meta.socialDescription) ||
    meta?.description ||
    unescapeHTML(fileData.description?.trim() ?? defaults.description)

  // Use an ASCII URL that changes when the text changes, even if the page URL stays the same.
  let imageSlug: FullSlug | undefined
  if (
    settings &&
    !ctx.argv.serve &&
    fileData.filePath &&
    !(options.excludeRoot && fileData.slug === "index") &&
    !meta?.socialImage
  ) {
    const key = createHash("sha256")
      .update(JSON.stringify([fileData.slug, title, description, options]))
      .digest("hex")
      .slice(0, 20)
    imageSlug = `static/social-images/${key}` as FullSlug
  }
  return { title, description, options, imageSlug }
}

export async function renderSocialImage(
  cfg: GlobalConfiguration,
  fileData: QuartzPluginData,
  { title, description, options }: ReturnType<typeof socialImageInfo>,
) {
  const fonts = getSatoriFonts()
  const image = options.imageStructure(cfg, options, title, description, fonts, fileData)
  const svg = await satori(image, {
    width: options.width,
    height: options.height,
    fonts,
    loadAdditionalAsset: async (languageCode, segment) => {
      if (languageCode === "emoji") {
        return `data:image/svg+xml;base64,${btoa(await loadEmoji(getIconCode(segment)))}`
      }
      return []
    },
  })
  return sharp(Buffer.from(svg)).png().toBuffer()
}
