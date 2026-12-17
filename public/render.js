export const bold = '900 144px Caption, "Arial Black", sans-serif'
export const defaults = ['AdsPower', '人力资源', '共享服务中心']

export function makeRenderer(canvas, template, createCanvas) {
  const ctx = canvas.getContext('2d')
  const center = canvas.width / 2

  // The last line touches the blonde hair. Replace only neutral ink with
  // paper from the left margin, keeping the colored edge of the illustration.
  function prepareBackground() {
    const background = createCanvas(canvas.width, 664)
    const base = background.getContext('2d')
    base.drawImage(template, 0, 0)
    const pixels = base.getImageData(0, 270, canvas.width, 394)
    const data = pixels.data
    for (let y = 0; y < pixels.height; y++) {
      const row = y * pixels.width * 4
      for (let x = 100; x < pixels.width - 100; x++) {
        const i = row + x * 4
        if (data[i] > 235 && data[i] - data[i + 2] > 12) continue
        const sample = row + (x % 100) * 4
        data.copyWithin(i, sample, sample + 4)
      }
    }
    base.putImageData(pixels, 0, 270)
    return ctx.createPattern(background, 'no-repeat')
  }

  function drawLine(text, y, strike = false) {
    if (!text) return
    ctx.font = strike ? '400 104px Regular, Arial, sans-serif' : bold
    const m = ctx.measureText(text)
    const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
    const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
    if (!width || !height) return

    // Center the visible ink, including letters with descenders.
    const stretch = strike ? 1 : 1.18
    const scale = Math.min(1, (strike ? 84 : 126) / height, 1120 / (width * stretch))
    ctx.save()
    ctx.translate(center, y)
    ctx.scale(scale * stretch, scale)
    ctx.fillStyle = '#000'
    ctx.fillText(text, m.actualBoundingBoxLeft - width / 2, m.actualBoundingBoxAscent - height / 2)
    if (strike) ctx.fillRect(-width / 2 - 16, -3, width + 32, 7)
    ctx.restore()
  }

  const paper = prepareBackground()
  return function render(crossed, first, second) {
    ctx.drawImage(template, 0, 0)
    ctx.fillStyle = paper
    if (crossed !== defaults[0]) {
      ctx.fillRect(0, 270, canvas.width, 114)
      drawLine(crossed, 332, true)
    }
    if (first && second) {
      if (first !== defaults[1]) {
        ctx.fillRect(0, 386, canvas.width, 139)
        drawLine(first, 459)
      }
      if (second !== defaults[2]) {
        ctx.fillRect(0, 525, canvas.width, 139)
        drawLine(second, 592)
      }
    } else {
      ctx.fillRect(0, 386, canvas.width, 278)
      drawLine(first || second, 526)
    }
  }
}
