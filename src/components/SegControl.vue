<script setup lang="ts">
/** 一排單選按鈕（radio）：鍵盤左右鍵、螢幕閱讀器都照原生 radio。options 的 label 由頁面給翻好的字（照工具箱 /toolbox/ 的做法） */
import { useId } from 'vue'

defineProps<{ modelValue: string | number; options: { value: string | number; label: string; disabled?: boolean }[]; legend: string; hideLegend?: boolean }>()
defineEmits<{ 'update:modelValue': [value: string | number] }>()
const name = useId()
</script>

<template>
  <fieldset class="lt-seg">
    <legend :class="hideLegend ? 'cs-vh' : 'lt-label'">{{ legend }}</legend>
    <div class="lt-seg__row">
      <label v-for="o in options" :key="o.value" class="lt-seg__item">
        <input
          type="radio"
          class="cs-vh"
          :name="name"
          :value="o.value"
          :checked="o.value === modelValue"
          :disabled="o.disabled"
          @change="$emit('update:modelValue', o.value)"
        >
        <span class="lt-chip">{{ o.label }}</span>
      </label>
    </div>
  </fieldset>
</template>
