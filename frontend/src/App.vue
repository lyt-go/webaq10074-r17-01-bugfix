<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">发布验证审核台</h1>
      <nav class="nav-list">
        <RouterLink v-for="item in navItems" :key="item.path" :to="item.path" class="nav-item">
          {{ item.label }}
        </RouterLink>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">登记前端发布验证，核对上线前后的资源完整性及公开目录映射。</span>
        <nav aria-label="发布复核入口">
          <a href="/release-audit.html">发布包验收</a>
          <a href="/desk.html">现场简报编辑台</a>
          <a href="/release-notice.html">读者简报</a>
          <a href="/release-readiness.html">读者服务就绪检查</a>
          <a href="/release-smoke.html">发布冒烟检查</a>
          <a href="/release-dispatch.html">批次交接</a>
        </nav>
      </header>
      <RouterView :key="$route.path" />
    </main>
  </div>
</template>

<script setup lang="ts">
const navItems = [{ label: "运营概览", path: "/" }, { label: "发布列表", path: "/release" }, { label: "资源清单", path: "/source" }, { label: "完整性校验", path: "/integrity" }, { label: "CDN分发", path: "/cdn" }, { label: "公开路径", path: "/public_path" }, { label: "兜底资源", path: "/fallback" }, { label: "预载清单", path: "/preload" }, { label: "响应头检查", path: "/header" }, { label: "压缩配置", path: "/compression" }, { label: "重定向规则", path: "/redirects" }, { label: "抓取规则", path: "/robot" }, { label: "站点地图", path: "/sitemap" }, { label: "可用性监控", path: "/monitoring" }, { label: "回滚预案", path: "/rollback2" }, { label: "金丝雀发布", path: "/canary" }, { label: "版本对照", path: "/version" }, { label: "冒烟测试", path: "/test2" }, { label: "发布交接", path: "/handover2" }]
</script>
