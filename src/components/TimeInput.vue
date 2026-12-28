<script setup>
import { ref, onMounted, watch } from "vue"

// optional: 비워 둘 수 있는 칸. 다 적기 전에는 값이 '' 이다
const props = defineProps({ optional: Boolean })

const model = defineModel()
const inputRef = ref(null)
let mask

onMounted(() => {
  // IMask is loaded as a CDN global, not bundled
  const IMaskLib = window.IMask;
  
  if (!IMaskLib) {
    console.error('[TimeInput] IMask library not found in window object');
    return;
  }

  mask = IMaskLib(inputRef.value, {
    mask: "HH:MM",
    blocks: {
      HH: { 
        mask: IMaskLib.MaskedRange, 
        from: 0, 
        to: 23, 
        maxLength: 2,
        placeholderChar: '0'
      },
      MM: { 
        mask: IMaskLib.MaskedRange, 
        from: 0, 
        to: 59, 
        maxLength: 2,
        placeholderChar: '0'
      }
    },
    // 빈 값(시간 모름)은 00:00 으로 보이지 않게 마스크를 감춘다
    lazy: props.optional || !model.value
  })

  mask.on("accept", () => {
    const value = props.optional && !mask.masked.isComplete ? '' : mask.value
    if (model.value !== value) {
      model.value = value
    }
  })

  if (model.value) {
    mask.value = model.value
  }
})

watch(() => model.value, (newVal) => {
  if (props.optional && !newVal && document.activeElement === inputRef.value) return // 적는 중인 글자를 지우지 않는다
  if (mask && newVal !== mask.value) {
    mask.value = newVal || ""
  }
})

function handleInput(e) {
  const pos = inputRef.value.selectionStart
  if (pos === 2) {
    setTimeout(() => {
      inputRef.value.setSelectionRange(3, 5);
    }, 0)
  }
}

function handleBlur() {
  if (props.optional && mask && !mask.masked.isComplete) mask.value = ""
}

function handleDblClick() {
  const pos = inputRef.value.selectionStart
  if (pos <= 2) {
    inputRef.value.setSelectionRange(0, 2);
  } else {
    inputRef.value.setSelectionRange(3, 5);
  }
}
</script>

<template>
  <input
    ref="inputRef"
    inputmode="numeric"
    placeholder="HH:mm"
    @input="handleInput"
    @blur="handleBlur"
    @dblclick="handleDblClick"
  />
</template>
