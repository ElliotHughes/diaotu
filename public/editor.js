import { bold, makeRenderer } from './render.js'

const canvas = document.querySelector('canvas')
const fields = [...document.querySelectorAll('input')]
const statusLine = document.querySelector('[role=status]')
const save = document.querySelector('#save')
const template = new Image()
let paint
const hint = '文字自动居中，过长时缩小，留空可隐藏。'

function render() {
  paint(...fields.map(field => field.value.trim()))
}

document.querySelector('#reset').onclick = () => {
  fields.forEach(field => { field.value = field.defaultValue })
  if (paint) render()
}

save.onclick = () => {
  canvas.toBlob(blob => {
    if (!blob) {
      statusLine.textContent = '图片生成失败，请重试。'
      return
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = '誓死效忠.png'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }, 'image/png')
}

async function start() {
  template.src = 'template.png'
  try {
    await template.decode()
  } catch {
    statusLine.textContent = '模板加载失败，请刷新页面。'
    return
  }
  paint = makeRenderer(canvas, template, (width, height) =>
    Object.assign(document.createElement('canvas'), { width, height }))
  render()
  fields.forEach(field => field.addEventListener('input', render))
  statusLine.textContent = '正在加载字体…'
  try {
    await document.fonts.load(bold, '人力资源')
    statusLine.textContent = hint
  } catch {
    statusLine.textContent = '字体加载失败，已使用系统字体。'
  }
  render()
  save.disabled = false
}

start()
