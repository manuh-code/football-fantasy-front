<template>
  <!--
    El enlace personal ya listo, con sus tres salidas. Va en un panel y no en una
    hoja de compartir directa porque el enlace se pide antes al API, y Safari no deja
    abrir la hoja nativa si entre el toque y `navigator.share` hubo una petición.
  -->
  <section
    ref="panel"
    tabindex="-1"
    class="mb-5 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-4 focus:outline-none"
    aria-live="polite"
  >
    <div class="flex items-start gap-2">
      <div class="flex-1 min-w-0">
        <h3 class="text-footnote font-bold text-gray-900 dark:text-white truncate">
          {{ $t("invitation.link.title", { name: recipient }) }}
        </h3>
        <p class="mt-1 text-2xs leading-relaxed text-gray-600 dark:text-gray-400">
          {{ $t("invitation.link.personal") }}
        </p>
      </div>
      <button
        type="button"
        class="w-11 h-11 -mt-2 -mr-2 rounded-full flex items-center justify-center text-gray-400 dark:text-gray-500 active:scale-90 transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
        :aria-label="$t('invitation.link.close')"
        @click="emit('close')"
      >
        <v-icon name="md-cancel" class="w-4 h-4" aria-hidden="true" />
      </button>
    </div>

    <div class="mt-3 flex flex-wrap gap-2">
      <a
        :href="whatsappUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="flex-1 min-w-[8rem] h-11 px-4 rounded-xl flex items-center justify-center bg-emerald-700 hover:bg-emerald-800 text-white text-footnote font-semibold active:scale-[0.98] transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
      >
        {{ $t("invitation.link.whatsapp") }}
      </a>
      <button
        type="button"
        class="flex-1 min-w-[8rem] h-11 px-4 rounded-xl bg-white dark:bg-gray-800 text-footnote font-semibold text-gray-700 dark:text-gray-200 active:scale-[0.98] transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
        @click="copy"
      >
        {{ copied ? $t("invitation.link.copied") : $t("invitation.link.copy") }}
      </button>
      <button
        v-if="canShare"
        type="button"
        class="flex-1 min-w-[8rem] h-11 px-4 rounded-xl flex items-center justify-center gap-2 bg-white dark:bg-gray-800 text-footnote font-semibold text-gray-700 dark:text-gray-200 active:scale-[0.98] transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
        @click="share"
      >
        <v-icon name="hi-solid-share" class="w-4 h-4" aria-hidden="true" />
        {{ $t("invitation.link.more") }}
      </button>
    </div>
  </section>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "@/composables/useToast";
import { copyToClipboard } from "@/utils/clipboard";
import type { InvitationLink } from "@/interfaces/invitation/Invitation";

const props = defineProps<{ link: InvitationLink }>();
const emit = defineEmits<{ close: [] }>();

const { t } = useI18n();
const toast = useToast();

const panel = ref<HTMLElement | null>(null);
const copied = ref(false);
let copiedTimer: ReturnType<typeof setTimeout> | undefined;

const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

const recipient = computed(
  () =>
    props.link.invited_user?.fullname?.trim() ||
    (props.link.invited_user?.nickname ? `@${props.link.invited_user.nickname}` : props.link.email),
);

const message = computed(() => `${props.link.text}\n${props.link.url}`);

const whatsappUrl = computed(() => `https://wa.me/?text=${encodeURIComponent(message.value)}`);

// Se pidió desde una fila que puede estar muy abajo de la hoja.
const reveal = (): void => {
  panel.value?.scrollIntoView({ block: "nearest" });
  panel.value?.focus({ preventScroll: true });
};

onMounted(reveal);
watch(
  () => props.link.invitation_uuid,
  () => {
    copied.value = false;
    reveal();
  },
  { flush: "post" },
);
onBeforeUnmount(() => clearTimeout(copiedTimer));

async function copy(): Promise<void> {
  try {
    await copyToClipboard(props.link.url);
    copied.value = true;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (copied.value = false), 2000);
  } catch {
    toast.error(t("invitation.link.copyFailed"));
  }
}

async function share(): Promise<void> {
  try {
    await navigator.share({ text: props.link.text, url: props.link.url });
  } catch (e) {
    // Cerrar la hoja nativa sin elegir nada rechaza con AbortError: no es un fallo.
    if ((e as DOMException)?.name !== "AbortError") await copy();
  }
}
</script>
