<template>
  <!-- Invitar desde el survivor: sólo su admin y mientras quede cupo. No depende del
       código de acceso, que las competencias con boletos ya no tienen. -->
  <div v-if="survivor && canInvite" class="mb-4">
    <button
      type="button"
      class="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-footnote font-semibold text-blue-600 dark:text-blue-400 active:scale-[0.98] transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
      @click="isOpen = true"
    >
      <v-icon name="hi-solid-share" class="w-4 h-4" aria-hidden="true" />
      {{ $t("invitation.invite.trigger") }}
    </button>

    <InviteMemberModal
      :is-visible="isOpen"
      invitable-type="survivor_pool"
      :invitable-uuid="survivorUuid"
      :spots-left="spotsLeft"
      :requires-premium="survivor.requires_premium"
      @close="isOpen = false"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import InviteMemberModal from "@/components/invitation/InviteMemberModal.vue";
import { survivorService } from "@/services/survivor/SurvivorServive";
import type { SurvivorResponse } from "@/interfaces/survivor/SurvivorResponse";

const props = defineProps<{ survivorUuid: string }>();

const survivor = ref<SurvivorResponse | null>(null);
const isOpen = ref(false);

const spotsLeft = computed(() => {
  const max = survivor.value?.max_participants;
  if (!max) return undefined;
  return Math.max(0, max - (survivor.value?.participants_count ?? 0));
});

const canInvite = computed(
  () => !!survivor.value?.is_admin && (spotsLeft.value === undefined || spotsLeft.value > 0),
);

watch(
  () => props.survivorUuid,
  async (uuid) => {
    survivor.value = null;
    try {
      const mine = await survivorService.getMySurvivors(true);
      if (uuid === props.survivorUuid) survivor.value = mine.find((item) => item.uuid === uuid) ?? null;
    } catch {
      // Sin la lista no hay botón; el resto de la pantalla no depende de ella.
    }
  },
  { immediate: true },
);
</script>
