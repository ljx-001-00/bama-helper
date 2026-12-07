import { test, expect } from '@playwright/test'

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
  await expect(page.getByRole('button', { name: '开始办理' })).toHaveCount(10)
  await expect(page.getByText('需刷脸认证')).toHaveCount(10)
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
