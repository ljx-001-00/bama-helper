<template>
  <div class="privacy-page">
    <div class="topbar">
      <button class="back" @click="goBack">← 返回</button>
      <span class="title">隐私说明</span>
    </div>

    <div class="container">
      <section class="card">
        <h2>这个工具会记下什么</h2>
        <ul>
          <li>办事进度：哪几步已经做完</li>
          <li>你主动拍的照片：只在你点「发送给子女核对」后，才会上传</li>
          <li>一个随机房间号：用来把爸妈端和子女端对应起来</li>
        </ul>
      </section>

      <section class="card">
        <h2>不会收集什么</h2>
        <ul>
          <li>不做人脸识别，不采集身份证号</li>
          <li>不读取位置、通讯录、相册（只有你点拍照时才会打开相机）</li>
          <li>没有广告，也没有第三方数据统计</li>
          <li>不会把照片自动发给任何外部服务（唯一的例外见下面「关于 AI 看图」）</li>
        </ul>
      </section>

      <section class="card">
        <h2>照片存在哪里</h2>
        <p>
          照片会先在你的手机上压缩，再存到腾讯云开发里。知道这个房间号的人都能看到这张照片——
          房间号是随机生成的，但链接一旦转发出去就收不回来，请只发给家人。
          页面本身不能列出别人的房间：读写都要经过云端接口，只按你们的房间号取数据。
          为了防止占用过大，照片会被压缩到约 720 像素宽。
        </p>
      </section>

      <section class="card">
        <h2>关于 AI 看图</h2>
        <p>
          子女端有一个「让 AI 帮我看看」按钮。只有子女主动点击时，这张照片才会通过我们的云端转发给智谱 AI 做一次识别，
          用来判断画面是什么页面、拍得清不清楚，结果只显示在子女自己的手机上。
        </p>
        <p>
          不点这个按钮，照片不会发给任何外部服务；识别完成后我们这边不留存这份照片副本。
          智谱 AI 对数据的处理方式见其官方隐私政策。
        </p>
      </section>

      <section class="card">
        <h2>数据保留多久</h2>
        <p>
          进度等文字数据默认保留 90 天。照片按设计在 72 小时内由云端定时任务清除；任务每天运行一次，
          实际删除可能比 72 小时晚一些。早期没有到期标记、但记录了拍照时间的照片，按拍照时间 + 72 小时清理；
          连拍照时间都没有的旧数据，照片会随整个房间在 90 天后一起删除。
          中途点「删除这张照片」或「重来一次」，照片会立刻清除。
        </p>
      </section>

      <section class="card">
        <h2>怎么删除</h2>
        <ul>
          <li>操作端（爸妈这边）点「删除这张照片」即可立刻删除</li>
          <li>「更换房间号」会让本机换到新房间，并尝试删除云端旧房间；删除失败时会提示你</li>
          <li>清除浏览器数据可以清掉本机保存的进度</li>
          <li>房间号就是钥匙：子女视图链接不要发到公开群里</li>
        </ul>
      </section>

      <section class="card">
        <h2>拍照小提醒</h2>
        <p>
          尽量只拍办事页面（按钮、提示文字），不要拍到完整身份证号、银行卡号。
          核对完照片后，建议让爸妈点一下「删除这张照片」。
        </p>
      </section>

      <p class="foot-note">{{ disclaimer }}</p>
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router'
import flowsData from '@/data/flows.json'

const router = useRouter()
const disclaimer = flowsData.meta.disclaimer

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push({ name: 'home' })
}
</script>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  background: var(--color-card);
  border-bottom: 1px solid var(--color-border);
  position: sticky;
  top: 0;
  z-index: 10;
}
.back {
  font-size: 18px;
  color: var(--color-primary);
  font-weight: 600;
}
.title {
  font-size: 20px;
  font-weight: 700;
}
.card {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 20px;
  margin: 18px 0;
  box-shadow: var(--shadow);
}
.card h2 {
  font-size: 20px;
  font-weight: 700;
  margin-bottom: 10px;
  color: var(--color-primary-dark);
}
.card p,
.card li {
  font-size: 17px;
  line-height: 1.8;
  color: #2a2a2a;
}
.card ul {
  padding-left: 22px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.foot-note {
  margin: 24px 0 40px;
  text-align: center;
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-text-muted);
}
</style>
