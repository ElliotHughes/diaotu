import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import { defaults, makeRenderer } from '../public/render.js'

GlobalFonts.registerFromPath('regular.woff2', 'Regular')
GlobalFonts.registerFromPath('../public/bold.woff2', 'Caption')
const template = await loadImage('../public/template.png')
const canvas = createCanvas(template.width, template.height)
const paint = makeRenderer(canvas, template, createCanvas)

export function generate({ crossed = defaults[0], first = defaults[1], second = defaults[2] }) {
  paint(crossed.trim(), first.trim(), second.trim())
  return canvas.toBuffer('image/png')
}
