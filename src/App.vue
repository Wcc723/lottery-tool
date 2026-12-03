<script setup lang="ts">
// 最外層：先載入全站樣式（main.ts 先 import App.vue 再 import main.css，這裡先載才能讓 @layer 的順序宣告排在所有元件樣式前面），
// 再用 ToolLayout 包住當頁。站內連結一律是一般 <a href> 整頁載入，不用 vue-router 的連結元件與程式導頁（audit J35）。
import './styles/main.css'
import ToolLayout from './components/ToolLayout.vue'
</script>

<template>
  <ToolLayout>
    <RouterView />
  </ToolLayout>
</template>
