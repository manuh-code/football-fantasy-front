<template>
  <!-- Los amigos se hacen en las apps: a quien no tiene ninguno no se le enseña una sección vacía. -->
  <section v-if="friends.length || search" class="mb-6">
    <h3 class="text-2xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">
      {{ $t("invitation.friends.title") }}
    </h3>
    <p class="mt-1 text-footnote leading-relaxed text-gray-500 dark:text-gray-400">
      {{ $t("invitation.friends.hint") }}
    </p>

    <input
      v-if="hasMore || search || friends.length > 5"
      v-model="search"
      type="search"
      autocomplete="off"
      :placeholder="$t('invitation.friends.search')"
      :aria-label="$t('invitation.friends.search')"
      class="mt-3 w-full h-11 px-4 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-base text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
    />

    <p v-if="!friends.length" class="mt-3 text-footnote text-gray-500 dark:text-gray-400">
      {{ $t("invitation.friends.noMatches") }}
    </p>

    <ul v-else class="mt-3 flex flex-col gap-1 max-h-72 overflow-y-auto">
      <li
        v-for="friend in friends"
        :key="friend.uuid"
        class="flex items-center gap-3 px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800/60"
      >
        <img :src="friend.avatar" alt="" class="w-9 h-9 rounded-full object-cover flex-shrink-0" />
        <div class="flex-1 min-w-0">
          <p class="text-footnote font-medium text-gray-900 dark:text-white truncate">
            {{ friend.fullname.trim() || friend.nickname }}
          </p>
          <p class="text-2xs text-gray-500 dark:text-gray-400 truncate">
            {{ subtitleOf(friend) }}
          </p>
        </div>
        <button
          v-if="friend.invitation_status !== 'member'"
          type="button"
          class="h-11 px-3 rounded-xl flex items-center gap-1.5 text-footnote font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 active:scale-95 transition-all duration-150 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
          :disabled="busy"
          :aria-label="$t('invitation.link.shareWith', { name: friend.fullname.trim() || friend.nickname })"
          @click="emit('share', friend)"
        >
          <v-icon name="hi-solid-share" class="w-4 h-4" aria-hidden="true" />
          {{ $t("invitation.link.share") }}
        </button>
      </li>
    </ul>
  </section>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import InvitationService from "@/services/invitation/InvitationService";
import type { InvitableType, InvitationCandidate } from "@/interfaces/invitation/Invitation";

const props = defineProps<{
  invitableType: InvitableType;
  invitableUuid: string;
  /** Ya se está pidiendo un enlace. */
  busy: boolean;
}>();

const emit = defineEmits<{ share: [friend: InvitationCandidate] }>();

const { t } = useI18n();

const friends = ref<InvitationCandidate[]>([]);
const hasMore = ref(false);
const search = ref("");
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let lastRequest = 0;

/** Un fallo deja la lista como estaba: invitar por correo sigue funcionando sin ella. */
async function load(): Promise<void> {
  const request = ++lastRequest;
  try {
    const result = await InvitationService.candidates(props.invitableType, props.invitableUuid, search.value.trim());
    // Una respuesta lenta de una búsqueda anterior no pisa a la última.
    if (request !== lastRequest) return;
    friends.value = result.friends;
    hasMore.value = result.has_more;
  } catch {
    // Petición silenciosa.
  }
}

function subtitleOf(friend: InvitationCandidate): string {
  if (friend.invitation_status === "member") return t("invitation.friends.member");
  if (friend.invitation_status === "invited") return t("invitation.friends.invited");
  return friend.nickname ? `@${friend.nickname}` : "";
}

watch(search, () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(load, 300);
});
onBeforeUnmount(() => clearTimeout(searchTimer));

// Se monta cada vez que se abre la hoja (`v-if`), así que carga una vez por apertura.
void load();

defineExpose({ load });
</script>
