import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

// 用 fs 读取而不是 import JSON：ESM 下 JSON import 需要 import attributes，
// 在 Playwright 的加载器里会直接抛 "needs an import attribute of type json"
const here = dirname(fileURLToPath(import.meta.url))
const flowsData = JSON.parse(readFileSync(resolve(here, '../src/data/flows.json'), 'utf8'))

// 期望值从 flows.json 推导，避免内容调整后测试与数据脱节
const FLOW_COUNT = flowsData.flows.length
const VERIFY_BADGE_COUNT = flowsData.flows.filter((f) => f.needsVerify).length

// 与 App 的房间号字符集保持一致（去掉易混淆的 0/O/1/I）
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function newRoom() {
  return Array.from(
    { length: 10 },
    () => ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]
  ).join('')
}

test('首页展示全部办事流程和刷脸提示', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '爸妈办事指南' })).toBeVisible()
  await expect(page.getByRole('button', { name: '开始办理' })).toHaveCount(FLOW_COUNT)
  await expect(page.getByText('可能需要刷脸')).toHaveCount(VERIFY_BADGE_COUNT)
})

test('可以进入流程、勾选步骤并翻页', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '开始办理' }).first().click()

  await expect(page).toHaveURL(/#\/guide\/pension-certification/)
  await expect(page.locator('.step-title')).toContainText('电子社保卡')
  await expect(page.locator('.progress-text')).toContainText('第 1 步 / 共 6 步')

  await page.getByRole('button', { name: '我做完了' }).click()
  await expect(page.locator('.progress-text')).toContainText('已完成 1 步')

  await page.getByRole('button', { name: '下一步' }).click()
  await expect(page.locator('.step-title')).toContainText('登录并领卡')
})

test('子女端能看到同一房间的进度', async ({ page }) => {
  const room = newRoom()
  await page.goto(`/#/guide/pension-certification?room=${room}`)
  await expect(page.locator('.progress-text')).toContainText('第 1 步 / 共 6 步')

  await page.getByRole('button', { name: '我做完了' }).click()
  await expect(page.locator('.progress-text')).toContainText('已完成 1 步')

  await page.goto(`/#/watch/${room}?flow=pension-certification`)
  await expect(page.locator('.summary')).toContainText('已完成 1 / 6 步')
  await expect(page.locator('.step-row').first()).toContainText('已完成')
})

test('重来一次后本机和子女端都清零', async ({ page }) => {
  const room = newRoom()
  await page.goto(`/#/guide/pension-certification?room=${room}`)
  await page.getByRole('button', { name: '我做完了' }).click()
  await expect(page.locator('.progress-text')).toContainText('已完成 1 步')

  await page.locator('.reset-btn').click()
  await page.getByRole('button', { name: '确认清空' }).click()
  await expect(page.locator('.progress-text')).toContainText('已完成 0 步')

  await page.goto(`/#/watch/${room}?flow=pension-certification`)
  await expect(page.locator('.summary')).toContainText('已完成 0 / 6 步')
})

test('更换房间号后本机房间号确实变化', async ({ page }) => {
  // 从首页正常进入（URL 不带 ?room=），换号必须生成新房间号而不是继续用旧的
  await page.goto('/#/guide/pension-certification')
  await page.getByRole('button', { name: /子女同步/ }).click()
  const before = (await page.locator('.room-code').innerText()).trim()
  expect(before).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/)

  await page.locator('.rotate-btn').click()
  await page.getByRole('button', { name: '确认更换' }).click()
  await expect(page.locator('.room-code')).not.toHaveText(before)

  const after = (await page.locator('.room-code').innerText()).trim()
  expect(after).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/)
  expect(after).not.toBe(before)
})

test('子女发的提示会弹到爸妈屏幕上', async ({ context }) => {
  const room = newRoom()
  const parent = await context.newPage()
  await parent.goto(`/#/guide/pension-certification?room=${room}&local=1`)
  const child = await context.newPage()
  await child.goto(`/#/watch/${room}?flow=pension-certification&local=1`)

  await child.locator('.guidance-input').fill('点右上角绿色按钮')
  await child.getByRole('button', { name: /发给爸妈屏幕并朗读/ }).click()

  await expect(parent.locator('.guidance-pop')).toBeVisible()
  await expect(parent.locator('.guidance-pop-text')).toHaveText('点右上角绿色按钮')
})

test('首页找事项：打字能匹配并高亮对应流程', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('不知道办哪个？打字问问').fill('每年领养老金刷脸')
  await page.getByRole('button', { name: '帮我找' }).click()
  await expect(page.locator('.ask-match').first()).toContainText('社保待遇资格认证')
  await expect(page.locator('.flow-card.hit .flow-title')).toHaveText('社保待遇资格认证')
})

test('双端同屏演示：左边勾选，右边同步看到', async ({ page }) => {
  await page.goto('/#/demo')
  const guide = page.frameLocator('iframe[title="爸妈操作端演示"]')
  const watch = page.frameLocator('iframe[title="子女查看端演示"]')
  await guide.getByRole('button', { name: '我做完了' }).click()
  await expect(guide.locator('.progress-text')).toContainText('已完成 1 步')
  await expect(watch.locator('.summary')).toContainText('已完成 1 / 6 步')
})

test('子女端切换房间时清空旧房间的状态', async ({ page }) => {
  const roomA = newRoom()
  const roomB = newRoom()
  await page.goto(`/#/guide/pension-certification?room=${roomA}`)
  await page.getByRole('button', { name: '我做完了' }).click()
  await expect(page.locator('.progress-text')).toContainText('已完成 1 步')

  await page.goto(`/#/watch/${roomA}?flow=pension-certification`)
  await expect(page.locator('.summary')).toContainText('已完成 1 / 6 步')

  // 只改 hash：组件不会卸载，必须自己切到新房间
  await page.evaluate((room) => {
    window.location.hash = `#/watch/${room}?flow=pension-certification`
  }, roomB)
  await expect(page.locator('.summary')).toContainText('已完成 0 / 6 步')
})
